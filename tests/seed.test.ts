import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const question = {
    findUnique: vi.fn(),
    update: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  };
  const tx = { question, $executeRaw: vi.fn().mockResolvedValue(0) };
  return {
    question,
    db: {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
      $disconnect: vi.fn().mockResolvedValue(undefined),
    },
  };
});

vi.mock('@prisma/client', () => ({ PrismaClient: class { constructor() { return mocks.db; } } }));
vi.mock('node:fs', async importOriginal => {
  const original = await importOriginal<typeof import('node:fs')>();
  return { ...original, readFileSync: vi.fn(() => JSON.stringify({
    questions: [], retired: ['played-today', 'future-lineup', 'old-result', 'unused-draft'],
  })) };
});
vi.mock('../lib/game/schedule', () => ({ autoScheduleEnabled: () => false }));
vi.mock('../lib/game/rules', () => ({ challengeDate: () => '2026-12-01' }));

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
