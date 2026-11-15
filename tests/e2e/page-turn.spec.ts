import { test, expect, todaysQuestions } from "./fixtures";
for (const reduced of [false, true]) {
  test(`page turn keeps the next question usable${reduced ? " with reduced motion" : ""}`, async ({
    page,
  }) => {
    await page.emulateMedia({
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Play today’s game" }).click();
    await expect(page.locator(".play-page-turn")).toHaveCount(0);
    await page.getByLabel("Your educated guess").fill("500");
    await page.getByRole("button", { name: "Lock in guess" }).click();
    // Locking in turns the question page over to reveal the answer.
    await expect(page.locator(".play-page-turn")).toHaveCount(1);
    await expect(page.locator(".play-page-turn .play-question")).toHaveCount(1);
    await expect(page.locator(".play-page-turn")).toHaveCount(0, { timeout: 3000 });
    const started = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/game") &&
        r.request().postDataJSON()?.action === "next",
    );
    await page.getByRole("button", { name: "Next question" }).click();
    const state = await (await started).json();
    const deadline = state.game.rounds.at(-1).deadline;
    const leaf = page.locator(".play-page-turn");
    await expect(leaf).toHaveCount(1);
    expect(
      await leaf.evaluate((el) => getComputedStyle(el).pointerEvents),
    ).toBe("none");
    // The leaf is the old answer page, drawn in front of the new question page.
    await expect(leaf.locator(".play-reveal")).toHaveCount(1);
    const layers = await page.evaluate(() => {
      const z = (sel: string) => Number(getComputedStyle(document.querySelector(sel)!).zIndex) || 0;
      return { motion: z(".play-page-motion"), page: z(".play-main > .play-page > .play-card") };
    });
    expect(layers.motion).toBeGreaterThan(layers.page);
    expect(await leaf.evaluate(el => (el as HTMLElement).inert)).toBe(true);
    if (reduced) {
      expect(
        await leaf.evaluate((el) => getComputedStyle(el).animationName),
      ).toBe("none");
      await expect(leaf).not.toBeVisible();
    } else {
      const frames = await leaf.evaluate(el => {
        const animation = el.getAnimations()[0];
        const duration = Number(animation.effect!.getTiming().duration);
        animation.pause();
        const frames = [0, 200, 350].map(time => {
          animation.currentTime = time;
          const style = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          const clip = el.parentElement!.getBoundingClientRect();
          return { transform: style.transform, opacity: Number(style.opacity), visibleHeight: Math.min(box.bottom, clip.bottom) - Math.max(box.top, clip.top) };
        });
        // Slow the real animation to prove controls work while the sheet moves.
        animation.currentTime = 0;
        animation.playbackRate = .02;
        animation.play();
        return { duration, frames };
      });
      expect(frames.duration).toBeGreaterThanOrEqual(650);
      expect(frames.duration).toBeLessThanOrEqual(1200);
      expect(new Set(frames.frames.map(frame => frame.transform)).size).toBe(3);
      for (const frame of frames.frames) {
        expect(frame.opacity).toBeGreaterThan(.5);
        expect(frame.visibleHeight).toBeGreaterThan(30);
      }
    }
    await expect(page.getByLabel("Your educated guess")).toBeEditable({
      timeout: 3000,
    });
    await page
      .getByLabel("Your educated guess")
      .fill((await todaysQuestions())[1].target, { timeout: 3000 });
    const submitted = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/game") &&
        r.request().postDataJSON()?.action === "submit",
    );
    await page
      .getByRole("button", { name: "Lock in guess" })
      .click({ timeout: 3000 });
    const result = await (await submitted).json();
    expect(result.game.rounds.at(-1).deadline).toBe(deadline);
    await expect(page.locator(".reveal-score")).toContainText("+100");
  });
}
test("homepage refreshes the daily challenge when its server reset arrives", async ({
  page,
}) => {
  let loads = 0;
  await page.route("**/api/game", async (route) => {
    if (route.request().postDataJSON()?.action !== "load")
      return route.continue();
    const response = await route.fetch();
    const state = await response.json();
    loads++;
    state.serverNow = new Date().toISOString();
    state.nextReset = new Date(
      Date.now() + (loads === 1 ? 1000 : 86400000),
    ).toISOString();

    await route.fulfill({ response, json: state });
  });
  await page.goto("/");
  await expect(page.getByText("A new lineup. Every single day.")).toBeVisible();
  await expect.poll(() => loads, { timeout: 5000 }).toBe(2);
  await expect(page.locator(".tomorrow strong")).toContainText(
    /^(23:59:|24:00:)/,
  );
});
