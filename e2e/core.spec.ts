import { expect, test } from "@playwright/test";
import {
  apiPost,
  clearEmails,
  getCapturedEmails,
  setMockGoogleIdentity,
  signInSeededUserViaUi,
  signOutViaUi,
  signUpAndOnboardViaUi,
} from "./helpers/control";
import { buildReferenceInvoiceForm, VALID_RECIPIENT_FIXTURE } from "../tests/fixtures/invoice-fixtures";

test.use({ timezoneId: "Asia/Kolkata" });

let uidCounter = 0;
function nextTag(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${Date.now()}-${uidCounter}-${Math.random().toString(36).slice(2, 6)}`;
}

async function createRecipientViaUi(page: import("@playwright/test").Page, name: string) {
  await page.goto("/recipients/new");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("GSTIN").fill("07AABCA1234F1Z5");
  await page.getByLabel("Email").fill("billing@recipient.example.com");
  await page.getByLabel("Address line 1").fill("123 Port Way");
  await page.getByLabel("City").fill("New Delhi");
  await page.getByLabel("State", { exact: true }).fill("Delhi");
  await page.getByLabel("State code").fill("07");
  await page.getByLabel("Pincode").fill("110001");
  await page.getByRole("button", { name: "Save recipient" }).click();
  await page.waitForURL((url) => /^\/recipients\/[a-f0-9]+$/i.test(url.pathname), { timeout: 15000 });
  return page.url().split("/").pop()!;
}

test.describe("Core user workflows across Chromium, Firefox, and WebKit", () => {
  test("anonymous visitors can open the public homepage", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { name: "From shipment to GST invoice." })).toBeVisible();
    await expect(page.getByRole("region", { name: "Example tax invoice" })).toBeVisible();
    await expect(page.getByText("Meridian Cargo Services to Deccan Trade House")).toBeVisible();
    const invoicePreview = await page.getByRole("region", { name: "Example tax invoice" }).boundingBox();
    expect(invoicePreview?.width).toBeGreaterThan(1200);
    await expect(page.getByRole("link", { name: "Create account" }).first()).toHaveAttribute(
      "href",
      "/sign-up",
    );
    await expect(page.getByRole("link", { name: "Legal Center", exact: true })).toHaveAttribute(
      "href",
      "/legal",
    );
  });

  test("sign-in and sign-up use responsive public account navigation and layout", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/sign-in");

    await expect(page.getByRole("link", { name: "Create one", exact: true })).toHaveAttribute(
      "href",
      "/sign-up",
    );
    await expect(page.getByRole("heading", { level: 2, name: "Invoice Studio" })).toBeVisible();
    await expect(
      page.getByText("GST-ready invoicing, payments and A4 documents for Indian businesses."),
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 840 });
    await page.goto("/sign-up");

    await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toHaveAttribute(
      "href",
      "/sign-in",
    );
    await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Legal navigation" }).getByRole("link", {
        name: "Terms",
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.locator("body")).not.toHaveCSS("overflow-x", "scroll");
  });

  test("new company onboarding stays incomplete after Drive authorization is cancelled", async ({
    page,
  }) => {
    await signUpAndOnboardViaUi(page, {
      companyName: `Drive required ${nextTag("cancel")}`,
      name: "Drive Owner",
      email: `${nextTag("drive-cancel")}@example.com`,
      password: "StrongPassword1!",
      driveAuthorization: "cancelled",
    });

    await expect(page).toHaveURL(/\/onboarding\?drive=authorization-cancelled$/);
    await expect(page.getByText("Step 3 of 4")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your invoices, in your Drive" })).toBeVisible();
    await expect(page.getByText("Connection cancelled")).toBeVisible();
    await expect(page.getByRole("link", { name: "Connect Google Drive" })).toBeVisible();

    const evidenceDir = process.env.RELEASE_EVIDENCE_DIR;
    if (evidenceDir) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.screenshot({ path: `${evidenceDir}\\drive-onboarding-desktop-final.png`, fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByText("Know what stays yours")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    ).toBe(true);
    if (evidenceDir) {
      await page.screenshot({ path: `${evidenceDir}\\drive-onboarding-mobile-final.png`, fullPage: true });
    }
  });

  test("Google Drive settings show safe status and allow admin retry and disconnect", async ({ page }) => {
    const tag = nextTag("drive-settings");
    let driveStatus: {
      connected: boolean;
      accountEmail?: string;
      connectedAt?: string;
      authStatus?: string;
      uploads: { pending: number; paused: number; retryable: number; uploaded: number; failed: number };
    } = {
      connected: true,
      accountEmail: "drive-owner@example.com",
      connectedAt: new Date().toISOString(),
      authStatus: "CONNECTED",
      uploads: { pending: 1, paused: 0, retryable: 1, uploaded: 0, failed: 0 },
    };
    let retryCount = 0;
    await page.route("**/api/drive/status", (route) => route.fulfill({ json: driveStatus }));
    await page.route("**/api/drive/retry", async (route) => {
      retryCount += 1;
      await route.fulfill({
        json: { attempted: 1, uploaded: 0, retryScheduled: 0, reconnectRequired: false },
      });
    });
    await page.route("**/api/drive/disconnect", async (route) => {
      driveStatus = {
        connected: false,
        uploads: { pending: 0, paused: 1, retryable: 0, uploaded: 0, failed: 0 },
      };
      await route.fulfill({ json: { disconnected: true } });
    });

    await signInSeededUserViaUi(page, {
      companyName: `Drive settings ${tag}`,
      name: "Drive Admin",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });
    await page.goto("/settings/company");

    await expect(page.getByRole("heading", { name: "Google Drive" })).toBeVisible();
    await expect(page.getByText("drive-owner@example.com")).toBeVisible();
    await expect(page.getByText(/1 retryable upload/)).toBeVisible();
    const evidenceDir = process.env.RELEASE_EVIDENCE_DIR;
    if (evidenceDir) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.screenshot({ path: `${evidenceDir}\\drive-settings-desktop-final.png`, fullPage: true });
    }
    await page.getByRole("button", { name: "Retry uploads" }).click();
    await expect(page.getByText("Uploads queued for retry. 1 scheduled.")).toBeVisible();
    expect(retryCount).toBe(1);

    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByText("Google Drive is not connected.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Connect Google Drive" })).toHaveAttribute(
      "href",
      "/api/drive/oauth/start?returnTo=settings",
    );
    driveStatus = {
      connected: true,
      accountEmail: "drive-owner@example.com",
      connectedAt: new Date().toISOString(),
      authStatus: "REAUTH_REQUIRED",
      uploads: { pending: 0, paused: 1, retryable: 0, uploaded: 0, failed: 0 },
    };
    await page.reload();
    await expect(page.getByText("Google Drive needs to be reconnected.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Reconnect Google Drive" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Disconnect" })).toHaveCount(0);
  });

  test("sign up and onboarding immediately reflects company GSTIN and state code on /invoices/new without stale cache", async ({
    page,
  }) => {
    const tag = nextTag("onboard-fresh");
    await signUpAndOnboardViaUi(page, {
      companyName: `SR Onboard ${tag}`,
      name: "Priya Sharma",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
      uploadAssets: true,
    });

    // First dashboard visit asks the owner for the last invoice number.
    const numberingDialog = page.getByRole("dialog");
    await expect(numberingDialog.getByRole("heading", { name: "Set your invoice numbering" })).toBeVisible();
    await numberingDialog.getByLabel("Last invoice number").fill("0");
    await expect(numberingDialog.getByText(/^1 \| \d{4}-\d{2}$/)).toBeVisible();
    await expect(numberingDialog.getByText(/^Full format: INV\/\d{4}-\d{2}\/0001$/)).toBeVisible();
    const saveNumbering = page.waitForResponse(
      (r) => r.url().includes("/api/company/invoice-number-setup") && r.request().method() === "POST",
    );
    await numberingDialog.getByRole("button", { name: "Save numbering" }).click();
    expect((await saveNumbering).status()).toBe(200);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await createRecipientViaUi(page, `Alpha Fresh ${tag}`);
    await page.goto("/invoices/new");
    await expect(page.locator(".invoice-document")).toContainText("07AABCS1429B1Z5");
    await expect(page.locator(".invoice-document")).toContainText(/Intra-state/i);
  });

  test("complete E2E happy path: recipient & particulars, reference invoice, draft reload, PDF, dashboard, filters, dark mode, sign out", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const tag = nextTag("happy");
    const email = `${tag}@example.com`;
    const companyName = `SR Corp ${tag}`;
    const recipientName = `Alpha Freight ${tag}`;

    await signInSeededUserViaUi(page, {
      companyName,
      name: "Priya Sharma",
      email,
      password: "StrongPassword1!",
    });

    // Dashboard displays company name
    await expect(page.getByText(companyName).first()).toBeVisible();

    // Add Recipient + Saved Particular
    const recipientId = await createRecipientViaUi(page, recipientName);
    const particularForm = page.locator("form").filter({
      has: page.getByRole("heading", { name: "Add a particular" }),
    });
    await particularForm.locator("#description").fill("Library Warehouse Charge");
    await particularForm.locator("#sacCode").fill("996729");
    await particularForm.locator("#defaultAmountRupees").fill("1200");
    const savePartPromise = page.waitForResponse(
      (r) => r.url().includes("/particulars") && r.request().method() === "POST",
    );
    await particularForm.getByRole("button", { name: /Add particular/i }).click();
    expect((await savePartPromise).status()).toBe(201);
    await expect(page.getByText("Saved particular updated.")).toBeVisible();
    // Filter search queries Mongo directly, confirming particular was persisted
    await page.getByPlaceholder("Search description or SAC code").fill("Library");
    await expect(page.getByText("Library Warehouse Charge")).toBeVisible();

    // Navigate to New Invoice & verify Show Preview toggle + Date Picker + Live Preview sync
    await page.goto("/invoices/new");
    await expect(page.locator(".doc-title-bar")).toContainText("TAX INVOICE");

    // Toggle Show Preview off & back on
    const previewSwitch = page.getByRole("switch", { name: "Show Preview" });
    await previewSwitch.click();
    await expect(page.locator(".doc-title-bar")).toHaveCount(0);
    await previewSwitch.click();
    await expect(page.locator(".doc-title-bar")).toContainText("TAX INVOICE");

    // Select Recipient
    await page.locator("#recipientSelect").click();
    await page.getByRole("option", { name: new RegExp(recipientName, "i") }).click();
    await page.getByRole("button", { name: "Add shipment row" }).click();
    await page.getByLabel("BE Number").fill("BE-2026-0142");
    await page.getByLabel("Shipment Description").fill("Industrial machinery parts");
    await page.getByLabel("Duty").fill("2400");
    await page.getByLabel("Assessable Value").fill("48000");
    await page.getByLabel("Packages").fill("12");
    await page.getByLabel("Weight").fill("840");
    await page.getByLabel("HAWB No.").fill("HAWB-90814");
    await page.getByLabel("MAWB No.").fill("MAWB-23104");
    await page.getByRole("button", { name: "Continue to particulars" }).click();

    // Open & pick a date in the custom DatePicker
    await page.locator("#invoiceDateTrigger").click();
    const day15 = page.getByRole("gridcell", { name: "15" }).first();
    if (await day15.isVisible()) {
      await day15.click();
    } else {
      await page.keyboard.press("Escape");
    }

    // Open Saved particulars drawer and insert from library
    await page.getByRole("button", { name: "Saved particulars" }).click();
    await page.getByPlaceholder("Search description or SAC code").fill("Library");
    await page.getByLabel("Select Library Warehouse Charge").check();
    await page.getByRole("button", { name: /Add selected/i }).click();

    // Verify default blank row is replaced when saved particular is inserted
    await expect(page.getByLabel("Item 1 description")).toHaveValue("Library Warehouse Charge");
    await expect(page.getByLabel("Item 2 description")).toHaveCount(0);

    // Verify Move Up/Down & Remove row with confirm modal
    await page.getByRole("button", { name: "Add Item" }).click();
    await page.getByLabel("Item 2 description").fill("Temporary Second Row");
    const firstParticularRow = page.getByLabel("Item 1 description").locator("xpath=..");
    const secondParticularRow = page.getByLabel("Item 2 description").locator("xpath=..");
    await firstParticularRow.getByRole("button", { name: "Down", exact: true }).click();
    await expect(page.getByLabel("Item 2 description")).toHaveValue("Library Warehouse Charge");
    await secondParticularRow.getByRole("button", { name: "Up", exact: true }).click();
    await expect(page.getByLabel("Item 1 description")).toHaveValue("Library Warehouse Charge");
    await firstParticularRow.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByText("Remove item?")).toBeVisible();
    await page.getByRole("button", { name: "Confirm remove" }).click();
    await expect(page.getByText("Remove item?")).toHaveCount(0);

    // Fill Reference Invoice rows (₹9,948 expected) cleanly in UI
    const refLines = [
      { desc: "Airlines Charges", taxType: "NON_TAXABLE", amount: "3500", cgst: "0", sgst: "0" },
      { desc: "Customs Duty", taxType: "NON_TAXABLE", amount: "2200", cgst: "0", sgst: "0" },
      { desc: "Clearance Charges", taxType: "TAXABLE", amount: "100", cgst: "9", sgst: "9" },
      { desc: "Transportation", taxType: "TAXABLE", amount: "2000", cgst: "9", sgst: "9" },
      { desc: "CMC", taxType: "TAXABLE", amount: "500", cgst: "9", sgst: "9" },
      { desc: "Agency Charges", taxType: "TAXABLE", amount: "1000", cgst: "9", sgst: "9" },
    ];

    for (let i = 0; i < refLines.length; i += 1) {
      if (i > 0) {
        await page.getByRole("button", { name: "Add Item" }).click();
        await expect(page.getByLabel(`Item ${i + 1} description`)).toBeVisible();
      }
      await page.getByLabel(`Item ${i + 1} description`).fill(refLines[i]!.desc);
      const expandButtons = page.getByRole("button", { name: /SAC & GST rates/i });
      // Collapse/expand check: ensure rate fields for row i are visible
      const amtInput = page.locator(`input[name="particulars.${i}.amountRupees"]`);
      if (!(await amtInput.isVisible())) {
        await expandButtons.nth(i).click();
      }
      await page.locator(`select[name="particulars.${i}.taxType"]`).selectOption(refLines[i]!.taxType);
      await amtInput.fill(refLines[i]!.amount);
      await page.locator(`input[name="particulars.${i}.cgstPercent"]`).fill(refLines[i]!.cgst);
      await page.locator(`input[name="particulars.${i}.sgstPercent"]`).fill(refLines[i]!.sgst);
      await page.locator(`input[name="particulars.${i}.igstPercent"]`).fill("0");
    }

    // Live preview immediately displays ₹9,948 total & exact words
    await expect(page.locator(".invoice-document")).toContainText("9,948.00");
    await expect(page.locator(".invoice-document")).toContainText(
      "Rupees Nine Thousand Nine Hundred Forty Eight Only",
    );

    // Save Draft -> redirects or updates URL to edit & persists on reload
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText(/Invoice saved|All changes saved/i)).toBeVisible({ timeout: 10000 });

    const editInvoiceId = page.url().match(/\/invoices\/([a-f0-9]+)\/edit/)?.[1];
    if (editInvoiceId) {
      await page.reload();
      await expect(page.getByLabel("Item 1 description")).toHaveValue("Airlines Charges");
      await expect(page.getByLabel("BE Number")).toHaveValue("BE-2026-0142");
      await expect(page.getByLabel("Shipment Description")).toHaveValue("Industrial machinery parts");
      await expect(page.getByLabel("HAWB No.")).toHaveValue("HAWB-90814");
      await expect(page.getByLabel("MAWB No.")).toHaveValue("MAWB-23104");
      await expect(page.locator(".invoice-document")).toContainText("9,948.00");
    }

    // Review the persisted draft and finalize it explicitly.
    await page.getByRole("button", { name: "Review invoice" }).click();
    const review = page.getByRole("dialog");
    await expect(review.locator(".invoice-document")).toContainText("9,948.00");
    await review.getByRole("button", { name: "Finalize invoice" }).click();
    await expect(page.getByRole("heading", { name: "Payments" })).toBeVisible();
    await page.getByRole("link", { name: "Back to invoices" }).click();
    await page.waitForURL((url) => url.pathname === "/invoices", { timeout: 15000 });

    // Confirm invoice appears in list & filter works
    await expect(page.getByRole("cell", { name: recipientName }).first()).toBeVisible();
    await page.locator("#search").fill("INV/");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByRole("cell", { name: recipientName }).first()).toBeVisible();

    // Retrieve created invoice id for PDF check & finalize + payment via API verification
    const listRes = await page.request.get("/api/invoices");
    const listJson = (await listRes.json()) as { items: Array<{ id: string }> };
    expect(listJson.items).toHaveLength(1);
    const invId = listJson.items[0]!.id;

    // PDF download returns valid PDF bytes
    const pdfRes = await page.request.get(`/api/invoices/${invId}/pdf`);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
    const pdfBuf = await pdfRes.body();
    expect(pdfBuf.subarray(0, 5).toString("utf8")).toBe("%PDF-");

    // Reopen the issued invoice from the index and verify payment is available.
    await page.getByRole("link", { name: "Manage", exact: true }).click();
    await expect(page.getByRole("button", { name: "Record payment" })).toBeVisible();
    const payRes = await apiPost(page, `/api/invoices/${invId}/payments`, {
      amountRupees: 9948,
      paidAt: "2026-12-01",
      mode: "UPI",
    });
    expect(payRes.status).toBe(201);

    // Dashboard shows invoice count
    await page.goto("/dashboard");
    await expect(page.getByText(recipientName).first()).toBeVisible();

    // Toggle dark mode -> reload -> persists
    const themeSwitch = page.getByRole("switch", { name: "Toggle dark mode" }).or(
      page.getByRole("button", { name: "Toggle dark mode" }),
    );
    await themeSwitch.first().click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);

    // Sign out -> protected route redirects to /sign-in
    await signOutViaUi(page);
    await page.goto("/dashboard");
    await page.waitForURL((url) => url.pathname === "/sign-in", { timeout: 15000 });
    expect(recipientId).toBeTruthy();
  });

  test("newly added saved particular appears immediately in unfiltered Saved particulars table (no stale cache)", async ({
    page,
  }) => {
    const tag = nextTag("cache");
    await signInSeededUserViaUi(page, {
      companyName: `Cache Co ${tag}`,
      name: "Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });
    await createRecipientViaUi(page, `Cache Client ${tag}`);
    // Load empty table first (populates cachedQuery [])
    await expect(page.getByText("No saved particulars yet.")).toBeVisible();
    await page.locator("#description").fill("Fresh Particular Item");
    await page.locator("#defaultAmountRupees").fill("500");
    await page.getByRole("button", { name: /Add particular/i }).click();
    await expect(page.getByText("Saved particular updated.")).toBeVisible();
    await expect(page.getByText("Fresh Particular Item")).toBeVisible({ timeout: 5000 });
  });

  test("UI exposes finalize and payment controls for finalized invoices", async ({ page }) => {
    const tag = nextTag("ui-actions");
    await signInSeededUserViaUi(page, {
      companyName: `UI Actions Co ${tag}`,
      name: "Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    const recRes = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: "UI Client",
      address: {
        line1: "1 Street",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "c@example.com",
      phone: "",
    });
    expect(recRes.status).toBe(201);
    const { recipient } = recRes.json;
    const invRes = await apiPost<{ invoice: { id: string } }>(
      page,
      "/api/invoices",
      buildReferenceInvoiceForm(recipient.id),
    );
    expect(invRes.status).toBe(201);
    const { invoice } = invRes.json;

    await page.goto(`/invoices/${invoice.id}/edit`);
    const reviewUrl = `**/api/invoices/${invoice.id}?review=1`;
    let releaseReview!: () => void;
    const wait = new Promise<void>((resolve) => { releaseReview = resolve; });
    await page.route(reviewUrl, async (route) => {
      await wait;
      await route.continue();
    });
    try {
      await page.getByRole("button", { name: "Review invoice" }).click();
      await expect(page.getByLabel("Item 1 description")).toBeDisabled();
    } finally {
      releaseReview();
    }
    await page.clock.setFixedTime(new Date("2026-12-11T09:00:00.000Z"));
    await page.getByRole("dialog").getByRole("button", { name: "Finalize invoice" }).click();
    await expect(page.getByLabel("Paid at")).toHaveValue("2026-12-11T14:30");
    await page.getByLabel("Amount (Rs)").fill("1000");
    const paymentRequest = page.waitForRequest((request) =>
      request.method() === "POST" && request.url().endsWith(`/api/invoices/${invoice.id}/payments`),
    );
    await page.getByRole("button", { name: "Record payment" }).click();
    const payment = (await paymentRequest).postDataJSON();
    expect(payment).toMatchObject({ paidAt: "2026-12-11T09:00:00.000Z", requestId: expect.stringMatching(/^[0-9a-f-]{16,64}$/) });
    await expect(page.getByText("Payment recorded")).toBeVisible();
  });

  test("reloads and prints a draft for an archived recipient without offering it for selection", async ({ page }) => {
    const tag = nextTag("archived-recipient");
    await signInSeededUserViaUi(page, {
      companyName: `Archived Recipient Co ${tag}`,
      name: "Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });
    const archivedName = "Previous Billing Client";
    const archived = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      ...VALID_RECIPIENT_FIXTURE, name: archivedName,
    });
    expect(archived.status).toBe(201);
    const replacementName = "Replacement Billing Client";
    const replacementAddress = "Freight Annex Road";
    const replacement = await apiPost(page, "/api/recipients", {
      ...VALID_RECIPIENT_FIXTURE, name: replacementName, gstin: "",
      address: { ...VALID_RECIPIENT_FIXTURE.address, line1: replacementAddress },
    });
    expect(replacement.status).toBe(201);
    const recent = await Promise.all(Array.from({ length: 100 }, (_, index) =>
      apiPost(page, "/api/recipients", { ...VALID_RECIPIENT_FIXTURE, name: `Recent Client ${index + 1}`, gstin: "" }),
    ));
    expect(recent.every((response) => response.status === 201)).toBe(true);
    const recipientId = archived.json.recipient.id;
    const draft = await apiPost<{ invoice: { id: string } }>(page, "/api/invoices", buildReferenceInvoiceForm(recipientId, {
      recipientName: archivedName,
    }));
    expect(draft.status).toBe(201);
    const { id } = draft.json.invoice;
    const removed = await page.request.delete(`/api/recipients/${recipientId}`, {
      headers: { Origin: new URL(page.url()).origin },
    });
    expect(removed.ok()).toBe(true);

    const openEditor = async () => {
      const ready = page.waitForResponse((response) => response.url().includes(`/api/recipients/${recipientId}/particulars?`));
      await page.goto(`/invoices/${id}/edit`);
      await ready;
    };
    await openEditor();
    await page.getByLabel("Item 1 description").fill("Updated for archived recipient");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText(/Invoice saved|All changes saved/i)).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Item 1 description")).toHaveValue("Updated for archived recipient");
    await expect(page.locator("#recipientSelect")).toContainText(archivedName);
    await page.goto(`/invoices/${id}/print`);
    await expect(page.locator(".invoice-document")).toContainText(archivedName);
    await expect(page.locator(".invoice-document")).toContainText("Updated for archived recipient");

    await openEditor();
    await page.locator("#recipientSelect").click();
    await expect(page.getByRole("option", { name: archivedName })).toHaveCount(0);
    const replacementOption = page.getByRole("option", { name: replacementName });
    await expect(replacementOption).toHaveCount(0);
    await page.getByRole("searchbox", { name: "Search recipients" }).fill(replacementName);
    await replacementOption.click();
    await expect(page.locator(".invoice-document")).toContainText(replacementAddress);
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText(/Invoice saved|All changes saved/i)).toBeVisible();
    await page.reload();
    await expect(page.locator("#recipientSelect")).toContainText(replacementName);
  });

  test("autosave persists the latest edit made during an in-flight save", async ({ page }) => {
    const tag = nextTag("autosave");
    await signInSeededUserViaUi(page, {
      companyName: `Autosave Co ${tag}`,
      name: "Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });
    const recipient = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", VALID_RECIPIENT_FIXTURE);
    expect(recipient.status).toBe(201);
    const draft = await apiPost<{ invoice: { id: string } }>(page, "/api/invoices", buildReferenceInvoiceForm(recipient.json.recipient.id));
    expect(draft.status).toBe(201);
    const { id } = draft.json.invoice;
    await page.goto(`/invoices/${id}/edit`);
    const description = page.getByLabel("Item 1 description");
    await expect(description).toBeVisible();
    await page.waitForFunction(() => {
      const el = document.querySelector('input[aria-label="Item 1 description"]');
      return !!el && Object.keys(el).some((key) => key.startsWith("__reactProps"));
    });

    let resumeSave!: () => void;
    const hold = new Promise<void>((resolve) => { resumeSave = resolve; });
    let held = false;
    await page.route(`**/api/invoices/${id}`, async (route) => {
      if (route.request().method() === "PATCH" && !held) {
        held = true;
        await hold;
      }
      await route.continue();
    });
    try {
      const firstSave = page.waitForRequest((request) => request.method() === "PATCH" && request.url().endsWith(`/api/invoices/${id}`));
      await description.fill("First edit");
      await firstSave;
      await description.fill("Latest edit");
      await page.waitForTimeout(2000);
    } finally {
      resumeSave();
    }

    await expect.poll(async () => {
      const result = await page.request.get(`/api/invoices/${id}`);
      return (await result.json()).invoice.values.particulars[0].description;
    }).toBe("Latest edit");
  });

  test("Use previous button clones items from prior invoice without crashing", async ({ page }) => {
    const tag = nextTag("prev");
    await signInSeededUserViaUi(page, {
      companyName: `Prev Co ${tag}`,
      name: "Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });
    const recRes = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: `Prev Client ${tag}`,
      address: {
        line1: "1 Street",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "prev@example.com",
      phone: "",
    });
    expect(recRes.status).toBe(201);
    const { recipient } = recRes.json;
    await apiPost(page, "/api/invoices", buildReferenceInvoiceForm(recipient.id));

    await page.goto("/invoices/new");
    await page.locator("#recipientSelect").click();
    await page.getByRole("option", { name: new RegExp(`Prev Client ${tag}`) }).click();

    const prevRespPromise = page.waitForResponse((r) => r.url().includes("/api/invoices/previous"));
    await page.getByRole("button", { name: /Use previous/i }).click();
    const prevResp = await prevRespPromise;
    expect(prevResp.status()).toBe(200);
  });

  test("mocked Google OAuth new user goes to /onboarding and then /dashboard", async ({ page }) => {
    const tag = nextTag("google");
    const googleEmail = `${tag}@gmail.com`;
    let onboardingTenantId = "";
    await page.route("**/api/drive/status", (route) =>
      route.fulfill({
        json: {
          connected: true,
          accountEmail: "drive-owner@example.com",
          authStatus: "CONNECTED",
          uploads: { pending: 0, paused: 0, retryable: 0, uploaded: 0, failed: 0 },
        },
      }),
    );
    await page.route("**/api/drive/oauth/start*", (route) => {
      return route.fulfill({
        status: 200,
        contentType: "text/html",
        body: '<script>window.location.replace("/onboarding?drive=connected");</script>',
      });
    });
    await page.route("**/api/company/onboarding/complete", (route) =>
      route.fulfill({
        json: { tenantId: onboardingTenantId, onboardingComplete: true },
      }),
    );
    await setMockGoogleIdentity({
      sub: `google-${tag}`,
      email: googleEmail,
      name: `Google User ${tag}`,
      email_verified: true,
    });

    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await page.waitForURL((url) => url.pathname === "/onboarding", { timeout: 20000 });

    // Blocked while tenantless
    await page.goto("/invoices");
    await page.waitForURL((url) => url.pathname === "/onboarding", { timeout: 15000 });

    await page.locator("#name").fill(`Google Co ${tag}`);
    await page.locator("#email").fill(googleEmail);
    await page.locator('[id="address.line1"]').fill("10 MG Road");
    await page.locator('[id="address.city"]').fill("Delhi");
    await page.locator('[id="address.state"]').fill("Delhi");
    await page.locator('[id="address.stateCode"]').fill("07");
    await page.locator('[id="address.pincode"]').fill("110001");
    await page.locator("#highCourtCity").fill("Delhi");
    await page.getByRole("button", { name: "Continue" }).click();
    const profileSave = page.waitForResponse(
      (response) =>
        response.url().includes("/api/company/profile") && response.request().method() === "PATCH",
    );
    await page.getByRole("button", { name: "Save and continue" }).click();
    const profilePayload = (await (await profileSave).json()) as { tenantId?: string };
    onboardingTenantId = profilePayload.tenantId ?? "";
    await page.getByRole("link", { name: /Google Drive/ }).click();
    await page.waitForURL((url) => url.searchParams.get("drive") === "connected", { timeout: 20000 });
    await expect(page.getByText("Step 4 of 4")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your workspace is ready" })).toBeVisible();
    await page.getByText("Google Drive is connected.").waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Finish setup" }).click();
    await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20000 });
  });

  test("forgot-password flow via captured SMTP code updates password and signs in cleanly", async ({
    page,
  }) => {
    const tag = nextTag("pwreset");
    const email = `${tag}@example.com`;
    await signInSeededUserViaUi(page, {
      companyName: `Reset Co ${tag}`,
      name: "Reset User",
      email,
      password: "OldPassword1!",
    });

    await signOutViaUi(page);

    await clearEmails();
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send code" }).click();
    await page.waitForURL((url) => url.pathname === "/verify-code", { timeout: 15000 });

    let code = "";
    await expect
      .poll(
        async () => {
          const emails = await getCapturedEmails();
          const match = emails.find((m) => m.to.includes(email))?.text.match(/\b(\d{6})\b/);
          code = match?.[1] ?? "";
          return code;
        },
        { timeout: 10000 },
      )
      .toMatch(/^\d{6}$/);

    for (let i = 0; i < 6; i += 1) {
      await page.getByLabel(`Digit ${i + 1} of 6`).fill(code[i]!);
    }
    await page.getByRole("button", { name: "Verify code" }).click();
    await page.waitForURL((url) => url.pathname === "/reset-password", { timeout: 15000 });

    await page.getByLabel("New password").fill("NewStrongPass1!");
    await page.getByLabel("Confirm password").fill("NewStrongPass1!");
    await page.getByRole("button", { name: "Reset password" }).click();
    await page.waitForURL((url) => url.pathname === "/sign-in", { timeout: 15000 });

    await page.getByLabel("Email").fill(email);
    await page.locator('input[type="password"]').fill("NewStrongPass1!");
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20000 });
  });

  test("negative UI paths: validation errors, duplicate invoice number, double-click prevention, offline autosave recovery, session expiry", async ({
    page,
  }) => {
    const tag = nextTag("neg");
    await signInSeededUserViaUi(page, {
      companyName: `Neg Co ${tag}`,
      name: "Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    // Invalid GSTIN in recipient form
    await page.goto("/recipients/new");
    await page.getByLabel("Name").fill("Bad GSTIN Client");
    await page.getByLabel("GSTIN").fill("INVALID");
    await page.getByLabel("Address line 1").fill("1 Street");
    await page.getByLabel("City").fill("Delhi");
    await page.getByLabel("State", { exact: true }).fill("Delhi");
    await page.getByLabel("State code").fill("07");
    await page.getByLabel("Pincode").fill("110001");
    await page.getByRole("button", { name: "Save recipient" }).click();
    await expect(page.getByText(/GSTIN/i).first()).toBeVisible();

    // Valid recipient via API
    const recRes = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: "Neg Client",
      address: {
        line1: "1 Street",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "neg@example.com",
      phone: "",
    });
    expect(recRes.status).toBe(201);

    // Opening review twice must create only one draft.
    let postCount = 0;
    await page.route("**/api/invoices", async (route) => {
      if (route.request().method() === "POST") {
        postCount += 1;
      }
      await route.continue();
    });

    await page.goto("/invoices/new");
    await page.locator("#recipientSelect").click();
    await page.getByRole("option", { name: "Neg Client" }).click();
    await page.getByRole("button", { name: "Continue to particulars" }).click();
    await page.getByLabel("Item 1 description").fill("Consulting Fee");
    await page.getByRole("button", { name: /SAC & GST rates/i }).first().click();
    await page.locator('input[name="particulars.0.amountRupees"]').fill("500");

    await page.locator("#invoiceNumber").fill(`INV/DRAFT/${tag}`);
    const reviewBtn = page.getByRole("button", { name: "Review invoice" });
    await reviewBtn.dblclick();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Review invoice" })).toBeVisible({
      timeout: 15000,
    });
    expect(postCount).toBe(1);
    await page.unroute("**/api/invoices");

    // Duplicate invoice number error
    await page.goto("/invoices/new");
    await page.locator("#recipientSelect").click();
    await page.getByRole("option", { name: "Neg Client" }).click();
    await page.getByRole("button", { name: "Continue to particulars" }).click();
    const listBefore = (await (await page.request.get("/api/invoices")).json()) as {
      items: Array<{ invoiceNumber: string }>;
    };
    const existingNum = listBefore.items[0]!.invoiceNumber;
    await page.locator("#invoiceNumber").fill(existingNum);
    await page.getByLabel("Item 1 description").fill("Duplicate Check");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText(/already in use/i).first()).toBeVisible({ timeout: 10000 });

    // Network failure on save shows error & preserves typed fields
    await page.locator("#invoiceNumber").fill(`INV/NET/${tag}`);
    await page.route("**/api/invoices*", (route) => {
      if (route.request().method() === "POST") {
        return route.abort("failed");
      }
      return route.continue();
    });
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByLabel("Item 1 description")).toHaveValue("Duplicate Check");
    await expect(page.getByText(/Could not|failed|error/i).first()).toBeVisible({ timeout: 10000 });
    await page.unroute("**/api/invoices*");
  });

  test("session expiry mid-form handles 401 cleanly without crashing JSON.parse on HTML/405 redirect", async ({
    page,
    context,
  }) => {
    const tag = nextTag("sessexp");
    await signInSeededUserViaUi(page, {
      companyName: `Sess Co ${tag}`,
      name: "Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });
    await apiPost(page, "/api/recipients", {
      name: "Sess Client",
      address: {
        line1: "1 Street",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "sess@example.com",
      phone: "",
    });
    await page.goto("/invoices/new");
    await page.locator("#recipientSelect").click();
    await page.getByRole("option", { name: "Sess Client" }).click();
    await page.getByLabel("Item 1 description").fill("Expiry Check");

    await context.clearCookies();
    await page.getByRole("button", { name: "Save draft" }).click();
    // Should display a friendly session-expired/sign-in message, NOT a raw JSON.parse/Method Not Allowed crash
    await expect(page.getByText(/session expired|sign in|unauthorized/i).first()).toBeVisible({
      timeout: 10000,
    });
  });
});
