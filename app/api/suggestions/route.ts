import {createHmac} from 'node:crypto';
import {sameOrigin,limit} from '@/lib/security';
import {suggestionSchema} from '@/lib/suggestions';
import {sendSuggestion} from '@/lib/suggestion-mail';

export const runtime='nodejs';
const respond=(body:object,status:number,headers:Record<string,string>={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});

export async function POST(req:Request){
 try{if(!req.headers.get('origin'))throw new Error();sameOrigin(req);}
 catch{return respond({error:'Please send suggestions from this website.'},403);}
 if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return respond({error:'Send a JSON request.'},415);
 if(Number(req.headers.get('content-length'))>8192)return respond({error:'Suggestion is too long.'},413);
 let body:unknown;
 try{
  const reader=req.body?.getReader();if(!reader)return respond({error:'Please enter a question.'},400);
  const decoder=new TextDecoder();let bytes=0,text='';
  for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>8192){await reader.cancel();return respond({error:'Suggestion is too long.'},413);}text+=decoder.decode(value,{stream:true});}
  body=JSON.parse(text+decoder.decode());
 }catch{return respond({error:'Invalid request.'},400);}
 const parsed=suggestionSchema.safeParse(body);
 if(!parsed.success)return respond({error:'Enter a question of 10–300 characters and a valid http(s) source link, if provided.'},400);
 const secret=process.env.SESSION_SECRET;
 if(!secret||secret.length<32)return respond({error:'Suggestions are temporarily unavailable. Please try again later.'},503);
 const ipHash=createHmac('sha256',secret).update(req.headers.get('x-real-ip')??'local').digest('hex');
 let retryAfter=3600;
 try{
  await limit('suggestions:ip:'+ipHash,3,3600000);
  retryAfter=86400;
  await limit('suggestions:global',100,86400000);
 }catch(error){
  if(error instanceof Error&&error.message.startsWith('Too many requests.'))return respond({error:'Suggestion limit reached. Please try again later.'},429,{'Retry-After':String(retryAfter)});
  return respond({error:'Suggestions are temporarily unavailable. Please try again later.'},503);
 }
 try{await sendSuggestion(parsed.data);return respond({ok:true},200);}
 catch{console.error('Question suggestion email could not be sent.');return respond({error:'Couldn’t send your suggestion. Please try again later.'},503);}
}
