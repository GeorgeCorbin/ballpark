import {afterEach,describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import JsonLd from '../components/JsonLd';
import {CONTACT_EMAIL,SUGGEST_QUESTION_HREF} from '../lib/contact';
import {SITE_URL} from '../lib/site';
import robots from '../app/robots';
import sitemap from '../app/sitemap';

afterEach(()=>vi.unstubAllEnvs());
describe('public links and metadata',()=>{
 it('uses a local origin when APP_URL is unset',()=>{
  vi.stubEnv('APP_URL',undefined);
  expect(SITE_URL()).toBe('http://localhost:3000');
  expect(robots().sitemap).toBe('http://localhost:3000/sitemap.xml');
 });
 it('uses the configured host consistently without doubled path separators',()=>{
  vi.stubEnv('APP_URL','https://ballparkit.xyz/');
  expect(SITE_URL()).toBe('https://ballparkit.xyz');
  expect(robots().sitemap).toBe('https://ballparkit.xyz/sitemap.xml');
  expect(sitemap().map(entry=>entry.url)).toEqual(['https://ballparkit.xyz','https://ballparkit.xyz/about','https://ballparkit.xyz/privacy','https://ballparkit.xyz/terms']);
 });
 it('keeps administrative, API and personal-statistics routes excluded for every crawler',()=>{
  const rules=robots().rules;
  expect(Array.isArray(rules)).toBe(true);
  for(const rule of Array.isArray(rules)?rules:[rules]){
   expect(rule.allow).toBe('/');
   expect(rule.disallow).toEqual(['/admin','/api/','/stats']);
  }
  expect((Array.isArray(rules)?rules:[rules]).some(rule=>rule.userAgent==='*')).toBe(true);
 });
 it('opens a correctly encoded question-suggestion email with an editable template',()=>{
  const link=new URL(SUGGEST_QUESTION_HREF);
  expect(link.protocol).toBe('mailto:');
  expect(link.pathname).toBe(CONTACT_EMAIL);
  expect([...link.searchParams.keys()]).toEqual(['subject','body']);
  expect(link.searchParams.get('subject')).toBe('Question suggestion');
  expect(link.searchParams.get('body')).toBe('My question idea:\n\nWhat I think the answer is:\n\nA source (link), if you have one:\n');
  expect(SUGGEST_QUESTION_HREF).not.toMatch(/[\r\n]/);
 });
 it('serializes structured data without allowing a string to close the script element',()=>{
  const data={'@context':'https://schema.org',name:'Less < more & "quoted"',description:'</script><script>alert("x")</script>'};
  const html=renderToStaticMarkup(createElement(JsonLd,{data}));
  expect(html.match(/<script/g)).toHaveLength(1);
  expect(html.match(/<\/script>/g)).toHaveLength(1);
  const payload=html.slice(html.indexOf('>')+1,html.lastIndexOf('</script>'));
  expect(payload).not.toContain('<');
  expect(JSON.parse(payload)).toEqual(data);
 });
});
