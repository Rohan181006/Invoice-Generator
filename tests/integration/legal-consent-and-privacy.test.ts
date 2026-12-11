import "./setup";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as signupHandler } from "@/app/api/auth/signup/route";
import { PATCH as patchCompanyHandler } from "@/app/api/company/profile/route";
import { POST as createInvoiceHandler } from "@/app/api/invoices/route";
import { POST as finalizeInvoiceHandler } from "@/app/api/invoices/[id]/finalize/route";
import { POST as postPrivacyExportHandler } from "@/app/api/privacy/export/route";
import { GET as downloadPrivacyExportHandler } from "@/app/api/privacy/exports/[jobId]/route";
import { POST as postPrivacyDeleteHandler } from "@/app/api/privacy/delete/route";
import { POST as postGrievanceHandler } from "@/app/api/privacy/grievance/route";
import { resetRateLimit } from "@/lib/auth/rate-limit";
import { getDatabase } from "@/lib/db/mongoose";
import { setEmailHookForTest, type SendEmailInput } from "@/lib/email";
import {
  INVOICE_PDFS_BUCKET,
  PRIVACY_EXPORTS_BUCKET,
  TENANT_FILES_BUCKET,
  saveCachedInvoicePdf,
  uploadTenantFile,
} from "@/lib/gridfs/files";
import { GrievanceReportModel } from "@/models/grievance-report.model";
import { AuditLogModel } from "@/models/audit-log.model";
import { InvoiceModel } from "@/models/invoice.model";
import { PasswordResetRequestModel } from "@/models/password-reset.model";
import { PrivacyJobModel } from "@/models/privacy-job.model";
import { RecipientModel } from "@/models/recipient.model";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";
import { runDataRetentionJob } from "@/services/retention.service";
import { buildReferenceInvoiceForm, VALID_COMPANY_FIXTURE, VALID_RECIPIENT_FIXTURE } from "../fixtures/invoice-fixtures";
import {
  makeJsonRequest,
  resetDefaultHeadersAndCookies,
  resetMemoryMongo,
  setSessionIdentity,
  startMemoryMongo,
  stopMemoryMongo,
} from "./setup";

const sentEmails: SendEmailInput[] = [];

beforeAll(async () => {
  await startMemoryMongo();
});

beforeEach(async () => {
  await resetMemoryMongo();
  resetDefaultHeadersAndCookies();
  setSessionIdentity(null);
  sentEmails.length = 0;
  setEmailHookForTest((msg) => {
    sentEmails.push(msg);
  });
  resetRateLimit("signup:127.0.0.1");
});

afterAll(async () => {
  setEmailHookForTest(null);
  await stopMemoryMongo();
});

