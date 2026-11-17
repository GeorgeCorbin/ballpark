import type { MetadataRoute } from 'next';
const site=process.env.APP_URL??'http://localhost:3000';
const hidden=['/admin','/api/','/stats'];
// Search and AI crawlers are welcome on the public pages. Listing them explicitly documents the intent.
const bots=['Googlebot','Bingbot','GPTBot','OAI-SearchBot','ChatGPT-User','ClaudeBot','Claude-SearchBot','Claude-User','PerplexityBot','Google-Extended','Applebot','Applebot-Extended'];
export default function robots():MetadataRoute.Robots{return {rules:[...bots.map(userAgent=>({userAgent,allow:'/',disallow:hidden})),{userAgent:'*',allow:'/',disallow:hidden}],sitemap:site+'/sitemap.xml'};}
