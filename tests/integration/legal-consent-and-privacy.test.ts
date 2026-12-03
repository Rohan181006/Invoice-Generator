import "./setup";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as signupHandler } from "@/app/api/auth/signup/route";
import { PATCH as patchCompanyHandler } from "@/app/api/company/profile/route";
import { POST as createInvoiceHandler } from "@/app/api/invoices/route";
import { POST as postConsentHandler } from "@/app/api/legal/consent/route";
import { POST as postPrivacyExportHandler } from "@/app/api/privacy/export/route";
import { GET as downloadPrivacyExportHandler } from "@/app/api/privacy/exports/[jobId]/route";
import { POST as postPrivacyDeleteHandler } from "@/app/api/privacy/delete/route";
import { POST as postGrievanceHandler } from "@/app/api/privacy/grievance/route";
import { authConfig } from "@/lib/auth/config";
import { resolveGoogleUser } from "@/lib/auth/google-account";
import { resetRateLimit } from "@/lib/auth/rate-limit";
import { getUserSessionState } from "@/lib/auth/session-state";
import { getDatabase } from "@/lib/db/mongoose";
import { setEmailHookForTest, type SendEmailInput } from "@/lib/email";
import {
  INVOICE_PDFS_BUCKET,
  PRIVACY_EXPORTS_BUCKET,
  TENANT_FILES_BUCKET,
  saveCachedInvoicePdf,
  uploadTenantFile,
} from "@/lib/gridfs/files";
import { setLegalVersionOverridesForTest } from "@/lib/legal/consent";
import { ConsentRecordModel } from "@/models/consent-record.model";
import { GrievanceReportModel } from "@/models/grievance-report.model";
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
  setLegalVersionOverridesForTest(null);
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
  setLegalVersionOverridesForTest(null);
  setEmailHookForTest(null);
  await stopMemoryMongo();
});

