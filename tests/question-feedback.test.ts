import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
process.loadEnvFile('.env');
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({ cookies: async () => ({
  get: (key: string) => jar.has(key) ? { value: jar.get(key) } : undefined,
  set: (key: string, value: string) => jar.set(key, value),
}) }));
import { POST } from '../app/api/game/route';
import { GET as admin } from '../app/api/admin/route';
import { session } from '../lib/security';
import { db } from '../lib/db';
const owner = randomUUID(), other = randomUUID();
const ids = [owner, other];
let challengeId: string;
let questionId: string;
let deadline: string;
const farGuess = '1' + '0'.repeat(80);
function request(body: object, origin = 'http://localhost:3000') {
  return POST(new Request('http://localhost:3000/api/game', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
}
async function act(body: object) {
  const response = await request(body);
  expect(response.status).toBe(200);
  return response.json();
}
beforeAll(() => { jar.set('bp_player', owner); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterAll(async () => {
  const games = await db.game.findMany({ where: { playerId: { in: ids } } });
  await db.round.deleteMany({ where: { gameId: { in: games.map(g => g.id) } } });
  await db.game.deleteMany({ where: { playerId: { in: ids } } });
  await db.event.deleteMany({ where: { playerId: { in: ids } } });
  await db.player.deleteMany({ where: { id: { in: ids } } });
  expect(await db.questionFeedback.count({ where: { playerId: { in: ids } } })).toBe(0);
  await db.rateLimit.deleteMany({ where: { key: { in: ids.map(id => 'game:' + id) } } });
  vi.restoreAllMocks(); vi.unstubAllEnvs(); await db.$disconnect();
});
describe.sequential('private, player-owned question ratings and score floor', () => {
  it('refuses feedback before a game or before revealing the question', async () => {
    expect((await request({ action: 'feedback', position: 0, vote: 1 })).status).toBe(400);
    const state = await act({ action: 'start' }); challengeId = state.challenge.id;
    questionId = (await db.slot.findUniqueOrThrow({ where: { challengeId_position: { challengeId, position: 0 } } })).questionId;
    deadline = state.game.rounds[0].deadline;
    expect(state.game.rounds[0].feedback).toBeNull();
    expect((await request({ action: 'feedback', position: 0, vote: 1 })).status).toBe(400);
    expect((await request({ action: 'feedback', position: 4, vote: 1 })).status).toBe(400);
    expect(await db.questionFeedback.count({ where: { playerId: owner } })).toBe(0);
    expect((await act({ action: 'load' })).game.rounds[0].deadline).toBe(deadline);
  });
  it.each([
    { action: 'feedback', position: 0 }, { action: 'feedback', vote: 1 },
    { action: 'feedback', position: 0, vote: 2 }, { action: 'feedback', position: 0, vote: -2 },
    { action: 'feedback', position: 0, vote: 0.5 }, { action: 'feedback', position: 0, vote: '1' },
  ])('validates the rating contract: %j', async body => {
    const response = await request(body); expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Invalid request' });
  });
  it('gives a valid but very distant referenced guess ten points', async () => {
    await act({ action: 'reference', position: 0 });
    const state = await act({ action: 'submit', guess: farGuess, position: 0 });
    expect(state.game.rounds[0]).toMatchObject({ accuracy: 0, score: 10, referenceUsed: true });
  });
  it('saves one vote, supports retry and refresh, and does not change the game', async () => {
    const before = (await act({ action: 'load' })).game;
    await act({ action: 'feedback', position: 0, vote: 1 });
    await act({ action: 'feedback', position: 0, vote: 1 });
    const after = (await act({ action: 'load' })).game;
    expect(after.rounds[0].feedback).toBe(1);
    expect({ ...after.rounds[0], feedback: null }).toEqual(before.rounds[0]);
    expect(await db.questionFeedback.count({ where: { playerId: owner, questionId } })).toBe(1);
    expect(await db.event.count({ where: { playerId: owner, name: 'question_completed' } })).toBe(1);
  });
  it('does not let another identity rate an unanswered question or impersonate the owner', async () => {
    jar.set('bp_player', other); await act({ action: 'start' });
    expect((await request({ action: 'feedback', position: 0, vote: -1, playerId: owner, questionId })).status).toBe(400);
    expect(await db.questionFeedback.count({ where: { playerId: other } })).toBe(0);
    await act({ action: 'submit', position: 0, guess: farGuess });
    await act({ action: 'feedback', position: 0, vote: 1 });
    jar.set('bp_player', owner);
    await act({ action: 'feedback', position: 0, vote: -1 });
    expect((await act({ action: 'load' })).game.rounds[0].feedback).toBe(-1);
  });
  it('only shows aggregate feedback to authenticated admins', async () => {
    expect((await admin()).status).toBe(401);
    vi.stubEnv('SESSION_SECRET', randomUUID() + randomUUID()); jar.set('bp_admin', session());
    const response = await admin(); expect(response.status).toBe(200);
    const question = (await response.json()).questions.find((q: { id: string }) => q.id === questionId);
    expect(question.feedback).toEqual({ up: 1, down: 1 });
    expect(JSON.stringify(question)).not.toContain(owner);
    jar.delete('bp_admin');
  });
  it('supports removing a rating, including repeated removal', async () => {
    await act({ action: 'feedback', position: 0, vote: 0 });
    await act({ action: 'feedback', position: 0, vote: 0 });
    expect((await act({ action: 'load' })).game.rounds[0].feedback).toBeNull();
    expect(await db.questionFeedback.count({ where: { playerId: owner } })).toBe(0);
    expect(await db.questionFeedback.count({ where: { playerId: other } })).toBe(1);
    expect((await request({ action: 'feedback', position: 0, vote: 1 }, 'https://evil.example')).status).toBe(400);
  });
  it('uses the saved valid draft for a timed-out ten-point answer, and zero for no answer', async () => {
    await act({ action: 'next', position: 0 });
    await act({ action: 'draft', guess: farGuess, position: 1 });
    const game = await db.game.findUniqueOrThrow({ where: { playerId_challengeId: { playerId: owner, challengeId } } });
    await db.round.update({ where: { gameId_position: { gameId: game.id, position: 1 } }, data: { deadline: new Date(Date.now() - 1000) } });
    const state = await act({ action: 'submit', position: 1, guess: '1' });
    expect(state.game.rounds[1]).toMatchObject({ guess: farGuess, accuracy: 0, score: 10 });
    await act({ action: 'next', position: 1 });
    await db.round.update({ where: { gameId_position: { gameId: game.id, position: 2 } }, data: { deadline: new Date(Date.now() - 1000) } });
    expect((await act({ action: 'load' })).game.rounds[2]).toMatchObject({ guess: null, score: 0 });
  });
  it('lets completed players review ratings without changing stored totals or historical scores', async () => {
    for (const position of [3, 4]) {
      await act({ action: 'next', position: position - 1 });
      const slot = await db.slot.findUniqueOrThrow({ where: { challengeId_position: { challengeId, position } }, include: { question: true } });
      await act({ action: 'submit', position, guess: slot.question.target });
    }
    expect((await act({ action: 'load' })).game.total).toBe(220);
    await act({ action: 'feedback', position: 0, vote: 1 });
    // Simulate a score stored before the ten-point rule. Loading or rating must never rescore history.
    const game = await db.game.findUniqueOrThrow({ where: { playerId_challengeId: { playerId: owner, challengeId } } });
    await db.round.update({ where: { gameId_position: { gameId: game.id, position: 0 } }, data: { score: 0 } });
    await db.game.update({ where: { id: game.id }, data: { total: 210 } });
    const state = await act({ action: 'feedback', position: 0, vote: -1 });
    expect(state.game).toMatchObject({ completed: true, total: 210 });
    expect(state.game.rounds[0]).toMatchObject({ score: 0, feedback: -1 });
    expect(state.stats.best).toBe(210);
  });
});
