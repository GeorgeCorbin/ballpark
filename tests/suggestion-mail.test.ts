import {afterAll,afterEach,beforeAll,describe,it,expect,vi} from 'vitest';
import nodemailer from 'nodemailer';
import {SMTPServer} from 'smtp-server';
import type {AddressInfo} from 'node:net';
import {sendSuggestion} from '../lib/suggestion-mail';
import {CONTACT_EMAIL} from '../lib/contact';

const messages:{to:string[];raw:string}[]=[];
const server=new SMTPServer({disabledCommands:['STARTTLS','AUTH'],hideSTARTTLS:true,onData(stream,session,done){let raw='';stream.on('data',chunk=>{raw+=chunk;});stream.on('end',()=>{messages.push({to:session.envelope.rcptTo.map(r=>r.address),raw});done();});}});
let port:number;
beforeAll(async()=>{await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));port=(server.server.address() as AddressInfo).port;});
afterAll(()=>new Promise<void>(resolve=>server.close(resolve)));
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();messages.length=0;});
const suggestion={question:'How many stitches are on a baseball?',estimate:'108 pairs',sourceUrl:'https://example.com/source'};
function setup(url=`smtp://127.0.0.1:${port}`){vi.stubEnv('SMTP_URL',url);vi.stubEnv('SMTP_FROM','suggestions@example.test');}
function mockTransport(accepted=[CONTACT_EMAIL]){
 const transport={sendMail:vi.fn().mockResolvedValue({accepted}),close:vi.fn()};
 const create=vi.spyOn(nodemailer,'createTransport').mockReturnValue(transport as unknown as ReturnType<typeof nodemailer.createTransport>);
 return {transport,create};
}
describe('SMTP suggestion delivery',()=>{
 it('delivers a real plaintext message to the fixed recipient through a loopback SMTP server',async()=>{
  setup();await sendSuggestion(suggestion);
  expect(messages).toHaveLength(1);expect(messages[0].to).toEqual([CONTACT_EMAIL]);
  expect(messages[0].raw).toContain('Subject: [Ballpark It] Question suggestion');
  expect(messages[0].raw).toContain(suggestion.question);expect(messages[0].raw).toContain(suggestion.estimate);expect(messages[0].raw).toContain(suggestion.sourceUrl);
  expect(messages[0].raw).toContain('Content-Type: text/plain');
 });
 it('keeps header-looking user text in the body and never adds another recipient',async()=>{
  setup();await sendSuggestion({question:'How many items?\r\nBcc: outsider@example.test',estimate:'',sourceUrl:''});
  expect(messages[0].to).toEqual([CONTACT_EMAIL]);
  const [headers,...body]=messages[0].raw.split('\r\n\r\n');
  expect(headers).not.toContain('Bcc:');expect(body.join('\r\n\r\n')).toContain('Bcc: outsider@example.test');
  expect(messages[0].raw).toContain('Not provided');
 });
 it.each(['smtp','smtps'])('requires encrypted remote delivery for %s and safely decodes credentials',async scheme=>{
  setup(`${scheme}://user%40example.test:p%40ss%23word@smtp.example.test`);const {create,transport}=mockTransport();await sendSuggestion(suggestion);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({host:'smtp.example.test',port:scheme==='smtps'?465:587,secure:scheme==='smtps',requireTLS:scheme==='smtp',auth:{user:'user@example.test',pass:'p@ss#word'},disableFileAccess:true,disableUrlAccess:true}));
  expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({to:CONTACT_EMAIL,from:{name:'Ballpark It',address:'suggestions@example.test'}}));expect(transport.close).toHaveBeenCalledOnce();
 });
 it.each(['https://smtp.example.test','smtp:hello','smtp://user@smtp.example.test','smtp://smtp.example.test/path','smtp://smtp.example.test?tls=false','smtp://smtp.example.test#fragment'])('rejects invalid SMTP configuration: %s',async url=>{setup(url);const {create}=mockTransport();await expect(sendSuggestion(suggestion)).rejects.toThrow();expect(create).not.toHaveBeenCalled();});
 it('fails closed when mail configuration is missing or the sender is invalid',async()=>{
  vi.stubEnv('SMTP_URL',undefined);vi.stubEnv('SMTP_FROM',undefined);await expect(sendSuggestion(suggestion)).rejects.toThrow();
  setup();vi.stubEnv('SMTP_FROM','info@example.test\r\nBcc: outsider@example.test');await expect(sendSuggestion(suggestion)).rejects.toThrow();
 });
 it('refuses an unaccepted recipient and closes a failed connection',async()=>{
  setup();const {transport}=mockTransport([]);await expect(sendSuggestion(suggestion)).rejects.toThrow('Recipient was not accepted');expect(transport.close).toHaveBeenCalledOnce();
  transport.sendMail.mockRejectedValueOnce(new Error('SMTP failure'));await expect(sendSuggestion(suggestion)).rejects.toThrow('SMTP failure');expect(transport.close).toHaveBeenCalledTimes(2);
 });
});
