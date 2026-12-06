import {afterEach,describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import JsonLd from '../components/JsonLd';
import {CONTACT_EMAIL} from '../lib/contact';
import {SITE_URL} from '../lib/site';
import robots from '../app/robots';
import sitemap from '../app/sitemap';

afterEach(()=>vi.unstubAllEnvs());
describe('public links and metadata',()=>{
 it('uses a local origin when APP_URL is unset',()=>{
  vi.stubEnv('APP_URL',undefined);
  expect(SITE_URL()).toBe('http://localhost:3000');
  expect(robots().sitemap).toBe('http://localhost:3000/sitemap.xml');
  expect(CONTACT_EMAIL).toBe('info@ballparkit.xyz');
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
