import { afterAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
process.loadEnvFile(".env");
import { db } from "../lib/db";
import { gameAction } from "../lib/game/service";
import {
  autoScheduleEnabled,
  chooseQuestions,
  ensureChallenge,
  shiftDate,
  type Candidate,
} from "../lib/game/schedule";

const playerId = randomUUID();
const autoDate = "2041-05-05";
/** Runs `fn` in a transaction that is always rolled back, so fixtures never persist. */
async function rolledBack(fn: (tx: Prisma.TransactionClient) => Promise<void>) {
  const rollback = new Error("rollback");
  await expect(
    db.$transaction(async (tx) => {
      await fn(tx);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
}
const candidate = (id: string, category: string, difficulty = "medium", lastUsed: string | null = null): Candidate => ({ id, category, difficulty, lastUsed });

afterAll(async () => {
  const challenges = await db.challenge.findMany({ where: { date: autoDate } });
  const ids = challenges.map((c) => c.id);
  const games = await db.game.findMany({ where: { playerId } });
  await db.round.deleteMany({ where: { gameId: { in: games.map((g) => g.id) } } });
  await db.game.deleteMany({ where: { playerId } });
  await db.event.deleteMany({ where: { playerId } });
  await db.player.deleteMany({ where: { id: playerId } });
  await db.slot.deleteMany({ where: { challengeId: { in: ids } } });
  await db.challenge.deleteMany({ where: { id: { in: ids } } });
  vi.unstubAllEnvs();
  await db.$disconnect();
});

describe("question selection", () => {
  it("prefers unused questions, one per category, ordered easy to hard", () => {
    const picked = chooseQuestions(
      [
        candidate("used", "Sports", "easy", "2026-01-01"),
        candidate("hard", "Sports", "hard"),
        candidate("easy", "Food", "easy"),
        candidate("dupe", "Food", "easy"),
        candidate("animals", "Animals"),
        candidate("space", "Space"),
        candidate("nature", "Nature"),
      ],
      () => 0,
    );
    expect(picked).toHaveLength(5);
    expect(picked).not.toContain("used");
    expect(picked).not.toContain("dupe");
    expect(picked![0]).toBe("easy");
    expect(picked!.at(-1)).toBe("hard");
  });
  it("uses the least recently used question when everything has been used", () => {
    const pool = ["a", "b", "c", "d", "e", "f"].map((id, i) =>
      candidate(id, "Cat" + id, "medium", `2026-01-0${i + 1}`),
    );
    expect(chooseQuestions(pool.reverse())).toEqual(["a", "b", "c", "d", "e"]);
  });
  it("repeats categories when there are too few, and refuses a pool under five", () => {
    const same = ["a", "b", "c", "d", "e"].map((id) => candidate(id, "Sports"));
    expect(chooseQuestions(same)?.sort()).toEqual(["a", "b", "c", "d", "e"]);
    expect(chooseQuestions(same.slice(0, 4))).toBeNull();
  });
  it("reads the switch and shifts calendar dates across month and year ends", () => {
    vi.stubEnv("AUTO_SCHEDULE", " OFF ");
    expect(autoScheduleEnabled()).toBe(false);
    vi.stubEnv("AUTO_SCHEDULE", "");
    expect(autoScheduleEnabled()).toBe(true);
    vi.unstubAllEnvs();
    expect(shiftDate("2026-12-28", 7)).toBe("2027-01-04");
    expect(shiftDate("2024-03-01", -1)).toBe("2024-02-29");
  });
});

describe.sequential("automatic scheduling against PostgreSQL", () => {
  it("creates five approved questions once, then returns the existing day", async () => {
    await rolledBack(async (tx) => {
      const created = await ensureChallenge(tx, "2041-01-10");
      expect(created).not.toBeNull();
      const slots = await tx.slot.findMany({ where: { challengeId: created!.id }, include: { question: true } });
      expect(slots).toHaveLength(5);
      expect(new Set(slots.map((s) => s.questionId)).size).toBe(5);
      for (const s of slots) expect(s.question).toMatchObject({ status: "approved", eligible: true });
      expect((await ensureChallenge(tx, "2041-01-10"))!.id).toBe(created!.id);
      // The next day must not reuse any of them (seven-day window).
      const next = await ensureChallenge(tx, "2041-01-11");
      const nextIds = (await tx.slot.findMany({ where: { challengeId: next!.id } })).map((s) => s.questionId);
      expect(nextIds.filter((id) => slots.some((s) => s.questionId === id))).toEqual([]);
    });
  });
  it("returns null without creating anything when the pool is too small", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await rolledBack(async (tx) => {
      await tx.question.updateMany({ data: { eligible: false } });
      expect(await ensureChallenge(tx, "2041-02-01")).toBeNull();
      expect(await tx.challenge.count({ where: { date: "2041-02-01" } })).toBe(0);
    });
    vi.restoreAllMocks();
  });
  it("fills an unscheduled day when a player opens the game", async () => {
    const state = await gameAction(playerId, "start", undefined, undefined, () => new Date(autoDate + "T20:00:00Z"));
    expect(state.available).toBe(true);
    if (!state.available) throw Error("Expected an automatic challenge");
    expect(state.challenge.date).toBe(autoDate);
    expect(state.game?.rounds?.[0].answer).toBeNull();
  });
});
