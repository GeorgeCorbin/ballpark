import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import Decimal from 'decimal.js';
process.loadEnvFile('.env');
import {db} from '../lib/db';
import {gameAction} from '../lib/game/service';
import {challengeDate} from '../lib/game/calendar';
import {isAdmin,passwordValid} from '../lib/security';
const id=randomUUID();
// Today's questions come from the automatically scheduled pool, so read the answers instead of hardcoding them.
let questions:{target:string;explanation:string;answerDisplay:string;answerSource:string}[]=[];
async function get(){const s=await gameAction(id,'load');if(!s.available||!s.game)throw Error('Seed today’s challenge first');return s;}
beforeAll(async()=>{await gameAction(id,'load');const c=await db.challenge.findUniqueOrThrow({where:{date:challengeDate()},include:{slots:{orderBy:{position:'asc'},include:{question:true}}}});questions=c.slots.map(s=>s.question);});
afterAll(async()=>{const gs=await db.game.findMany({where:{playerId:id}});await db.round.deleteMany({where:{gameId:{in:gs.map(g=>g.id)}}});await db.game.deleteMany({where:{playerId:id}});await db.event.deleteMany({where:{playerId:id}});await db.player.deleteMany({where:{id}});vi.unstubAllEnvs();await db.$disconnect();});
describe.sequential('transactional gameplay against PostgreSQL',()=>{
 it('returns controlled unavailable state for a missing schedule when auto-scheduling is off',async()=>{vi.stubEnv('AUTO_SCHEDULE','off');const s=await gameAction(id,'load',undefined,undefined,()=>new Date('2099-12-31T12:00:00Z'));vi.unstubAllEnvs();expect(s.available).toBe(false);expect('challenge' in s).toBe(false);expect(await db.challenge.count({where:{date:'2099-12-31'}})).toBe(0);});
 it('starts exactly one official game under concurrent requests',async()=>{await Promise.all([gameAction(id,'start'),gameAction(id,'start')]);expect(await db.game.count({where:{playerId:id}})).toBe(1);const s=await get();expect(s.game!.rounds).toHaveLength(1);expect(s.game!.rounds![0].answer).toBeNull();});
 it('restores deadline across reloads and keeps answers private',async()=>{const a=await get(),b=await get();expect(a.game!.rounds![0].deadline).toEqual(b.game!.rounds![0].deadline);expect(JSON.stringify(b)).not.toContain(questions[0].explanation);});
 it('claims reference only once under concurrent requests',async()=>{const before=await get();const deadline=+before.game!.rounds![0].deadline;await Promise.all([gameAction(id,'reference',undefined,0),gameAction(id,'reference',undefined,0)]);const s=await get();expect(+s.game!.rounds![0].deadline).toBe(deadline+10000);expect(s.game!.rounds![0].referenceUsed).toBe(true);});
 it('submits and reveals, with no duplicate awards',async()=>{
  const exact=questions[0].target,wild=new Decimal(exact).mul(1e6).toFixed();
  await Promise.all([gameAction(id,'submit',exact,0),gameAction(id,'submit',wild,0)]);
  const s=await get();
  // Either concurrent request may acquire the database lock first. The winner is final.
  const first=s.game!.rounds![0];
  expect([exact,wild]).toContain(first.guess);
  expect(first.score).toBe(first.guess===exact?85:10);
  await gameAction(id,'submit',exact,0);
  expect((await get()).game!.rounds![0]).toEqual(first);
  expect(first.answer?.target).toBe(exact);
  expect(first.answer?.displayRange).toBe(questions[0].answerDisplay==='range');
  expect(first.answer?.source).toBe(questions[0].answerSource||'Listed sources');
  expect(await db.event.count({where:{playerId:id,name:'question_completed'}})).toBe(1);
 });
 it('does not auto-advance; stale requests cannot alter next question',async()=>{expect((await get()).game!.rounds).toHaveLength(1);const next=await gameAction(id,'next',undefined,0);if(!next.available||!next.game)throw Error('Missing game');expect(+next.game.rounds![1].deadline-Date.parse(next.serverNow)).toBe(35000);await gameAction(id,'submit','50',0);expect((await get()).game!.rounds![1].submittedAt).toBeNull();});
 it('expires using the saved draft after backgrounding or refresh',async()=>{await gameAction(id,'draft',questions[1].target,1);const g=await db.game.findFirstOrThrow({where:{playerId:id}});await db.round.update({where:{gameId_position:{gameId:g.id,position:1}},data:{deadline:new Date(Date.now()-1000)}});await gameAction(id,'submit','1',1);expect((await get()).game!.rounds![1].score).toBe(100);});
 it('denies late reference and awards zero for an empty expiration',async()=>{await gameAction(id,'next',undefined,1);const g=await db.game.findFirstOrThrow({where:{playerId:id}});await db.round.update({where:{gameId_position:{gameId:g.id,position:2}},data:{deadline:new Date(Date.now()-1000)}});await gameAction(id,'reference',undefined,2);const s=await get();expect(s.game!.rounds![2].referenceUsed).toBe(false);expect(s.game!.rounds![2].score).toBe(0);});
 it('finishes all five questions once and records statistics',async()=>{await gameAction(id,'next',undefined,2);await gameAction(id,'submit',questions[3].target,3);await gameAction(id,'next',undefined,3);await gameAction(id,'submit',questions[4].target,4);await gameAction(id,'start');const s=await get();expect(s.game!.completed).toBe(true);expect(s.game!.total).toBe(300+(s.game!.rounds![0].score??0));expect(s.stats.games).toBe(1);expect(s.stats.current).toBe(1);expect(s.game!.rounds).toHaveLength(5);});
});
describe('admin security defaults',()=>{it('rejects passwords when unconfigured',()=>expect(passwordValid('admin')).toBe(false));it('denies access without signed cookie',async()=>expect(await isAdmin()).toBe(false));});
