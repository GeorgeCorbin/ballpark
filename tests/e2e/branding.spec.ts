import {test,expect} from './fixtures';
test('public branding and social metadata match ballparkit.xyz on a narrow phone',async({page,request})=>{
 await page.setViewportSize({width:320,height:568});await page.goto('/');
 await expect(page).toHaveTitle('Ballpark It — The daily estimation game');
 await expect(page.getByRole('link',{name:'Ballpark It home',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content','Ballpark It');
 const image=await page.locator('meta[property="og:image"]').getAttribute('content');expect(image).toContain('/opengraph-image');
 const preview=await request.get(image!);expect(preview.status()).toBe(200);expect(preview.headers()['content-type']).toContain('image/png');
 const data=await page.locator('script[type="application/ld+json"]').textContent();const app=JSON.parse(data!)['@graph'].find((entry:{'@type':string})=>entry['@type']==='WebApplication');expect(app.name).toBe('Ballpark It');
 await page.getByRole('button',{name:'Play today’s game'}).click();
 const logo=page.locator('.play-brand');await expect(logo).toHaveText('Ballpark It.');
 const box=await logo.boundingBox();const close=await page.getByRole('button',{name:'Return home'}).boundingBox();expect(box!.x+box!.width).toBeLessThan(close!.x);
});
