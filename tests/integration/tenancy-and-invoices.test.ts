import "./setup";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { calculateInvoice } from "@/lib/gst/calculate";
import type { InvoiceDetail } from "@/lib/invoices/serialize";
import { AuditLogModel } from "@/models/audit-log.model";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { InvoiceModel } from "@/models/invoice.model";
import {
  GET as downloadFileHandler,
} from "@/app/api/files/[fileId]/route";
import {
  POST as uploadCompanyFileHandler,
} from "@/app/api/company/files/route";
import {
  GET as getCompanyProfileHandler,
  PATCH as patchCompanyProfileHandler,
} from "@/app/api/company/profile/route";
import {
  GET as listInvoicesHandler,
  POST as createInvoiceHandler,
} from "@/app/api/invoices/route";
import { GET as previousParticularsHandler } from "@/app/api/invoices/previous/route";
import {
  DELETE as deleteInvoiceHandler,
  GET as getInvoiceHandler,
  PATCH as patchInvoiceHandler,
} from "@/app/api/invoices/[id]/route";
import { POST as cancelInvoiceHandler } from "@/app/api/invoices/[id]/cancel/route";
import { POST as finalizeInvoiceHandler } from "@/app/api/invoices/[id]/finalize/route";
import { GET as getInvoicePdfHandler } from "@/app/api/invoices/[id]/pdf/route";
import {
  GET as getPaymentsHandler,
  POST as postPaymentHandler,
} from "@/app/api/invoices/[id]/payments/route";
import {
  GET as listRecipientsHandler,
  POST as createRecipientHandler,
} from "@/app/api/recipients/route";
import {
  DELETE as deleteRecipientHandler,
  GET as getRecipientHandler,
  PATCH as patchRecipientHandler,
} from "@/app/api/recipients/[id]/route";
import {
  GET as listParticularsHandler,
  POST as createParticularHandler,
} from "@/app/api/recipients/[id]/particulars/route";
import {
  DELETE as deleteParticularHandler,
  PATCH as patchParticularHandler,
} from "@/app/api/recipients/[id]/particulars/[particularId]/route";
import { POST as recordParticularUsageHandler } from "@/app/api/recipients/[id]/particulars/use/route";
import { GET as getTaxBillHandler } from "@/app/api/tax-bill/route";
import { getDashboardSummary } from "@/services/dashboard.service";
import { clearCompanyFile, setCompanyFile } from "@/services/company.service";
import { getInvoicePrintModel } from "@/services/invoice-print.service";
import { uploadTenantFile } from "@/lib/gridfs/files";
import * as pdfBrowser from "@/lib/pdf/browser";
import * as driveInvoicePdfs from "@/lib/drive/invoice-pdfs";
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
import { createTenantWithOwner } from "@/services/tenant.service";

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde,
]);

async function seedTwoTenants() {
  const a = await createTenantWithOwner({
    companyName: "Alpha Logistics",
    name: "Alpha Owner",
    email: "alpha@example.com",
    password: "Password1!",
  });
  const b = await createTenantWithOwner({
    companyName: "Beta Exports",
    name: "Beta Owner",
    email: "beta@example.com",
    password: "Password1!",
  });
  const ctxA = { id: a.owner._id.toString(), tenantId: a.tenant._id.toString(), role: "OWNER" as const };
  const ctxB = { id: b.owner._id.toString(), tenantId: b.tenant._id.toString(), role: "OWNER" as const };

  setSessionIdentity(ctxA);
  await patchCompanyProfileHandler(
    makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", VALID_COMPANY_FIXTURE),
  );
  const recARes = await createRecipientHandler(
    makeJsonRequest("http://localhost:3000/api/recipients", "POST", VALID_RECIPIENT_FIXTURE),
  );
  const { recipient: recA } = (await recARes.json()) as { recipient: { id: string } };

  setSessionIdentity(ctxB);
  await patchCompanyProfileHandler(
    makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
      ...VALID_COMPANY_FIXTURE,
      name: "Beta Exports Pvt Ltd",
      gstin: "27AABCB1234F1Z2",
      pan: "AABCB1234F",
      address: { ...VALID_COMPANY_FIXTURE.address, state: "Maharashtra", stateCode: "27", pincode: "400001" },
    }),
  );
  const recBRes = await createRecipientHandler(
    makeJsonRequest("http://localhost:3000/api/recipients", "POST", {
      ...VALID_RECIPIENT_FIXTURE,
      name: "Beta Client",
      gstin: "27AABCC1234F1Z3",
      address: { ...VALID_RECIPIENT_FIXTURE.address, state: "Maharashtra", stateCode: "27", pincode: "400001" },
    }),
  );
  const { recipient: recB } = (await recBRes.json()) as { recipient: { id: string } };

  return { ctxA, ctxB, recA, recB };
}

