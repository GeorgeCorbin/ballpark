import {test,expect,afterAll,afterEach,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {db} from '@/lib/db';
import {acquisitionSource,SOURCES} from '@/lib/analytics/source';
import {excludeRequest,recordVisit} from '@/lib/analytics/collection';
const ids:string[]=[];
afterEach(()=>vi.unstubAllEnvs());
afterAll(async()=>{await db.analyticsVisit.deleteMany({where:{playerId:{in:ids}}});await db.player.deleteMany({where:{id:{in:ids}}});});
test('attribution never preserves free text, email addresses, paths or click IDs',()=>{
 expect(acquisitionSource('https://ballparkit.xyz/?ref=scorecard&email=private@example.com','')).toBe('scorecard');
 for(const source of SOURCES)expect(acquisitionSource('https://ballparkit.xyz/?utm_source='+source,'')).toBe(source);
 expect(acquisitionSource('https://ballparkit.xyz/?utm_source=private@example.com','')).toBe('other');
 expect(acquisitionSource('https://ballparkit.xyz/','')).toBe('direct');
 expect(acquisitionSource('https://ballparkit.xyz/','https://ballparkit.xyz/stats')).toBe('direct');
 for(const domain of ['google.com','bing.com','duckduckgo.com','reddit.com','facebook.com','instagram.com','tiktok.com','youtube.com','twitter.com'])expect(acquisitionSource('https://ballparkit.xyz/','https://www.'+domain+'/private?email=x')).not.toBe('other');
 expect(acquisitionSource('https://ballparkit.xyz/','https://google.com.attacker.example')).toBe('other');
 expect(acquisitionSource('https://ballparkit.xyz/','invalid')).toBe('other');
});
test('admin, automated clients and privacy signals are excluded without trusting a forged test key',()=>{
 vi.stubEnv('ANALYTICS_TEST_SECRET','test-secret');
 expect(excludeRequest(new Headers(),false,false)).toBe(false);
 expect(excludeRequest(new Headers({'x-ballpark-test':'test-secret'}),false,false)).toBe(true);
 expect(excludeRequest(new Headers({'x-ballpark-test':'wrong-value'}),false,false)).toBe(false);
 expect(excludeRequest(new Headers({'x-ballpark-test':'x'}),false,false)).toBe(false);
 expect(excludeRequest(new Headers({'x-ballpark-test':'é'.repeat(11)}),false,false)).toBe(false);
 for(const [key,value] of [['dnt','1'],['sec-gpc','1'],['user-agent','HeadlessChrome']])expect(excludeRequest(new Headers({[key]:value}),false,false)).toBe(true);
 expect(excludeRequest(new Headers(),true,false)).toBe(true);
 expect(excludeRequest(new Headers(),false,true)).toBe(true);
 vi.stubEnv('ANALYTICS_TEST_SECRET','');expect(excludeRequest(new Headers({'x-ballpark-test':'test-secret'}),false,false)).toBe(false);
});
test('first daily attribution is immutable, share referrals deduplicate, and exclusions persist',async()=>{
 const id=randomUUID();ids.push(id);await db.player.create({data:{id}});
 const visit=(date:string,context:Parameters<typeof recordVisit>[4])=>db.$transaction(tx=>recordVisit(tx,id,date,new Date(),context));
 await visit('2026-11-01',{});
 await visit('2026-11-01',{source:'google'});
 await visit('2026-11-01',{source:'reddit'});
 await visit('2026-11-01',{source:'scorecard'});
 await visit('2026-11-01',{source:'scorecard'});
 const one=await db.analyticsVisit.findMany({where:{playerId:id}});
 expect(one).toHaveLength(1);expect(one[0]).toMatchObject({source:'google',returning:false,shareReferral:true});
 await visit('2026-11-02',{source:'direct'});
 expect(await db.analyticsVisit.findUnique({where:{playerId_date:{playerId:id,date:'2026-11-02'}}})).toMatchObject({returning:true});
 await visit('2026-11-03',{source:'direct',excluded:true});
 await visit('2026-11-04',{source:'direct',excluded:false});
 expect(await db.analyticsVisit.count({where:{playerId:id}})).toBe(2);
});

test('enabled service excludes requests before gameplay events are projected',async()=>{
 vi.stubEnv('ANALYTICS_ENABLED','1');
 vi.stubEnv('AUTO_SCHEDULE','off');
 const {gameAction}=await import('@/lib/game/service');
 const id=randomUUID();ids.push(id);
 await gameAction(id,'load',undefined,undefined,()=>new Date('2099-12-31T12:00:00Z'),{excluded:true,source:'direct'});
 expect(await db.player.findUnique({where:{id}})).toMatchObject({analyticsExcluded:true});
 expect(await db.analyticsVisit.count({where:{playerId:id}})).toBe(0);
});
