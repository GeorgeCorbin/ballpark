import { test, expect } from './fixtures';

for (const reduced of [false, true]) {
  test(`homepage kit welcomes once when it enters view${reduced ? ' with reduced motion' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    const kit = page.locator('.scorebook-scene');
    await expect(page.getByRole('button', { name: 'Play today’s game' })).toBeEnabled();
    await expect(kit).not.toHaveClass(/scene-welcomed/);
    await kit.scrollIntoViewIfNeeded();
    await expect(kit).toHaveClass(/scene-welcomed/);
    const mascot = page.locator('.baseball-pal');
    if (reduced) {
      await expect(mascot).toHaveCSS('animation-name', 'none');
      await expect(page.locator('.scene-pencil')).toHaveCSS('animation-name', 'none');
      await expect(page.locator('.long-way path')).toHaveCSS('animation-name', 'none');
    } else {
      const motion = await mascot.evaluate(el => {
        const animation = el.getAnimations()[0];
        animation.pause();
        const transforms = [0, 720, 1900].map(time => {
          animation.currentTime = time;
          return getComputedStyle(el).transform;
        });
        const timing = animation.effect!.getTiming();
        animation.finish();
        return { transforms, duration: Number(timing.duration), iterations: timing.iterations };
      });
      expect(motion.transforms[0]).not.toBe(motion.transforms[1]);
      expect(motion.transforms[0]).toBe(motion.transforms[2]);
      expect(motion.duration).toBeLessThan(5000);
      expect(motion.iterations).toBe(1);
      // Scrolling away and back must not keep restarting decorative movement.
      await page.evaluate(() => scrollTo(0, 0));
      await kit.scrollIntoViewIfNeeded();
      expect(await mascot.evaluate(el => el.getAnimations()[0].playState)).toBe('finished');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Play today’s game' }).click();
    await expect(page.getByLabel('Your educated guess')).toBeEditable();
  });
}