describe("Legal consent records, version bumps, tenant-scoped export/deletion, and retention", () => {
  it("blocks signup without acceptLegal checkbox and records ConsentRecord for email & Google sign-up", async () => {
    // Sign-up without checkbox must fail
    const rejected = await signupHandler(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        companyName: "Consent Co",
        name: "Owner",
        email: "consent@example.com",
        password: "Password1!",
        confirmPassword: "Password1!",
        acceptLegal: false,
      }),
    );
    expect(rejected.status).toBe(400);

    // Valid email sign-up records Terms + Privacy ConsentRecords
    const accepted = await signupHandler(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        companyName: "Consent Co",
        name: "Owner",
        email: "consent@example.com",
        password: "Password1!",
        confirmPassword: "Password1!",
        acceptLegal: true,
      }),
    );
    expect(accepted.status).toBe(201);

    const emailUser = await UserModel.findOne({ email: "consent@example.com" }).lean();
    expect(emailUser?.acceptedTermsVersion).toBe("1.0");
    expect(emailUser?.acceptedPrivacyVersion).toBe("1.0");

    const emailConsents = await ConsentRecordModel.find({ userId: emailUser!._id }).lean();
    expect(emailConsents.map((c) => c.document).sort()).toEqual(["privacy", "terms"]);
    expect(emailConsents.every((c) => c.method === "checkbox")).toBe(true);

    // Google sign-up also records Terms + Privacy ConsentRecords automatically on first sign-in
    const googleUser = await resolveGoogleUser({
      providerAccountId: "sub-legal-1",
      profile: {
        email: "google.legal@gmail.com",
        email_verified: true,
        name: "Google Founder",
        sub: "sub-legal-1",
      },
      ip: "203.0.113.10",
      userAgent: "VitestAgent/1.0",
    });
    expect(googleUser).not.toBeNull();
    const googleConsents = await ConsentRecordModel.find({ userId: googleUser!.id }).lean();
    expect(googleConsents.map((c) => c.document).sort()).toEqual(["privacy", "terms"]);
    expect(googleConsents.every((c) => c.method === "google" && c.ip === "203.0.113.10")).toBe(true);
  });

  it("requires DPA acceptance at onboarding and enforces re-consent modal/block on version bump", async () => {
    const googleUser = await resolveGoogleUser({
      providerAccountId: "sub-dpa-1",
      profile: {
        email: "dpa.owner@gmail.com",
        email_verified: true,
        name: "DPA Owner",
        sub: "sub-dpa-1",
      },
    });
    setSessionIdentity({
      id: googleUser!.id,
      tenantId: "",
      role: "OWNER",
      onboardingComplete: false,
    });

    // Reject onboarding without DPA acceptance
    const noDpaRes = await patchCompanyHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
        ...VALID_COMPANY_FIXTURE,
        acceptDpa: false,
        dpaSignerName: "DPA Owner",
      }),
    );
    expect(noDpaRes.status).toBe(400);

    // Succeed with DPA acceptance & record DPA ConsentRecord
    const okDpaRes = await patchCompanyHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
        ...VALID_COMPANY_FIXTURE,
        acceptDpa: true,
        dpaSignerName: "DPA Owner",
      }),
    );
    expect(okDpaRes.status).toBe(200);
    const onboarded = (await okDpaRes.json()) as { tenantId: string };

    const dpaRecords = await ConsentRecordModel.find({
      tenantId: onboarded.tenantId,
      document: "dpa",
    }).lean();
    expect(dpaRecords).toHaveLength(1);
    expect(dpaRecords[0]?.signerName).toBe("DPA Owner");
    expect(dpaRecords[0]?.method).toBe("onboarding");

    // Material Terms version bump -> session becomes outdated -> middleware blocks app/APIs
    setLegalVersionOverridesForTest({ terms: "2.0" });
    const sessionStateAfterBump = await getUserSessionState(googleUser!.id, { bypassCache: true });
    expect(sessionStateAfterBump?.legalConsentCurrent).toBe(false);

    const blockedPage = authConfig.callbacks.authorized({
      auth: {
        user: {
          id: googleUser!.id,
          tenantId: onboarded.tenantId,
          role: "OWNER",
          onboardingComplete: true,
          legalConsentCurrent: false,
          termsPrivacyCurrent: false,
        },
      } as never,
      request: {
        nextUrl: new URL("http://localhost:3000/dashboard"),
        url: "http://localhost:3000/dashboard",
      } as never,
    });
    expect((blockedPage as Response).headers.get("location")).toContain("/consent");

    const blockedApi = authConfig.callbacks.authorized({
      auth: {
        user: {
          id: googleUser!.id,
          tenantId: onboarded.tenantId,
          role: "OWNER",
          onboardingComplete: true,
          legalConsentCurrent: false,
          termsPrivacyCurrent: false,
        },
      } as never,
      request: {
        nextUrl: new URL("http://localhost:3000/api/invoices"),
        url: "http://localhost:3000/api/invoices",
      } as never,
    });
    expect((blockedApi as Response).status).toBe(403);

    // Accepting v2.0 via modal endpoint restores legalConsentCurrent
    setSessionIdentity({
      id: googleUser!.id,
      tenantId: onboarded.tenantId,
      role: "OWNER",
      onboardingComplete: true,
    });
    const acceptV2Res = await postConsentHandler(
      makeJsonRequest("http://localhost:3000/api/legal/consent", "POST", {
        documents: ["terms"],
      }),
    );
    expect(acceptV2Res.status).toBe(200);
    const acceptV2Body = (await acceptV2Res.json()) as { legalConsentCurrent: boolean };
    expect(acceptV2Body.legalConsentCurrent).toBe(true);
  });

  it("exports strictly tenant-scoped JSON+CSV data and purges all deleted tenant rows & GridFS/PDF files", async () => {
    // Tenant A setup
    await signupHandler(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        companyName: "Tenant A Exports",
        name: "Owner A",
        email: "owner.a@example.com",
        password: "Password1!",
        confirmPassword: "Password1!",
        acceptLegal: true,
      }),
    );
    const userA = (await UserModel.findOne({ email: "owner.a@example.com" }).lean())!;
    const ctxA = { id: userA._id.toString(), tenantId: userA.tenantId!.toString(), role: "OWNER" as const };
    setSessionIdentity(ctxA);

    await patchCompanyHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
        ...VALID_COMPANY_FIXTURE,
        acceptDpa: true,
        dpaSignerName: "Owner A",
      }),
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
        acceptLegal: true,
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
    expect(await ConsentRecordModel.countDocuments({ tenantId: userA.tenantId })).toBe(0);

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
