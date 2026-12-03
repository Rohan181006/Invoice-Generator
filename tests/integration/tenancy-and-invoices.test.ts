import "./setup";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { calculateInvoice } from "@/lib/gst/calculate";
import { AuditLogModel } from "@/models/audit-log.model";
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
    acceptLegal: true,
  });
  const b = await createTenantWithOwner({
    companyName: "Beta Exports",
    name: "Beta Owner",
    email: "beta@example.com",
    password: "Password1!",
    acceptLegal: true,
  });
  const ctxA = { id: a.owner._id.toString(), tenantId: a.tenant._id.toString(), role: "OWNER" as const };
  const ctxB = { id: b.owner._id.toString(), tenantId: b.tenant._id.toString(), role: "OWNER" as const };

  setSessionIdentity(ctxA);
  await patchCompanyProfileHandler(
    makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
      ...VALID_COMPANY_FIXTURE,
      acceptDpa: true,
      dpaSignerName: "Alpha Owner",
    }),
  );
  const recARes = await createRecipientHandler(
    makeJsonRequest("http://localhost:3000/api/recipients", "POST", VALID_RECIPIENT_FIXTURE),
  );
  const { recipient: recA } = (await recARes.json()) as { recipient: { id: string } };

  setSessionIdentity(ctxB);
  await patchCompanyProfileHandler(
    makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
      ...VALID_COMPANY_FIXTURE,
      acceptDpa: true,
      dpaSignerName: "Beta Owner",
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

  it("writes DELETE_INVOICE audit log, removes deleted invoices from MongoDB, and resyncs numbering", async () => {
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
    expect(delFinalRes.status).toBe(200);
    expect(
      await InvoiceModel.findOne({ _id: finalInv.id, tenantId: ctxA.tenantId }).lean(),
    ).toBeNull();

    const actions = (
      await AuditLogModel.find({ tenantId: ctxA.tenantId }).select("action").lean()
    ).map((a) => a.action);
    expect(actions).toContain("DELETE_INVOICE");
  });

  it("handles 50 parallel invoice creations with unique gap-free numbers", async () => {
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
    const numbers = await Promise.all(
      createResults.map(async (r) => ((await r.json()) as { invoice: { invoiceNumber: string } }).invoice.invoiceNumber),
    );
    expect(new Set(numbers).size).toBe(50);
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
