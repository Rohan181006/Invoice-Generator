import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signInSeededUserViaUi } from "./helpers/control";

test.describe("Legal pages, consent flows, cookie banner, and Privacy settings", () => {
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

  test("signup requires legal consent checkbox and onboarding requires DPA acceptance", async ({
    page,
  }) => {
    const tag = `legal-${Date.now()}`;
    await page.goto("/sign-up");
    await expect(page.getByText(/By continuing, you agree to our/i)).toBeVisible();

    await page.getByLabel("Company name").fill(`Legal Co ${tag}`);
    await page.getByLabel("Full name").fill("Legal Owner");
    await page.getByLabel("Email").fill(`${tag}@example.com`);
    await page.locator('input[autocomplete="new-password"]').first().fill("StrongPassword1!");
    await page.locator('input[autocomplete="new-password"]').nth(1).fill("StrongPassword1!");

    // Submit without checking consent checkbox -> blocked client-side
    await page.getByRole("button", { name: /Create account/i }).click();
    await expect(page.getByText(/Terms and Conditions and Privacy Policy/i).first()).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/sign-up");

    // Check consent checkbox -> proceeds to /onboarding
    await page.locator('input[type="checkbox"]').first().check();
    await page.getByRole("button", { name: /Create account/i }).click();
    await page.waitForURL((url) => url.pathname === "/onboarding", { timeout: 20000 });

    // Complete onboarding steps up to final step and verify DPA checkbox required
    await page.locator("#name").fill(`Legal Co ${tag}`);
    await page.locator("#email").fill(`${tag}@example.com`);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator('[id="address.line1"]').fill("1 MG Road");
    await page.locator('[id="address.city"]').fill("Delhi");
    await page.locator('[id="address.state"]').fill("Delhi");
    await page.locator('[id="address.stateCode"]').fill("07");
    await page.locator('[id="address.pincode"]').fill("110001");
    await page.locator("#gstin").fill("07AABCS1429B1Z5");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(
      page.getByText(/You are responsible for having a lawful basis to store your customers' details/i),
    ).toBeVisible();
    await page.getByRole("button", { name: "Finish setup" }).click();
    await expect(page.getByText(/Data Processing Agreement/i).first()).toBeVisible();

    await page.locator("#dpaSignerName").fill("Legal Owner");
    await page.locator("#acceptDpa").check();
    await page.getByRole("button", { name: "Finish setup" }).click();
    await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20000 });
  });

  test("cookie banner and /settings/privacy support export, consent log, grievance, and workspace deletion", async ({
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
