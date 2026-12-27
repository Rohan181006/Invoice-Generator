import { expect, test } from "@playwright/test";
import { apiPost, signInSeededUserViaUi } from "./helpers/control";
import { buildReferenceInvoiceForm } from "../tests/fixtures/invoice-fixtures";

test.describe("recipient payment workspace", () => {
  test("starts with recipient selection and explains the empty state", async ({ page }) => {
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await signInSeededUserViaUi(page, {
      companyName: `Payments E2E ${tag}`,
      name: "Payments Owner",
      email: `payments-${tag}@example.com`,
      password: "StrongPassword1!",
    });

    await page.goto("/payments");
    await expect(page.getByRole("heading", { name: "Payments", exact: true })).toBeVisible();
    await expect(page.getByLabel("Recipient")).toBeVisible();
    await expect(page.getByText("Choose a recipient to review invoices, record a receipt, or apply available credit.")).toBeVisible();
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
    const invoiceCheck = page.getByRole("checkbox", {
      name: `Select invoice ${secondInvoice.json.invoice.invoiceNumber}`,
    });
    await expect(invoiceCheck).toBeVisible();
    await invoiceCheck.check();
    await expect(page.getByLabel("Amount received (₹)")).toBeVisible();
    await expect(page.getByText("Available credit: ₹52.00")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Receipt history" })).toBeVisible();
    await expect(page.getByRole("table").getByText("UPI")).toBeVisible();
    await expect(page.getByRole("button", { name: "Apply credit" })).toBeEnabled();
    await expect(page.getByText("Allocation preview")).toBeVisible();

    await page.getByRole("button", { name: "Apply credit" }).click();
    await expect(page.getByText("Recipient credit applied")).toBeVisible();
    await expect(page.getByText("Available credit: ₹0.00")).toBeVisible();
  });
});
