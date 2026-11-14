import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
process.loadEnvFile('.env');
import {db} from '../lib/db';
import {gameAction} from '../lib/game/service';
import {isAdmin,passwordValid} from '../lib/security';
const id=randomUUID();
async function get(){const s=await gameAction(id,'load');if(!s.available||!s.game)throw Error('Seed today’s challenge first');return s;}
afterAll(async()=>{const gs=await db.game.findMany({where:{playerId:id}});await db.round.deleteMany({where:{gameId:{in:gs.map(g=>g.id)}}});await db.game.deleteMany({where:{playerId:id}});await db.event.deleteMany({where:{playerId:id}});await db.player.deleteMany({where:{id}});await db.$disconnect();});
describe.sequential('transactional gameplay against PostgreSQL',()=>{
 it('returns controlled unavailable state for a missing schedule',async()=>{const s=await gameAction(id,'load',undefined,undefined,()=>new Date('2099-12-31T12:00:00Z'));expect(s.available).toBe(false);expect('challenge' in s).toBe(false);});
 it('starts exactly one official game under concurrent requests',async()=>{await Promise.all([gameAction(id,'start'),gameAction(id,'start')]);expect(await db.game.count({where:{playerId:id}})).toBe(1);const s=await get();expect(s.game!.rounds).toHaveLength(1);expect(s.game!.rounds![0].answer).toBeNull();});
 it('restores deadline across reloads and keeps answers private',async()=>{const a=await get(),b=await get();expect(a.game!.rounds![0].deadline).toEqual(b.game!.rounds![0].deadline);expect(JSON.stringify(b)).not.toContain('8.350022');});
 it('claims reference only once under concurrent requests',async()=>{const before=await get();const deadline=+before.game!.rounds![0].deadline;await Promise.all([gameAction(id,'reference',undefined,0),gameAction(id,'reference',undefined,0)]);const s=await get();expect(+s.game!.rounds![0].deadline).toBe(deadline+10000);expect(s.game!.rounds![0].referenceUsed).toBe(true);});
 it('submits and reveals, with no duplicate awards',async()=>{
  await Promise.all([gameAction(id,'submit','500',0),gameAction(id,'submit','1000000',0)]);
  const s=await get();
  // Either concurrent request may acquire the database lock first. The winner is final.
  const first=s.game!.rounds![0];
  expect(['500','1000000']).toContain(first.guess);
  expect(first.score).toBe(first.guess==='500'?85:0);
  await gameAction(id,'submit','500',0);
  expect((await get()).game!.rounds![0]).toEqual(first);
  expect(first.answer?.target).toBe('500');
  expect(await db.event.count({where:{playerId:id,name:'question_completed'}})).toBe(1);
 });
 it('does not auto-advance; stale requests cannot alter next question',async()=>{expect((await get()).game!.rounds).toHaveLength(1);await gameAction(id,'next',undefined,0);await gameAction(id,'submit','50',0);expect((await get()).game!.rounds![1].submittedAt).toBeNull();});
 it('expires using the saved draft after backgrounding or refresh',async()=>{await gameAction(id,'draft','384400',1);const g=await db.game.findFirstOrThrow({where:{playerId:id}});await db.round.update({where:{gameId_position:{gameId:g.id,position:1}},data:{deadline:new Date(Date.now()-1000)}});await gameAction(id,'submit','1',1);expect((await get()).game!.rounds![1].score).toBe(100);});
 it('denies late reference and awards zero for an empty expiration',async()=>{await gameAction(id,'next',undefined,1);const g=await db.game.findFirstOrThrow({where:{playerId:id}});await db.round.update({where:{gameId_position:{gameId:g.id,position:2}},data:{deadline:new Date(Date.now()-1000)}});await gameAction(id,'reference',undefined,2);const s=await get();expect(s.game!.rounds![2].referenceUsed).toBe(false);expect(s.game!.rounds![2].score).toBe(0);});
 it('finishes all five questions once and records statistics',async()=>{await gameAction(id,'next',undefined,2);await gameAction(id,'submit','12756',3);await gameAction(id,'next',undefined,3);await gameAction(id,'submit','4500000000',4);await gameAction(id,'start');const s=await get();expect(s.game!.completed).toBe(true);expect(s.game!.total).toBe(300+(s.game!.rounds![0].score??0));expect(s.stats.games).toBe(1);expect(s.stats.current).toBe(1);expect(s.game!.rounds).toHaveLength(5);});
});
describe('admin security defaults',()=>{it('rejects passwords when unconfigured',()=>expect(passwordValid('admin')).toBe(false));it('denies access without signed cookie',async()=>expect(await isAdmin()).toBe(false));});