describe("Tenant-scoped data export, grievance submission, deletion, and retention", () => {
  it("exports strictly tenant-scoped JSON+CSV data and purges all deleted tenant rows & GridFS/PDF files", async () => {
    // Tenant A setup
    await signupHandler(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        companyName: "Tenant A Exports",
        name: "Owner A",
        email: "owner.a@example.com",
        password: "Password1!",
        confirmPassword: "Password1!",
      }),
    );
    const userA = (await UserModel.findOne({ email: "owner.a@example.com" }).lean())!;
    const ctxA = { id: userA._id.toString(), tenantId: userA.tenantId!.toString(), role: "OWNER" as const };
    setSessionIdentity(ctxA);

    await patchCompanyHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", VALID_COMPANY_FIXTURE),
    );

    const recA = await RecipientModel.create({
      ...VALID_RECIPIENT_FIXTURE,
      name: "Tenant A Client",
      tenantId: userA.tenantId!,
    });
    const invARes = await createInvoiceHandler(
      makeJsonRequest(
        "http://localhost:3000/api/invoices",
        "POST",
        buildReferenceInvoiceForm(recA._id.toString(), { invoiceNumber: "INV/TA/0001" }),
      ),
    );
    expect(invARes.status).toBe(201);
    const { invoice: invA } = (await invARes.json()) as { invoice: { id: string } };
    expect((await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${invA.id}/finalize`, "POST"),
      { params: Promise.resolve({ id: invA.id }) },
    )).status).toBe(200);

    // Upload logo + cached PDF in GridFS for Tenant A
    const pngBuf = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    await uploadTenantFile(
      { tenantId: ctxA.tenantId, userId: ctxA.id, role: "OWNER" },
      { buffer: pngBuf, filename: "logo.png", contentType: "image/png", kind: "logo" },
    );
    await saveCachedInvoicePdf(
      { tenantId: ctxA.tenantId, userId: ctxA.id, role: "OWNER" },
      invA.id,
      "FINAL-1",
      Buffer.from("%PDF-1.4 dummy"),
    );

    // Tenant B setup (must remain untouched and excluded from Tenant A export)
    await signupHandler(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        companyName: "Tenant B Private",
        name: "Owner B",
        email: "owner.b@example.com",
        password: "Password1!",
        confirmPassword: "Password1!",
      }),
    );
    const userB = (await UserModel.findOne({ email: "owner.b@example.com" }).lean())!;
    const tenantBId = userB.tenantId!.toString();
    await RecipientModel.create({
      ...VALID_RECIPIENT_FIXTURE,
      name: "Tenant B Secret Client",
      tenantId: userB.tenantId!,
    });
    await saveCachedInvoicePdf(
      { tenantId: tenantBId, userId: userB._id.toString(), role: "OWNER" },
      "inv-b-1",
      "FINAL-1",
      Buffer.from("%PDF-1.4 tenant-b"),
    );

    // Export Tenant A data cleanly
    setSessionIdentity(ctxA);
    const expRes = await postPrivacyExportHandler(
      makeJsonRequest("http://localhost:3000/api/privacy/export", "POST", { scope: "tenant" }),
    );
    expect(expRes.status).toBe(201);
    const { job } = (await expRes.json()) as { job: { _id: string } };

    const dlRes = await downloadPrivacyExportHandler(
      new NextRequest(`http://localhost:3000/api/privacy/exports/${job._id}`),
      { params: Promise.resolve({ jobId: job._id }) },
    );
    expect(dlRes.status).toBe(200);
    const exportedText = await dlRes.text();
    const exportedJson = JSON.parse(exportedText) as {
      tenant: { companyProfile: { bankAccounts: Array<{ accountNumberMasked: string }> } };
      recipients: Array<{ name: string }>;
      csv: Record<string, string>;
    };
    expect(exportedText).toContain("Tenant A Client");
    expect(exportedText).not.toContain("Tenant B Secret Client");
    expect(exportedText).not.toContain("123456789012"); // Full bank account masked
    expect(exportedJson.tenant.companyProfile.bankAccounts[0]?.accountNumberMasked).toContain("9012");
    expect(exportedJson.csv["invoices.csv"]).toContain("INV/TA/0001");

    // Submit grievance
    const grvRes = await postGrievanceHandler(
      makeJsonRequest("http://localhost:3000/api/privacy/grievance", "POST", {
        subject: "Data export check",
        message: "Testing grievance submission flow.",
      }),
    );
    expect(grvRes.status).toBe(201);
    expect(await GrievanceReportModel.countDocuments({ tenantId: userA.tenantId })).toBe(1);

    // Wrong password rejected for deletion
    const badDel = await postPrivacyDeleteHandler(
      makeJsonRequest("http://localhost:3000/api/privacy/delete", "POST", {
        scope: "tenant",
        password: "WrongPassword1!",
        confirmationText: "DELETE WORKSPACE",
      }),
    );
    expect(badDel.status).toBe(400);

    // Correct password + confirmation deletes ALL Tenant A records + GridFS files + cached PDFs
    const goodDel = await postPrivacyDeleteHandler(
      makeJsonRequest("http://localhost:3000/api/privacy/delete", "POST", {
        scope: "tenant",
        password: "Password1!",
        confirmationText: "DELETE WORKSPACE",
        executeImmediately: true,
      }),
    );
    expect(goodDel.status).toBe(200);

    expect(await TenantModel.findById(ctxA.tenantId).lean()).toBeNull();
    expect(await UserModel.countDocuments({ tenantId: userA.tenantId })).toBe(0);
    expect(await InvoiceModel.countDocuments({ tenantId: userA.tenantId })).toBe(0);
    expect(await RecipientModel.countDocuments({ tenantId: userA.tenantId })).toBe(0);

    const db = await getDatabase();
    for (const bucket of [TENANT_FILES_BUCKET, INVOICE_PDFS_BUCKET, PRIVACY_EXPORTS_BUCKET]) {
      const remainingA = await db
        .collection(`${bucket}.files`)
        .countDocuments({ "metadata.tenantId": ctxA.tenantId });
      expect(remainingA).toBe(0);
    }

    // Tenant B records and GridFS PDF remain intact
    expect(await TenantModel.findById(tenantBId).lean()).not.toBeNull();
    const remainingB = await db
      .collection(`${INVOICE_PDFS_BUCKET}.files`)
      .countDocuments({ "metadata.tenantId": tenantBId });
    expect(remainingB).toBe(1);
  });

  it("reclaims an interrupted deletion once even after the user records are gone", async () => {
    const tenant = await TenantModel.create({ name: "Interrupted deletion", companyProfile: { name: "Interrupted deletion" } });
    const user = await UserModel.create({ name: "Owner", email: "closed@example.test", tenantId: tenant._id });
    const scheduledFor = new Date(Date.now() - 60 * 60_000);
    const job = await PrivacyJobModel.create({
      tenantId: tenant._id, userId: user._id, type: "delete_tenant", status: "PROCESSING", scheduledFor,
    });
    await UserModel.deleteOne({ _id: user._id });
    const reports = await Promise.all([runDataRetentionJob(), runDataRetentionJob()]);
    expect(reports.reduce((count, report) => count + report.executedScheduledDeletions, 0)).toBe(1);
    expect((await PrivacyJobModel.findById(job._id).lean())?.status).toBe("COMPLETED");
    expect(await TenantModel.exists({ _id: tenant._id })).toBeNull();
    expect(await AuditLogModel.countDocuments({ tenantId: tenant._id, action: "DATA_DELETION_COMPLETED" })).toBe(1);
  });

  it("retention job purges expired reset tokens and expired privacy export GridFS files", async () => {
    const expiredDate = new Date(Date.now() - 10_000);
    await PasswordResetRequestModel.create({
      email: "expired@example.com",
      codeHash: "hash",
      expiresAt: expiredDate,
      ip: "127.0.0.1",
    });

    const job = await PrivacyJobModel.create({
      userId: (await UserModel.create({
        name: "Ret User",
        email: "ret@example.com",
        role: "OWNER",
      }))._id,
      type: "export_user",
      status: "COMPLETED",
      fileId: "000000000000000000000001",
      filename: "expired.json",
      expiresAt: expiredDate,
      requestedByIp: "127.0.0.1",
    });

    const report = await runDataRetentionJob();
    expect(report.purgedResetRequests).toBeGreaterThanOrEqual(1);
    expect(report.purgedExpiredExports).toBeGreaterThanOrEqual(1);
    const updatedJob = await PrivacyJobModel.findById(job._id).lean();
    expect(updatedJob?.fileId).toBe("");
  });
});
