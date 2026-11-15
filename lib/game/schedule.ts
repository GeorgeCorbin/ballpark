import type { Prisma } from "@prisma/client";
import { RULES } from "./rules";

/** A question is not reused within this many days of another scheduled use (same rule as admin scheduling). */
export const REPEAT_WINDOW_DAYS = 7;
const DIFFICULTY_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2 };

/** Automatic daily scheduling is on unless AUTO_SCHEDULE=off. */
export function autoScheduleEnabled() {
  return process.env.AUTO_SCHEDULE?.trim().toLowerCase() !== "off";
}

export function shiftDate(date: string, days: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export type Candidate = {
  id: string;
  category: string;
  difficulty: string;
  /** Latest challenge date this question was scheduled for, or null if never used. */
  lastUsed: string | null;
};

/**
 * Picks one day's questions: never-used first, then least recently used, with
 * random tie-breaks. Prefers one question per category, then orders the five
 * from easiest to hardest. Returns null when the pool is too small.
 */
export function chooseQuestions(candidates: Candidate[], random = Math.random) {
  const keyed = candidates.map((c) => ({ ...c, key: random() }));
  keyed.sort(
    (a, b) =>
      (a.lastUsed ?? "").localeCompare(b.lastUsed ?? "") || a.key - b.key,
  );
  const picked: typeof keyed = [];
  const categories = new Set<string>();
  for (const c of keyed) {
    if (picked.length === RULES.questions) break;
    if (!categories.has(c.category)) {
      picked.push(c);
      categories.add(c.category);
    }
  }
  for (const c of keyed) {
    if (picked.length === RULES.questions) break;
    if (!picked.includes(c)) picked.push(c);
  }
  if (picked.length < RULES.questions) return null;
  const rank = (c: Candidate) => DIFFICULTY_ORDER[c.difficulty] ?? 1;
  return picked.sort((a, b) => rank(a) - rank(b)).map((c) => c.id);
}

/**
 * Returns the challenge for `date`, creating it from the approved question pool
 * if none exists. Only approved, eligible, source-verified questions are used,
 * and nothing is generated. Returns null if the pool cannot supply five
 * questions outside the repeat window.
 */
export async function ensureChallenge(
  tx: Prisma.TransactionClient,
  date: string,
  random = Math.random,
) {
  // Same lock as admin scheduling, so manual and automatic scheduling never race.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(987654)`;
  const existing = await tx.challenge.findUnique({ where: { date } });
  if (existing) return existing;
  const from = shiftDate(date, -REPEAT_WINDOW_DAYS);
  const to = shiftDate(date, REPEAT_WINDOW_DAYS);
  const questions = await tx.question.findMany({
    where: { status: "approved", eligible: true, verifiedAt: { not: null } },
    select: {
      id: true,
      category: true,
      difficulty: true,
      slots: { select: { challenge: { select: { date: true } } } },
    },
  });
  const candidates = questions.flatMap((q) => {
    const dates = q.slots.map((s) => s.challenge.date).sort();
    if (dates.some((d) => d >= from && d <= to)) return [];
    return [
      {
        id: q.id,
        category: q.category,
        difficulty: q.difficulty,
        lastUsed: dates.at(-1) ?? null,
      },
    ];
  });
  const ids = chooseQuestions(candidates, random);
  if (!ids) {
    console.warn(
      `Auto-schedule: fewer than ${RULES.questions} approved questions are available for ${date}.`,
    );
    return null;
  }
  const last = await tx.challenge.aggregate({ _max: { number: true } });
  // Intentional starting number: the very first challenge is #50, not #1, so a
  // freshly launched instance reads as an established daily. Subsequent
  // challenges increment from the current maximum as usual (51, 52, ...).
  const FIRST_CHALLENGE_NUMBER = 50;
  return tx.challenge.create({
    data: {
      date,
      number: (last._max.number ?? FIRST_CHALLENGE_NUMBER - 1) + 1,
      slots: {
        create: ids.map((questionId, position) => ({ questionId, position })),
      },
    },
  });
}
