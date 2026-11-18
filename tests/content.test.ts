import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { questionSchema } from '../lib/validation';

type EditorialQuestion = Omit<z.input<typeof questionSchema>, 'eligible'> & { id: string };
const bank = JSON.parse(readFileSync(new URL('../content/questions.json', import.meta.url), 'utf8')) as {
  retired: string[];
  questions: EditorialQuestion[];
};

// These checks catch publication and mobile-copy regressions in the real bank.
// They do not replace an editor checking the claims against the linked sources.
describe('editorial question bank', () => {
  it('passes publication validation for every actual question', () => {
    for (const question of bank.questions) {
      const parsed = questionSchema.safeParse({ ...question, eligible: question.status === 'approved' });
      expect(parsed.success, `${question.id}: ${parsed.error?.message ?? ''}`).toBe(true);
    }
  });

  it('has unique stable ids and question text, with no retired ids in rotation', () => {
    const ids = bank.questions.map(q => q.id);
    const texts = bank.questions.map(q => q.text.trim().toLowerCase());
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(texts).size).toBe(texts.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9-]+$/);
      expect(bank.retired).not.toContain(id);
    }
  });

  it('gives published answers a publisher and documented HTTPS sources', () => {
    for (const question of bank.questions.filter(q => q.status === 'approved')) {
      expect(question.answerSource?.trim().length, question.id).toBeGreaterThan(0);
      for (const source of question.sources) {
        const url = new URL(source.url);
        expect(url.protocol, question.id).toBe('https:');
        expect(url.hostname, question.id).not.toMatch(/(^|\.)(example\.(com|org|net)|localhost)$/);
        expect(source.description.trim().length, question.id).toBeGreaterThan(10);
      }
    }
  });

  it('keeps questions, references and units within the phone copy budget', () => {
    for (const question of bank.questions) {
      expect(question.text.length, `${question.id}: question`).toBeLessThanOrEqual(75);
      expect(question.reference.length, `${question.id}: reference`).toBeLessThanOrEqual(65);
      expect(question.unit.length, `${question.id}: unit`).toBeLessThanOrEqual(16);
    }
  });
});
