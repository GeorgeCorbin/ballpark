import {afterEach,describe,it,expect,vi} from 'vitest';
import {suggestionSchema} from '../lib/suggestions';
import {POST} from '../app/api/suggestions/route';
import {limit} from '../lib/security';
import {sendSuggestion} from '../lib/suggestion-mail';

vi.mock('../lib/security',async original=>({...await original<typeof import('../lib/security')>(),limit:vi.fn()}));
vi.mock('../lib/suggestion-mail',()=>({sendSuggestion:vi.fn()}));
const valid={question:'How many stitches are on a baseball?',estimate:'108 pairs',sourceUrl:'https://example.com/source'};
function request(body:unknown=valid,headers:Record<string,string>={}){
 return POST(new Request('http://localhost:3000/api/suggestions',{method:'POST',headers:{origin:'http://localhost:3000','content-type':'application/json','x-real-ip':'192.0.2.10',...headers},body:JSON.stringify(body)}));
}
afterEach(()=>{vi.resetAllMocks();vi.unstubAllEnvs();});
describe('suggestion validation',()=>{
 it('trims input and permits a question without an estimate or source',()=>{
  expect(suggestionSchema.parse({question:'  A question about our world?  '})).toEqual({question:'A question about our world?',estimate:'',sourceUrl:''});
  expect(suggestionSchema.parse({...valid,sourceUrl:'  https://example.com/source  '}).sourceUrl).toBe(valid.sourceUrl);
 });
 it.each([{question:'short'},{...valid,question:'x'.repeat(301)},{...valid,estimate:'x'.repeat(121)},{...valid,sourceUrl:'javascript:alert(1)'},{...valid,sourceUrl:'file:///etc/passwd'},{...valid,sourceUrl:'https://example.com/'+ 'a'.repeat(500)},{...valid,to:'attacker@example.com'}])('rejects invalid or unexpected fields: %j',body=>expect(suggestionSchema.safeParse(body).success).toBe(false));
});
describe('suggestion endpoint',()=>{
 it('sends validated text once and hashes the network address only for limits',async()=>{
  vi.stubEnv('APP_URL','http://localhost:3000');vi.stubEnv('SESSION_SECRET','isolated-suggestion-test-secret-32-characters');
  const response=await request({...valid,question:' '+valid.question+' '});
  expect(response.status).toBe(200);expect(await response.json()).toEqual({ok:true});expect(response.headers.get('cache-control')).toBe('no-store');
  expect(sendSuggestion).toHaveBeenCalledExactlyOnceWith(valid);
  expect(limit).toHaveBeenCalledWith(expect.stringMatching(/^suggestions:ip:[a-f0-9]{64}$/),3,3600000);
  expect(limit).toHaveBeenCalledWith('suggestions:global',100,86400000);
  expect(JSON.stringify(vi.mocked(limit).mock.calls)).not.toContain('192.0.2.10');
 });
 it('uses a shared local key when the trusted proxy header is absent',async()=>{
  vi.stubEnv('SESSION_SECRET','isolated-suggestion-test-secret-32-characters');
  expect((await POST(new Request('http://localhost:3000/api/suggestions',{method:'POST',headers:{origin:'http://localhost:3000','content-type':'application/json'},body:JSON.stringify(valid)}))).status).toBe(200);
 });
 it.each(['https://untrusted.example',''])('rejects an untrusted or missing origin before sending',async origin=>{
  expect((await request(valid,{origin})).status).toBe(403);expect(sendSuggestion).not.toHaveBeenCalled();expect(limit).not.toHaveBeenCalled();
 });
 it('rejects non-JSON, malformed JSON, an absent body and invalid fields',async()=>{
  expect((await request(valid,{'content-type':'text/plain'})).status).toBe(415);
  const req=(body?:string)=>new Request('http://localhost:3000/api/suggestions',{method:'POST',headers:{origin:'http://localhost:3000','content-type':'application/json'},body});
  expect((await POST(req('{'))).status).toBe(400);expect((await POST(req())).status).toBe(400);expect((await request({question:'bad'})).status).toBe(400);expect(sendSuggestion).not.toHaveBeenCalled();
 });
 it('limits both declared and streamed bodies before sending mail',async()=>{
  expect((await request(valid,{'content-length':'8193'})).status).toBe(413);
  expect((await POST(new Request('http://localhost:3000/api/suggestions',{method:'POST',headers:{origin:'http://localhost:3000','content-type':'application/json'},body:'x'.repeat(8193)}))).status).toBe(413);
  expect(sendSuggestion).not.toHaveBeenCalled();
 });
 it.each([undefined,'short'])('fails safely without a configured signing secret',async secret=>{
  vi.stubEnv('SESSION_SECRET',secret);expect((await request()).status).toBe(503);expect(sendSuggestion).not.toHaveBeenCalled();
 });
 it.each([1,2])('blocks the exhausted rate bucket %i before email delivery',async bucket=>{
  vi.stubEnv('SESSION_SECRET','isolated-suggestion-test-secret-32-characters');
  if(bucket===2)vi.mocked(limit).mockResolvedValueOnce(undefined);
  vi.mocked(limit).mockRejectedValueOnce(new Error('Too many requests. Please wait a minute.'));
  const response=await request();expect(response.status).toBe(429);expect(response.headers.get('retry-after')).toBe(bucket===1?'3600':'86400');expect(sendSuggestion).not.toHaveBeenCalled();
 });
 it('fails closed during a rate-limit database outage',async()=>{
  vi.stubEnv('SESSION_SECRET','isolated-suggestion-test-secret-32-characters');vi.mocked(limit).mockRejectedValue(new Error('private database URL'));
  const response=await request();expect(response.status).toBe(503);expect(JSON.stringify(await response.json())).not.toContain('private');expect(sendSuggestion).not.toHaveBeenCalled();
 });
 it('never acknowledges success when the email server fails or leaks its error',async()=>{
  vi.stubEnv('SESSION_SECRET','isolated-suggestion-test-secret-32-characters');vi.mocked(sendSuggestion).mockRejectedValue(new Error('private SMTP password'));const log=vi.spyOn(console,'error').mockImplementation(()=>{});
  const response=await request();expect(response.status).toBe(503);expect(JSON.stringify(await response.json())).not.toContain('private');expect(log).toHaveBeenCalledWith('Question suggestion email could not be sent.');log.mockRestore();
 });
});