async function createReferenceDraft(recipientId: string, overrides?: Parameters<typeof buildReferenceInvoiceForm>[1]) {
  const values = buildReferenceInvoiceForm(recipientId, overrides);
  const response = await createInvoiceHandler(makeJsonRequest("http://localhost:3000/api/invoices", "POST", values));
  expect(response.status).toBe(201);
  const { invoice } = await response.json() as { invoice: InvoiceDetail };
  return { invoice, values, params: Promise.resolve({ id: invoice.id }) };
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

describe("Tenant isolation, server recomputation, lifecycle, concurrency, and data integrity", () => {
  it("rejects finalization without complete shipment details", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, params } = await createReferenceDraft(recA.id, { shipmentRows: [] });
    const result = await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${invoice.id}/finalize`, "POST"),
      { params },
    );
    expect(result.status).toBe(400);
  });

  it("blocks Tenant B from reading, updating, deleting, downloading files, or querying any Tenant A resource", async () => {
    const { ctxA, ctxB, recA, recB } = await seedTwoTenants();

    // Tenant A uploads logo & creates particular & draft invoice
    setSessionIdentity(ctxA);
    const fd = new FormData();
    fd.append("file", new File([VALID_PNG], "logo.png", { type: "image/png" }));
    const uploadRes = await uploadCompanyFileHandler(
      new NextRequest("http://localhost:3000/api/company/files?kind=logo", {
        method: "POST",
        headers: { origin: "http://localhost:3000", host: "localhost:3000" },
        body: fd,
      }),
    );
    expect(uploadRes.status).toBe(201);
    const { fileId } = (await uploadRes.json()) as { fileId: string };

    const partRes = await createParticularHandler(
      makeJsonRequest(`http://localhost:3000/api/recipients/${recA.id}/particulars`, "POST", {
        recipientId: recA.id,
        description: "Tenant A Custom Fee",
        sacCode: "996713",
        defaultTaxType: "TAXABLE",
        defaultAmount: 150000,
        defaultCgstRate: 900,
        defaultSgstRate: 900,
        defaultIgstRate: 1800,
      }),
      { params: Promise.resolve({ id: recA.id }) },
    );
    expect(partRes.status).toBe(201);
    const { particular } = (await partRes.json()) as { particular: { id: string } };

    const invRes = await createInvoiceHandler(
      makeJsonRequest("http://localhost:3000/api/invoices", "POST", buildReferenceInvoiceForm(recA.id)),
    );
    expect(invRes.status).toBe(201);
    const { invoice } = (await invRes.json()) as { invoice: { id: string } };

    // Switch to Tenant B — every single route targeting Tenant A's IDs must reject 403/404/400
    setSessionIdentity(ctxB);
    expect((await getInvoiceHandler(new NextRequest(`http://localhost:3000/api/invoices/${invoice.id}`), { params: Promise.resolve({ id: invoice.id }) })).status).toBe(404);
    expect((await patchInvoiceHandler(makeJsonRequest(`http://localhost:3000/api/invoices/${invoice.id}`, "PATCH", buildReferenceInvoiceForm(recB.id)), { params: Promise.resolve({ id: invoice.id }) })).status).toBe(404);
    expect((await deleteInvoiceHandler(makeJsonRequest(`http://localhost:3000/api/invoices/${invoice.id}`, "DELETE"), { params: Promise.resolve({ id: invoice.id }) })).status).toBe(404);
    expect((await finalizeInvoiceHandler(makeJsonRequest(`http://localhost:3000/api/invoices/${invoice.id}/finalize`, "POST"), { params: Promise.resolve({ id: invoice.id }) })).status).toBe(404);
    expect((await getPaymentsHandler(new NextRequest(`http://localhost:3000/api/invoices/${invoice.id}/payments`), { params: Promise.resolve({ id: invoice.id }) })).status).toBe(404);
    expect((await postPaymentHandler(makeJsonRequest(`http://localhost:3000/api/invoices/${invoice.id}/payments`, "POST", { amountRupees: 100, paidAt: "2026-12-01", mode: "NEFT" }), { params: Promise.resolve({ id: invoice.id }) })).status).toBe(404);
    expect((await cancelInvoiceHandler(makeJsonRequest(`http://localhost:3000/api/invoices/${invoice.id}/cancel`, "POST", { reason: "No" }), { params: Promise.resolve({ id: invoice.id }) })).status).toBe(404);
    expect((await getRecipientHandler(new NextRequest(`http://localhost:3000/api/recipients/${recA.id}`), { params: Promise.resolve({ id: recA.id }) })).status).toBe(404);
    expect((await patchRecipientHandler(makeJsonRequest(`http://localhost:3000/api/recipients/${recA.id}`, "PATCH", VALID_RECIPIENT_FIXTURE), { params: Promise.resolve({ id: recA.id }) })).status).toBe(404);
    expect((await deleteRecipientHandler(makeJsonRequest(`http://localhost:3000/api/recipients/${recA.id}`, "DELETE"), { params: Promise.resolve({ id: recA.id }) })).status).toBe(404);
    expect((await listParticularsHandler(new NextRequest(`http://localhost:3000/api/recipients/${recA.id}/particulars`), { params: Promise.resolve({ id: recA.id }) })).status).toBe(404);
    expect((await patchParticularHandler(makeJsonRequest(`http://localhost:3000/api/recipients/${recA.id}/particulars/${particular.id}`, "PATCH", { recipientId: recA.id, description: "Hack", defaultTaxType: "TAXABLE", defaultCgstRate: 900, defaultSgstRate: 900, defaultIgstRate: 1800 }), { params: Promise.resolve({ id: recA.id, particularId: particular.id }) })).status).toBe(404);
    expect((await deleteParticularHandler(makeJsonRequest(`http://localhost:3000/api/recipients/${recA.id}/particulars/${particular.id}`, "DELETE"), { params: Promise.resolve({ id: recA.id, particularId: particular.id }) })).status).toBe(404);
    expect((await downloadFileHandler(new NextRequest(`http://localhost:3000/api/files/${fileId}`), { params: Promise.resolve({ fileId }) })).status).toBe(404);

    const listB = await (await listInvoicesHandler(new NextRequest("http://localhost:3000/api/invoices"))).json();
    expect(listB.items).toHaveLength(0);
    const recListB = await (await listRecipientsHandler(new NextRequest("http://localhost:3000/api/recipients"))).json();
    expect(recListB.items).toHaveLength(1);
    const dashB = await getDashboardSummary({ tenantId: ctxB.tenantId, userId: ctxB.id, role: "OWNER" });
    expect(dashB.invoiceCount).toBe(0);
    const taxBillB = await (await getTaxBillHandler(new NextRequest("http://localhost:3000/api/tax-bill?month=11&year=2026"))).json();
    expect(taxBillB.report.rows).toHaveLength(0);
  });

  it("ignores tampered client totals/tenantId/status and recomputes authentic totals on the server", async () => {
    const { ctxA, ctxB, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);

    const tamperedPayload = {
      ...buildReferenceInvoiceForm(recA.id),
      tenantId: ctxB.tenantId,
      status: "FINAL",
      totals: {
        totalNonTaxable: 0,
        totalTaxable: 0,
        totalCGST: 0,
        totalSGST: 0,
        totalIGST: 0,
        grandTotal: 100,
        advancePaid: 0,
        balanceDue: 100,
        amountInWords: "Tampered",
      },
    };
    const res = await createInvoiceHandler(
      makeJsonRequest("http://localhost:3000/api/invoices", "POST", tamperedPayload),
    );
    expect(res.status).toBe(201);
    const { invoice } = (await res.json()) as { invoice: { id: string; status: string; totals: { grandTotal: number } } };
    expect(invoice.status).toBe("DRAFT");
    expect(invoice.totals.grandTotal).toBe(994800);

    const dbInv = await InvoiceModel.findOne({ _id: invoice.id, tenantId: ctxA.tenantId }).lean();
    expect(dbInv?.tenantId.toString()).toBe(ctxA.tenantId);
    expect(await InvoiceModel.countDocuments({ _id: invoice.id, tenantId: ctxB.tenantId })).toBe(0);
  });

  it("freezes snapshots on finalize, rejects edits to finalized invoices, preserves data integrity & audit logs", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);

    const createdRes = await createInvoiceHandler(
      makeJsonRequest("http://localhost:3000/api/invoices", "POST", buildReferenceInvoiceForm(recA.id)),
    );
    const { invoice: created } = (await createdRes.json()) as { invoice: { id: string } };

    const finRes = await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${created.id}/finalize`, "POST"),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(finRes.status).toBe(200);

    // Finalized invoice cannot be edited
    const editAfterFin = await patchInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${created.id}`, "PATCH", buildReferenceInvoiceForm(recA.id)),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(editAfterFin.status).toBe(400);

    // Mutate company profile — snapshot stored on finalized invoice must stay intact
    await patchCompanyProfileHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
        ...VALID_COMPANY_FIXTURE,
        name: "Renamed Company After Finalize",
      }),
    );
    const dbFinal = await InvoiceModel.findOne({ _id: created.id, tenantId: ctxA.tenantId }).lean();
    expect(dbFinal?.issuerSnapshot?.name).toBe("SR International");

    // Recompute totals from stored particulars
    const recomputed = calculateInvoice({
      lines: dbFinal!.particulars.map((p) => ({
        nonTaxableAmount: p.nonTaxableAmount,
        taxableAmount: p.taxableAmount,
        cgstRate: p.cgstRate,
        sgstRate: p.sgstRate,
        igstRate: p.igstRate,
      })),
      gstType: dbFinal!.gstType,
      advancePaid: dbFinal!.totals.advancePaid,
    });
    expect(dbFinal?.totals.grandTotal).toBe(recomputed.grandTotal);

    // Payment & cancel + audit logs
    const payRes = await postPaymentHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${created.id}/payments`, "POST", {
        amountRupees: 4000,
        paidAt: "2026-12-01",
        mode: "UPI",
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(payRes.status).toBe(201);
    const { invoice: paidInv } = (await payRes.json()) as {
      invoice: { paymentStatus: string; totals: { balanceDue: number } };
    };
    expect(paidInv.paymentStatus).toBe("PARTIAL");
    expect(paidInv.totals.balanceDue).toBe(594800);

    const cancelRes = await cancelInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${created.id}/cancel`, "POST", {
        reason: "Client cancelled order",
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(cancelRes.status).toBe(200);

    // Audit log check for finalize, payment, cancel
    const actions = (
      await AuditLogModel.find({ tenantId: ctxA.tenantId }).select("action").lean()
    ).map((a) => a.action);
    expect(actions).toContain("FINALIZE_INVOICE");
    expect(actions).toContain("RECORD_PAYMENT");
    expect(actions).toContain("CANCEL_INVOICE");
  });

  it("audits draft deletion and preserves finalized invoices", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);

    const draftRes = await createInvoiceHandler(
      makeJsonRequest("http://localhost:3000/api/invoices", "POST", buildReferenceInvoiceForm(recA.id)),
    );
    const { invoice: draftInv } = (await draftRes.json()) as {
      invoice: { id: string; invoiceNumber: string };
    };
    const delDraftRes = await deleteInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${draftInv.id}`, "DELETE"),
      { params: Promise.resolve({ id: draftInv.id }) },
    );
    expect(delDraftRes.status).toBe(200);
    expect(
      await InvoiceModel.findOne({ _id: draftInv.id, tenantId: ctxA.tenantId }).lean(),
    ).toBeNull();

    const finalDraftRes = await createInvoiceHandler(
      makeJsonRequest("http://localhost:3000/api/invoices", "POST", buildReferenceInvoiceForm(recA.id)),
    );
    const { invoice: finalInv } = (await finalDraftRes.json()) as {
      invoice: { id: string; invoiceNumber: string };
    };
    expect(finalInv.invoiceNumber).toBe(draftInv.invoiceNumber);
    await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${finalInv.id}/finalize`, "POST"),
      { params: Promise.resolve({ id: finalInv.id }) },
    );
    const delFinalRes = await deleteInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${finalInv.id}`, "DELETE"),
      { params: Promise.resolve({ id: finalInv.id }) },
    );
    expect(delFinalRes.status).toBe(409);
    expect(
      await InvoiceModel.findOne({ _id: finalInv.id, tenantId: ctxA.tenantId }).lean(),
    ).toMatchObject({ status: "FINAL" });

    const actions = (
      await AuditLogModel.find({ tenantId: ctxA.tenantId }).select("action").lean()
    ).map((a) => a.action);
    expect(actions).toContain("DELETE_INVOICE");
  });

  it("rejects a stale draft revision at save and finalization", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, values, params } = await createReferenceDraft(recA.id);
    const url = `http://localhost:3000/api/invoices/${invoice.id}`;
    // Older documents lack a revision field and have the initial revision.
    await InvoiceModel.updateOne({ _id: invoice.id, tenantId: ctxA.tenantId }, { $unset: { revision: 1 } });
    const save = await patchInvoiceHandler(makeJsonRequest(url, "PATCH", {
      ...values, recipientName: "Changed billing name", revision: 0,
    }), { params });
    expect(save.status).toBe(200);

    const finalize = await finalizeInvoiceHandler(makeJsonRequest(`${url}/finalize`, "POST", { revision: 0 }), { params });
    expect(finalize.status).toBe(409);
    const staleSave = await patchInvoiceHandler(makeJsonRequest(url, "PATCH", { ...values, revision: 0 }), { params });
    expect(staleSave.status).toBe(409);
    const current = await getInvoiceHandler(new NextRequest(url), { params });
    expect(await current.json()).toMatchObject({
      invoice: { status: "DRAFT", revision: 1, values: { recipientName: "Changed billing name" } },
    });
  });

  it("finalizes a draft when the HTTP caller sends an empty body", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, params } = await createReferenceDraft(recA.id);
    const finalize = (body: string) => finalizeInvoiceHandler(new NextRequest(
      `http://localhost:3000/api/invoices/${invoice.id}/finalize`, { method: "POST", body },
    ), { params });
    expect((await finalize(" ")).status).toBe(400);
    const response = await finalize("");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ invoice: { status: "FINAL" } });
  });

  it("replays an issued invoice and repairs its audit entry after a write failure", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, params } = await createReferenceDraft(recA.id);
    const url = `http://localhost:3000/api/invoices/${invoice.id}/finalize`;
    const finalize = () => finalizeInvoiceHandler(makeJsonRequest(url, "POST", { revision: 0 }), { params });
    const originalAudit = vi.spyOn(AuditLogModel, "create").mockRejectedValueOnce(new Error("Temporary finalization audit failure"));
    const pendingAudit = vi.spyOn(AuditLogModel, "findOneAndUpdate").mockRejectedValueOnce(new Error("Temporary finalization audit failure"));
    try {
      const first = await finalize();
      expect(first.status).toBe(200);
      const replay = await finalize();
      expect(replay.status).toBe(200);
      expect((await replay.json()).invoice.invoiceNumber).toBe((await first.json()).invoice.invoiceNumber);
      expect(await AuditLogModel.countDocuments({ tenantId: ctxA.tenantId, action: "FINALIZE_INVOICE" })).toBe(1);
    } finally {
      originalAudit.mockRestore();
      pendingAudit.mockRestore();
    }
  });

  it("rejects a retry when a different review was finalized at the same revision", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, params } = await createReferenceDraft(recA.id);
    const url = `http://localhost:3000/api/invoices/${invoice.id}`;
    const review = async () => {
      const response = await getInvoiceHandler(new NextRequest(`${url}?review=1`), { params });
      expect(response.status).toBe(200);
      const { revision, reviewKey } = await response.json();
      return { revision, reviewKey };
    };
    const stale = await review();
    expect((await patchCompanyProfileHandler(makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
      ...VALID_COMPANY_FIXTURE, invoicePrefix: "QA",
    }))).status).toBe(200);
    const current = await review();
    expect(current.revision).toBe(stale.revision);
    expect(current.reviewKey).not.toBe(stale.reviewKey);
    const finalize = (body: typeof current) => finalizeInvoiceHandler(makeJsonRequest(`${url}/finalize`, "POST", body), { params });
    expect((await finalize(current)).status).toBe(200);
    expect((await finalize(current)).status).toBe(200);
    expect((await finalize(stale)).status).toBe(409);
  });

  it("allocates automatic numbers from the issued date and retains issued records", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, values, params } = await createReferenceDraft(recA.id, {
      invoiceNumber: undefined, invoiceDate: "2026-03-31",
    });
    const url = `http://localhost:3000/api/invoices/${invoice.id}`;
    expect((await patchInvoiceHandler(makeJsonRequest(url, "PATCH", {
      ...values, invoiceDate: "2026-04-01",
    }), { params })).status).toBe(200);
    const issued = await finalizeInvoiceHandler(makeJsonRequest(`${url}/finalize`, "POST"), { params });
    expect(issued.status).toBe(200);
    expect((await issued.json()).invoice.invoiceNumber).toMatch(/\/2026-27\/0001$/);
    const deleted = await deleteInvoiceHandler(makeJsonRequest(url, "DELETE"), { params });
    expect(deleted.status).toBe(409);
    expect((await getInvoiceHandler(new NextRequest(url), { params })).status).toBe(200);
  });

  it("records one payment and audit event when the same request is retried", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, params } = await createReferenceDraft(recA.id);
    const url = `http://localhost:3000/api/invoices/${invoice.id}`;
    expect((await finalizeInvoiceHandler(makeJsonRequest(`${url}/finalize`, "POST"), { params })).status).toBe(200);
    const auditWrite = vi.spyOn(AuditLogModel, "findOneAndUpdate").mockRejectedValueOnce(new Error("Transient audit failure"));
    const pay = () => postPaymentHandler(makeJsonRequest(`${url}/payments`, "POST", {
      requestId: "b7b80764-9aa0-4df7-aa0d-56b33d2a362f",
      amountRupees: 1000, paidAt: "2026-12-01T08:00:00.000Z", mode: "NEFT",
    }), { params });
    try {
      const [first, result] = await Promise.all([pay(), pay()]);
      expect(first.status).toBe(201);
      expect(result.status).toBe(201);
      const body = await result.json() as { invoice: InvoiceDetail };
      expect(body.invoice.payments.map((payment) => payment.amount)).toEqual([100000]);
      const stored = await getInvoiceHandler(new NextRequest(url), { params });
      expect((await stored.json()).invoice.payments).toHaveLength(1);
      expect(await AuditLogModel.countDocuments({ tenantId: ctxA.tenantId, action: "RECORD_PAYMENT" })).toBe(1);
    } finally {
      auditWrite.mockRestore();
    }
  });

  it("finalizes a fully prepaid invoice as paid", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, params } = await createReferenceDraft(recA.id, { advancePaidRupees: 9948 });
    const result = await finalizeInvoiceHandler(makeJsonRequest(`http://localhost:3000/api/invoices/${invoice.id}/finalize`, "POST"), { params });
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ invoice: { paymentStatus: "PAID", totals: { balanceDue: 0 } } });
  });

  it("omits current draft items from the previous-invoice search", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice } = await createReferenceDraft(recA.id);
    const response = await previousParticularsHandler(new NextRequest(
      `http://localhost:3000/api/invoices/previous?recipientId=${recA.id}&excludeInvoiceId=${invoice.id}`,
    ));
    expect(await response.json()).toMatchObject({ particulars: [] });
  });

  it("can edit a saved draft after archiving its recipient", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, values, params } = await createReferenceDraft(recA.id);
    const archived = await deleteRecipientHandler(makeJsonRequest(`http://localhost:3000/api/recipients/${recA.id}`, "DELETE"), {
      params: Promise.resolve({ id: recA.id }),
    });
    expect(archived.status).toBe(200);
    expect(await (await listRecipientsHandler(new NextRequest("http://localhost:3000/api/recipients"))).json())
      .toMatchObject({ items: [] });
    const saved = await patchInvoiceHandler(makeJsonRequest(`http://localhost:3000/api/invoices/${invoice.id}`, "PATCH", {
      ...values, recipientName: "Billing name",
    }), { params });
    expect(saved.status).toBe(200);
    const final = await finalizeInvoiceHandler(makeJsonRequest(`http://localhost:3000/api/invoices/${invoice.id}/finalize`, "POST"), { params });
    expect(final.status).toBe(200);
  });

  it("rejects an invalid calendar date instead of advancing to March", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const response = await createInvoiceHandler(makeJsonRequest("http://localhost:3000/api/invoices", "POST", {
      ...buildReferenceInvoiceForm(recA.id), invoiceDate: "2026-02-29",
    }));
    expect(response.status).toBe(400);
  });

  it("uses the taxable row rates when supply switches to interstate", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice } = await createReferenceDraft(recA.id, {
      placeOfSupplyStateCode: "07",
      gstType: "INTRA_STATE",
      gstTypeOverridden: false,
      particulars: [{ description: "Handling", taxType: "TAXABLE", amountRupees: 3600, cgstPercent: 9, sgstPercent: 9, igstPercent: 0 }],
    });
    expect(invoice.totals).toMatchObject({ totalCGST: 0, totalSGST: 0, totalIGST: 64800 });
  });

  it("keeps the issued billing address, terms and logo after profile changes", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const ctx = { tenantId: ctxA.tenantId, userId: ctxA.id, role: ctxA.role };
    const logo = await uploadTenantFile(ctx, {
      buffer: VALID_PNG, filename: "historical.png", kind: "logo", contentType: "image/png",
    });
    await patchCompanyProfileHandler(makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
      ...VALID_COMPANY_FIXTURE, bankAccounts: [], defaultTerms: "Original company terms",
    }));
    await setCompanyFile(ctx, "logo", logo);
    const created = await createInvoiceHandler(makeJsonRequest("http://localhost:3000/api/invoices", "POST", {
      ...buildReferenceInvoiceForm(recA.id, { terms: "", notes: "" }),
      recipientAddressOverride: "Billing Annex, Dock 5",
    }));
    expect(created.status).toBe(201);
    const { invoice } = await created.json() as { invoice: InvoiceDetail };
    const url = `http://localhost:3000/api/invoices/${invoice.id}`;
    const params = Promise.resolve({ id: invoice.id });
    expect((await finalizeInvoiceHandler(makeJsonRequest(`${url}/finalize`, "POST"), { params })).status).toBe(200);
    await clearCompanyFile(ctx, "logo");
    await patchCompanyProfileHandler(makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
      ...VALID_COMPANY_FIXTURE, defaultTerms: "Updated company terms",
    }));

    const printed = await getInvoicePrintModel(ctx, invoice.id);
    expect(printed.recipient).toMatchObject({ addressText: "Billing Annex, Dock 5" });
    expect(printed.terms).toBe("Original company terms");
    expect(printed.bank).toBeUndefined();
    expect(printed.issuer.logoFileId).toBe(logo);
    const download = await downloadFileHandler(new NextRequest(`http://localhost:3000/api/files/${logo}`), {
      params: Promise.resolve({ fileId: logo }),
    });
    expect(download.status).toBe(200);
    await download.arrayBuffer();
  });

  it("regenerates PDFs for issued invoices without complete print snapshots", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, params } = await createReferenceDraft(recA.id);
    const url = `http://localhost:3000/api/invoices/${invoice.id}`;
    expect((await finalizeInvoiceHandler(makeJsonRequest(`${url}/finalize`, "POST"), { params })).status).toBe(200);
    await InvoiceModel.collection.updateOne({ _id: new InvoiceModel.base.Types.ObjectId(invoice.id) }, { $unset: { snapshotVersion: 1 } });
    const render = vi.spyOn(pdfBrowser, "renderInvoicePdfFromUrl").mockResolvedValue(Buffer.from("%PDF-1.7"));
    try {
      const first = await getInvoicePdfHandler(new NextRequest(`${url}/pdf`), { params });
      expect(first.status).toBe(200);
      expect(first.headers.get("Cache-Control")).toBe("private, no-store");
      const second = await getInvoicePdfHandler(new NextRequest(`${url}/pdf`), { params });
      expect(second.status).toBe(200);
      expect(second.headers.get("X-PDF-Cache")).toBe("MISS");
    } finally {
      render.mockRestore();
    }
  });

  it("creates one durable upload job when finalization is replayed", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, params } = await createReferenceDraft(recA.id);
    const url = `http://localhost:3000/api/invoices/${invoice.id}`;

    expect((await finalizeInvoiceHandler(makeJsonRequest(`${url}/finalize`, "POST"), { params })).status).toBe(200);
    expect((await finalizeInvoiceHandler(makeJsonRequest(`${url}/finalize`, "POST"), { params })).status).toBe(200);

    const jobs = await InvoicePdfFileModel.find({ tenantId: ctxA.tenantId, invoiceId: invoice.id }).lean();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ state: "PAUSED", attemptCount: 0, lastError: "" });
  });

  it("returns finalized PDFs without calling Drive on cache miss or cache hit", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, params } = await createReferenceDraft(recA.id);
    const url = `http://localhost:3000/api/invoices/${invoice.id}`;
    expect((await finalizeInvoiceHandler(makeJsonRequest(`${url}/finalize`, "POST"), { params })).status).toBe(200);
    const renderedPdf = Buffer.from("%PDF-1.7 drive-best-effort");
    const render = vi.spyOn(pdfBrowser, "renderInvoicePdfFromUrl").mockResolvedValue(renderedPdf);
    const upload = vi
      .spyOn(driveInvoicePdfs, "uploadInvoicePdfToDrive")
      .mockRejectedValue(new Error("Google Drive unavailable"));
    try {
      const first = await getInvoicePdfHandler(new NextRequest(`${url}/pdf`), { params });
      expect(first.status).toBe(200);
      expect(Buffer.from(await first.arrayBuffer())).toEqual(renderedPdf);

      const second = await getInvoicePdfHandler(new NextRequest(`${url}/pdf`), { params });
      expect(second.status).toBe(200);
      expect(Buffer.from(await second.arrayBuffer())).toEqual(renderedPdf);
      expect(render).toHaveBeenCalledOnce();
      expect(upload).not.toHaveBeenCalled();
    } finally {
      render.mockRestore();
      upload.mockRestore();
    }
  });

  it("backfills durable Drive upload jobs when a legacy finalized PDF is viewed", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);
    const { invoice, params } = await createReferenceDraft(recA.id);
    const url = `http://localhost:3000/api/invoices/${invoice.id}`;
    expect((await finalizeInvoiceHandler(makeJsonRequest(`${url}/finalize`, "POST"), { params })).status).toBe(200);
    await InvoicePdfFileModel.deleteMany({ tenantId: ctxA.tenantId, invoiceId: invoice.id });
    const render = vi.spyOn(pdfBrowser, "renderInvoicePdfFromUrl").mockResolvedValue(Buffer.from("%PDF-1.7"));

    try {
      const first = await getInvoicePdfHandler(new NextRequest(`${url}/pdf`), { params });
      expect(first.status).toBe(200);
      expect(
        await InvoicePdfFileModel.countDocuments({ tenantId: ctxA.tenantId, invoiceId: invoice.id }),
      ).toBe(1);

      await InvoicePdfFileModel.deleteMany({ tenantId: ctxA.tenantId, invoiceId: invoice.id });
      const second = await getInvoicePdfHandler(new NextRequest(`${url}/pdf`), { params });
      expect(second.status).toBe(200);
      expect(second.headers.get("X-PDF-Cache")).toBe("HIT");
      expect(
        await InvoicePdfFileModel.countDocuments({ tenantId: ctxA.tenantId, invoiceId: invoice.id }),
      ).toBe(1);
      expect(render).toHaveBeenCalledOnce();
    } finally {
      render.mockRestore();
    }
  });

  it("creates 50 parallel drafts without reserving issued numbers", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);

    const createResults = await Promise.all(
      Array.from({ length: 50 }, () =>
        createInvoiceHandler(
          makeJsonRequest(
            "http://localhost:3000/api/invoices",
            "POST",
            buildReferenceInvoiceForm(recA.id, { invoiceNumber: undefined }),
          ),
        ),
      ),
    );
    expect(createResults.every((r) => r.status === 201)).toBe(true);
    const drafts = await Promise.all(
      createResults.map(async (r) => ((await r.json()) as { invoice: InvoiceDetail }).invoice),
    );
    expect(new Set(drafts.map((draft) => draft.id)).size).toBe(50);
    expect(drafts.every((draft) => draft.invoiceNumber === "")).toBe(true);
  });

  it("handles 50 parallel finalizations with unique gap-free numbers", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);

    const draftIds: string[] = [];
    for (let i = 0; i < 50; i += 1) {
      const res = await createInvoiceHandler(
        makeJsonRequest(
          "http://localhost:3000/api/invoices",
          "POST",
          buildReferenceInvoiceForm(recA.id, { invoiceNumber: undefined }),
        ),
      );
      const body = (await res.json()) as { invoice: { id: string } };
      draftIds.push(body.invoice.id);
    }

    await InvoiceModel.updateMany(
      { _id: { $in: draftIds }, tenantId: ctxA.tenantId },
      { $unset: { invoiceNumber: "" } },
    );

    const finalizeResults = await Promise.all(
      draftIds.map((id) =>
        finalizeInvoiceHandler(
          makeJsonRequest(`http://localhost:3000/api/invoices/${id}/finalize`, "POST"),
          { params: Promise.resolve({ id }) },
        ),
      ),
    );
    expect(finalizeResults.every((r) => r.status === 200)).toBe(true);
    const numbers = await Promise.all(
      finalizeResults.map(async (r) => ((await r.json()) as { invoice: { invoiceNumber: string } }).invoice.invoiceNumber),
    );
    expect(new Set(numbers).size).toBe(50);
    expect(numbers.map((number) => Number(number.split("/").at(-1))).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 50 }, (_, index) => index + 1),
    );
  });

  it("handles concurrent parallel payments without allowing total paid to exceed grandTotal", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);

    const createdRes = await createInvoiceHandler(
      makeJsonRequest("http://localhost:3000/api/invoices", "POST", buildReferenceInvoiceForm(recA.id)),
    );
    const { invoice: created } = (await createdRes.json()) as { invoice: { id: string } };
    await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${created.id}/finalize`, "POST"),
      { params: Promise.resolve({ id: created.id }) },
    );

    // Parallel payment race: two concurrent ₹6,000 payments on a ₹9,948 invoice -> total must not exceed ₹9,948!
    await Promise.all([
      postPaymentHandler(
        makeJsonRequest(`http://localhost:3000/api/invoices/${created.id}/payments`, "POST", {
          amountRupees: 6000,
          paidAt: "2026-12-01",
          mode: "NEFT",
        }),
        { params: Promise.resolve({ id: created.id }) },
      ),
      postPaymentHandler(
        makeJsonRequest(`http://localhost:3000/api/invoices/${created.id}/payments`, "POST", {
          amountRupees: 6000,
          paidAt: "2026-12-01",
          mode: "NEFT",
        }),
        { params: Promise.resolve({ id: created.id }) },
      ),
    ]);

    const afterPay = await InvoiceModel.findOne({ _id: created.id, tenantId: ctxA.tenantId }).lean();
    const totalPaid = (afterPay?.payments ?? []).reduce((s, p) => s + p.amount, 0);
    expect(totalPaid).toBeLessThanOrEqual(afterPay!.totals.grandTotal);
  });

  it("validates saved particulars scoping, usage increments, uploads, pagination, and filters", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);

    const rec2Res = await createRecipientHandler(
      makeJsonRequest("http://localhost:3000/api/recipients", "POST", {
        ...VALID_RECIPIENT_FIXTURE,
        name: "Second Client",
      }),
    );
    const { recipient: rec2 } = (await rec2Res.json()) as { recipient: { id: string } };

    const pRes = await createParticularHandler(
      makeJsonRequest(`http://localhost:3000/api/recipients/${recA.id}/particulars`, "POST", {
        recipientId: recA.id,
        description: "Bonded Fee",
        sacCode: "996713",
        defaultTaxType: "TAXABLE",
        defaultAmount: 80000,
        defaultCgstRate: 900,
        defaultSgstRate: 900,
        defaultIgstRate: 1800,
      }),
      { params: Promise.resolve({ id: recA.id }) },
    );
    expect(pRes.status).toBe(201);
    const { particular } = (await pRes.json()) as { particular: { id: string } };

    await recordParticularUsageHandler(
      makeJsonRequest(`http://localhost:3000/api/recipients/${recA.id}/particulars/use`, "POST", {
        ids: [particular.id],
      }),
      { params: Promise.resolve({ id: recA.id }) },
    );
    const listA = await (await listParticularsHandler(new NextRequest(`http://localhost:3000/api/recipients/${recA.id}/particulars`), { params: Promise.resolve({ id: recA.id }) })).json();
    const list2 = await (await listParticularsHandler(new NextRequest(`http://localhost:3000/api/recipients/${rec2.id}/particulars`), { params: Promise.resolve({ id: rec2.id }) })).json();
    expect(listA.items[0]?.usageCount).toBe(1);
    expect(list2.items).toHaveLength(0);

    // Create draft invoice for filter & search check
    await createInvoiceHandler(
      makeJsonRequest("http://localhost:3000/api/invoices", "POST", buildReferenceInvoiceForm(recA.id, { invoiceNumber: "INV/2026-27/0010" })),
    );

    // Upload validation: reject renamed .exe & SVG with <script>, reject >2MB
    const exeFd = new FormData();
    exeFd.append("file", new File([Buffer.from("MZ\x90\x00exe-payload")], "evil.png", { type: "image/png" }));
    expect(
      (await uploadCompanyFileHandler(
        new NextRequest("http://localhost:3000/api/company/files?kind=logo", {
          method: "POST",
          headers: { origin: "http://localhost:3000", host: "localhost:3000" },
          body: exeFd,
        }),
      )).status,
    ).toBe(400);

    const svgFd = new FormData();
    svgFd.append("file", new File([Buffer.from("<svg><script>alert(1)</script></svg>")], "xss.svg", { type: "image/svg+xml" }));
    expect(
      (await uploadCompanyFileHandler(
        new NextRequest("http://localhost:3000/api/company/files?kind=logo", {
          method: "POST",
          headers: { origin: "http://localhost:3000", host: "localhost:3000" },
          body: svgFd,
        }),
      )).status,
    ).toBe(400);

    const bigFd = new FormData();
    bigFd.append("file", new File([Buffer.concat([VALID_PNG, Buffer.alloc(2 * 1024 * 1024 + 50)])], "big.png", { type: "image/png" }));
    expect(
      (await uploadCompanyFileHandler(
        new NextRequest("http://localhost:3000/api/company/files?kind=logo", {
          method: "POST",
          headers: { origin: "http://localhost:3000", host: "localhost:3000" },
          body: bigFd,
        }),
      )).status,
    ).toBe(400);

    // Filter, search & profile response shape
    const filtered = await (await listInvoicesHandler(new NextRequest("http://localhost:3000/api/invoices?search=INV/2026&status=DRAFT&from=2026-11-01&to=2026-11-30&page=1&pageSize=20"))).json();
    expect(filtered.items).toHaveLength(1);
    expect((await getCompanyProfileHandler()).status).toBe(200);
  });

  it("clones previous invoice particulars for the selected recipient", async () => {
    const { ctxA, recA, recB } = await seedTwoTenants();
    setSessionIdentity(ctxA);

    const rec2Res = await createRecipientHandler(
      makeJsonRequest("http://localhost:3000/api/recipients", "POST", {
        ...VALID_RECIPIENT_FIXTURE,
        name: "Empty History Client",
      }),
    );
    const { recipient: rec2 } = (await rec2Res.json()) as { recipient: { id: string } };

    await createInvoiceHandler(
      makeJsonRequest("http://localhost:3000/api/invoices", "POST", buildReferenceInvoiceForm(recA.id, { invoiceNumber: "INV/2026-27/0011" })),
    );

    const prevRes = await previousParticularsHandler(
      new NextRequest(`http://localhost:3000/api/invoices/previous?recipientId=${recA.id}`),
    );
    expect(prevRes.status).toBe(200);
    const prevA = (await prevRes.json()) as { particulars: unknown[] };
    expect(prevA.particulars).toHaveLength(6);

    const prev2 = (await (
      await previousParticularsHandler(
        new NextRequest(`http://localhost:3000/api/invoices/previous?recipientId=${rec2.id}`),
      )
    ).json()) as { particulars: unknown[] };
    expect(prev2.particulars).toHaveLength(0);
    expect(recB.id).toBeTruthy();
  });

  it("supports paymentStatus filter on GET /api/invoices", async () => {
    const { ctxA, recA } = await seedTwoTenants();
    setSessionIdentity(ctxA);

    const d1 = await (await createInvoiceHandler(makeJsonRequest("http://localhost:3000/api/invoices", "POST", buildReferenceInvoiceForm(recA.id)))).json() as { invoice: { id: string } };
    await finalizeInvoiceHandler(makeJsonRequest(`http://localhost:3000/api/invoices/${d1.invoice.id}/finalize`, "POST"), { params: Promise.resolve({ id: d1.invoice.id }) });
    await postPaymentHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${d1.invoice.id}/payments`, "POST", {
        amountRupees: 9948,
        paidAt: "2026-12-01",
        mode: "UPI",
      }),
      { params: Promise.resolve({ id: d1.invoice.id }) },
    );

    await createInvoiceHandler(makeJsonRequest("http://localhost:3000/api/invoices", "POST", buildReferenceInvoiceForm(recA.id)));
    const paidOnly = await (await listInvoicesHandler(new NextRequest("http://localhost:3000/api/invoices?paymentStatus=PAID"))).json() as { items: unknown[] };
    expect(paidOnly.items).toHaveLength(1);
  });

  it("auto-computes GMR Warehouse Charges (18% of Menziz Charges SAC 996713) and displays recipient shortForm strictly in tax-bill", async () => {
    const { ctxA } = await seedTwoTenants();
    setSessionIdentity(ctxA);

    const shortRecRes = await createRecipientHandler(
      makeJsonRequest("http://localhost:3000/api/recipients", "POST", {
        ...VALID_RECIPIENT_FIXTURE,
        name: "Alpha Global Logistics Pvt Ltd",
        shortForm: "AGL",
      }),
    );
    expect(shortRecRes.status).toBe(201);
    const { recipient: shortRec } = (await shortRecRes.json()) as {
      recipient: { id: string; shortForm: string };
    };
    expect(shortRec.shortForm).toBe("AGL");

    const invRes = await createInvoiceHandler(
      makeJsonRequest("http://localhost:3000/api/invoices", "POST", {
        ...buildReferenceInvoiceForm(shortRec.id, {
          invoiceNumber: "INV/2026-27/0077",
          recipientName: "Alpha Global Logistics Pvt Ltd",
        }),
        particulars: [
          {
            description: "Menziz Charges",
            sacCode: "996713",
            taxType: "NON_TAXABLE",
            amountRupees: 1175,
            cgstPercent: 0,
            sgstPercent: 0,
            igstPercent: 0,
          },
          {
            description: "Clearance Charges",
            sacCode: "996713",
            taxType: "TAXABLE",
            amountRupees: 1000,
            cgstPercent: 9,
            sgstPercent: 9,
            igstPercent: 0,
          },
        ],
      }),
    );
    expect(invRes.status).toBe(201);
    const { invoice } = (await invRes.json()) as {
      invoice: { id: string; values: { recipientName: string } };
    };
    // Regular invoice view keeps full legal recipient name
    expect(invoice.values.recipientName).toBe("Alpha Global Logistics Pvt Ltd");

    const draftReport = await getTaxBillHandler(new NextRequest("http://localhost:3000/api/tax-bill?month=11&year=2026"));
    expect(await draftReport.json()).toMatchObject({ report: { rows: [] } });
    const finalized = await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${invoice.id}/finalize`, "POST"),
      { params: Promise.resolve({ id: invoice.id }) },
    );
    expect(finalized.status).toBe(200);
    expect((await finalized.json()).invoice.invoiceNumber).toBe("INV/2026-27/0077");

    const taxBillRes = await getTaxBillHandler(
      new NextRequest("http://localhost:3000/api/tax-bill?month=11&year=2026"),
    );
    expect(taxBillRes.status).toBe(200);
    const { report } = (await taxBillRes.json()) as {
      report: {
        rows: Array<{ gmrWarehouseChargesRupees: number | null; recipientName: string }>;
        totals: { gmrWarehouseChargesRupees: number };
      };
    };
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]?.gmrWarehouseChargesRupees).toBe(211.5);
    expect(report.rows[0]?.recipientName).toBe("AGL");
    expect(report.totals.gmrWarehouseChargesRupees).toBe(211.5);
  });
});
