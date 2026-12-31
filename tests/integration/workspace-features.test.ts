import "./setup";

import ExcelJS from "exceljs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  GET as getInvoiceNumberSetupHandler,
  POST as setInvoiceNumberSetupHandler,
} from "@/app/api/company/invoice-number-setup/route";
import {
  PATCH as patchCompanyProfileHandler,
} from "@/app/api/company/profile/route";
import {
  GET as listSharedParticularsHandler,
  POST as createSharedParticularHandler,
} from "@/app/api/particulars/route";
import {
  DELETE as deleteSharedParticularHandler,
  PATCH as updateSharedParticularHandler,
} from "@/app/api/particulars/[id]/route";
import { POST as useSharedParticularHandler } from "@/app/api/particulars/use/route";
import {
  GET as listRecipientsHandler,
  POST as createRecipientHandler,
} from "@/app/api/recipients/route";
import { GET as recipientStatisticsHandler } from "@/app/api/recipients/[id]/statistics/route";
import { GET as recipientExportHandler } from "@/app/api/recipients/[id]/export/route";
import {
  GET as listInvoicesHandler,
  POST as createInvoiceHandler,
} from "@/app/api/invoices/route";
import { POST as finalizeInvoiceHandler } from "@/app/api/invoices/[id]/finalize/route";
import { POST as cancelInvoiceHandler } from "@/app/api/invoices/[id]/cancel/route";
import { GET as getInvoicePdfHandler } from "@/app/api/invoices/[id]/pdf/route";
import { getTenantShellInfo } from "@/services/company.service";
import { createTenantWithOwner } from "@/services/tenant.service";
import { TenantModel } from "@/models/tenant.model";
import { InvoiceModel } from "@/models/invoice.model";
import { CounterModel } from "@/models/counter.model";
import { financialYearForDate } from "@/services/invoice-number.service";
import {
  buildReferenceInvoiceForm,
  VALID_COMPANY_FIXTURE,
  VALID_RECIPIENT_FIXTURE,
} from "../fixtures/invoice-fixtures";
import {
  makeJsonRequest,
  resetDefaultHeadersAndCookies,
  resetMemoryMongo,
  setSessionIdentity,
  startMemoryMongo,
  stopMemoryMongo,
} from "./setup";

async function seedTenant(email: string, companyName: string, options: { completeProfile?: boolean } = {}) {
  const result = await createTenantWithOwner({
    companyName,
    name: `${companyName} Owner`,
    email,
    password: "Password1!",
  });
  const tenantId = result.tenant._id.toString();
  const ownerId = result.owner._id.toString();
  const ctx = { id: ownerId, tenantId, role: "OWNER" as const };
  setSessionIdentity(ctx);
  if (options.completeProfile) {
    const response = await patchCompanyProfileHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", VALID_COMPANY_FIXTURE),
    );
    expect(response.status).toBe(200);
  }
  return { ctx, tenantId, ownerId, tenant: result.tenant };
}

async function createRecipientForTenant() {
  const response = await createRecipientHandler(
    makeJsonRequest("http://localhost:3000/api/recipients", "POST", VALID_RECIPIENT_FIXTURE),
  );
  expect(response.status).toBe(201);
  const body = (await response.json()) as { recipient: { id: string } };
  return body.recipient.id;
}

beforeAll(async () => {
  await startMemoryMongo();
});

beforeEach(async () => {
  await resetMemoryMongo();
  resetDefaultHeadersAndCookies();
  setSessionIdentity(null);
});

afterAll(async () => {
  await stopMemoryMongo();
});

