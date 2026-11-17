import nodemailer from 'nodemailer';
import {z} from 'zod';
import {CONTACT_EMAIL} from './contact';
import type {Suggestion} from './suggestions';

const configSchema=z.object({
 url:z.url({protocol:/^smtps?$/}),from:z.email(),
});

export async function sendSuggestion(suggestion:Suggestion){
 const config=configSchema.parse({url:process.env.SMTP_URL,from:process.env.SMTP_FROM});
 const url=new URL(config.url);const host=url.hostname.replace(/^\[|\]$/g,'');
 if(!host||url.search||url.hash||(url.pathname&&url.pathname!=='/')||Boolean(url.username)!==Boolean(url.password))throw new Error('Invalid SMTP configuration');
 const secure=url.protocol==='smtps:';
 const local=['localhost','127.0.0.1','::1'].includes(host);
 const transport=nodemailer.createTransport({
  host,port:url.port?Number(url.port):secure?465:587,secure,
  requireTLS:!local&&!secure,
  auth:url.username?{user:decodeURIComponent(url.username),pass:decodeURIComponent(url.password)}:undefined,
  connectionTimeout:5000,greetingTimeout:5000,socketTimeout:10000,
  disableFileAccess:true,disableUrlAccess:true,
 });
 try{
  const result=await transport.sendMail({
   from:{name:'Ballpark It',address:config.from},to:CONTACT_EMAIL,
   subject:'[Ballpark It] Question suggestion',
   text:['New question suggestion (unreviewed user submission)','',
    'Question:',suggestion.question,'','Estimated answer:',suggestion.estimate||'Not provided','',
    'Source link:',suggestion.sourceUrl||'Not provided','',
    'Review the suggestion and its sources before adding it to the question bank.'].join('\n'),
  });
  if(!result.accepted.includes(CONTACT_EMAIL))throw new Error('Recipient was not accepted');
 }finally{transport.close();}
}
