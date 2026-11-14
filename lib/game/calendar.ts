/** One shared calendar for everyone, independent of browser and server time zones. */
export const DEFAULT_RESET_TIME_ZONE = "America/Los_Angeles";

export function resetTimeZone() {
  return process.env.RESET_TIME_ZONE?.trim() || DEFAULT_RESET_TIME_ZONE;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function dateFormatter(timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    // Invalid IANA names fail explicitly rather than silently changing the game day.
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

export function challengeDate(now = new Date(), timeZone = resetTimeZone()) {
  const parts = dateFormatter(timeZone).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function nextReset(now = new Date(), timeZone = resetTimeZone()) {
  const today = challengeDate(now, timeZone);
  let before = now.getTime();
  let after = before + 36 * 3_600_000;
  // Find the next local date boundary, to the millisecond. A Pacific game day can
  // be 23, 24, or 25 hours; adding 24h or fixing an offset would be incorrect.
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (challengeDate(new Date(middle), timeZone) === today) before = middle;
    else after = middle;
  }
  return new Date(after).toISOString();
}

export function resetLabel(timeZone = resetTimeZone()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longGeneric",
  }).formatToParts();
  return `midnight ${parts.find((p) => p.type === "timeZoneName")!.value}`;
}
