import { test, expect } from "./fixtures";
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
    // Deliberately prolong the decorative animation to catch interaction gates.
    await page.addStyleTag({
      content: ".play-page-turn{animation-duration:30s!important}",
    });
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
    expect(
      await page
        .locator(".play-page-motion")
        .evaluate((el) => getComputedStyle(el).overflow),
    ).toBe("hidden");
    if (reduced) {
      expect(
        await leaf.evaluate((el) => getComputedStyle(el).animationName),
      ).toBe("none");
      await expect(leaf).not.toBeVisible();
    } else
      expect(
        await leaf.evaluate((el) =>
          el.getAnimations().some((a) => a.playState === "running"),
        ),
      ).toBe(true);
    await expect(page.getByLabel("Your educated guess")).toBeEditable({
      timeout: 3000,
    });
    await page
      .getByLabel("Your educated guess")
      .fill("384400", { timeout: 3000 });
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
    state.resetLabel =
      loads === 1 ? "midnight Pacific Time" : "midnight Test Time";
    await route.fulfill({ response, json: state });
  });
  await page.goto("/");
  await expect(
    page.getByText("New lineup at midnight Pacific Time."),
  ).toBeVisible();
  await expect(page.getByText("New lineup at midnight Test Time.")).toBeVisible(
    { timeout: 5000 },
  );
  expect(loads).toBe(2);
});
