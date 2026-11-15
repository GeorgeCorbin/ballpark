import {test as base,expect} from '@playwright/test';
import {PrismaClient} from '@prisma/client';
import {challengeDate} from '../../lib/game/calendar';
process.loadEnvFile('.env');
export const test=base.extend<{cleanup:void}>({cleanup:[async({context},use)=>{await use();const id=(await context.cookies()).find(c=>c.name==='bp_player')?.value;if(!id)return;const db=new PrismaClient();try{const games=await db.game.findMany({where:{playerId:id}});await db.round.deleteMany({where:{gameId:{in:games.map(g=>g.id)}}});await db.game.deleteMany({where:{playerId:id}});await db.event.deleteMany({where:{playerId:id}});await db.player.deleteMany({where:{id}});await db.rateLimit.deleteMany({where:{key:'game:'+id}});}finally{await db.$disconnect();}},{auto:true}]});
/**
 * Today's questions are picked automatically from the approved pool, so tests
 * read the exact answers in play order instead of hardcoding them. Call after
 * the app has loaded today's game, which creates the challenge if needed.
 */
export async function todaysQuestions(){const db=new PrismaClient();try{const c=await db.challenge.findUniqueOrThrow({where:{date:challengeDate()},include:{slots:{orderBy:{position:'asc'},include:{question:true}}}});return c.slots.map(s=>({target:s.question.target,text:s.question.text}));}finally{await db.$disconnect();}}
export {expect};
