import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { questionSchema } from '../lib/validation';
import { challengeDate } from '../lib/game/rules';
import { autoScheduleEnabled, ensureChallenge } from '../lib/game/schedule';

/**
 * Syncs the editorial question bank in content/questions.json into the database,
 * then makes sure today's challenge exists. Safe to re-run on every deploy:
 * - New questions are created; unscheduled questions are updated to match the file.
 * - Scheduled questions keep their scoring and gameplay content. Post-answer
 *   facts, source lists and answer presentation can be improved in place.
 * - Retired ids are deleted if never scheduled and still drafts; otherwise they
 *   are only removed from rotation, so past results keep their questions.
 * - Questions created in the admin studio (ids not in the file) are left alone.
 */
const db = new PrismaClient();
const fileSchema = z.object({
  retired: z.array(z.string()),
  questions: z.array(questionSchema.safeExtend({ id: z.string().regex(/^[a-z0-9-]+$/) })),
});
const contentFields = ['text', 'category', 'difficulty', 'unit', 'target', 'low', 'high', 'reference', 'explanation', 'status', 'eligible'] as const;

function load() {
  const raw = JSON.parse(readFileSync(join(process.cwd(), 'content/questions.json'), 'utf8'));
  // Approved questions in the file are always published; drafts never are.
  for (const q of raw.questions ?? []) q.eligible = q.status === 'approved';
  const file = fileSchema.parse(raw);
  const ids = new Set<string>(), texts = new Set<string>();
  for (const q of file.questions) {
    if (ids.has(q.id)) throw new Error(`Duplicate question id: ${q.id}`);
    if (texts.has(q.text.toLowerCase())) throw new Error(`Duplicate question text: ${q.text}`);
    if (file.retired.includes(q.id)) throw new Error(`Question ${q.id} is both active and retired`);
    ids.add(q.id); texts.add(q.text.toLowerCase());
  }
  return file;
}

async function main() {
  const file = load();
  const today = challengeDate();
  let created = 0, updated = 0, locked = 0, deleted = 0, withdrawn = 0;
  await db.$transaction(async tx => {
    // Share the scheduling lock so a lineup cannot observe a partial bank update.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(987654)`;
    for (const { id, ...q } of file.questions) {
      const data = { ...q, low: q.low || null, high: q.high || null, verifiedAt: q.verifiedAt ? new Date(q.verifiedAt) : null };
      const existing = await tx.question.findUnique({ where: { id }, include: { _count: { select: { slots: true } } } });
      if (!existing) { await tx.question.create({ data: { id, ...data } }); created++; continue; }
      if (!existing._count.slots) { await tx.question.update({ where: { id }, data }); updated++; continue; }
      // These fields are revealed only after submission and do not participate
      // in scoring. Refresh them even when the question has already been played.
      await tx.question.update({where:{id},data:{answerDisplay:data.answerDisplay,answerSource:data.answerSource,fact:data.fact,sources:data.sources}});
      const changed = contentFields.some(k => JSON.stringify(existing[k] ?? null) !== JSON.stringify(data[k] ?? null));
      if (changed) { console.warn(`Skipped ${id}: it has been scheduled, so its content is locked. Give the revision a new id.`); locked++; }
    }
    for (const id of file.retired) {
      const q = await tx.question.findUnique({ where: { id }, include: { slots: { include: { challenge: { select: { date: true } } } } } });
      if (!q) continue;
      if (!q.slots.length && q.status === 'draft') { await tx.question.delete({ where: { id } }); deleted++; continue; }
      // Eligibility controls future selection, not existing slots or scores.
      // Retire immediately even when today's immutable lineup contains it.
      if (q.slots.some(s => s.challenge.date >= today)) console.warn(`Retiring ${id} from future selection; its existing scheduled slots are preserved.`);
      if (q.eligible) { await tx.question.update({ where: { id }, data: { eligible: false } }); withdrawn++; }
    }
  }, {timeout: 15000});
  console.log(`Question bank: ${file.questions.length} in file; ${created} created, ${updated} updated, ${locked} locked; retired ${deleted} deleted, ${withdrawn} withdrawn.`);
  if (!autoScheduleEnabled()) return console.log('AUTO_SCHEDULE=off: today\'s challenge was not scheduled automatically.');
  const challenge = await db.$transaction(tx => ensureChallenge(tx, today));
  console.log(challenge ? `Challenge #${challenge.number} is ready for ${today}.` : `No challenge for ${today}: not enough approved questions.`);
}
main().finally(() => db.$disconnect());
