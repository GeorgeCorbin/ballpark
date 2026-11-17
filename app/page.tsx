import Game from '@/components/Game';
import JsonLd from '@/components/JsonLd';
import { SITE_NAME,SITE_URL,SITE_DESCRIPTION } from '@/lib/site';
import { CONTACT_EMAIL } from '@/lib/contact';
export const metadata={alternates:{canonical:'/'}};
export default function Page(){const url=SITE_URL();return <><JsonLd data={{'@context':'https://schema.org','@graph':[{'@type':'Organization','@id':url+'/#org',name:SITE_NAME,url,logo:url+'/icon.svg',email:CONTACT_EMAIL},{'@type':'WebSite','@id':url+'/#site',url,name:SITE_NAME,description:SITE_DESCRIPTION,inLanguage:'en',publisher:{'@id':url+'/#org'}},{'@type':'WebApplication','@id':url+'/#app',name:SITE_NAME,url,description:SITE_DESCRIPTION,applicationCategory:'GameApplication',genre:['Puzzle','Trivia','Estimation'],operatingSystem:'Any (web browser)',browserRequirements:'Requires JavaScript',isAccessibleForFree:true,inLanguage:'en',image:url+'/og.png',publisher:{'@id':url+'/#org'},offers:{'@type':'Offer',price:'0',priceCurrency:'USD'}}]}}/><Game/></>}