describe("invoice numbering setup API", () => {
  it("accepts 0, previews the next number, and is owner-only for writes", async () => {
    const { ctx, tenantId } = await seedTenant("numbering@example.com", "Numbering Co", {
      completeProfile: true,
    });
    const fy = financialYearForDate(new Date(), 4);

    // Owner can read current setup state; new tenants are pending completion.
    const initial = await getInvoiceNumberSetupHandler();
    expect(initial.status).toBe(200);
    const initialBody = (await initial.json()) as { setup: { completed: boolean; lastInvoiceNumber: number } };
    expect(initialBody.setup.completed).toBe(false);
    expect(initialBody.setup.lastInvoiceNumber).toBe(0);

    const shell = await getTenantShellInfo({ tenantId, userId: ctx.id, role: "OWNER" });
    expect(shell.invoiceNumberSetupPending).toBe(true);

    // Staff cannot write numbering setup.
    setSessionIdentity({ id: ctx.id, tenantId, role: "STAFF" });
    const forbidden = await setInvoiceNumberSetupHandler(
      makeJsonRequest("http://localhost:3000/api/company/invoice-number-setup", "POST", {
        lastInvoiceNumber: 0,
      }),
    );
    expect(forbidden.status).toBe(403);

    // Staff can still read the setup state.
    const staffRead = await getInvoiceNumberSetupHandler();
    expect(staffRead.status).toBe(200);

    // Negative numbers are rejected.
    setSessionIdentity(ctx);
    const invalid = await setInvoiceNumberSetupHandler(
      makeJsonRequest("http://localhost:3000/api/company/invoice-number-setup", "POST", {
        lastInvoiceNumber: -1,
      }),
    );
    expect(invalid.status).toBe(400);

    // Owner can set 0 and gets the first next sequence.
    const zero = await setInvoiceNumberSetupHandler(
      makeJsonRequest("http://localhost:3000/api/company/invoice-number-setup", "POST", {
        lastInvoiceNumber: 0,
      }),
    );
    expect(zero.status).toBe(200);
    const zeroBody = (await zero.json()) as {
      setup: { completed: boolean; lastInvoiceNumber: number; nextSequence: number; previewLabel: string };
    };
    expect(zeroBody.setup).toMatchObject({
      completed: true,
      lastInvoiceNumber: 0,
      nextSequence: 1,
      previewLabel: `1 | ${fy}`,
    });

    // Setting 142 previews 143 | FY and seeds the counter for finalization.
    const saved = await setInvoiceNumberSetupHandler(
      makeJsonRequest("http://localhost:3000/api/company/invoice-number-setup", "POST", {
        lastInvoiceNumber: 142,
      }),
    );
    expect(saved.status).toBe(200);
    const savedBody = (await saved.json()) as {
      setup: { nextSequence: number; previewLabel: string; previewNumber: string };
    };
    expect(savedBody.setup.previewLabel).toBe(`143 | ${fy}`);
    expect(savedBody.setup.previewNumber).toBe(`INV/${fy}/0143`);

    const stored = await TenantModel.findById(tenantId).lean();
    expect(stored?.invoiceNumberSetupCompleted).toBe(true);
    expect(stored?.invoiceNumberSetupLastNumber).toBe(142);
    expect(stored?.invoiceNumberSetupFinancialYear).toBe(fy);

    const counter = await CounterModel.findOne({ tenantId: stored?._id, financialYear: fy }).lean();
    expect(counter?.sequence).toBe(142);
    expect(counter?.seeded).toBe(true);

    const refreshed = await getInvoiceNumberSetupHandler();
    const refreshedBody = (await refreshed.json()) as { setup: { completed: boolean; previewLabel: string } };
    expect(refreshedBody.setup.completed).toBe(true);
    expect(refreshedBody.setup.previewLabel).toBe(`143 | ${fy}`);

    const shellAfter = await getTenantShellInfo({ tenantId, userId: ctx.id, role: "OWNER" });
    expect(shellAfter.invoiceNumberSetupPending).toBe(false);

    // Finalizing the next draft without a manual number uses the seeded sequence.
    const recipientId = await createRecipientForTenant();
    const draftRes = await createInvoiceHandler(
      makeJsonRequest(
        "http://localhost:3000/api/invoices",
        "POST",
        buildReferenceInvoiceForm(recipientId, { invoiceDate: "2026-12-22" }),
      ),
    );
    expect(draftRes.status).toBe(201);
    const { invoice: draft } = (await draftRes.json()) as { invoice: { id: string } };
    const finalRes = await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${draft.id}/finalize`, "POST", {}),
      { params: Promise.resolve({ id: draft.id }) },
    );
    expect(finalRes.status).toBe(200);
    const finalBody = (await finalRes.json()) as { invoice: { invoiceNumber: string } };
    expect(finalBody.invoice.invoiceNumber).toBe(`INV/${fy}/0143`);
  });

  it("does not prompt legacy tenants whose setup field is missing", async () => {
    const legacy = await TenantModel.create({
      name: "Legacy Co",
      companyProfile: { name: "Legacy Co" },
      onboardingCompleted: true,
    });
    await TenantModel.collection.updateOne(
      { _id: legacy._id },
      { $unset: { invoiceNumberSetupCompleted: 1 } },
    );

    const info = await getTenantShellInfo({
      tenantId: legacy._id.toString(),
      userId: "legacy-owner",
      role: "OWNER",
    });
    expect(info.invoiceNumberSetupPending).toBe(false);
  });
});

describe("shared workspace particulars API", () => {
  it("lets staff+ manage shared items with tenant isolation and usage tracking", async () => {
    const { ctx: ctxA, tenantId: tenantA } = await seedTenant("part-a@example.com", "Part A", {
      completeProfile: true,
    });
    const { ctx: ctxB } = await seedTenant("part-b@example.com", "Part B", {
      completeProfile: true,
    });

    const input = {
      description: "Clearance Charges",
      sacCode: "996713",
      defaultTaxType: "TAXABLE",
      defaultCgstRate: 900,
      defaultSgstRate: 900,
      defaultIgstRate: 1800,
    };

    // Staff can create, update, use, and delete shared items in their tenant.
    setSessionIdentity({ id: ctxA.id, tenantId: tenantA, role: "STAFF" });
    const createdRes = await createSharedParticularHandler(
      makeJsonRequest("http://localhost:3000/api/particulars", "POST", input),
    );
    expect(createdRes.status).toBe(201);
    const { particular } = (await createdRes.json()) as { particular: Record<string, unknown> };
    expect(particular).toMatchObject({
      description: "Clearance Charges",
      sacCode: "996713",
      defaultTaxType: "TAXABLE",
      defaultCgstRate: 900,
      defaultSgstRate: 900,
      defaultIgstRate: 1800,
      usageCount: 0,
    });
    expect(particular).not.toHaveProperty("defaultAmount");

    const listRes = await listSharedParticularsHandler(
      new NextRequest("http://localhost:3000/api/particulars"),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { items: Array<{ id: string; description: string }> };
    expect(listBody.items).toHaveLength(1);
    expect(listBody.items[0]?.description).toBe("Clearance Charges");

    const searchRes = await listSharedParticularsHandler(
      new NextRequest("http://localhost:3000/api/particulars?search=996713"),
    );
    const searchBody = (await searchRes.json()) as { items: Array<{ description: string }> };
    expect(searchBody.items.map((item) => item.description)).toEqual(["Clearance Charges"]);

    const patchRes = await updateSharedParticularHandler(
      makeJsonRequest(`http://localhost:3000/api/particulars/${particular.id}`, "PATCH", {
        ...input,
        description: "Updated Clearance Charges",
      }),
      { params: Promise.resolve({ id: String(particular.id) }) },
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { particular: { description: string } };
    expect(patched.particular.description).toBe("Updated Clearance Charges");

    const useRes = await useSharedParticularHandler(
      makeJsonRequest("http://localhost:3000/api/particulars/use", "POST", {
        ids: [particular.id],
      }),
    );
    expect(useRes.status).toBe(200);
    const useBody = (await useRes.json()) as { updated: number };
    expect(useBody.updated).toBe(1);

    const afterUse = await listSharedParticularsHandler(
      new NextRequest("http://localhost:3000/api/particulars"),
    );
    const afterUseBody = (await afterUse.json()) as {
      items: Array<{ id: string; usageCount: number; lastUsedAt: string }>;
    };
    expect(afterUseBody.items[0]?.usageCount).toBe(1);
    expect(afterUseBody.items[0]?.lastUsedAt).not.toBe("");

    // Another tenant cannot see or mutate Tenant A's shared items.
    setSessionIdentity(ctxB);
    const listB = await listSharedParticularsHandler(
      new NextRequest("http://localhost:3000/api/particulars"),
    );
    const listBBody = (await listB.json()) as { items: unknown[] };
    expect(listBBody.items).toHaveLength(0);

    const patchB = await updateSharedParticularHandler(
      makeJsonRequest(`http://localhost:3000/api/particulars/${particular.id}`, "PATCH", input),
      { params: Promise.resolve({ id: String(particular.id) }) },
    );
    expect(patchB.status).toBe(404);

    const deleteB = await deleteSharedParticularHandler(
      makeJsonRequest(`http://localhost:3000/api/particulars/${particular.id}`, "DELETE"),
      { params: Promise.resolve({ id: String(particular.id) }) },
    );
    expect(deleteB.status).toBe(404);

    const useB = await useSharedParticularHandler(
      makeJsonRequest("http://localhost:3000/api/particulars/use", "POST", {
        ids: [particular.id],
      }),
    );
    const useBBody = (await useB.json()) as { updated: number };
    expect(useBBody.updated).toBe(0);

    // Owner in Tenant A can delete the item; a second delete returns 404.
    setSessionIdentity(ctxA);
    const deleteA = await deleteSharedParticularHandler(
      makeJsonRequest(`http://localhost:3000/api/particulars/${particular.id}`, "DELETE"),
      { params: Promise.resolve({ id: String(particular.id) }) },
    );
    expect(deleteA.status).toBe(200);
    const deleteAgain = await deleteSharedParticularHandler(
      makeJsonRequest(`http://localhost:3000/api/particulars/${particular.id}`, "DELETE"),
      { params: Promise.resolve({ id: String(particular.id) }) },
    );
    expect(deleteAgain.status).toBe(404);
  });
});

