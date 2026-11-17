import { test, expect, todaysQuestions } from './fixtures';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function fits(page: Page, selectors: string[]) {
  const geometry = await page.evaluate(selectors => {
    const shell = document.querySelector('.play-shell')!.getBoundingClientRect();
    return {
      pageFits: document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth,
      elements: selectors.map(selector => {
        const element = document.querySelector(selector)!;
        const box = element.getBoundingClientRect();
        return { selector, fits: box.top >= shell.top && box.bottom <= shell.bottom && box.left >= 0 && box.right <= innerWidth };
      }),
    };
  }, selectors);
  expect(geometry.pageFits).toBe(true);
  for (const element of geometry.elements) expect(element.fits, element.selector).toBe(true);
}

for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`question, reveal and scorecard fit ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: 'Play today’s game' }).click();
    await expect(page.getByLabel('Your educated guess')).toBeVisible();
    expect(parseInt(await page.getByRole('timer').innerText())).toBeLessThanOrEqual(35);
    expect(parseInt(await page.getByRole('timer').innerText())).toBeGreaterThan(25);
    await fits(page, ['.play-header', '#question-title', '.play-timer', '.play-input', '.play-reference-button', '.play-primary']);
    if (viewport.width === 390) await page.screenshot({ animations:'disabled', path: 'docs/previews/compact-question.png' });
    await page.getByRole('button', { name: 'Reveal reference' }).click();
    await expect(page.locator('.play-reference')).toBeVisible();
    expect(parseInt(await page.getByRole('timer').innerText())).toBeLessThanOrEqual(45);
    expect(parseInt(await page.getByRole('timer').innerText())).toBeGreaterThan(35);
    await fits(page, ['#question-title', '.play-input', '.play-reference', '.play-primary']);
    if (viewport.width === 390) await page.screenshot({ animations:'disabled', path: 'docs/previews/compact-reference.png' });
    for (const [index, value] of (await todaysQuestions()).map(q => q.target).entries()) {
      await page.getByLabel('Your educated guess').fill(value);
      await page.getByRole('button', { name: 'Lock in guess' }).click();
      await expect(page.locator('#reveal-title')).toBeVisible();
      await fits(page, ['#reveal-title', '.play-points', '.play-comparison', '.play-discovery', '.play-primary']);
      if (index === 0) {
        if (viewport.width === 320) expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
        if (viewport.width === 390) await page.screenshot({ animations:'disabled', path: 'docs/previews/compact-reveal.png' });
        await page.getByRole('button', { name: 'Why this answer?' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Sources', exact: true })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).not.toBeVisible();
      }
      await page.getByRole('button', { name: index === 4 ? 'See my scorecard' : 'Next question' }).click();
    }
    await expect(page.locator('.play-total')).toContainText('485');
    if (viewport.width === 320) expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
    await fits(page, ['#result-title', '.play-total', '.play-score-row', '.play-primary', '.play-reset', '.play-details-button']);
    if (viewport.width === 390) await page.screenshot({ animations:'disabled', path: 'docs/previews/compact-results.png' });
  });
}

for (const width of [320, 375]) test(`question and reference remain usable with a keyboard-sized viewport at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 667 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Play today’s game' }).click();
  await page.getByLabel('Your educated guess').fill('500');
  await page.setViewportSize({ width, height: 360 });
  await expect(page.locator('.play-shell')).toHaveCSS('height', '360px');
  await fits(page, ['.play-header', '#question-title', '.play-timer', '.play-input', '.play-reference-button', '.play-primary']);
  await page.getByRole('button', { name: 'Reveal reference' }).click();
  await expect(page.locator('.play-reference')).toBeVisible();
  await fits(page, ['#question-title', '.play-input', '.play-reference', '.play-primary']);
  // Exercise a later question of the day in the same constrained viewport.
  for (let i = 0; i < 2; i++) {
    await page.getByLabel('Your educated guess').fill('500');
    await page.getByRole('button', { name: 'Lock in guess' }).click();
    await page.getByRole('button', { name: 'Next question' }).click();
  }
  await expect(page.getByLabel('Your educated guess')).toBeVisible();
  await fits(page, ['#question-title', '.play-input', '.play-reference-button', '.play-primary']);
  await page.getByRole('button', { name: 'Reveal reference' }).click();
  await expect(page.locator('.play-reference')).toBeVisible();
  await fits(page, ['#question-title', '.play-input', '.play-reference', '.play-primary']);
  if (width === 375) await page.screenshot({animations:'disabled',path:'docs/previews/compact-keyboard.png'});
});

for (const width of [320, 375, 390]) {
  test(`question geometry stays fixed through keyboard opening and closing at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Play today’s game' }).click();
    await expect(page.getByLabel('Your educated guess')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const selectors = ['.play-header', '.play-card', '#question-title', '.play-timer', '.play-input', '.play-reference-button', '.play-primary'];
    const boxes = () => page.evaluate(selectors => selectors.map(selector => {
      const el = document.querySelector(selector)!;
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y: y - (visualViewport?.offsetTop ?? 0), width, height, fontSize: getComputedStyle(el).fontSize };
    }), selectors);
    const before = await boxes();
    await page.getByLabel('Your educated guess').focus();
    expect(await boxes()).toEqual(before);
    // iOS resizes the visual viewport while keeping the layout viewport intact.
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => 360 });
      visualViewport!.dispatchEvent(new Event('resize'));
    });
    await expect(page.locator('.play-shell')).toHaveCSS('height', '360px');
    expect(await boxes()).toEqual(before);
    await fits(page, selectors);
    await page.getByLabel('Your educated guess').fill('500');
    // Safari can pan the visual viewport to the focused input. Keep the same
    // on-screen geometry even when its offset changes during keyboard entry.
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, get: () => 24 });
      visualViewport!.dispatchEvent(new Event('scroll'));
    });
    await expect(page.locator('.play-shell')).toHaveCSS('top', '24px');
    expect(await boxes()).toEqual(before);
    await page.evaluate(() => {
      delete (visualViewport as unknown as {offsetTop?: number}).offsetTop;
      visualViewport!.dispatchEvent(new Event('scroll'));
    });
    await expect(page.locator('.play-shell')).toHaveCSS('top', '0px');
    // Android/browser configurations may resize the layout viewport as well.
    await page.setViewportSize({ width, height: 360 });
    expect(await boxes()).toEqual(before);
    await fits(page, selectors);
    await page.getByLabel('Your educated guess').blur();
    await page.evaluate(() => {
      delete (visualViewport as unknown as {height?: number}).height;
      visualViewport!.dispatchEvent(new Event('resize'));
    });
    await page.setViewportSize({ width, height: 740 });
    await expect(page.locator('.play-shell')).toHaveCSS('height', '740px');
    expect(await boxes()).toEqual(before);
    await expect(page.getByLabel('Your educated guess')).toHaveValue('500');
  });
}
