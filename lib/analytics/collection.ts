import type { Prisma } from '@prisma/client';
import { timingSafeEqual } from 'node:crypto';
import type { Source } from './source';
export type AnalyticsContext = { source?: Source; excluded?: boolean };
export function excludeRequest(headers: Headers, optOut: boolean, admin: boolean) {
  const key=process.env.ANALYTICS_TEST_SECRET, supplied=headers.get('x-ballpark-test');
  const test=!!key && !!supplied && Buffer.byteLength(key)===Buffer.byteLength(supplied) && timingSafeEqual(Buffer.from(key),Buffer.from(supplied));
  return admin || optOut || test || headers.get('dnt')==='1' || headers.get('sec-gpc')==='1' || /bot|crawler|spider|headless|playwright|synthetic/i.test(headers.get('user-agent')??'');
}
export async function recordVisit(tx: Prisma.TransactionClient, playerId: string, date: string, now: Date, context: AnalyticsContext) {
  if (context.excluded) await tx.player.update({where:{id:playerId},data:{analyticsExcluded:true}});
  if (!context.source || (await tx.player.findUniqueOrThrow({where:{id:playerId}})).analyticsExcluded) return;
  const where={playerId_date:{playerId,date}};
  const old=await tx.analyticsVisit.findUnique({where});
  if (!old) {
    const returning=!!await tx.analyticsVisit.findFirst({where:{playerId,date:{lt:date}}}) || !!await tx.game.findFirst({where:{playerId,challenge:{date:{lt:date}}}});
    await tx.analyticsVisit.create({data:{playerId,date,source:context.source,returning,shareReferral:context.source==='scorecard',createdAt:now}});
  } else if (context.source==='scorecard' && !old.shareReferral) {
    await tx.analyticsVisit.update({where,data:{shareReferral:true}});
  }
}
