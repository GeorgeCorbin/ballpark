import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';
export default function sitemap():MetadataRoute.Sitemap{const site=SITE_URL();return [{path:'',priority:1,changeFrequency:'daily' as const},{path:'/about',priority:0.8,changeFrequency:'monthly' as const},{path:'/privacy',priority:0.2,changeFrequency:'yearly' as const},{path:'/terms',priority:0.2,changeFrequency:'yearly' as const}].map(({path,...rest})=>({url:site+path,lastModified:new Date(),...rest}));}
