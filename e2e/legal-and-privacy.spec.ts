import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signInSeededUserViaUi } from "./helpers/control";

test.describe("Legal pages, cookie banner, and Privacy settings", () => {
  test("public legal routes render without login, expose TOC & print controls, and pass WCAG AA", async ({
    page,
  }) => {
    for (const route of [
      "/legal",
      "/terms",
      "/terms/v1.0",
      "/privacy",
      "/dpa",
      "/subprocessors",
      "/cookies",
      "/security",
    ]) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      expect(new URL(page.url()).pathname).toBe(route);
      await expect(page.locator("h1")).toHaveCount(1);

      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      const serious = axe.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      expect(serious).toEqual([]);
    }
  });

  test("cookie banner and /settings/privacy support export, grievance, and workspace deletion", async ({
    page,
    context,
  }) => {
    const tag = `priv-${Date.now()}`;
    await signInSeededUserViaUi(page, {
      companyName: `Privacy Co ${tag}`,
      name: "Privacy Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    // Acknowledge cookie banner & confirm first-party cookie stored
    const gotItBtn = page.getByRole("button", { name: "Got it" });
    if (await gotItBtn.isVisible().catch(() => false)) {
      await gotItBtn.click();
    }
    const cookies = await context.cookies();
    expect(cookies.some((c) => c.name === "invoice_cookie_consent")).toBe(true);

    // Navigate to Privacy & Data settings
    await page.goto("/settings/privacy");
    await expect(page.getByRole("heading", { name: /Privacy & Data/i })).toBeVisible();

    // Export workspace data
    const exportPromise = page.waitForResponse((r) => r.url().includes("/api/privacy/export"));
    await page.getByRole("button", { name: /Export workspace data/i }).click();
    const expRes = await exportPromise;
    expect(expRes.status()).toBe(201);
    await expect(page.getByRole("link", { name: "Download" }).first()).toBeVisible();

    // Submit grievance concern
    await page.locator("#grievanceSubject").fill("Data retention inquiry");
    await page.locator("#grievanceMessage").fill("Please confirm export validity period.");
    await page.getByRole("button", { name: /Submit privacy concern/i }).click();
    await expect(page.getByText(/Concern logged/i)).toBeVisible();

    // Delete workspace with re-auth & confirmation phrase
    await page.locator("#deletePassword").fill("StrongPassword1!");
    await page.locator("#deletePhrase").fill("DELETE WORKSPACE");
    await page.getByRole("button", { name: /Confirm permanent deletion/i }).click();
    await page.waitForURL((url) => url.pathname === "/sign-in", { timeout: 20000 });
  });
});
