import type { MetadataRoute } from 'next';
export default function sitemap():MetadataRoute.Sitemap{return ['','/about','/privacy','/terms'].map(path=>({url:(process.env.APP_URL??'http://localhost:3000')+path,changeFrequency:path?'monthly':'daily'}));}
