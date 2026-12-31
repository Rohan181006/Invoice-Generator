import fs from "node:fs";
import path from "node:path";
import type { BrowserContext, Page } from "@playwright/test";

export const CTRL_URL = `http://127.0.0.1:${process.env.E2E_CTRL_PORT ?? "4198"}`;
export const APP_ORIGIN = process.env.E2E_BASE_URL ?? `http://localhost:${process.env.E2E_PORT ?? "3299"}`;

export async function apiPost<T = unknown>(
  page: Page,
  pathname: string,
  data?: unknown,
): Promise<{ status: number; json: T }> {
  const res = await page.request.post(pathname, {
    headers: { Origin: APP_ORIGIN },
    data,
  });
  const json = (await res.json().catch(() => ({}))) as T;
  return { status: res.status(), json };
}

export type CapturedEmail = {
  to: string;
  subject: string;
  text: string;
  raw: string;
  receivedAt: string;
};

export async function clearEmails(): Promise<void> {
  await fetch(`${CTRL_URL}/emails/clear`, { method: "POST" });
}

export async function getCapturedEmails(): Promise<CapturedEmail[]> {
  const res = await fetch(`${CTRL_URL}/emails`);
  const body = (await res.json()) as { messages: CapturedEmail[] };
  return body.messages;
}

export async function setMockGoogleIdentity(identity: {
  sub: string;
  email: string;
  name: string;
  email_verified?: boolean;
}): Promise<void> {
  await fetch(`${CTRL_URL}/oidc/identity`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email_verified: true, ...identity }),
  });
}

export async function signInSeededUserViaUi(
  page: Page,
  opts: {
    companyName: string;
    name: string;
    email: string;
    password: string;
    stateCode?: string;
    stateName?: string;
  },
): Promise<void> {
  const seedRes = await fetch(`${CTRL_URL}/seed-user`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
  if (!seedRes.ok) {
    throw new Error(`Seed user failed: ${seedRes.status}`);
  }
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(opts.email);
  await page.locator('input[type="password"]').fill(opts.password);
  await page.getByRole("button", { name: /Sign in/i }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20000 });
}

export async function signOutViaUi(page: Page): Promise<void> {
  const accountBtn = page.locator("aside button", { hasText: /Business Account/i }).first();
  if (await accountBtn.isVisible().catch(() => false)) {
    await accountBtn.click();
  }
  await page.getByRole("button", { name: /Sign out/i }).first().click();
  await page.waitForURL((url) => url.pathname === "/sign-in" || url.pathname === "/login", {
    timeout: 15000,
  });
}

/**
 * Generates a minimal valid 8x8 PNG buffer for logo/signature upload tests without hardcoding fixture files.
 */
export function writeTempTestPng(filename = "qa-test-logo.png"): string {
  // 1x1 valid RGBA PNG
  const pngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  const outDir = path.join(process.cwd(), "test-results", "tmp-assets");
  fs.mkdirSync(outDir, { recursive: true });
  const filePath = path.join(outDir, filename);
  fs.writeFileSync(filePath, Buffer.from(pngBase64, "base64"));
  return filePath;
}

