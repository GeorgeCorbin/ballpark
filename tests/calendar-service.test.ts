import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
process.loadEnvFile(".env");
import { db } from "../lib/db";
import { gameAction } from "../lib/game/service";
const playerId = randomUUID(),
  challengeIds: string[] = [];
const days = ["2027-03-13", "2027-03-14", "2027-03-15"];
beforeAll(async () => {
  vi.stubEnv("RESET_TIME_ZONE", "America/Los_Angeles");
  const max = await db.challenge.aggregate({ _max: { number: true } });
  const pool = await db.question.findMany({
    where: { status: "approved", eligible: true },
    orderBy: { id: "asc" },
    take: 5,
  });
  for (const [index, date] of days.entries()) {
    const c = await db.challenge.create({
      data: {
        date,
        number: (max._max.number ?? 0) + index + 1,
        slots: {
          create: Array.from({ length: 5 }, (_, position) => ({
            position,
            questionId: pool[position].id,
          })),
        },
      },
    });
    challengeIds.push(c.id);
  }
  await db.player.create({ data: { id: playerId } });
  for (const date of days.slice(0, 2)) {
    const clock = () => new Date(date + "T20:00:00Z");
    await gameAction(playerId, "start", undefined, undefined, clock);
    for (let position = 0; position < 5; position++) {
      if (position)
        await gameAction(playerId, "next", undefined, position - 1, clock);
      await gameAction(playerId, "submit", "100", position, clock);
    }
  }
});
afterAll(async () => {
  const games = await db.game.findMany({ where: { playerId } });
  await db.round.deleteMany({
    where: { gameId: { in: games.map((g) => g.id) } },
  });
  await db.game.deleteMany({ where: { playerId } });
  await db.event.deleteMany({ where: { playerId } });
  await db.player.deleteMany({ where: { id: playerId } });
  await db.slot.deleteMany({ where: { challengeId: { in: challengeIds } } });
  await db.challenge.deleteMany({ where: { id: { in: challengeIds } } });
  vi.unstubAllEnvs();
  await db.$disconnect();
});
it("keeps the completed Pacific challenge at UTC midnight and uses the injected calendar for streaks", async () => {
  const state = await gameAction(
    playerId,
    "start",
    undefined,
    undefined,
    () => new Date("2027-03-15T00:00:00Z"),
  );
  expect(state.available).toBe(true);
  if (!state.available) throw Error("Missing fixture");
  expect(state.challenge.id).toBe(challengeIds[1]);
  expect(state.game?.completed).toBe(true);
  expect(state.stats.current).toBe(2);
  expect(state.resetTimeZone).toBe("America/Los_Angeles");
  expect(state.resetLabel).toBe("midnight Pacific Time");
  expect(state.nextReset).toBe("2027-03-15T07:00:00.000Z");
});
it("switches exactly at Pacific midnight after the spring DST change without reopening yesterday", async () => {
  const before = await gameAction(
    playerId,
    "start",
    undefined,
    undefined,
    () => new Date("2027-03-15T06:59:59.999Z"),
  );
  expect(before.available && before.challenge.id).toBe(challengeIds[1]);
  const after = await gameAction(
    playerId,
    "start",
    undefined,
    undefined,
    () => new Date("2027-03-15T07:00:00.000Z"),
  );
  expect(after.available).toBe(true);
  if (!after.available) throw Error("Missing fixture");
  expect(after.challenge.id).toBe(challengeIds[2]);
  expect(after.game?.completed).toBe(false);
  expect(after.game?.rounds?.[0].answer).toBeNull();
  expect(after.game?.rounds?.[0].deadline.toISOString()).toBe(
    "2027-03-15T07:00:25.000Z",
  );
  expect(after.stats.current).toBe(2);
  await gameAction(
    playerId,
    "start",
    undefined,
    undefined,
    () => new Date("2027-03-15T07:00:01Z"),
  );
  expect(
    await db.game.count({ where: { playerId, challengeId: challengeIds[2] } }),
  ).toBe(1);
});
it("returns the new reset and a controlled unavailable state when the next date is unscheduled and auto-scheduling is off", async () => {
  vi.stubEnv("AUTO_SCHEDULE", "off");
  const state = await gameAction(
    playerId,
    "load",
    undefined,
    undefined,
    () => new Date("2027-03-16T07:00:00Z"),
  );
  expect(state.available).toBe(false);
  expect(state.date).toBe("2027-03-16");
  expect(state.nextReset).toBe("2027-03-17T07:00:00.000Z");
  expect(state.stats.current).toBe(0);
});
