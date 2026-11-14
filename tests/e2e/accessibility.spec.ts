import {test,expect} from './fixtures';
import AxeBuilder from '@axe-core/playwright';
test('home and active question meet automated WCAG AA checks',async({page})=>{
 await page.goto('/');await expect(page.getByRole('button',{name:'Play today’s game'})).toBeEnabled();
 expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
 await page.getByRole('button',{name:'Play today’s game'}).click();await expect(page.getByLabel('Your educated guess')).toBeVisible();
 expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
});
