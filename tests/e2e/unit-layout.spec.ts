import { test, expect } from './fixtures';

for (const [width,unit] of [[1440,'orbits'],[320,'orbits'],[320,'quadrillion ants']] as const) {
 test(`unit keeps its natural width and flip styling at ${width}px: ${unit}`,async({page})=>{
  await page.setViewportSize({width,height:width===1440?900:568});
  await page.route('**/api/game',async route=>{
   const response=await route.fetch();const state=await response.json();
   const round=state.game?.rounds?.at(-1);if(round)round.question.unit=unit;
   await route.fulfill({response,json:state});
  });
  await page.goto('/');await page.getByRole('button',{name:'Play today’s game'}).click();
  const field=page.getByLabel('Your educated guess');await expect(field).toBeVisible();
  const labels=await page.locator('.play-header>span,.play-at-bat>span,.play-input-caption,.play-reference-button strong,.play-reference-button>span,.play-question .play-primary').evaluateAll(els=>els.map(el=>({text:el.textContent,size:parseFloat(getComputedStyle(el).fontSize)})));
  for(const label of labels)expect(label.size,label.text??'question label').toBeGreaterThanOrEqual(10);
  const unitField=page.locator('#guess-unit');
  const before=await unitField.evaluate(el=>{
   const s=getComputedStyle(el),r=el.getBoundingClientRect();
   const range=document.createRange();range.selectNodeContents(el);
   return {font:s.font,color:s.color,background:s.backgroundColor,width:r.width,height:r.height,lines:range.getClientRects().length};
  });
  expect(before.background).toBe('rgba(0, 0, 0, 0)');
  expect(before.lines).toBeLessThanOrEqual(unit==='orbits'?1:2);
  await field.fill('123456789');
  await expect(unitField).toBeInViewport();
  await page.getByRole('button',{name:'Lock in guess'}).click();
  const oldUnit=page.locator('.play-page-turn .play-input-unit');
  await expect(oldUnit).toHaveCount(1);
  expect(await oldUnit.getAttribute('id')).toBeNull();
  const turning=await oldUnit.evaluate(el=>{
   const s=getComputedStyle(el);
   return {font:s.font,color:s.color,background:s.backgroundColor,width:el.clientWidth};
  });
  expect(turning.font).toBe(before.font);expect(turning.color).toBe(before.color);expect(turning.background).toBe(before.background);
  await page.getByRole('button',{name:'Why this answer?'}).click();
  const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
  const sourceGap=await dialog.locator('.answer-detail-source').evaluate(el=>el.getBoundingClientRect().top-el.previousElementSibling!.getBoundingClientRect().bottom);
  expect(sourceGap).toBeGreaterThanOrEqual(8);
  const paragraphs=await dialog.locator('p').evaluateAll(elements=>elements.map(el=>{const b=el.getBoundingClientRect();return {top:b.top,bottom:b.bottom};}));
  for(let i=1;i<paragraphs.length;i++)expect(paragraphs[i].top).toBeGreaterThanOrEqual(paragraphs[i-1].bottom);
  await dialog.getByRole('button',{name:'Close answer details'}).click();
  await expect(dialog).not.toBeVisible();
 });
}
