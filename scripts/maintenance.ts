import {PrismaClient} from '@prisma/client';
const db=new PrismaClient();
async function main(){const now=new Date();console.log('Expired rate windows:',(await db.rateLimit.deleteMany({where:{until:{lt:now}}})).count);const cutoff=new Date(Date.now()-90*86400000);console.log('Old events:',(await db.event.deleteMany({where:{createdAt:{lt:cutoff}}})).count);}
main().finally(()=>db.$disconnect());
