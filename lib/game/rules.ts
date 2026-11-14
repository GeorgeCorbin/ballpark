import Decimal from 'decimal.js';
Decimal.set({ precision: 100 });
export const RULES = { questions:5, seconds:25, penalty:15, bonus:10, cap:35 } as const;
export function numeric(value: unknown): string | null {
 if(typeof value !== 'string' || value.length>100 || !/^\d+(\.\d+)?$/.test(value)) return null;
 try {const n=new Decimal(value);return n.isFinite() && n.gt(0) && n.lte('1e80') ? n.toFixed():null;}catch{return null;}
}
export function score(guess: unknown,target:string,low?:string|null,high?:string|null,reference=false){
 const valid=numeric(guess); if(!valid) return {accuracy:0,score:0};
 const g=new Decimal(valid), l=new Decimal(low??target), h=new Decimal(high??target);
 const accuracy=g.gte(l)&&g.lte(h)?100:new Decimal(100).mul(g.lt(l)?g.div(l):h.div(g)).toDecimalPlaces(0,Decimal.ROUND_HALF_UP).toNumber();
 return {accuracy,score:Math.max(0,accuracy-(reference?RULES.penalty:0))};
}
export function referenceDeadline(deadline:number,now:number){return Math.min(deadline+RULES.bonus*1000,now+RULES.cap*1000);}
export function challengeDate(now=new Date(),hour=Number(process.env.RESET_HOUR_UTC??0)){return new Date(now.getTime()-hour*3600000).toISOString().slice(0,10);}
export function nextReset(now=new Date()){const d=new Date(challengeDate(now));d.setUTCDate(d.getUTCDate()+1);d.setUTCHours(Number(process.env.RESET_HOUR_UTC??0));return d.toISOString();}
export function streak(dates:string[],today=challengeDate()) { const set=new Set(dates); let d=new Date(today);if(!set.has(today)) d.setUTCDate(d.getUTCDate()-1);let current=0;while(set.has(d.toISOString().slice(0,10))){current++;d.setUTCDate(d.getUTCDate()-1);} let longest=0,run=0,previous='';for(const date of [...set].sort()){run=previous&&Date.parse(date)-Date.parse(previous)===86400000?run+1:1;longest=Math.max(longest,run);previous=date;}return {current,longest}; }
export function emoji(n:number){return n===100?'🎯':n>=75?'🟩':n>=40?'🟨':n>=15?'🟧':'🟥';}
