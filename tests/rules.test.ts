import {describe,it,expect} from 'vitest';
import {score,numeric,referenceDeadline,challengeDate,streak,emoji} from '../lib/game/rules';
import {questionSchema,scheduleSchema} from '../lib/validation';
describe('ratio scoring',()=>{
 it.each([['100',100,false,100],['200',100,false,50],['50',100,false,50],['125',100,false,80],['100',100,true,85],['1000',100,true,10],['300',100,false,33]])('scores %s vs %s',(g,t,h,s)=>expect(score(g,String(t),null,null,h).score).toBe(s));
 it.each([null,undefined,'','0','-1','NaN','Infinity','1e30','1.2.3'])('rejects invalid %s',g=>expect(score(g,'100').score).toBe(0));
 it('scores ranges relative to closest boundary',()=>{expect(score('120','100','80','120').score).toBe(100);expect(score('40','100','80','120').score).toBe(50);expect(score('240','100','80','120',true).score).toBe(35);});
 it('applies the ten-point floor after the reference penalty without inflating accuracy',()=>{
  for(const reference of [false,true]){expect(score('0.00000001','100',null,null,reference)).toEqual({accuracy:0,score:10});expect(score('1'+ '0'.repeat(80),'1',null,null,reference)).toEqual({accuracy:0,score:10});}
  expect(score('20','100',null,null,true)).toEqual({accuracy:20,score:10});
  expect(score('25','100',null,null,true)).toEqual({accuracy:25,score:10});
  expect(score('26','100',null,null,true)).toEqual({accuracy:26,score:11});
  expect(score('0','100',null,null,true)).toEqual({accuracy:0,score:0});
  expect(score('10000','100','80','120',true)).toEqual({accuracy:1,score:10});
 });
 it('retains very large integers',()=>{const n='12345678901234567890123456789012345678901234567890';expect(numeric(n)).toBe(n);expect(score(n,n).score).toBe(100);});
 it('has consistent emoji thresholds',()=>expect([100,99,75,74,40,39,15,14,0].map(emoji)).toEqual(['🎯','🟩','🟩','🟨','🟨','🟧','🟧','🟥','🟥']));
});
describe('clock and daily dates',()=>{
 it('adds ten seconds without resetting deadline',()=>expect(referenceDeadline(35000,0)).toBe(45000));
 it('caps at 45 remaining',()=>expect(referenceDeadline(60000,10000)).toBe(55000));
 it('adds ten seconds to a partially elapsed round rather than resetting it',()=>expect(referenceDeadline(35000,25000)).toBe(45000));
 it('uses the shared calendar rather than the machine time zone',()=>{expect(challengeDate(new Date('2026-11-13T00:00:00Z'),'UTC')).toBe('2026-11-13');expect(challengeDate(new Date('2026-11-13T03:59:59Z'),'America/Los_Angeles')).toBe('2026-11-12');});
 it('tracks completion streaks and breaks missed days',()=>{expect(streak(['2026-11-10','2026-11-11','2026-11-12'],'2026-11-13')).toEqual({current:3,longest:3});expect(streak(['2026-11-10','2026-11-11'],'2026-11-13')).toEqual({current:0,longest:2});});
});
describe('editorial validation',()=>{
 it('rejects repeated questions',()=>expect(scheduleSchema.safeParse({date:'2026-11-14',questionIds:['a','a','b','c','d']}).success).toBe(false));
 it('rejects invalid dates',()=>expect(scheduleSchema.safeParse({date:'2026-02-31',questionIds:['a','b','c','d','e']}).success).toBe(false));
 it('rejects unverified publication',()=>expect(questionSchema.safeParse({text:'A valid question?',category:'Science',unit:'items',target:'100',reference:'A good reference',explanation:'An explanation here.',fact:'',sources:[],status:'approved',eligible:true,difficulty:'medium'}).success).toBe(false));
});
