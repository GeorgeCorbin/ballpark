import {describe,it,expect,vi,afterAll} from 'vitest';
import {scryptSync,randomBytes,randomUUID} from 'node:crypto';
process.loadEnvFile('.env');
const jar=vi.hoisted(()=>new Map<string,string>());
vi.mock('next/headers',()=>({cookies:async()=>({get:(k:string)=>jar.has(k)?{value:jar.get(k)}:undefined,set:(k:string,v:string)=>jar.set(k,v),delete:(k:string)=>jar.delete(k)})}));
import {GET,POST} from '../app/api/admin/route';
import {db} from '../lib/db';
const prefix='admin-test-'+randomUUID();const ids:string[]=[];const date='2039-01-01';
const pass=randomBytes(24).toString('hex'),salt=randomBytes(16).toString('hex');
const oldHash=process.env.ADMIN_PASSWORD_HASH,oldSecret=process.env.SESSION_SECRET;
function post(body:unknown){return POST(new Request('http://localhost:3000/api/admin',{method:'POST',headers:{'Content-Type':'application/json','Origin':'http://localhost:3000'},body:JSON.stringify(body)}));}
afterAll(async()=>{const c=await db.challenge.findMany({where:{date:{in:[date,'2039-01-02']}}});await db.slot.deleteMany({where:{challengeId:{in:c.map(c=>c.id)}}});await db.challenge.deleteMany({where:{id:{in:c.map(c=>c.id)}}});await db.question.deleteMany({where:{id:{in:ids}}});await db.rateLimit.deleteMany({where:{key:{startsWith:'login:'}}});process.env.ADMIN_PASSWORD_HASH=oldHash;process.env.SESSION_SECRET=oldSecret;await db.$disconnect();});
describe.sequential('authenticated content API',()=>{
 it('denies private content and mutations when signed out',async()=>{expect((await GET()).status).toBe(401);expect((await post({action:'save'})).status).toBe(401);});
 it('rejects bad credentials then accepts a configured scrypt password',async()=>{process.env.ADMIN_PASSWORD_HASH=salt+':'+scryptSync(pass,salt,64).toString('hex');process.env.SESSION_SECRET=randomBytes(32).toString('hex');expect((await post({action:'login',password:'wrong'})).status).toBe(401);expect((await post({action:'login',password:pass})).status).toBe(200);expect(jar.has('bp_admin')).toBe(true);expect((await GET()).status).toBe(200);});
 it('rejects cross-origin mutations',async()=>{const r=await POST(new Request('http://localhost:3000/api/admin',{method:'POST',headers:{Origin:'https://evil.example'},body:JSON.stringify({action:'logout'})}));expect(r.status).toBe(400);});
 it('requires source verification for approval',async()=>{expect((await post({action:'save',question:{text:'Unverified question?',status:'approved'}})).status).toBe(400);});
 it('creates five approved source-backed questions',async()=>{for(let i=0;i<5;i++){const text=prefix+' question '+i;expect((await post({action:'save',question:{text,category:'Science',difficulty:'easy',unit:'units',target:'100',reference:'A source-backed reference.',explanation:'Test-only editorial fixture, not real game content.',fact:'',sources:[{url:'https://science.nasa.gov/earth/facts/',description:'Test fixture source URL, not a publication assertion.'}],verifiedAt:'2026-01-01',status:'approved',eligible:true}})).status).toBe(200);ids.push((await db.question.findFirstOrThrow({where:{text}})).id);}});
 it('rejects duplicate slots and schedules unique five',async()=>{expect((await post({action:'schedule',date,questionIds:Array(5).fill(ids[0])})).status).toBe(400);expect((await post({action:'schedule',date,questionIds:ids})).status).toBe(200);});
 it('rejects duplicate dates, nearby repetition, and edits to locked questions',async()=>{expect((await post({action:'schedule',date,questionIds:ids})).status).toBe(400);expect((await post({action:'schedule',date:'2039-01-02',questionIds:ids})).status).toBe(400);const q=await db.question.findUniqueOrThrow({where:{id:ids[0]}});expect((await post({action:'save',question:{...q,verifiedAt:'2026-01-01',low:'',high:''}})).status).toBe(400);});
 it('allows draft edits but refuses to schedule unreviewed content',async()=>{
  const text=prefix+' editable draft';
  const draft={text,category:'Science',difficulty:'easy',unit:'units',target:'100',reference:'Needs source review.',explanation:'Unpublished editorial test fixture.',fact:'',sources:[],status:'draft',eligible:false};
  expect((await post({action:'save',question:draft})).status).toBe(200);
  const q=await db.question.findFirstOrThrow({where:{text}});ids.push(q.id);
  expect((await post({action:'save',question:{...draft,id:q.id,target:'200'}})).status).toBe(200);
  expect((await db.question.findUniqueOrThrow({where:{id:q.id}})).target).toBe('200');
  const r=await post({action:'schedule',date:'2039-01-03',questionIds:[...ids.slice(0,4),q.id]});
  expect(r.status).toBe(400);expect((await r.json()).error).toContain('verified and approved');
 });
 it('rejects past dates, out-of-order scheduling, and unknown operations',async()=>{
  const questionIds=ids.slice(0,5);
  const past=await post({action:'schedule',date:'2000-01-01',questionIds});expect((await past.json()).error).toContain('past');
  const order=await post({action:'schedule',date:'2038-01-01',questionIds});expect((await order.json()).error).toContain('chronological');
  const unknown=await post({action:'destroy'});expect(unknown.status).toBe(400);expect((await unknown.json()).error).toBe('Unknown action');
 });
 it('rejects non-string and oversized login passwords',async()=>{
  expect((await post({action:'login',password:123})).status).toBe(401);
  expect((await post({action:'login',password:'a'.repeat(301)})).status).toBe(401);
 });
 it('lists stored suggestions only inside the authenticated admin response',async()=>{
  const suggestion=await db.questionSuggestion.create({data:{question:prefix+' suggested question',contentHash:prefix,estimate:'42',sourceUrl:'https://example.com/source'}});
  try{const response=await GET();const data=await response.json();expect(data.suggestions.find((s:{id:string})=>s.id===suggestion.id)).toMatchObject({question:suggestion.question,estimate:'42'});}
  finally{await db.questionSuggestion.delete({where:{id:suggestion.id}});}
 });
 it('invalidates access after logout',async()=>{expect((await post({action:'logout'})).status).toBe(200);expect((await GET()).status).toBe(401);});
});
