import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';
const hidden=['/admin','/api/','/stats'];
// Search and AI crawlers are welcome on the public pages. Listing them explicitly documents the intent.
const bots=['Googlebot','Bingbot','GPTBot','OAI-SearchBot','ChatGPT-User','ClaudeBot','Claude-SearchBot','Claude-User','PerplexityBot','Google-Extended','Applebot','Applebot-Extended'];
export default function robots():MetadataRoute.Robots{return {rules:[...bots.map(userAgent=>({userAgent,allow:'/',disallow:hidden})),{userAgent:'*',allow:'/',disallow:hidden}],sitemap:SITE_URL()+'/sitemap.xml'};}
