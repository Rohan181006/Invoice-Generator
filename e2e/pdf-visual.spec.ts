import { expect, test } from "@playwright/test";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { apiPost, signInSeededUserViaUi } from "./helpers/control";
import { expectPdfTextNotToContain, expectPdfTextToContain } from "./helpers/pdf-text";
import { buildReferenceInvoiceForm } from "../tests/fixtures/invoice-fixtures";
import { REFERENCE_EXPECTED } from "../tests/fixtures/invoice-fixtures";

async function extractPdfTextPerPage(pdfBuffer: Buffer): Promise<{
  numPages: number;
  pages: Array<{ widthPt: number; heightPt: number; text: string }>;
}> {
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(pdfBuffer) }).promise;
  const pages: Array<{ widthPt: number; heightPt: number; text: string }> = [];
  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const text = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    pages.push({ widthPt: viewport.width, heightPt: viewport.height, text });
  }
  return { numPages: doc.numPages, pages };
}

test.describe("PDF generation, multi-page fidelity, XSS escaping, and visual checks", () => {
  test("verifies 1-row PDF fidelity against DB, 40-row multi-page pagination, long description wrapping, and HTML/XSS escaping", async ({
    page,
  }) => {
    const tag = `pdf-${Date.now()}`;
    const companyName = `SR PDF Exports ${tag}`;
    await signInSeededUserViaUi(page, {
      companyName,
      name: "PDF Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
      stateCode: "36",
      stateName: "Telangana",
    });
    const logo = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 37;
      canvas.height = 29;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#943f58";
      context.fillRect(0, 0, 37, 29);
      context.fillStyle = "#234275";
      context.fillRect(17, 12, 20, 17);
      return canvas.toDataURL("image/png").split(",")[1]!;
    });
    const upload = await page.request.post("/api/company/files?kind=logo", {
      headers: { Origin: new URL(page.url()).origin },
      multipart: {
        file: { name: "pdf-logo.png", mimeType: "image/png", buffer: Buffer.from(logo, "base64") },
      },
    });
    expect(upload.status()).toBe(201);

    const recRes = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: "Global Importers <script>alert(1)</script>",
      address: {
        line1: 'Dock 9 & "Quay" <img src=x onerror=alert(1)>',
        line2: "",
        city: "Hyderabad",
        state: "Telangana",
        stateCode: "36",
        pincode: "500032",
      },
      gstin: "36AABCA1234F1Z5",
      email: "imp@example.com",
      phone: "",
    });
    expect(recRes.status).toBe(201);
    const { recipient } = recRes.json;

    // 1. Single/reference finalized invoice PDF
    const refPayload = buildReferenceInvoiceForm(recipient.id, {
      invoiceNumber: `INV/PDF1/${tag}`,
      recipientName: "Global Importers <script>alert(1)</script>",
    });
    const inv1Res = await apiPost<{ invoice: { id: string } }>(page, "/api/invoices", refPayload);
    expect(inv1Res.status).toBe(201);
    const { invoice: inv1 } = inv1Res.json;
    expect((await apiPost(page, `/api/invoices/${inv1.id}/finalize`)).status).toBe(200);

    const pdf1Res = await page.request.get(`/api/invoices/${inv1.id}/pdf`);
    expect(pdf1Res.status()).toBe(200);
    const pdf1Buffer = await pdf1Res.body();
    const pdf1Parsed = await extractPdfTextPerPage(pdf1Buffer);
    expect(pdf1Parsed.numPages).toBe(1);
    // A4 portrait ~ 595.28 x 841.89 pt
    expect(Math.abs(pdf1Parsed.pages[0]!.widthPt - 595.28)).toBeLessThan(3);
    expect(Math.abs(pdf1Parsed.pages[0]!.heightPt - 841.89)).toBeLessThan(3);

    const p1Text = pdf1Parsed.pages[0]!.text;
    // PDF text extraction may insert a space after a soft hyphen break.
    const normalizeBreaks = (text: string) => text.replace(/-\s+/g, "-");
    expectPdfTextToContain(normalizeBreaks(p1Text), normalizeBreaks(companyName));
    expectPdfTextToContain(p1Text, `INV/PDF1/${tag}`);
    expectPdfTextToContain(p1Text, "Global Importers");
    expect(p1Text).toContain("<script>alert(1)</script>");
    expect(p1Text).toContain("₹");
    const formatExpectedRupees = (paise: number) =>
      `${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
    expectPdfTextToContain(p1Text, formatExpectedRupees(REFERENCE_EXPECTED.totalTaxable));
    expectPdfTextToContain(p1Text, formatExpectedRupees(REFERENCE_EXPECTED.totalNonTaxable));
    expectPdfTextToContain(p1Text, `CGST 9%`);
    expectPdfTextToContain(p1Text, `SGST 9%`);
    expectPdfTextToContain(p1Text, formatExpectedRupees(REFERENCE_EXPECTED.totalCGST));
    expectPdfTextToContain(p1Text, formatExpectedRupees(REFERENCE_EXPECTED.totalSGST));
    expectPdfTextToContain(p1Text, "Grand total");
    expectPdfTextToContain(p1Text, formatExpectedRupees(REFERENCE_EXPECTED.grandTotal));
    expectPdfTextToContain(p1Text, REFERENCE_EXPECTED.amountInWords);
    for (const description of [
      "Documentation Charges",
      "Service Charges",
      "Handling Charges",
      "Clearance Charges",
      "Transportation Charges",
      "Customs Receipted Fee",
    ]) {
      expectPdfTextToContain(p1Text, description);
    }
    const shipmentText = p1Text.toUpperCase();
    for (const label of [
      "BE NUMBER",
      "BE DATE",
      "SHIPMENT DESCRIPTION",
      "DUTY",
      "ASSESSABLE VALUE",
      "PACKAGES",
      "WEIGHT",
      "HAWB NO.",
      "HAWB DATE",
      "MAWB NO.",
      "MAWB DATE",
    ]) {
      expect(shipmentText).toContain(label);
    }
    expectPdfTextToContain(p1Text, "5279533");
    expectPdfTextToContain(p1Text, "24 Nov 2026");
    expectPdfTextToContain(p1Text, "AL Frame");
    expectPdfTextToContain(p1Text, "9,591.00");
    expectPdfTextToContain(p1Text, "19,573.00");
    expectPdfTextToContain(p1Text, "1");
    expectPdfTextToContain(p1Text, "84");
    expectPdfTextToContain(p1Text, "61858660862");

    const documentTask = pdfjsLib.getDocument({ data: new Uint8Array(pdf1Buffer) });
    try {
      const document = await documentTask.promise;
      const operations = await (await document.getPage(1)).getOperatorList();
      const images = operations.fnArray.flatMap((operation, index) =>
        operation === pdfjsLib.OPS.paintImageXObject ? [operations.argsArray[index].slice(1, 3)] : [],
      );
      expect(images).toContainEqual([37, 29]);
    } finally {
      await documentTask.destroy();
    }

    const cachedPdf = await page.request.get(`/api/invoices/${inv1.id}/pdf`);
    expect(cachedPdf.headers()["x-pdf-cache"]).toBe("HIT");
    expect(await cachedPdf.body()).toEqual(pdf1Buffer);

    // Verify /invoices/[id]/print escapes XSS without alert firing & images load cleanly
    let alertTriggered = false;
    page.on("dialog", async (dialog) => {
      alertTriggered = true;
      await dialog.dismiss();
    });
    await page.goto(`/invoices/${inv1.id}/print`);
    await page.waitForLoadState("networkidle");
    expect(alertTriggered).toBe(false);

    const brokenImgs = await page.evaluate(() =>
      Array.from(document.querySelectorAll("img"))
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.alt || img.src),
    );
    expect(brokenImgs).toEqual([]);

    // Confirm invoice sheet remains bright white paper even when app theme switches to dark mode
    const sheetBgLight = await page
      .locator(".invoice-document")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    // Print route has no app-shell theme toggle, so force the dark class directly.
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    const sheetBgDark = await page
      .locator(".invoice-document")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(sheetBgDark).toBe(sheetBgLight);
    await page.evaluate(() => document.documentElement.classList.remove("dark"));

    // 2. 40-row multi-page invoice + long wrapped description
    const manyRows = Array.from({ length: 40 }, (_, i) => ({
      description:
        i === 0
          ? `Long Wrapped Row ${"customs-clearance-handling-documentation-".repeat(8)}`
          : `Standard Line Item #${i + 1}`,
      sacCode: "996713",
      taxType: "TAXABLE" as const,
      amountRupees: 100,
      cgstPercent: 9,
      sgstPercent: 9,
      igstPercent: 0,
    }));
    const inv40Res = await apiPost<{ invoice: { id: string } }>(page, "/api/invoices", {
      ...buildReferenceInvoiceForm(recipient.id, { invoiceNumber: `INV/PDF40/${tag}` }),
      particulars: manyRows,
    });
    expect(inv40Res.status).toBe(201);
    const { invoice: inv40 } = inv40Res.json;
    expect((await apiPost(page, `/api/invoices/${inv40.id}/finalize`)).status).toBe(200);

    const pdf40Res = await page.request.get(`/api/invoices/${inv40.id}/pdf`);
    expect(pdf40Res.status()).toBe(200);
    const pdf40Parsed = await extractPdfTextPerPage(await pdf40Res.body());
    expect(pdf40Parsed.numPages).toBeGreaterThanOrEqual(2);

    // Repeating table header text across page 1 and page 2
    expectPdfTextToContain(pdf40Parsed.pages[0]!.text, "PARTICULARS");
    expectPdfTextToContain(pdf40Parsed.pages[1]!.text, "PARTICULARS");

    // Signature/final totals appear on the last page, NOT earlier pages
    const lastIdx = pdf40Parsed.pages.length - 1;
    expectPdfTextToContain(pdf40Parsed.pages[lastIdx]!.text, "Authorised signatory");
    expectPdfTextNotToContain(pdf40Parsed.pages[0]!.text, "Authorised signatory");

    // 3. 15-particular invoice (with shipment row, terms & signature) fits cleanly on 1 single page
    const rows15 = Array.from({ length: 15 }, (_, i) => ({
      description: `Single Page Service Line #${i + 1}`,
      sacCode: "996713",
      taxType: "TAXABLE" as const,
      amountRupees: 100,
      cgstPercent: 9,
      sgstPercent: 9,
      igstPercent: 0,
    }));
    const inv15Res = await apiPost<{ invoice: { id: string } }>(page, "/api/invoices", {
      ...buildReferenceInvoiceForm(recipient.id, { invoiceNumber: `INV/PDF15/${tag}` }),
      particulars: rows15,
    });
    expect(inv15Res.status).toBe(201);
    const { invoice: inv15 } = inv15Res.json;
    expect((await apiPost(page, `/api/invoices/${inv15.id}/finalize`)).status).toBe(200);

    const pdf15Res = await page.request.get(`/api/invoices/${inv15.id}/pdf`);
    expect(pdf15Res.status()).toBe(200);
    const pdf15Parsed = await extractPdfTextPerPage(await pdf15Res.body());
    expect(pdf15Parsed.numPages).toBe(1);
    expectPdfTextToContain(pdf15Parsed.pages[0]!.text, "Single Page Service Line #15");
    expectPdfTextToContain(pdf15Parsed.pages[0]!.text, "Authorised signatory");
  });

  test("visual baseline check on Google sign-in", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/sign-in");
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    // The reviewed baseline is captured on Windows. Other platforms use the semantic check.
    if (process.platform === "win32") {
      await expect(page).toHaveScreenshot("sign-in-light.png", {
        maxDiffPixelRatio: 0.02,
        fullPage: true,
      });
    }

    await page.goto("/sign-up");
    await expect(page).toHaveURL(/\/sign-in(?:\?|$)/);
  });
});