describe("recipient statistics and Excel export API", () => {
  it("includes active drafts and finalized invoices, excludes cancelled, and exports Excel data", async () => {
    const { tenantId } = await seedTenant("stats@example.com", "Stats Co", {
      completeProfile: true,
    });
    const recipientId = await createRecipientForTenant();

    const draftRes = await createInvoiceHandler(
      makeJsonRequest(
        "http://localhost:3000/api/invoices",
        "POST",
        buildReferenceInvoiceForm(recipientId, {
          invoiceDate: "2026-12-10",
          invoiceNumber: `INV/STATS-DRAFT`,
        }),
      ),
    );
    expect(draftRes.status).toBe(201);
    const { invoice: draft } = (await draftRes.json()) as { invoice: { id: string } };

    const finalRes = await createInvoiceHandler(
      makeJsonRequest(
        "http://localhost:3000/api/invoices",
        "POST",
        buildReferenceInvoiceForm(recipientId, {
          invoiceDate: "2026-12-01",
          invoiceNumber: `INV/STATS-FINAL`,
          advancePaidRupees: 1000,
        }),
      ),
    );
    expect(finalRes.status).toBe(201);
    const { invoice: finalDraft } = (await finalRes.json()) as { invoice: { id: string } };
    const finalized = await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${finalDraft.id}/finalize`, "POST", {}),
      { params: Promise.resolve({ id: finalDraft.id }) },
    );
    expect(finalized.status).toBe(200);

    const cancelledRes = await createInvoiceHandler(
      makeJsonRequest(
        "http://localhost:3000/api/invoices",
        "POST",
        buildReferenceInvoiceForm(recipientId, {
          invoiceDate: "2026-11-20",
          invoiceNumber: `INV/STATS-CANCELLED`,
        }),
      ),
    );
    expect(cancelledRes.status).toBe(201);
    const { invoice: cancelledDraft } = (await cancelledRes.json()) as { invoice: { id: string } };
    const cancelledFinal = await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${cancelledDraft.id}/finalize`, "POST", {}),
      { params: Promise.resolve({ id: cancelledDraft.id }) },
    );
    expect(cancelledFinal.status).toBe(200);
    const cancelled = await cancelInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${cancelledDraft.id}/cancel`, "POST", {
        reason: "Duplicate",
      }),
      { params: Promise.resolve({ id: cancelledDraft.id }) },
    );
    expect(cancelled.status).toBe(200);

    const statsRes = await recipientStatisticsHandler(
      new NextRequest(`http://localhost:3000/api/recipients/${recipientId}/statistics`),
      { params: Promise.resolve({ id: recipientId }) },
    );
    expect(statsRes.status).toBe(200);
    const { statistics } = (await statsRes.json()) as {
      statistics: {
        recipientId: string;
        recipientName: string;
        invoiceCount: number;
        draftCount: number;
        finalizedCount: number;
        grandTotal: number;
        amountPaid: number;
        amountDue: number;
        rows: Array<{
          invoiceId: string;
          invoiceNumber: string;
          status: string;
          invoiceDate: string;
          grandTotal: number;
          amountPaid: number;
          amountDue: number;
        }>;
      };
    };
    expect(statistics.recipientId).toBe(recipientId);
    expect(statistics.recipientName).toBe(VALID_RECIPIENT_FIXTURE.name);
    expect(statistics.invoiceCount).toBe(2);
    expect(statistics.draftCount).toBe(1);
    expect(statistics.finalizedCount).toBe(1);
    expect(statistics.grandTotal).toBe(994800 * 2);
    expect(statistics.amountPaid).toBe(100000);
    expect(statistics.amountDue).toBe(994800 * 2 - 100000);
    expect(statistics.rows.map((row) => row.status)).toEqual(["DRAFT", "FINAL"]);
    expect(statistics.rows.map((row) => row.invoiceDate)).toEqual(["2026-12-10", "2026-12-01"]);
    expect(statistics.rows.map((row) => row.invoiceId)).toEqual([draft.id, finalDraft.id]);
    expect(statistics.rows.map((row) => row.invoiceId)).not.toContain(cancelledDraft.id);
    expect(statistics.rows[0]).toMatchObject({ amountPaid: 0, amountDue: 994800 });
    expect(statistics.rows[1]).toMatchObject({ amountPaid: 100000, amountDue: 894800 });

    const exportRes = await recipientExportHandler(
      new NextRequest(`http://localhost:3000/api/recipients/${recipientId}/export`),
      { params: Promise.resolve({ id: recipientId }) },
    );
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("content-type")).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(exportRes.headers.get("content-disposition")).toContain("attachment;");
    expect(exportRes.headers.get("content-disposition")).toContain("-invoices.xlsx");
    expect(exportRes.headers.get("cache-control")).toBe("no-store");

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(await exportRes.arrayBuffer()) as never);
    const sheet = workbook.getWorksheet("Recipient Invoices");
    expect(sheet).toBeDefined();
    expect(sheet?.getCell("A1").value).toBe(`${VALID_RECIPIENT_FIXTURE.name} - Invoice statement`);
    expect(sheet?.getRow(3).values).toEqual([
      undefined,
      "S. No.",
      "Invoice Number",
      "Status",
      "Payment Status",
      "Invoice Date",
      "Grand Total (INR)",
      "Amount Paid (INR)",
      "Amount Due (INR)",
    ]);
    expect(sheet?.getRow(4).values).toEqual([
      undefined,
      1,
      "INV/STATS-DRAFT",
      "Draft",
      "UNPAID",
      "10.12.2026",
      9948,
      0,
      9948,
    ]);
    expect(sheet?.getRow(5).values).toEqual([
      undefined,
      2,
      "INV/STATS-FINAL",
      "Finalized",
      "PARTIAL",
      "01.12.2026",
      9948,
      1000,
      8948,
    ]);
    expect(sheet?.getRow(6).values).toEqual([
      undefined,
      "",
      "Totals",
      "",
      "",
      "",
      19896,
      1000,
      18896,
    ]);

    // Tenant B cannot read Tenant A's recipient statistics or export.
    const { ctx: ctxB } = await seedTenant("stats-b@example.com", "Stats B", {
      completeProfile: true,
    });
    setSessionIdentity(ctxB);
    const statsB = await recipientStatisticsHandler(
      new NextRequest(`http://localhost:3000/api/recipients/${recipientId}/statistics`),
      { params: Promise.resolve({ id: recipientId }) },
    );
    expect(statsB.status).toBe(404);
    const exportB = await recipientExportHandler(
      new NextRequest(`http://localhost:3000/api/recipients/${recipientId}/export`),
      { params: Promise.resolve({ id: recipientId }) },
    );
    expect(exportB.status).toBe(404);

    // Tenant B still sees no invoices in its own recipient list.
    setSessionIdentity(ctxB);
    const invoicesB = await listInvoicesHandler(
      new NextRequest("http://localhost:3000/api/invoices"),
    );
    const invoicesBBody = (await invoicesB.json()) as { items: unknown[] };
    expect(invoicesBBody.items).toHaveLength(0);
    const recipientsB = await listRecipientsHandler(
      new NextRequest("http://localhost:3000/api/recipients"),
    );
    const recipientsBBody = (await recipientsB.json()) as { items: unknown[] };
    expect(recipientsBBody.items).toHaveLength(0);
    expect(tenantId).toBeTruthy();
    expect(await InvoiceModel.countDocuments({ tenantId })).toBe(3);
  });
});

