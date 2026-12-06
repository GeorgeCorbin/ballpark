import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const question = {
    findUnique: vi.fn(),
    update: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  };
  const tx = { question, $executeRaw: vi.fn().mockResolvedValue(0) };
  return {
    question,
    file: {
      questions: [] as Array<Record<string, unknown>>,
      retired: ['played-today', 'future-lineup', 'old-result', 'unused-draft'],
    },
    db: {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
      $disconnect: vi.fn().mockResolvedValue(undefined),
    },
  };
});

vi.mock('@prisma/client', () => ({ PrismaClient: class { constructor() { return mocks.db; } } }));
vi.mock('node:fs', async importOriginal => {
  const original = await importOriginal<typeof import('node:fs')>();
  return { ...original, readFileSync: vi.fn(() => JSON.stringify(mocks.file)) };
});
vi.mock('../lib/game/schedule', () => ({ autoScheduleEnabled: () => false }));
vi.mock('../lib/game/rules', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/game/rules')>(),
  challengeDate: () => '2026-12-01',
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.file.questions = [];
  mocks.file.retired = ['played-today', 'future-lineup', 'old-result', 'unused-draft'];
});

describe('retiring editorial content', () => {
  it('withdraws published questions even with current/future slots, preserving records', async () => {
    mocks.question.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => {
      const dates: Record<string, string> = {
        'played-today': '2026-12-01', 'future-lineup': '2026-12-02', 'old-result': '2026-11-30',
      };
      return {
        id: where.id, eligible: true, status: where.id === 'unused-draft' ? 'draft' : 'approved',
        slots: dates[where.id] ? [{ challenge: { date: dates[where.id] } }] : [],
      };
    });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await import('../prisma/seed');
      await vi.waitFor(() => expect(mocks.db.$disconnect).toHaveBeenCalled());
      expect(mocks.question.update.mock.calls).toEqual([
        [{ where: { id: 'played-today' }, data: { eligible: false } }],
        [{ where: { id: 'future-lineup' }, data: { eligible: false } }],
        [{ where: { id: 'old-result' }, data: { eligible: false } }],
      ]);
      expect(mocks.question.delete).toHaveBeenCalledExactlyOnceWith({ where: { id: 'unused-draft' } });
    } finally {
      log.mockRestore(); warn.mockRestore();
    }
  });
});

describe('improving facts without changing a scheduled game', () => {
  const revised = {
    id: 'museum-pen', text: 'How many miles can a ballpoint pen write?',
    category: 'Everyday Life', difficulty: 'easy', unit: 'miles',
    target: '1.86', low: '', high: '', reference: 'A marathon is 26.2 miles.',
    explanation: 'The manufacturer reports a writing distance of about 1.86 miles.',
    fact: 'The Museum of Modern Art has a BIC pen in its collection.',
    sources: [{ url: 'https://www.moma.org/collection/works/82141', description: 'BIC Cristal pen in the museum collection.' }],
    verifiedAt: '2026-01-01', status: 'approved', answerDisplay: 'value', answerSource: 'BIC',
  };

  async function runSeed() {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await import('../prisma/seed');
      await vi.waitFor(() => expect(mocks.db.$disconnect).toHaveBeenCalled());
      return warn.mock.calls.map(args => args.join(' '));
    } finally {
      log.mockRestore(); warn.mockRestore();
    }
  }

  beforeEach(() => {
    mocks.file.questions = [{ ...revised }];
    mocks.file.retired = [];
    mocks.question.findUnique.mockResolvedValue({
      ...revised, eligible: true, low: null, high: null,
      fact: 'The barrel is clear.', sources: [], _count: { slots: 1 },
    });
  });

  it('refreshes a played question’s fact and evidence without writing scoring fields', async () => {
    const warnings = await runSeed();
    expect(warnings).toEqual([]);
    expect(mocks.question.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: revised.id },
      data: { answerDisplay: 'value', answerSource: 'BIC', fact: revised.fact, sources: revised.sources },
    });
    expect(mocks.question.delete).not.toHaveBeenCalled();
  });

  it('still rejects simultaneous edits to the prompt, answer and reference', async () => {
    mocks.file.questions = [{
      ...revised, text: 'How far can this revised pen write?', target: '2.5',
      reference: 'A different benchmark.',
    }];
    const warnings = await runSeed();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('content is locked');
    expect(mocks.question.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: revised.id },
      data: { answerDisplay: 'value', answerSource: 'BIC', fact: revised.fact, sources: revised.sources },
    });
  });
});
