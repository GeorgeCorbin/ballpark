import { test, expect, todaysQuestions } from "./fixtures";
for (const native of [true, false]) {
  test(`shares a spoiler-free scorecard using ${native ? "native sharing" : "clipboard fallback"}`, async ({
    page,
  }) => {
    await page.addInitScript(
      ({ native }) => {
        const capture = async (value: string) => {
          (window as unknown as { sharedResult: string }).sharedResult = value;
        };
        Object.defineProperty(navigator, "share", {
          configurable: true,
          value: native
            ? async (data: { text: string }) => capture(data.text)
            : undefined,
        });
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: { writeText: capture },
        });
      },
      { native },
    );
    await page.goto("/");
    await page.getByRole("button", { name: "Play today’s game" }).click();
    await expect(page.getByLabel("Your educated guess")).toBeVisible();
    const questions = await todaysQuestions();
    for (const [index, guess] of questions.map((q) => q.target).entries()) {
      await page.getByLabel("Your educated guess").fill(guess);
      await page.getByRole("button", { name: "Lock in guess" }).click();
      await page
        .getByRole("button", {
          name: index === 4 ? "See my scorecard" : "Next question",
        })
        .click();
    }
    await expect(page.locator(".play-total")).toContainText("500");
    const recorded = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/game") &&
        response.request().postDataJSON()?.action === "share",
    );
    await page.getByRole("button", { name: "Share your scorecard" }).click();
    await recorded;
    await expect(
      page.getByRole("button", { name: "Result shared!" }),
    ).toBeVisible();
    const text = await page.evaluate(
      () => (window as unknown as { sharedResult: string }).sharedResult,
    );
    expect(text).toMatch(
      /^ballparkit\.xyz · [A-Z][a-z]+ \d{1,2}\n\n100🎯 100🎯 100🎯 100🎯 100🎯\n\nFinal score: 500\n\nballparkit\.xyz\/\?ref=scorecard$/,
    );
    // Schemeless link, so Messages shows a plain link rather than a preview card.
    expect(text).not.toMatch(/https?:/);
    // No spoilers: neither the questions nor any multi-digit answer may appear.
    // Ignore the parts already asserted above (date and scores).
    const rest = text
      .replace(/^ballparkit\.xyz · [A-Z][a-z]+ \d{1,2}\n\n.*\n\nFinal score: 500/, "");
    for (const q of questions) {
      expect(text).not.toContain(q.text);
      if (q.target.length >= 3)
        expect(rest).not.toMatch(new RegExp(`\\b${q.target.replace(".", "\\.")}\\b`));
    }
  });
}