export async function signUpAndOnboardViaUi(
  page: Page,
  opts: {
    companyName: string;
    name: string;
    email: string;
    password: string;
    stateCode?: string;
    stateName?: string;
    uploadAssets?: boolean;
    driveAuthorization?: "complete" | "cancelled";
  },
): Promise<void> {
  let driveConnected = false;
  let onboardingTenantId = "";
  const driveAuthorization = opts.driveAuthorization ?? "complete";
  await page.route("**/api/drive/status", (route) =>
    route.fulfill({
      json: {
        connected: driveAuthorization === "complete",
        ...(driveAuthorization === "complete"
          ? { accountEmail: "drive-owner@example.com", authStatus: "CONNECTED" }
          : {}),
        uploads: { pending: 0, paused: 0, retryable: 0, uploaded: 0, failed: 0 },
      },
    }),
  );
  await page.route("**/api/drive/oauth/start*", (route) => {
    const driveState = driveAuthorization === "complete" ? "connected" : "authorization-cancelled";
    driveConnected = driveAuthorization === "complete";
    return route.fulfill({
      status: 200,
      contentType: "text/html",
      body: `<script>window.location.replace(${JSON.stringify(`/onboarding?drive=${driveState}`)});</script>`,
    });
  });
  await page.route("**/api/company/onboarding/complete", async (route) => {
    await route.fulfill({
      status: driveConnected ? 200 : 409,
      json: driveConnected
        ? { tenantId: onboardingTenantId, onboardingComplete: true }
        : { error: "Connect Google Drive before completing onboarding" },
    });
  });

  await page.goto("/sign-up");
  await page.getByLabel("Company name").fill(opts.companyName);
  await page.getByLabel("Full name").fill(opts.name);
  await page.getByLabel("Email").fill(opts.email);
  await page.locator('input[autocomplete="new-password"]').first().fill(opts.password);
  await page.locator('input[autocomplete="new-password"]').nth(1).fill(opts.password);
  await page.getByRole("button", { name: /Create account/i }).click();
  await page.waitForURL((url) => url.pathname === "/onboarding", { timeout: 20000 });

  // Step 1: Company details
  await page.locator("#name").fill(opts.companyName);
  await page.locator("#email").fill(opts.email);
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: Address & tax
  await page.getByText("Address & tax").waitFor({ state: "visible" });
  await page.locator('[id="address.line1"]').fill("Cargo Complex Road");
  await page.locator('[id="address.city"]').fill("New Delhi");
  await page.locator('[id="address.state"]').fill(opts.stateName ?? "Delhi");
  await page.locator('[id="address.stateCode"]').fill(opts.stateCode ?? "07");
  await page.locator('[id="address.pincode"]').fill("110037");
  await page.locator("#gstin").fill("07AABCS1429B1Z5");
  await page.locator("#highCourtCity").fill(opts.stateName ?? "Delhi");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: Bank & preferences
  await page.getByText("Bank & preferences").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4: Branding (optional upload logo & signature)
  await page.getByText("Branding", { exact: true }).waitFor({ state: "visible" });
  if (opts.uploadAssets) {
    const assetPath = writeTempTestPng(`logo-${Date.now()}.png`);
    const logoUpload = page.locator("#logo-upload");
    if ((await logoUpload.count()) > 0) {
      const up1 = page.waitForResponse((r) => r.url().includes("/api/company/files") && r.request().method() === "POST");
      await logoUpload.setInputFiles(assetPath);
      await up1;
    }
    const sigUpload = page.locator("#signature-upload");
    if ((await sigUpload.count()) > 0) {
      const up2 = page.waitForResponse((r) => r.url().includes("/api/company/files") && r.request().method() === "POST");
      await sigUpload.setInputFiles(assetPath);
      await up2;
    }
  }
  const profileSave = page.waitForResponse(
    (response) => response.url().includes("/api/company/profile") && response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Save and continue" }).click();
  const saveResponse = await profileSave;
  const profilePayload = (await saveResponse.json()) as { tenantId?: string };
  onboardingTenantId = profilePayload.tenantId ?? "";
  await page.getByRole("heading", { name: "Google Drive", exact: true }).waitFor({ state: "visible" });
  await page.getByRole("link", { name: /Google Drive/ }).click();
  await page.waitForURL((url) => url.searchParams.has("drive"), { timeout: 20000 });
  if (driveAuthorization === "cancelled") return;

  const completion = await fetch(`${CTRL_URL}/onboarding/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tenantId: onboardingTenantId }),
  });
  if (!completion.ok) {
    throw new Error(`Complete E2E onboarding fixture failed: ${completion.status}`);
  }
  await page.getByText("Google Drive is connected.").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Finish setup" }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20000 });
}

export async function createSignedUpUserViaApi(
  context: BrowserContext,
  opts: {
    companyName: string;
    name: string;
    email: string;
    password: string;
  },
): Promise<{ page: Page }> {
  const page = await context.newPage();
  await page.goto("/sign-in");
  const signupRes = await page.request.post("/api/auth/signup", {
    data: {
      companyName: opts.companyName,
      name: opts.name,
      email: opts.email,
      password: opts.password,
      confirmPassword: opts.password,
    },
  });
  if (!signupRes.ok()) {
    throw new Error(`API signup failed (${signupRes.status()}): ${await signupRes.text()}`);
  }
  await page.getByLabel("Email").fill(opts.email);
  await page.locator('input[type="password"]').fill(opts.password);
  await page.getByRole("button", { name: /Sign in/i }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard" || url.pathname === "/onboarding", {
    timeout: 20000,
  });
  return { page };
}
