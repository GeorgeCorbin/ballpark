import { recordVisit, type AnalyticsContext } from '../analytics/collection';
import { db } from '../db';
import { RULES,challengeDate,nextReset,score,numeric,referenceDeadline,streak } from './rules';
import { resetTimeZone, resetLabel } from './calendar';
import { autoScheduleEnabled, ensureChallenge } from './schedule';
import type { Prisma } from '@prisma/client';
export async function gameAction(playerId:string,action:string,guess?:string,position?:number,clock=()=>new Date(),analytics:AnalyticsContext={},vote?:number){
 return db.$transaction(async tx=>{
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${playerId}))`;
 const now=clock();const date=challengeDate(now);
 await tx.player.upsert({where:{id:playerId},create:{id:playerId},update:{}});
 if(process.env.ANALYTICS_ENABLED==='1')await recordVisit(tx,playerId,date,now,analytics);
 const load=()=>tx.challenge.findUnique({where:{date},include:{slots:{orderBy:{position:'asc'},include:{question:true}}}});
 let challenge=await load();
 // An unscheduled day is filled from the approved pool, so the game never goes dark.
 if(!challenge&&autoScheduleEnabled()&&await ensureChallenge(tx,date))challenge=await load();
 const history=await tx.game.findMany({where:{playerId,completedAt:{not:null}},include:{challenge:true,rounds:true},orderBy:{completedAt:'desc'}});
 const stats={games:history.length,best:Math.max(0,...history.map(g=>g.total)),average:history.length?Math.round(history.reduce((s,g)=>s+g.total,0)/history.length):0,references:history.reduce((s,g)=>s+g.rounds.filter(r=>r.referenceUsed).length,0),accuracy:history.length?Math.round(history.flatMap(g=>g.rounds).reduce((s,r)=>s+(r.accuracy??0),0)/(history.length*5)):0,...streak(history.map(g=>g.challenge.date),date),history:history.map(g=>({date:g.challenge.date,number:g.challenge.number,total:g.total}))};
 const base={date,nextReset:nextReset(now),resetTimeZone:resetTimeZone(),resetLabel:resetLabel(),serverNow:now.toISOString(),stats};
 if(!challenge||challenge.slots.length!==RULES.questions||challenge.slots.some(s=>s.question.status!=='approved'||!s.question.eligible||!s.question.verifiedAt))return {...base,available:false as const};
 let game=await tx.game.findUnique({where:{playerId_challengeId:{playerId,challengeId:challenge.id}},include:{rounds:{orderBy:{position:'asc'}}}});
 const event=async(name:string,data:Prisma.InputJsonValue={})=>tx.event.create({data:{name,playerId,challengeId:challenge.id,data}});
 if(action==='start'&&!game){game=await tx.game.create({data:{playerId,challengeId:challenge.id,rounds:{create:{position:0,deadline:new Date(+now+RULES.seconds*1000)}}},include:{rounds:{orderBy:{position:'asc'}}}});await event('game_started');await event('question_started',{position:0});}
 if(action==='feedback'){
 const round=game?.rounds.find(r=>r.position===position);
 if(!round?.submittedAt||vote===undefined||![-1,0,1].includes(vote))throw new Error('Feedback requires a revealed question and a valid vote');
 const questionId=challenge.slots[round.position].questionId;
 if(vote===0)await tx.questionFeedback.deleteMany({where:{playerId,questionId}});
 else await tx.questionFeedback.upsert({where:{playerId_questionId:{playerId,questionId}},create:{playerId,questionId,vote},update:{vote}});
 }
 if(action==='share'&&game?.completedAt)await event('result_shared');
 if(game&&!game.completedAt){let round=game.rounds.at(-1)!;const q=challenge.slots[round.position].question;
 // A stale request can never mutate the next round.
 const matching=position===round.position;
 if(round.submittedAt===null){
 if(action==='draft'&&matching&&+now<+round.deadline){round=await tx.round.update({where:{id:round.id},data:{guess:numeric(guess)}});}
 if(action==='reference'&&matching&&!round.referenceUsed&&+now<+round.deadline){round=await tx.round.update({where:{id:round.id},data:{referenceUsed:true,deadline:new Date(referenceDeadline(+round.deadline,+now))}});await event('reference_used',{position:round.position});}
 const expired=+now>=+round.deadline;
 if(expired||(action==='submit'&&matching)){
 const accepted=expired?round.guess:numeric(guess);const result=score(accepted,q.target,q.low,q.high,round.referenceUsed);
 round=await tx.round.update({where:{id:round.id},data:{...result,guess:accepted,submittedAt:now}});await event(expired?'question_timed_out':'guess_submitted',{position:round.position,remaining:Math.max(0,+round.deadline-+now)});await event('question_completed',{position:round.position,score:result.score,category:q.category,reference:round.referenceUsed});
 if(round.position===RULES.questions-1){const rounds=await tx.round.findMany({where:{gameId:game.id}});await tx.game.update({where:{id:game.id},data:{completedAt:now,total:rounds.reduce((s,r)=>s+(r.score??0),0)}});await event('game_completed');}
 }
 }else if(action==='next'&&matching&&round.position<RULES.questions-1){await tx.round.create({data:{gameId:game.id,position:round.position+1,deadline:new Date(+now+RULES.seconds*1000)}});await event('question_started',{position:round.position+1});}
 game=await tx.game.findUniqueOrThrow({where:{id:game.id},include:{rounds:{orderBy:{position:'asc'}}}});
 }
 const feedback=game?await tx.questionFeedback.findMany({where:{playerId,questionId:{in:game.rounds.filter(r=>r.submittedAt).map(r=>challenge.slots[r.position].questionId)}}}):[];
 const rounds=game?.rounds.map(r=>{const q=challenge.slots[r.position].question;return {feedback:feedback.find(f=>f.questionId===q.id)?.vote??null,position:r.position,deadline:r.deadline,referenceUsed:r.referenceUsed,reference:r.referenceUsed?q.reference:null,guess:r.guess,score:r.score,accuracy:r.accuracy,submittedAt:r.submittedAt,question:{text:q.text,category:q.category,unit:q.unit},answer:r.submittedAt?{target:q.target,low:q.low,high:q.high,displayRange:q.answerDisplay==='range',source:q.answerSource||'Listed sources',explanation:q.explanation,fact:q.fact,sources:q.sources}:null};});
 return {...base,available:true as const,challenge:{id:challenge.id,number:challenge.number,date},game:game?{completed:!!game.completedAt,total:game.total,rounds}:null};
 },{timeout:15000});
}
export type GameState=Awaited<ReturnType<typeof gameAction>>;
