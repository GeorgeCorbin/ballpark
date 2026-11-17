import {test,expect,todaysQuestions} from './fixtures';
test('complete a daily game, restore progress, and display scorecard',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Play today’s game'}).click();
 await expect(page.getByLabel('Your educated guess')).toBeVisible();
 const answers=(await todaysQuestions()).map(q=>q.target);
 await page.getByRole('button',{name:'Reveal reference'}).click();
 await expect(page.locator('.play-reference')).toBeVisible();
 await page.getByLabel('Your educated guess').fill(answers[0]);await page.getByRole('button',{name:'Lock in guess'}).click();
 await expect(page.getByText('+85', {exact:false})).toBeVisible();await page.reload();await expect(page.getByRole('button',{name:'Next question'})).toBeVisible();
 for(const value of answers.slice(1)){await page.getByRole('button',{name:'Next question'}).click();await page.getByLabel('Your educated guess').fill(value);await page.getByRole('button',{name:'Lock in guess'}).click();}
 await page.getByRole('button',{name:'See my scorecard'}).click();await expect(page.locator('.total')).toContainText('485');
 await page.getByRole('button',{name:'Review your guesses'}).click();
 const review=page.getByRole('dialog',{name:'Your game, in the books.'});
 await expect(review.locator('.review-round')).toHaveCount(5);
 for(const [i,q] of (await todaysQuestions()).entries()){
  const entry=review.locator('.review-round').nth(i);
  await expect(entry.getByRole('heading')).toHaveText(q.text);
  const [whole,fraction]=q.target.split('.');
  const exact=whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(fraction===undefined?'':'.'+fraction);
  await expect(entry.locator('dd').first()).toContainText(exact);
 }
 await expect(review).toContainText('Reference used · −15 points');
 await page.getByRole('button',{name:'Close scorebook review'}).click();
 await page.getByRole('button',{name:'Back to the clubhouse'}).click();await expect(page.getByRole('button',{name:'See today’s results'})).toBeVisible();
});
test('mobile homepage has no horizontal overflow and no public admin access',async({page,request})=>{await page.setViewportSize({width:375,height:812});await page.goto('/');await expect(page.getByRole('heading',{name:/A good guess goes a long way/})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect((await request.get('/api/admin')).status()).toBe(401);await page.screenshot({path:'docs/mobile-home.png',fullPage:true});});
test('desktop homepage',async({page})=>{await page.setViewportSize({width:1440,height:1050});await page.goto('/');await expect(page.getByRole('button',{name:'Play today’s game'})).toBeEnabled();await page.screenshot({path:'docs/desktop-home.png',fullPage:true});});
test('timeout automatically submits the saved answer and refresh preserves a running deadline',async({page})=>{
 test.setTimeout(45000);
 await page.goto('/');await page.getByRole('button',{name:'Play today’s game'}).click();
 const [first]=await todaysQuestions();
 await page.getByLabel('Your educated guess').fill(first.target);
 await page.waitForTimeout(500); // allow the deliberate draft-save debounce
 const before=await page.locator('[role="timer"]').innerText();
 await page.reload();await expect(page.getByLabel('Your educated guess')).toHaveValue(first.target.replace(/\B(?=(\d{3})+(?!\d))/g,','));
 const restored=await page.locator('[role="timer"]').innerText();expect(parseInt(restored)).toBeLessThanOrEqual(parseInt(before));
 await expect(page.locator('.reveal-score')).toContainText('+100',{timeout:38000});
 await expect(page.getByRole('button',{name:'Next question'})).toBeVisible();
});
