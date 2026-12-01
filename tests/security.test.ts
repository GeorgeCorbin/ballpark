import { afterEach, afterAll, describe, it, expect, vi } from "vitest";
import { randomUUID, scryptSync } from "node:crypto";
process.loadEnvFile(".env");
const jar = vi.hoisted(() => new Map<string, string>());
const set = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (key: string) => (jar.has(key) ? { value: jar.get(key) } : undefined),
    set: (key: string, value: string, options: unknown) => {
      jar.set(key, value);
      set(key, value, options);
    },
  }),
}));
import {
  player,
  session,
  isAdmin,
  passwordValid,
  sameOrigin,
  limit,
} from "../lib/security";
import { db } from "../lib/db";
const prefix = "security-" + randomUUID();
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  jar.clear();
  set.mockClear();
});
afterAll(async () => {
  await db.rateLimit.deleteMany({ where: { key: { startsWith: prefix } } });
  await db.$disconnect();
});
describe("anonymous identity", () => {
  it("creates an HTTP-only persistent identity and reuses it", async () => {
    const id = await player();
    expect(id).toMatch(/^[a-f0-9-]{36}$/);
    expect(await player()).toBe(id);
    expect(set).toHaveBeenCalledTimes(1);
    expect(set.mock.calls[0][2]).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 63072000,
    });
  });
  it("replaces a malformed cookie and secures production cookies", async () => {
    vi.stubEnv("NODE_ENV", "production");
    jar.set("bp_player", "not-a-player");
    expect(await player()).not.toBe("not-a-player");
    expect(set.mock.calls[0][2]).toMatchObject({ secure: true });
  });
});
describe("admin session integrity", () => {
  it("accepts a signed session, rejects tampering, and expires it after eight hours", async () => {
    vi.stubEnv("SESSION_SECRET", "a".repeat(40));
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-14T10:00:00Z"));
    const token = session();
    jar.set("bp_admin", token);
    expect(await isAdmin()).toBe(true);
    const [expiry, sig] = token.split(".");
    jar.set("bp_admin", String(Number(expiry) + 1) + "." + sig);
    expect(await isAdmin()).toBe(false);
    jar.set("bp_admin", token);
    vi.advanceTimersByTime(8 * 3600000);
    expect(await isAdmin()).toBe(false);
  });
  it.each(["", "123", "123.bad", "not-a-date." + "a".repeat(64)])(
    "rejects malformed cookies: %s",
    async (token) => {
      vi.stubEnv("SESSION_SECRET", "a".repeat(40));
      jar.set("bp_admin", token);
      expect(await isAdmin()).toBe(false);
    },
  );
  it("revokes existing sessions when the secret changes and fails closed when unconfigured", async () => {
    vi.stubEnv("SESSION_SECRET", "a".repeat(40));
    jar.set("bp_admin", session());
    vi.stubEnv("SESSION_SECRET", "b".repeat(40));
    expect(await isAdmin()).toBe(false);
    vi.stubEnv("SESSION_SECRET", "short");
    expect(() => session()).toThrow("not configured");
    expect(await isAdmin()).toBe(false);
  });
  it("verifies configured scrypt hashes without accepting a wrong password or truncated hash", () => {
    const salt = "test-salt";
    const hash = scryptSync("correct", salt, 64).toString("hex");
    vi.stubEnv("ADMIN_PASSWORD_HASH", salt + ":" + hash);
    expect(passwordValid("correct")).toBe(true);
    expect(passwordValid("wrong")).toBe(false);
    vi.stubEnv("ADMIN_PASSWORD_HASH", salt + ":" + hash.slice(1));
    expect(passwordValid("correct")).toBe(false);
  });
});
describe("origin and rate limits", () => {
  it("keeps a custom suggestion window across retries and resets it only after expiry", async () => {
    const key=prefix+'-hour';const before=Date.now();
    await limit(key,1,3600000);
    const stored=await db.rateLimit.findUniqueOrThrow({where:{key}});
    expect(+stored.until-before).toBeGreaterThanOrEqual(3600000);
    expect(+stored.until-Date.now()).toBeLessThanOrEqual(3600000);
    await expect(limit(key,1,3600000)).rejects.toThrow('Too many requests');
    expect((await db.rateLimit.findUniqueOrThrow({where:{key}})).until).toEqual(stored.until);
    await db.rateLimit.update({where:{key},data:{until:new Date(0)}});
    await limit(key,1,3600000);
    expect(+(await db.rateLimit.findUniqueOrThrow({where:{key}})).until-Date.now()).toBeGreaterThan(3599000);
  });
  it("accepts the configured origin but rejects cross-origin submissions", () => {
    vi.stubEnv("APP_URL", "https://ballparkit.xyz/path");
    expect(() =>
      sameOrigin(
        new Request("https://ballparkit.xyz/api/game", {
          headers: { Origin: "https://ballparkit.xyz" },
        }),
      ),
    ).not.toThrow();
    expect(() =>
      sameOrigin(
        new Request("https://ballparkit.xyz/api/game", {
          headers: { Origin: "https://evil.example" },
        }),
      ),
    ).toThrow("Invalid origin");
    expect(() =>
      sameOrigin(new Request("https://ballparkit.xyz/api/game")),
    ).not.toThrow();
  });
  it("uses the request origin when APP_URL is unset", () => {
    vi.stubEnv("APP_URL", undefined);
    expect(() =>
      sameOrigin(
        new Request("https://example.test/api", {
          headers: { Origin: "https://example.test" },
        }),
      ),
    ).not.toThrow();
  });
  it("serializes concurrent attempts, rejects excess requests, then resets an expired window", async () => {
    const key = prefix + "-concurrent";
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => limit(key, 3)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(3);
    await db.rateLimit.update({ where: { key }, data: { until: new Date(0) } });
    await expect(limit(key, 3)).resolves.toBeUndefined();
    expect(
      (await db.rateLimit.findUniqueOrThrow({ where: { key } })).count,
    ).toBe(1);
    await expect(limit(prefix + "-separate", 1)).resolves.toBeUndefined();
  });
});
