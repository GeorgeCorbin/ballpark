import { test, expect } from './fixtures';
import AxeBuilder from '@axe-core/playwright';

for (const variant of ['value','range','long-source']) test(`answer shows ${variant} with readable units`,async({page})=>{
  const range=variant==='range';
  const source=variant==='long-source'?'Academy of Motion Picture Arts and Sciences':range?"Smithsonian’s National Zoo":'National Chicken Council';
  // Exercise presentation independently of the randomly scheduled daily lineup.
  // Gameplay requests still run against the real API; only reveal copy is replaced.
  await page.setViewportSize({width:320,height:568});
  await page.route('**/api/game',async route=>{
    const response=await route.fetch();const state=await response.json();
    const round=state.game?.rounds?.at(-1);
    if(round){
      round.question.unit=range?'months':'wings';
      round.question.text=range?'How many months is an Asian elephant pregnant?':'How many chicken wings do Americans eat on Super Bowl weekend?';
      if(round.answer){round.score=range?72:0;round.accuracy=range?72:0;}
      if(round.answer)round.answer={...round.answer,target:range?'21':'1480000000',low:range?'18':'1400000000',high:range?'22':'1500000000',displayRange:range,source,fact:range?'The Zoo’s calf Linh Mai arrived in 2026 after nearly two years of pregnancy.':'That was about 10 million more wings than the year before.',explanation:'The published figure is an estimate; scoring allows some tolerance.'};
    }
    await route.fulfill({response,json:state});
  });
  await page.goto('/');await page.getByRole('button',{name:'Play today’s game'}).click();
  const input=page.getByLabel('Your educated guess');await expect(input).toBeVisible();
  const unit=page.locator('#guess-unit');await expect(unit).toHaveText(range?'months':'wings');
  expect(await unit.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(11);
  await input.fill('13');await page.setViewportSize({width:320,height:360});
  await expect(unit).toBeInViewport();await expect(page.getByRole('button',{name:'Lock in guess'})).toBeInViewport();
  await page.setViewportSize({width:320,height:568});
  await page.getByRole('button',{name:'Lock in guess'}).click();
  const answer=page.locator('.play-reveal .play-comparison>div').nth(1);
  await expect(answer.locator('span')).toHaveText('Answer');
  await expect(answer.locator('strong')).toHaveText(range?'18–22':'1.48 billion');
  await expect(page.locator('.play-answer-source')).toHaveText('from '+source);
  await expect(page.locator('.play-unit')).toHaveText(range?'months':'wings');
  await expect(page.getByRole('button',{name:'Next question'})).toBeInViewport();
  const fits=await page.locator('.play-reveal').evaluate(el=>{const box=el.getBoundingClientRect();return box.top>=0&&box.bottom<=innerHeight;});
  expect(fits).toBe(true);
  if(variant!=='long-source')await page.screenshot({animations:'disabled',path:`docs/previews/answer-${variant}.png`});
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
  await page.getByRole('button',{name:'Why this answer?'}).click();
  await expect(page.getByRole('dialog')).toContainText(range?'Answer: 18–22 months':'Answer: 1,480,000,000 wings');
  await expect(page.getByRole('dialog')).not.toContainText('Accepted range');
  await expect(page.getByRole('dialog')).toContainText('from '+source);
  const outbound=page.getByRole('dialog').locator('a[target="_blank"]').first();
  await expect(outbound.locator('svg.external-link-icon')).toBeVisible();
  await expect(outbound.locator('svg')).toHaveAttribute('aria-hidden','true');
  await expect(outbound).not.toContainText('↗');
  await expect(outbound).toContainText('opens in a new tab');
});
