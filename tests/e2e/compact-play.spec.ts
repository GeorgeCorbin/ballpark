import { test, expect } from './fixtures';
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
    expect(parseInt(await page.getByRole('timer').innerText())).toBeLessThanOrEqual(25);
    await fits(page, ['.play-header', '#question-title', '.play-timer', '.play-input', '.play-reference-button', '.play-primary']);
    if (viewport.width === 390) await page.screenshot({ animations:'disabled', path: 'docs/previews/compact-question.png' });
    await page.getByRole('button', { name: 'Reveal reference' }).click();
    await expect(page.locator('.play-reference')).toBeVisible();
    expect(parseInt(await page.getByRole('timer').innerText())).toBeLessThanOrEqual(35);
    await fits(page, ['#question-title', '.play-input', '.play-reference', '.play-primary']);
    if (viewport.width === 390) await page.screenshot({ animations:'disabled', path: 'docs/previews/compact-reference.png' });
    for (const [index, value] of ['500', '384400', '1386000000', '12756', '4500000000'].entries()) {
      await page.getByLabel('Your educated guess').fill(value);
      await page.getByRole('button', { name: 'Lock in guess' }).click();
      await expect(page.locator('.play-reveal')).toBeVisible();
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

test('question and reference remain usable with a keyboard-sized viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Play today’s game' }).click();
  await page.getByLabel('Your educated guess').fill('500');
  await page.setViewportSize({ width: 375, height: 360 });
  await expect(page.locator('html')).toHaveAttribute('data-play-height', 'short');
  await fits(page, ['.play-header', '#question-title', '.play-timer', '.play-input', '.play-reference-button', '.play-primary']);
  await page.getByRole('button', { name: 'Reveal reference' }).click();
  await expect(page.locator('.play-reference')).toBeVisible();
  await fits(page, ['#question-title', '.play-input', '.play-reference', '.play-primary']);
  // Exercise the longest seeded question in the same constrained viewport.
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
  await page.screenshot({animations:'disabled',path:'docs/previews/compact-keyboard.png'});
});
