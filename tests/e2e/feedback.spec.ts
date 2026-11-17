import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import bank from '../../content/questions.json';

const ids=['q-elephant-pregnancy','q-super-bowl-wings','q-iss-orbits','q-hair-shedding','q-statue-of-liberty'];
const questions=ids.map(id=>bank.questions.find(q=>q.id===id)!);
const guesses=['13','1200000000','15','60','310'];
function answerFor(i:number){const q=questions[i];return {target:q.target,low:q.low??null,high:q.high??null,displayRange:q.answerDisplay==='range',source:q.answerSource,explanation:q.explanation,fact:q.fact,sources:q.sources};}
function roundFor(i:number,seconds=25){const q=questions[i];return {position:i,deadline:new Date(Date.now()+seconds*1000).toISOString(),referenceUsed:false,reference:null as string|null,guess:null as string|null,score:null as number|null,accuracy:null as number|null,submittedAt:null as string|null,question:{text:q.text,category:q.category,unit:q.unit},answer:null as ReturnType<typeof answerFor>|null};}
for(const width of [320,390])test(`feedback improvements and review at ${width}px`,async({page})=>{
 const game={completed:false,total:0,rounds:[] as ReturnType<typeof roundFor>[]};let started=false;
 await page.setViewportSize({width,height:width===320?568:844});
 await page.route('**/api/game',async route=>{
  const b=route.request().postDataJSON();let r=game.rounds.at(-1);
  if(b.action==='start'&&!started){started=true;game.rounds.push(roundFor(0));}
  if(b.action==='next'){game.rounds.push(roundFor(game.rounds.length));}
  if(b.action==='draft'&&r)r.guess=b.guess;
  if(b.action==='reference'&&r){r.referenceUsed=true;r.reference=questions[r.position].reference;r.deadline=new Date(Date.parse(r.deadline)+10000).toISOString();}
  if(b.action==='submit'&&r){r.guess=b.guess;r.answer=answerFor(r.position);r.submittedAt=new Date().toISOString();r.score=[72,81,94,85,95][r.position];r.accuracy=r.score;game.total+=r.score;game.completed=r.position===4;}
  await route.fulfill({json:{available:true,date:'2026-11-17',nextReset:new Date(Date.now()+86400000).toISOString(),resetTimeZone:'America/Los_Angeles',resetLabel:'midnight Pacific Time',serverNow:new Date().toISOString(),challenge:{id:'preview',number:53,date:'2026-11-17'},game:started?game:null,stats:{games:0,current:1,longest:1,best:0,average:0,references:0,accuracy:0,history:[]}}});
 });
 await page.goto('/');await page.getByRole('button',{name:'Play today’s game'}).click();
 const input=page.getByLabel('Your educated guess');await expect(input).toBeFocused();
 await page.evaluate(()=>document.fonts.ready);
 expect(await page.locator('.play-clock-track').evaluate(el=>el.clientHeight)).toBe(6);
 if(width===390)await page.screenshot({animations:'disabled',path:'docs/previews/feedback-question.png'});
 // Keyboard space must still fit after enlarging the clock and progress bar.
 const boxes=()=>page.locator('.play-card,.play-header,#question-title,.play-timer,.play-input,.play-reference-button,.play-primary').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()));
 const before=await boxes();
 await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>360});visualViewport!.dispatchEvent(new Event('resize'));});
 await expect(page.locator('.play-shell')).toHaveCSS('height','360px');
 expect(await boxes()).toEqual(before);
 const card=await page.locator('.play-card').evaluate(el=>({bottom:el.getBoundingClientRect().bottom,children:Array.from(el.children).map(c=>({class:c.className,height:c.getBoundingClientRect().height}))}));
 expect(card.bottom,JSON.stringify(card)).toBeLessThanOrEqual(360);
 await page.evaluate(()=>{delete (visualViewport as unknown as {height?:number}).height;visualViewport!.dispatchEvent(new Event('resize'));});
 await page.setViewportSize({width,height:360});
 expect(await boxes()).toEqual(before);
 const bottom=await page.getByRole('button',{name:'Lock in guess'}).evaluate(el=>el.getBoundingClientRect().bottom);
 expect(bottom).toBeLessThanOrEqual(360);
 await page.setViewportSize({width,height:width===320?568:844});
 for(let i=0;i<5;i++){
  await expect(input).toBeFocused();await page.keyboard.type(guesses[i]);
  await page.getByRole('button',{name:'Lock in guess'}).click();
  await expect(page.getByRole('heading',{name:/Nice swing|In the neighborhood|Now you know/})).toBeVisible();
  await expect(page.getByRole('button',{name:'Review your guesses'})).toHaveCount(0);
  await page.getByRole('button',{name:i===4?'See my scorecard':'Next question'}).click();
 }
 await expect(page.locator('.play-total')).toContainText('427');
 const review=page.getByRole('button',{name:'Review your guesses'});await expect(review).toBeInViewport();
 if(width===390)await page.screenshot({animations:'disabled',path:'docs/previews/feedback-results.png'});
 await review.click();const dialog=page.getByRole('dialog',{name:'Your game, in the books.'});await expect(dialog).toBeVisible();
 await expect(dialog.locator('.review-round')).toHaveCount(5);
 await expect(dialog).toContainText('1,200,000,000');await expect(dialog).toContainText('1,480,000,000');await expect(dialog).toContainText('18–22');
 for(const q of questions)await expect(dialog).toContainText(q.text);
 expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
 if(width===390)await page.screenshot({animations:'disabled',path:'docs/previews/feedback-review.png'});
 await dialog.locator('summary').first().click();await expect(dialog).toContainText(questions[0].explanation);
 await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();await expect(review).toBeFocused();
 await page.reload();await page.getByRole('button',{name:'See today’s results'}).click();await page.getByRole('button',{name:'Review your guesses'}).click();await expect(dialog.locator('.review-round')).toHaveCount(5);
});
for(const reduced of [false,true])test(`last eight seconds use a restrained clock cue${reduced?' without motion':''}`,async({page})=>{
 await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});await page.setViewportSize({width:390,height:844});
 const round=roundFor(0,7.8);
 await page.route('**/api/game',route=>route.fulfill({json:{available:true,date:'2026-11-17',nextReset:new Date(Date.now()+86400000).toISOString(),serverNow:new Date().toISOString(),challenge:{id:'preview',number:53},stats:{games:0,current:0,best:0,history:[]},game:{completed:false,total:0,rounds:[round]}}}));
 await page.goto('/');await expect(page.getByRole('timer')).toHaveClass(/urgent/);
 expect(await page.getByRole('timer').evaluate(el=>getComputedStyle(el,'::before').animationName)).toBe(reduced?'none':'clock-pencil-pulse');
 if(!reduced)await page.screenshot({path:'docs/previews/feedback-timer.png'});
});
