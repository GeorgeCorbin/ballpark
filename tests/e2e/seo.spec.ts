import {test,expect} from '@playwright/test';

test('public pages have distinct canonicals and valid structured data in their initial HTML',async({page,request,baseURL})=>{
 const origin=(process.env.APP_URL??baseURL!).replace(/\/+$/,'');
 for(const path of ['/','/about','/privacy','/terms']){
  const response=await request.get(path);expect(response.ok()).toBe(true);
  const html=await response.text();
  const metadata=await page.evaluate(html=>{
   const doc=new DOMParser().parseFromString(html,'text/html');
   return {canonicals:Array.from(doc.querySelectorAll('link[rel="canonical"]')).map(el=>el.getAttribute('href')),data:Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).map(el=>JSON.parse(el.textContent!))};
  },html);
  expect(metadata.canonicals).toEqual([origin+(path==='/'?'':path)]);
  if(path==='/'){
   const graph=metadata.data[0]['@graph'];
   const organization=graph.find((entry:{'@type':string})=>entry['@type']==='Organization');
   const app=graph.find((entry:{'@type':string})=>entry['@type']==='WebApplication');
   expect(organization.email).toBe('info@ballparkit.xyz');
   expect(app.name).toBe('Ballpark It');expect(app.isAccessibleForFree).toBe(true);
   expect(app.offers.price).toBe('0');expect(app.url).toBe(origin);
   const image=await request.get(new URL(app.image).pathname);expect(image.ok()).toBe(true);
   expect(image.headers()['content-type']).toContain('image/');
  }
  if(path==='/about'){
   await page.goto('/about');
   const faq=metadata.data.find(entry=>entry['@type']==='FAQPage');
   expect(faq.mainEntity.length).toBeGreaterThan(5);
   for(const question of faq.mainEntity){
    await expect(page.getByRole('heading',{name:question.name,exact:true})).toBeVisible();
    await expect(page.getByText(question.acceptedAnswer.text,{exact:true})).toBeVisible();
   }
   await expect(page.getByRole('link',{name:'info@ballparkit.xyz',exact:true})).toHaveAttribute('href','mailto:info@ballparkit.xyz');
  }
 }
});

test('question-suggestion modal stays reachable in the narrow mobile footer',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 // This layout check needs no official game or anonymous player in the database.
 await page.route('**/api/game',route=>route.fulfill({json:{available:false,date:'2026-11-17',serverNow:new Date().toISOString(),nextReset:new Date(Date.now()+86400000).toISOString()}}));
 await page.goto('/');
 const suggestion=page.getByRole('button',{name:'Suggest a question'});
 await suggestion.scrollIntoViewIfNeeded();await expect(suggestion).toBeInViewport();
 await suggestion.click();await expect(page.getByRole('dialog',{name:'Got a good question?'})).toBeVisible();
 await expect(page.getByLabel('Your question')).toBeFocused();
 await page.keyboard.press('Escape');await expect(suggestion).toBeFocused();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
