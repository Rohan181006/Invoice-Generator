import { expect, test } from "@playwright/test";
import { apiPost, signInSeededUserViaUi, signUpAndOnboardViaUi } from "./helpers/control";
import { buildReferenceInvoiceForm } from "../tests/fixtures/invoice-fixtures";
import { fillRequiredShipment } from "./helpers/shipment";

function uniqueTag(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

test.describe("Workspace features: onboarding queue, shared particulars, details gate, and recipient statements", () => {
  test("does not preload every workspace route from the dashboard sidebar", async ({ page }) => {
    const tag = uniqueTag("sidebar-prefetch");
    await signInSeededUserViaUi(page, {
      companyName: `Sidebar QA ${tag}`,
      name: "Sidebar Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    const sidebarPrefetches: string[] = [];
    page.on("request", (request) => {
      const pathname = new URL(request.url()).pathname;
      if (pathname === "/payments") {
        sidebarPrefetches.push(pathname);
      }
    });

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Welcome to your workspace" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(sidebarPrefetches).toEqual([]);
  });

  test("new owner completes numbering setup, adds a shared particular, and works through the details gate", async ({
    page,
  }) => {
    const tag = uniqueTag("workspace");
    await signUpAndOnboardViaUi(page, {
      companyName: `Workspace Co ${tag}`,
      name: "Workspace Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    // First dashboard visit: forced numbering setup with a padded full-format preview.
    const numberingDialog = page.getByRole("dialog");
    await expect(numberingDialog.getByRole("heading", { name: "Set your invoice numbering" })).toBeVisible();
    await expect(numberingDialog.getByRole("button", { name: "Close dialog" })).toHaveCount(0);
    await numberingDialog.getByLabel("Last invoice number").fill("0");
    await expect(numberingDialog.getByText(/^1 \| \d{4}-\d{2}$/)).toBeVisible();
    await expect(numberingDialog.getByText(/^Full format: INV\/\d{4}-\d{2}\/0001$/)).toBeVisible();

    const savedNumbering = page.waitForResponse(
      (response) =>
        response.url().includes("/api/company/invoice-number-setup") &&
        response.request().method() === "POST",
    );
    await numberingDialog.getByRole("button", { name: "Save numbering" }).click();
    expect((await savedNumbering).status()).toBe(200);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Later sign-ins / reloads skip the prompt and surface the shared-particulars task.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Welcome to your workspace" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("link", { name: "Add your shared particulars" }).click();
    await page.waitForURL((url) => url.pathname === "/particulars");
    await page.getByRole("button", { name: "Add particular" }).click();
    await expect(page.getByRole("heading", { name: "Add particular" })).toBeVisible();
    await page.locator("#workspace-description").fill("Freight Handling");
    await page.locator("#workspace-sacCode").fill("996719");
    const createdParticular = page.waitForResponse(
      (response) => response.url().includes("/api/particulars") && response.request().method() === "POST",
    );
    await page.getByRole("dialog").getByRole("button", { name: "Add particular" }).click();
    expect((await createdParticular).status()).toBe(201);
    await expect(page.getByRole("cell", { name: "Freight Handling" })).toBeVisible();
    await expect(page.getByText("Particular added.")).toBeVisible();

    // Create a recipient and verify Shipment & GST details gate before amounts.
    const recipientName = `Gate Client ${tag}`;
    const recRes = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: recipientName,
      address: {
        line1: "1 Street",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "gate@example.com",
      phone: "",
    });
    expect(recRes.status).toBe(201);

    await page.goto("/invoices/new");
    const printButton = page.getByRole("button", { name: "Print", exact: true });
    const downloadButton = page.getByRole("button", { name: "Download PDF", exact: true });
    await expect(printButton).toBeDisabled();
    await expect(downloadButton).toBeDisabled();
    await expect(page.getByRole("note")).toContainText(
      "Confirm Shipment & GST details before printing or downloading.",
    );

    await page.locator("#recipientSelect").click();
    await page.getByRole("option", { name: new RegExp(recipientName, "i") }).click();
    const continueButton = page.getByRole("button", { name: "Continue to particulars" });
    await expect(continueButton).toBeDisabled();
    await fillRequiredShipment(page);
    await expect(continueButton).toBeEnabled();

    await page.getByRole("button", { name: /SAC & GST rates/i }).first().click();
    const amountInput = page.locator('input[name="particulars.0.amountRupees"]');
    await expect(amountInput).toBeDisabled();

    await page.getByRole("button", { name: "Shared particulars" }).click();
    await page.getByLabel("Select Freight Handling").check();
    await expect(page.getByRole("button", { name: /Add selected/ })).toBeDisabled();

    await continueButton.click();
    await expect(amountInput).toBeEnabled();
    await page.getByRole("button", { name: /Add selected/ }).click();
    await expect(page.getByLabel("Item 1 description")).toHaveValue("Freight Handling");
    await expect(amountInput).toBeEnabled();

    await amountInput.fill("2500");
    await expect(printButton).toBeEnabled();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText(/Invoice saved|All changes saved/i)).toBeVisible({ timeout: 10000 });

    // Legacy tenant with missing High Court city surfaces the company task and blocks output.
    const profileResponse = await page.request.get("/api/company/profile");
    expect(profileResponse.status()).toBe(200);
    const profileJson = (await profileResponse.json()) as {
      profile: Record<string, unknown>;
    };
    const patchResponse = await page.request.patch("/api/company/profile", {
      headers: { Origin: new URL(page.url()).origin },
      data: { ...profileJson.profile, highCourtCity: "" },
    });
    expect(patchResponse.status()).toBe(200);

    await page.goto("/dashboard");
    await expect(page.getByText("Company settings task")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open Company settings" })).toBeVisible();

    await page.goto("/invoices/new");
    await expect(page.getByRole("button", { name: "Print", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Download PDF", exact: true })).toBeDisabled();
    await expect(page.getByRole("note")).toContainText(
      "Add High Court city in Company settings before printing or downloading.",
    );
  });

  test("recipient page lists active draft and finalized invoices, excludes cancelled, and exposes Excel export", async ({
    page,
  }) => {
    const tag = uniqueTag("statement");
    await signInSeededUserViaUi(page, {
      companyName: `Statement Co ${tag}`,
      name: "Statement Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });
    const recRes = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: `Statement Client ${tag}`,
      address: {
        line1: "1 Street",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "statement@example.com",
      phone: "",
    });
    expect(recRes.status).toBe(201);
    const recipientId = recRes.json.recipient.id;

    const draftNumber = `INV/DRAFT/${tag}`;
    const draftRes = await apiPost<{ invoice: { id: string } }>(
      page,
      "/api/invoices",
      buildReferenceInvoiceForm(recipientId, { invoiceNumber: draftNumber }),
    );
    expect(draftRes.status).toBe(201);

    const finalNumber = `INV/FINAL/${tag}`;
    const finalRes = await apiPost<{ invoice: { id: string } }>(
      page,
      "/api/invoices",
      buildReferenceInvoiceForm(recipientId, { invoiceNumber: finalNumber }),
    );
    expect(finalRes.status).toBe(201);
    expect((await apiPost(page, `/api/invoices/${finalRes.json.invoice.id}/finalize`)).status).toBe(200);

    const cancelledNumber = `INV/CANCELLED/${tag}`;
    const cancelledRes = await apiPost<{ invoice: { id: string } }>(
      page,
      "/api/invoices",
      buildReferenceInvoiceForm(recipientId, { invoiceNumber: cancelledNumber }),
    );
    expect(cancelledRes.status).toBe(201);
    expect(
      (await apiPost(page, `/api/invoices/${cancelledRes.json.invoice.id}/finalize`)).status,
    ).toBe(200);
    expect(
      (
        await apiPost(page, `/api/invoices/${cancelledRes.json.invoice.id}/cancel`, {
          reason: "Duplicate invoice",
        })
      ).status,
    ).toBe(200);

    await page.goto(`/recipients/${recipientId}`);
    await expect(page.getByRole("heading", { name: "Invoice statistics" })).toBeVisible();
    await expect(page.getByText(/1 draft.*1 finalized/)).toBeVisible();
    await expect(page.getByRole("cell", { name: new RegExp(draftNumber) })).toBeVisible();
    await expect(page.getByRole("cell", { name: new RegExp(finalNumber) })).toBeVisible();
    await expect(page.getByText(cancelledNumber)).toHaveCount(0);

    const exportLink = page.getByRole("link", { name: "Export Excel" });
    await expect(exportLink).toHaveAttribute("href", `/api/recipients/${recipientId}/export`);
    const exportRes = await page.request.get(`/api/recipients/${recipientId}/export`);
    expect(exportRes.status()).toBe(200);
    expect(exportRes.headers()["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(exportRes.headers()["content-disposition"]).toContain(".xlsx");
  });
});
