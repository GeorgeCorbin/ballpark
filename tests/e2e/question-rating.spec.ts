import { test, expect, todaysQuestions } from './fixtures';
import AxeBuilder from '@axe-core/playwright';

test('rate a revealed question, recover the vote, and edit it from the final scorebook', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Play today’s game' }).click();
  await expect(page.getByRole('group', { name: 'Rate this question' })).toHaveCount(0);
  const questions = await todaysQuestions();
  await page.getByLabel('Your educated guess').fill(questions[0].target);
  await page.getByRole('button', { name: 'Lock in guess' }).click();
  const like = page.getByRole('button', { name: 'Like this question', exact: true });
  const dislike = page.getByRole('button', { name: 'Dislike this question', exact: true });
  await expect(like).toBeInViewport(); await expect(dislike).toBeInViewport();
  expect(await like.evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(44);
  expect(await like.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await like.click(); await expect(like).toHaveAttribute('aria-pressed', 'true');
  await dislike.click(); await expect(dislike).toHaveAttribute('aria-pressed', 'true');
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await page.reload(); await expect(dislike).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.play-points')).toContainText('+100');
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  for (const question of questions.slice(1)) {
    await page.getByRole('button', { name: 'Next question' }).click();
    await page.getByLabel('Your educated guess').fill(question.target);
    await page.getByRole('button', { name: 'Lock in guess' }).click();
  }
  await page.getByRole('button', { name: 'See my scorecard' }).click();
  await page.getByRole('button', { name: 'Review your guesses' }).click();
  const first = page.getByRole('dialog', { name: 'Your game, in the books.' }).locator('.review-round').first();
  await expect(first.locator('.review-source svg.external-link-icon')).toBeVisible();
  await expect(first.locator('.review-source')).not.toContainText('↗');
  const saved = first.getByRole('button', { name: 'Dislike this question', exact: true });
  await expect(saved).toHaveAttribute('aria-pressed', 'true');
  await saved.click(); await expect(saved).toHaveAttribute('aria-pressed', 'false');
  await first.getByRole('button', { name: 'Like this question', exact: true }).click();
  await expect(first.getByRole('button', { name: 'Like this question', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Close scorebook review' }).click();
  await expect(page.locator('.play-total')).toContainText('500');
  await page.reload(); await page.getByRole('button', { name: 'See today’s results' }).click();
  await page.getByRole('button', { name: 'Review your guesses' }).click();
  await expect(first.getByRole('button', { name: 'Like this question', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('a distant submitted guess earns ten points after the reference deduction', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Play today’s game' }).click();
  await page.getByRole('button', { name: 'Reveal reference' }).click();
  await page.getByLabel('Your educated guess').fill('1' + '0'.repeat(80));
  await page.getByRole('button', { name: 'Lock in guess' }).click();
  await expect(page.locator('.play-points')).toContainText('+10');
  await expect(page.locator('.play-deduction')).toContainText('10-point minimum');
  await page.getByRole('button', { name: 'Why this answer?' }).click();
  await expect(page.getByRole('dialog')).toContainText('Valid guesses earn at least 10 points');
  await expect(page.getByRole('dialog')).toContainText('unanswered or invalid guesses earn 0');
});
