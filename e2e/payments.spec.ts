import { expect, test } from "@playwright/test";
import { apiPost, signInSeededUserViaUi } from "./helpers/control";
import { buildReferenceInvoiceForm } from "../tests/fixtures/invoice-fixtures";

test.describe("recipient payment workspace", () => {
  test("starts with recipient overview and explains the empty state", async ({ page }) => {
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await signInSeededUserViaUi(page, {
      companyName: `Payments E2E ${tag}`,
      name: "Payments Owner",
      email: `payments-${tag}@example.com`,
      password: "StrongPassword1!",
    });

    await page.goto("/payments");
    await expect(page.getByRole("heading", { name: "Payments", exact: true })).toBeVisible();
    await expect(page.getByText("Record one receipt across one or more invoices.")).toBeVisible();
    await page.getByText("Search and filter recipients").click();
    await expect(page.getByRole("searchbox", { name: "Search recipients" })).toBeVisible();
    await expect(page.getByText("No recipients yet. Add a recipient to start tracking payments.")).toBeVisible();
  });

  test("selects a recipient in the approved payment workspace", async ({ page }) => {
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await signInSeededUserViaUi(page, {
      companyName: `Payments Select ${tag}`,
      name: "Payments Owner",
      email: `payments-select-${tag}@example.com`,
      password: "StrongPassword1!",
    });
    const recipient = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: `Selectable Client ${tag}`,
      address: {
        line1: "1 Payment Road",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "",
      phone: "",
    });
    expect(recipient.status).toBe(201);

    await page.goto("/payments");
    const selector = page.getByRole("combobox", { name: "Recipient", exact: true });
    await expect(selector).toBeVisible();
    await selector.selectOption(recipient.json.recipient.id);
    await expect(page.getByText("No finalized invoices with this recipient.")).toBeVisible();
  });

test("filters recipients, shows payment history, and previews a receipt", async ({ page }) => {
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await signInSeededUserViaUi(page, {
      companyName: `Payments Overview ${tag}`,
      name: "Payments Owner",
      email: `payments-overview-${tag}@example.com`,
      password: "StrongPassword1!",
    });
    const recipient = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: `Overview Client ${tag}`,
      address: {
        line1: "1 Payment Road",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "",
      phone: "",
    });
    expect(recipient.status).toBe(201);
    const invoice = await apiPost<{ invoice: { id: string } }>(
      page,
      "/api/invoices",
      buildReferenceInvoiceForm(recipient.json.recipient.id),
    );
    expect(invoice.status).toBe(201);
    const finalized = await apiPost<{ invoice: { invoiceNumber: string } }>(
      page,
      `/api/invoices/${invoice.json.invoice.id}/finalize`,
    );
    expect(finalized.status).toBe(200);
    await apiPost(page, "/api/payments", {
      recipientId: recipient.json.recipient.id,
      invoiceIds: [invoice.json.invoice.id],
      amountReceivedRupees: 1000,
      paidAt: "2026-12-20T00:00:00.000Z",
      mode: "UPI",
      requestId: `overview-receipt-${tag}`,
    });

    await page.goto("/payments");
    await page.getByText("Search and filter recipients").click();
    await page.getByRole("searchbox", { name: "Search recipients" }).fill(`Overview Client ${tag}`);
    await page.getByLabel("Payment status", { exact: true }).selectOption("PARTIAL");
    const recipientSelect = page.getByRole("combobox", { name: "Recipient", exact: true });
    await expect(recipientSelect).toBeVisible();
    await recipientSelect.selectOption(recipient.json.recipient.id);
    await expect(page.getByRole("cell", { name: finalized.json.invoice.invoiceNumber, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Receipt history" })).toBeVisible();
    await page.getByLabel("Amount received (₹)").fill("500");
    await expect(page.getByRole("heading", { name: "Allocation preview" })).toBeVisible();
    await expect(page.getByText("₹500.00")).toBeVisible();
    await expect(page.getByText("Paid after receipt")).toBeVisible();
    await expect(page.getByText("₹1,500.00", { exact: true })).toBeVisible();
    await page.screenshot({ path: "test-results/payments-desktop-panel.png", fullPage: true });
    await page.route("**/api/payments", async (route) => {
      if (route.request().method() === "POST") {
        await route.fulfill({ status: 201, contentType: "application/json", body: "{}" });
        return;
      }
      await route.continue();
    });
    await page.route("**/api/payments/overview", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Refresh unavailable" }) }),
    );
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByRole("status").getByText("Payment recorded. Reload to refresh totals.")).toBeVisible();
    await expect(page.getByText("Refresh unavailable")).toHaveCount(0);
  });

  test("loads selected recipient invoices and adapts selection to mobile", async ({ page }) => {
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await signInSeededUserViaUi(page, {
      companyName: `Payments E2E ${tag}`,
      name: "Payments Owner",
      email: `payments-selected-${tag}@example.com`,
      password: "StrongPassword1!",
    });

    const createdRecipient = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: `Payments Client ${tag}`,
      address: {
        line1: "1 Payment Road",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "",
      phone: "",
    });
    expect(createdRecipient.status).toBe(201);
    const createdInvoice = await apiPost<{ invoice: { id: string } }>(
      page,
      "/api/invoices",
      buildReferenceInvoiceForm(createdRecipient.json.recipient.id),
    );
    expect(createdInvoice.status).toBe(201);
    const finalizedInvoice = await apiPost<{ invoice: { invoiceNumber: string } }>(
      page,
      `/api/invoices/${createdInvoice.json.invoice.id}/finalize`,
    );
    expect(finalizedInvoice.status).toBe(200);
    const secondDraft = await apiPost<{ invoice: { id: string } }>(
      page,
      "/api/invoices",
      buildReferenceInvoiceForm(createdRecipient.json.recipient.id),
    );
    expect(secondDraft.status).toBe(201);
    const secondInvoice = await apiPost<{ invoice: { invoiceNumber: string } }>(
      page,
      `/api/invoices/${secondDraft.json.invoice.id}/finalize`,
    );
    expect(secondInvoice.status).toBe(200);
    const receipt = await apiPost(page, "/api/payments", {
      recipientId: createdRecipient.json.recipient.id,
      invoiceIds: [createdInvoice.json.invoice.id],
      amountReceivedRupees: 10_000,
      paidAt: "2026-12-10T00:00:00.000Z",
      mode: "UPI",
      requestId: `payments-e2e-${tag}`,
    });
    expect(receipt.status).toBe(201);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`/payments?recipientId=${encodeURIComponent(createdRecipient.json.recipient.id)}`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("combobox", { name: "Recipient", exact: true })).toHaveValue(
      createdRecipient.json.recipient.id,
    );
    const invoiceCheck = page.getByRole("checkbox", {
      name: `Select invoice ${secondInvoice.json.invoice.invoiceNumber}`,
    });
    await expect(invoiceCheck).toBeVisible();
    await invoiceCheck.check();
    await expect(page.getByLabel("Amount received (₹)")).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Selected recipient balance" }).getByText("Available credit: ₹52.00"),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Receipt history" })).toBeVisible();
    await expect(page.getByRole("article").getByText("UPI")).toBeVisible();
    await expect(page.getByRole("button", { name: "Apply credit" })).toBeEnabled();
    await expect(page.getByRole("heading", { name: "Allocation preview" })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    ).toBe(true);
    const historyBounds = await page.getByRole("heading", { name: "Receipt history" }).boundingBox();
    const amountBounds = await page.getByLabel("Amount received (₹)").boundingBox();
    expect(historyBounds).not.toBeNull();
    expect(amountBounds).not.toBeNull();
    expect(historyBounds!.y).toBeLessThan(amountBounds!.y);
    await page.screenshot({ path: "test-results/payments-mobile-sheet.png", fullPage: true });

    await page.getByRole("button", { name: "Apply credit" }).click();
    await expect(page.getByText("Recipient credit applied")).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Selected recipient balance" }).getByText("Available credit: ₹0.00"),
    ).toBeVisible();
  });

  test("ignores stale recipient responses after a faster selection", async ({ page }) => {
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await signInSeededUserViaUi(page, {
      companyName: `Payments Race ${tag}`,
      name: "Payments Owner",
      email: `payments-race-${tag}@example.com`,
      password: "StrongPassword1!",
    });
    async function createRecipient(name: string) {
      const result = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
        name: `${name} ${tag}`,
        address: {
          line1: "1 Payment Road",
          line2: "",
          city: "Delhi",
          state: "Delhi",
          stateCode: "07",
          pincode: "110001",
        },
        gstin: "",
        email: "",
        phone: "",
      });
      expect(result.status).toBe(201);
      return result.json.recipient.id;
    }
    const slowRecipientId = await createRecipient("Slow Recipient");
    const fastRecipientId = await createRecipient("Fast Recipient");
    let releaseSlowResponse: (() => void) | undefined;
    const slowResponseGate = new Promise<void>((resolve) => {
      releaseSlowResponse = resolve;
    });
    await page.route("**/api/payments?recipientId=*", async (route) => {
      const url = new URL(route.request().url());
      const isSlow = url.searchParams.get("recipientId") === slowRecipientId;
      if (isSlow) await slowResponseGate;
      const invoiceId = isSlow ? "slow-invoice" : "fast-invoice";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          recipientId: isSlow ? slowRecipientId : fastRecipientId,
          availableCreditRupees: 0,
          invoices: [{
            id: invoiceId,
            invoiceNumber: isSlow ? "INV-SLOW" : "INV-FAST",
            invoiceDate: "2026-12-20T00:00:00.000Z",
            grandTotalRupees: 100,
            amountPaidRupees: 0,
            balanceDueRupees: 100,
            paymentStatus: "UNPAID",
          }],
          receipts: [],
        }),
      });
    });
    await page.goto("/payments");
    const recipientSelect = page.getByRole("combobox", { name: "Recipient", exact: true });
    await recipientSelect.selectOption(slowRecipientId);
    await recipientSelect.selectOption(fastRecipientId);
    await expect(page.getByRole("cell", { name: "INV-FAST", exact: true })).toBeVisible();
    releaseSlowResponse?.();
    await expect(page.getByRole("cell", { name: "INV-SLOW", exact: true })).toHaveCount(0);
    await expect(page.getByRole("cell", { name: "INV-FAST", exact: true })).toBeVisible();
  });
});
