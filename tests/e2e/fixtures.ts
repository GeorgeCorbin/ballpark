import {test as base,expect} from '@playwright/test';
import {PrismaClient} from '@prisma/client';
process.loadEnvFile('.env');
export const test=base.extend<{cleanup:void}>({cleanup:[async({context},use)=>{await use();const id=(await context.cookies()).find(c=>c.name==='bp_player')?.value;if(!id)return;const db=new PrismaClient();try{const games=await db.game.findMany({where:{playerId:id}});await db.round.deleteMany({where:{gameId:{in:games.map(g=>g.id)}}});await db.game.deleteMany({where:{playerId:id}});await db.event.deleteMany({where:{playerId:id}});await db.player.deleteMany({where:{id}});await db.rateLimit.deleteMany({where:{key:'game:'+id}});}finally{await db.$disconnect();}},{auto:true}]});
export {expect};
