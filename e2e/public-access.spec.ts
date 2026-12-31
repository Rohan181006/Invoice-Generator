import { expect, test } from "@playwright/test";

test.describe("approved public account access layout", () => {
  test("places account fields before Google sign-in on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/sign-up");

    const password = page.locator('input[type="password"]').first();
    const google = page.getByRole("button", { name: "Continue with Google" });
    const separator = page.getByRole("separator", { name: "or" });
    const passwordBounds = await password.boundingBox();
    const googleBounds = await google.boundingBox();
    const separatorBounds = await separator.boundingBox();

    expect(passwordBounds).not.toBeNull();
    expect(googleBounds).not.toBeNull();
    expect(separatorBounds).not.toBeNull();
    expect(googleBounds!.y).toBeGreaterThan(passwordBounds!.y);
    expect(separatorBounds!.y).toBeLessThan(googleBounds!.y);
    await expect(page.getByText("or", { exact: true })).toHaveCount(1);
  });

  test("places credential fields before Google sign-in on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/sign-in");

    const password = page.locator('input[type="password"]').first();
    const google = page.getByRole("button", { name: "Continue with Google" });
    const passwordBounds = await password.boundingBox();
    const googleBounds = await google.boundingBox();

    expect(passwordBounds).not.toBeNull();
    expect(googleBounds).not.toBeNull();
    expect(googleBounds!.y).toBeGreaterThan(passwordBounds!.y);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    ).toBe(true);

    const evidenceDir = process.env.RELEASE_EVIDENCE_DIR;
    if (evidenceDir) {
      await page.screenshot({ path: `${evidenceDir}\\sign-in-mobile-final.png`, fullPage: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/sign-in");
      await page.screenshot({ path: `${evidenceDir}\\sign-in-desktop-final.png`, fullPage: true });
      await page.goto("/");
      await page.screenshot({ path: `${evidenceDir}\\home-desktop-final.png`, fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      await page.screenshot({ path: `${evidenceDir}\\home-mobile-final.png`, fullPage: true });
    }
  });
});
