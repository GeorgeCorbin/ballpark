import { afterEach, describe, it, expect, vi } from "vitest";
import {
  challengeDate,
  nextReset,
  resetTimeZone,
  resetLabel,
} from "../lib/game/calendar";
import { formatCountdown } from "../lib/game/countdown";
const pacific = "America/Los_Angeles";
afterEach(() => vi.unstubAllEnvs());
describe("shared midnight calendar", () => {
  it("defaults to Pacific and honors an explicit IANA time zone", () => {
    vi.stubEnv("RESET_TIME_ZONE", undefined);
    expect(resetTimeZone()).toBe(pacific);
    vi.stubEnv("RESET_TIME_ZONE", "  ");
    expect(resetTimeZone()).toBe(pacific);
    vi.stubEnv("RESET_TIME_ZONE", " America/New_York ");
    expect(resetTimeZone()).toBe("America/New_York");
    expect(challengeDate(new Date("2026-07-01T04:00:00Z"))).toBe("2026-07-01");
    expect(resetLabel()).toBe("midnight Eastern Time");
  });
  it("does not interpret the retired fixed-UTC-hour setting as Pacific time", () => {
    vi.stubEnv("RESET_TIME_ZONE", undefined);
    vi.stubEnv("RESET_HOUR_UTC", "0");
    expect(challengeDate(new Date("2026-11-15T07:59:59Z"))).toBe("2026-11-14");
    expect(resetLabel()).toBe("midnight Pacific Time");
  });
  it.each([
    ["2026-01-15T07:59:59.999Z", "2026-01-14", "2026-01-15T08:00:00.000Z"],
    ["2026-01-15T08:00:00.000Z", "2026-01-15", "2026-01-16T08:00:00.000Z"],
    ["2026-07-15T06:59:59.999Z", "2026-07-14", "2026-07-15T07:00:00.000Z"],
    ["2026-07-15T07:00:00.000Z", "2026-07-15", "2026-07-16T07:00:00.000Z"],
    ["2027-01-01T07:59:59.999Z", "2026-12-31", "2027-01-01T08:00:00.000Z"],
    ["2028-03-01T07:59:59.999Z", "2028-02-29", "2028-03-01T08:00:00.000Z"],
  ])(
    "selects the local date and exact next midnight at %s",
    (instant, date, reset) => {
      const now = new Date(instant);
      expect(challengeDate(now, pacific)).toBe(date);
      expect(nextReset(now, pacific)).toBe(reset);
    },
  );
  it.each([
    ["2026-03-08T08:00:00Z", "2026-03-09T07:00:00.000Z", 23],
    ["2026-11-01T07:00:00Z", "2026-11-02T08:00:00.000Z", 25],
  ])("handles a DST day starting at %s", (instant, reset, hours) => {
    const now = new Date(instant);
    const next = nextReset(now, pacific);
    expect(next).toBe(reset);
    expect(Date.parse(next) - +now).toBe(hours * 3600000);
    expect(challengeDate(new Date(Date.parse(next) - 1), pacific)).toBe(
      challengeDate(now, pacific),
    );
    expect(challengeDate(new Date(next), pacific)).not.toBe(
      challengeDate(now, pacific),
    );
  });
  it.each([
    "2026-03-08T09:59:59Z",
    "2026-03-08T10:00:00Z",
    "2026-11-01T08:30:00Z",
    "2026-11-01T09:30:00Z",
  ])(
    "does not create an extra challenge during the clock change at %s",
    (instant) => {
      const now = new Date(instant);
      expect(challengeDate(now, pacific)).toBe(instant.slice(0, 10));
    },
  );
  it("uses the explicit zone instead of the host process timezone", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    const now = new Date("2026-11-15T04:00:00Z");
    expect(challengeDate(now, pacific)).toBe("2026-11-14");
    expect(challengeDate(now, "UTC")).toBe("2026-11-15");
    expect(nextReset(now, "UTC")).toBe("2026-11-16T00:00:00.000Z");
  });
  it("fails explicitly for invalid time-zone configuration", () => {
    vi.stubEnv("RESET_TIME_ZONE", "Invalid/Timezone");
    expect(() => challengeDate()).toThrow(RangeError);
    expect(() => nextReset()).toThrow(RangeError);
    expect(() => resetLabel()).toThrow(RangeError);
  });
  it("keeps next reset strictly in the future across the entire year", () => {
    for (let day = 0; day < 366; day++) {
      const now = new Date(Date.UTC(2026, 0, 1, 12) + day * 86400000);
      const next = Date.parse(nextReset(now, pacific));
      expect(next).toBeGreaterThan(+now);
      expect(next - +now).toBeLessThanOrEqual(25 * 3600000);
      expect(challengeDate(new Date(next - 1), pacific)).toBe(
        challengeDate(now, pacific),
      );
      expect(challengeDate(new Date(next), pacific)).not.toBe(
        challengeDate(now, pacific),
      );
    }
  });
});
describe("countdown hours", () => {
  it.each([
    [0, "00:00:00"],
    [-1000, "00:00:00"],
    [999, "00:00:00"],
    [3661000, "01:01:01"],
    [23 * 3600000, "23:00:00"],
    [25 * 3600000, "25:00:00"],
    [25 * 3600000 - 1, "24:59:59"],
  ])("formats %d milliseconds without wrapping elapsed hours", (ms, text) =>
    expect(formatCountdown(ms)).toBe(text),
  );
});
