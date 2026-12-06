import {test,expect} from '@playwright/test';
import {PrismaClient} from '@prisma/client';
process.loadEnvFile('.env');
const db=new PrismaClient();
const question='Browser suggestion fixture '+Date.now()+' How many stitches are on a baseball?';
test.afterAll(async()=>{await db.questionSuggestion.deleteMany({where:{question}});await db.$disconnect();});
import AxeBuilder from '@axe-core/playwright';

test('a mobile suggestion is stored once for admin review',async({page,request})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));

 await page.setViewportSize({width:390,height:844});await page.goto('/about');
 const trigger=page.getByRole('button',{name:'Send it our way'});await trigger.click();
 const dialog=page.getByRole('dialog',{name:'Got a good question?'});await expect(dialog).toBeVisible();
 await expect(page.getByLabel('Your question')).toBeFocused();
 await page.getByLabel('Your question').fill(question);
 await page.getByLabel('Estimated answer').fill('108 pairs');await page.getByLabel('Source link').fill('https://example.com/source');
 expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
 await page.screenshot({animations:'disabled',path:'docs/previews/question-suggestion-modal.png'});
 // Two synchronous submits exercise the guard before React can paint disabled controls.
 await dialog.locator('form').evaluate(element=>{const form=element as HTMLFormElement;form.requestSubmit();form.requestSubmit();});
 await expect(page.getByRole('heading',{name:'Your idea’s in the dugout.'})).toBeVisible();
 const suggestions=await db.questionSuggestion.findMany({where:{question}});
 expect(suggestions).toHaveLength(1);expect(suggestions[0].estimate).toBe('108 pairs');expect(suggestions[0].sourceUrl).toBe('https://example.com/source');
 await page.getByRole('button',{name:'Back to the ballpark'}).click();await expect(trigger).toBeFocused();
 await trigger.click();await expect(page.getByLabel('Your question')).toHaveValue('');await page.keyboard.press('Escape');await expect(trigger).toBeFocused();
 expect(errors).toEqual([]);
});

test('validation and a save failure keep the suggestion editable for retry',async({page})=>{
 await page.setViewportSize({width:320,height:568});await page.goto('/about');await page.getByRole('button',{name:'Send it our way'}).click();
 let calls=0;await page.route('**/api/suggestions',async route=>{calls++;await route.fulfill({status:calls===1?503:200,json:calls===1?{error:'Couldn’t send your suggestion. Please try again later.'}:{ok:true}});});
 const send=page.getByRole('button',{name:'Send suggestion'});await send.click();expect(calls).toBe(0);
 await page.getByLabel('Your question').fill('How many stitches are on a baseball?');
 expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
 await page.screenshot({animations:'disabled',path:'docs/previews/question-suggestion-modal.png'});
 await send.click();await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Couldn’t send your suggestion');await expect(page.getByLabel('Your question')).toHaveValue('How many stitches are on a baseball?');
 await send.click();await expect(page.getByRole('heading',{name:'Your idea’s in the dugout.'})).toBeVisible();expect(calls).toBe(2);
});

test('network and malformed server responses never produce a false success',async({page})=>{
 await page.goto('/about');await page.getByRole('button',{name:'Send it our way'}).click();await page.getByLabel('Your question').fill('How many stitches are on a baseball?');
 let calls=0;await page.route('**/api/suggestions',route=>{calls++;return calls===1?route.abort():calls===2?route.fulfill({status:502,contentType:'text/html',body:'Upstream unavailable'}):route.fulfill({json:{}});});
 const send=page.getByRole('button',{name:'Send suggestion'});
 for(let i=0;i<3;i++){await send.click();await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Couldn’t send your suggestion');await expect(send).toBeEnabled();}
 await expect(page.getByRole('heading',{name:'Your idea’s in the dugout.'})).toHaveCount(0);
});
