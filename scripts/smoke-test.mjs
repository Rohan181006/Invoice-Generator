import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE_URL = (process.env.SMOKE_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const EMAIL = process.env.SMOKE_EMAIL?.trim();
const PASSWORD = process.env.SMOKE_PASSWORD;

if (!EMAIL || !PASSWORD) {
  console.error("Usage: SMOKE_BASE_URL=https://your-app.com SMOKE_EMAIL=user@co.in SMOKE_PASSWORD=... node scripts/smoke-test.mjs");
  process.exit(1);
}

async function main() {
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  if (!healthRes.ok) {
    throw new Error(`Healthcheck failed at ${BASE_URL}/api/health: HTTP ${healthRes.status}`);
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  try {
    // 1. Sign in
    await page.goto(`${BASE_URL}/sign-in`);
    await page.getByLabel("Email").fill(EMAIL);
    await page.locator('input[type="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL((u) => u.pathname === "/dashboard" || u.pathname === "/onboarding", {
      timeout: 20000,
    });
    if (new URL(page.url()).pathname === "/onboarding") {
      throw new Error("Smoke account has not completed company onboarding.");
    }

    // 2. Create recipient
    const tag = `Smoke-${Date.now()}`;
    const recRes = await page.request.post(`${BASE_URL}/api/recipients`, {
      headers: { Origin: BASE_URL },
      data: {
        name: `${tag} Recipient`,
        shortForm: "SMK",
        address: {
          line1: "100 Release Way",
          line2: "",
          city: "New Delhi",
          state: "Delhi",
          stateCode: "07",
          pincode: "110001",
        },
        gstin: "",
        email: "smoke-client@example.com",
        phone: "",
      },
    });
    if (recRes.status() !== 201) {
      throw new Error(`Create recipient failed (${recRes.status()}): ${await recRes.text()}`);
    }
    const { recipient } = await recRes.json();

    // 3. Create & finalize invoice
    const today = new Date().toISOString().slice(0, 10);
    const invRes = await page.request.post(`${BASE_URL}/api/invoices`, {
      headers: { Origin: BASE_URL },
      data: {
        recipientId: recipient.id,
        invoiceDate: today,
        placeOfSupplyStateCode: "07",
        gstType: "INTRA_STATE",
        gstTypeOverridden: false,
        shipper: "Smoke Test",
        issuerBillNumber: tag,
        recipientName: `${tag} Recipient`,
        recipientGstin: "",
        shipmentRows: [],
        particulars: [
          {
            description: "Release Smoke Test Service",
            sacCode: "996713",
            taxType: "TAXABLE",
            amountRupees: 1000,
            cgstPercent: 9,
            sgstPercent: 9,
            igstPercent: 0,
          },
        ],
        advancePaidRupees: 0,
        signatureEnabled: false,
      },
    });
    if (invRes.status() !== 201) {
      throw new Error(`Create invoice failed (${invRes.status()}): ${await invRes.text()}`);
    }
    const { invoice } = await invRes.json();

    const finRes = await page.request.post(`${BASE_URL}/api/invoices/${invoice.id}/finalize`, {
      headers: { Origin: BASE_URL },
    });
    if (!finRes.ok()) {
      throw new Error(`Finalize invoice failed (${finRes.status()}): ${await finRes.text()}`);
    }
    const finalizedPayload = await finRes.json();
    const grandTotalPaise = finalizedPayload.invoice?.totals?.grandTotal ?? 118000;

    // 4. Download PDF
    const pdfRes = await page.request.get(`${BASE_URL}/api/invoices/${invoice.id}/pdf`);
    if (!pdfRes.ok()) {
      throw new Error(`PDF download failed (${pdfRes.status()})`);
    }
    const pdfBytes = await pdfRes.body();
    if (!pdfBytes.subarray(0, 5).toString("ascii").startsWith("%PDF-")) {
      throw new Error("Downloaded PDF did not start with %PDF- header");
    }

    // 5. Record payment
    const payRes = await page.request.post(`${BASE_URL}/api/invoices/${invoice.id}/payments`, {
      headers: { Origin: BASE_URL },
      data: {
        requestId: randomUUID(),
        amountRupees: grandTotalPaise / 100,
        paidAt: today,
        mode: "NEFT",
        reference: tag,
      },
    });
    if (!payRes.ok()) {
      throw new Error(`Record payment failed (${payRes.status()}): ${await payRes.text()}`);
    }

    // 6. Sign out via UI
    const accountBtn = page.locator("aside button", { hasText: /Business Account/i }).first();
    if (await accountBtn.isVisible().catch(() => false)) {
      await accountBtn.click();
    }
    await page.getByRole("button", { name: /Sign out/i }).first().click();
    await page.waitForURL((u) => u.pathname === "/sign-in" || u.pathname === "/login", {
      timeout: 15000,
    });

    console.log(
      `Smoke test PASSED on ${BASE_URL}: signed in, created recipient ${recipient.id}, finalized invoice ${invoice.id}, verified PDF (${pdfBytes.length} bytes), recorded payment, signed out.`,
    );
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch((err) => {
  console.error("[smoke-test] FAILED:", err);
  process.exit(1);
});
