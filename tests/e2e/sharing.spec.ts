import { test, expect } from "./fixtures";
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
    for (const [index, guess] of [
      "500",
      "384400",
      "1386000000",
      "12756",
      "4500000000",
    ].entries()) {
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
      /^BALLPARK IT #\d+\n500 \/ 500\n🎯🎯🎯🎯🎯\nReferences: 0\/5\n/,
    );
    expect(text).toContain(new URL(page.url()).origin+'/?ref=scorecard');
    expect(text).not.toMatch(
      /sunlight|Earth|Moon|1386000000|384400|4500000000/i,
    );
  });
}