describe("onboarding and High Court city enforcement", () => {
  it("requires High Court city while onboarding but keeps it optional on stored profiles", async () => {
    const { ctx, tenantId } = await seedTenant("onboard@example.com", "Onboard Co");
    setSessionIdentity({ ...ctx, onboardingComplete: false });

    const missing = await patchCompanyProfileHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
        ...VALID_COMPANY_FIXTURE,
        highCourtCity: "",
      }),
    );
    expect(missing.status).toBe(400);
    const missingBody = (await missing.json()) as {
      issues?: Array<{ path: string; message: string }>;
    };
    expect(missingBody.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "highCourtCity", message: "High Court city is required" }),
      ]),
    );

    const complete = await patchCompanyProfileHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", VALID_COMPANY_FIXTURE),
    );
    expect(complete.status).toBe(200);
    const completeBody = (await complete.json()) as {
      onboardingComplete: boolean;
      profile: { highCourtCity?: string };
    };
    expect(completeBody.onboardingComplete).toBe(false);
    expect(completeBody.profile.highCourtCity).toBe("Hyderabad");

    // Already-onboarded tenants may save settings without a High Court city.
    setSessionIdentity({ ...ctx, onboardingComplete: true });
    const legacyUpdate = await patchCompanyProfileHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
        ...VALID_COMPANY_FIXTURE,
        highCourtCity: "",
      }),
    );
    expect(legacyUpdate.status).toBe(200);
    const legacyBody = (await legacyUpdate.json()) as { profile: { highCourtCity?: string } };
    expect(legacyBody.profile.highCourtCity ?? "").toBe("");

    // Draft printing/downloading is blocked when High Court city is missing.
    const recipientId = await createRecipientForTenant();
    const draftRes = await createInvoiceHandler(
      makeJsonRequest(
        "http://localhost:3000/api/invoices",
        "POST",
        buildReferenceInvoiceForm(recipientId),
      ),
    );
    expect(draftRes.status).toBe(201);
    const { invoice: draft } = (await draftRes.json()) as { invoice: { id: string } };
    const pdfRes = await getInvoicePdfHandler(
      new NextRequest(`http://localhost:3000/api/invoices/${draft.id}/pdf`),
      { params: Promise.resolve({ id: draft.id }) },
    );
    expect(pdfRes.status).toBe(400);
    const pdfBody = (await pdfRes.json()) as { error: string };
    expect(pdfBody.error).toContain("Add High Court city");

    const finalizeRes = await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${draft.id}/finalize`, "POST", {}),
      { params: Promise.resolve({ id: draft.id }) },
    );
    expect(finalizeRes.status).toBe(400);
    expect(tenantId).toBeTruthy();
  });
});
