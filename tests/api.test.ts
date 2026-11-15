import { afterEach, afterAll, it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
process.loadEnvFile(".env");
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (key: string) => (jar.has(key) ? { value: jar.get(key) } : undefined),
    set: (key: string, value: string) => jar.set(key, value),
  }),
}));
import { POST } from "../app/api/game/route";
import { GET as health } from "../app/api/health/route";
import { db } from "../lib/db";
const players: string[] = [];
function request(body: unknown, origin = "http://localhost:3000") {
  return POST(
    new Request("http://localhost:3000/api/game", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}
afterEach(() => {
  vi.restoreAllMocks();
  jar.clear();
});
afterAll(async () => {
  const games = await db.game.findMany({
    where: { playerId: { in: players } },
  });
  await db.round.deleteMany({
    where: { gameId: { in: games.map((g) => g.id) } },
  });
  await db.game.deleteMany({ where: { playerId: { in: players } } });
  await db.event.deleteMany({ where: { playerId: { in: players } } });
  await db.player.deleteMany({ where: { id: { in: players } } });
  await db.rateLimit.deleteMany({
    where: { key: { in: players.map((id) => "game:" + id) } },
  });
  await db.$disconnect();
});
function identify() {
  const id = randomUUID();
  players.push(id);
  jar.set("bp_player", id);
  return id;
}
it("creates a persistent game, hides active answers, and reveals a server-calculated score", async () => {
  identify();
  const start = await request({ action: "start" });
  expect(start.status).toBe(200);
  expect(start.headers.get("cache-control")).toBe("no-store");
  const state = await start.json();
  expect(state.game.rounds[0].answer).toBeNull();
  const { target } = (
    await db.slot.findFirstOrThrow({
      where: { challengeId: state.challenge.id, position: 0 },
      include: { question: true },
    })
  ).question;
  const guessed = await request({
    action: "submit",
    guess: target,
    position: 0,
    score: 999,
    referenceUsed: false,
  });
  const reveal = await guessed.json();
  expect(reveal.game.rounds[0].score).toBe(100);
  expect(reveal.game.rounds[0].answer.target).toBe(target);
  const duplicate = await (
    await request({ action: "submit", guess: "1", position: 0 })
  ).json();
  expect(duplicate.game.rounds[0].score).toBe(100);
});
it.each([
  { action: "delete" },
  { action: "submit", position: -1 },
  { action: "submit", position: 5 },
  { action: "submit", position: 1.5 },
  { action: "draft", guess: "1".repeat(101) },
  { action: "submit", guess: 500 },
])(
  "rejects malformed gameplay requests without creating a game: %j",
  async (body) => {
    const id = identify();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await request(body);
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "Invalid request" });
    expect(await db.game.count({ where: { playerId: id } })).toBe(0);
  },
);
it("rejects cross-origin writes without consuming a player identity", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const r = await request({ action: "start" }, "https://evil.example");
  expect(r.status).toBe(400);
  expect(jar.has("bp_player")).toBe(false);
});
it("returns a safe error for invalid JSON without exposing internals", async () => {
  identify();
  vi.spyOn(console, "error").mockImplementation(() => {});
  const r = await POST(
    new Request("http://localhost:3000/api/game", {
      method: "POST",
      body: "{",
    }),
  );
  expect(r.status).toBe(400);
  expect(await r.json()).toEqual({
    error: "Unable to update game. Please retry.",
  });
});
it("blocks an exhausted player rate limit before a new game starts", async () => {
  const id = identify();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await db.rateLimit.create({
    data: {
      key: "game:" + id,
      count: 240,
      until: new Date(Date.now() + 60000),
    },
  });
  expect((await request({ action: "start" })).status).toBe(400);
  expect(await db.game.count({ where: { playerId: id } })).toBe(0);
});
it("reports healthy database connectivity", async () => {
  const r = await health();
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ status: "ok" });
});
it("reports 503 without leaking database errors during an outage", async () => {
  vi.spyOn(db, "$queryRaw").mockRejectedValueOnce(
    new Error("private database connection details"),
  );
  const r = await health();
  expect(r.status).toBe(503);
  expect(await r.json()).toEqual({ status: "unavailable" });
});
