import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { LEGAL_OPERATIONAL_DEFAULTS, LEGAL_PLACEHOLDERS } from "@/legal.config";
import { invalidateUserSessionCache } from "@/lib/auth/session-state";
import { dashboardTag, safeRevalidateTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import { sendEmailAsync } from "@/lib/email";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  deleteAllTenantGridFsFiles,
  readPrivacyExportFile,
  savePrivacyExportFile,
} from "@/lib/gridfs/files";
import { getUserConsentHistory } from "@/lib/legal/consent";
import { maskBankAccountNumber } from "@/lib/privacy/mask";
import { scopedDeleteMany, toObjectId } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import { AuditLogModel } from "@/models/audit-log.model";
import { ConsentRecordModel } from "@/models/consent-record.model";
import { CounterModel } from "@/models/counter.model";
import { GrievanceReportModel } from "@/models/grievance-report.model";
import { InvoiceModel } from "@/models/invoice.model";
import {
  PasswordResetRequestModel,
  PasswordResetTokenModel,
} from "@/models/password-reset.model";
import { PrivacyJobModel } from "@/models/privacy-job.model";
import { RecipientParticularModel } from "@/models/recipient-particular.model";
import { RecipientModel } from "@/models/recipient.model";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";
import { writeAuditLog } from "./audit.service";

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(","));
  return [headerLine, ...dataLines].join("\n");
}

function appOrigin(): string {
  return process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.AUTH_URL?.trim() || "http://localhost:3000";
}

export async function runPrivacyExportJob(jobId: string): Promise<void> {
  await connectToDatabase();
  const job = await PrivacyJobModel.findById(jobId);
  if (!job) {
    return;
  }

  try {
    job.status = "PROCESSING";
    await job.save();

    const userId = job.userId.toString();
    const tenantId = job.tenantId?.toString();
    const user = await UserModel.findById(userId)
      .select("name email role authProviders acceptedTermsVersion acceptedPrivacyVersion createdAt")
      .lean();
    if (!user) {
      throw new NotFoundError("User not found");
    }

    const consents = await getUserConsentHistory(userId);
    const exportBundle: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      scope: job.type === "export_tenant" ? "tenant" : "user",
      user: {
        id: userId,
        name: user.name,
        email: user.email,
        role: user.role,
        authProviders: user.authProviders,
        acceptedTermsVersion: user.acceptedTermsVersion ?? "",
        acceptedPrivacyVersion: user.acceptedPrivacyVersion ?? "",
        createdAt: user.createdAt,
      },
      consentRecords: consents,
    };

    const csvFiles: Record<string, string> = {};

    if (job.type === "export_tenant" && tenantId) {
      const ctx: TenantContext = { tenantId, userId, role: "OWNER" };
      const tenantObjectId = toObjectId(tenantId, "tenantId");

      const [tenant, recipients, particulars, invoices, tenantConsents] = await Promise.all([
        TenantModel.findById(tenantObjectId).lean(),
        RecipientModel.find({ tenantId: tenantObjectId }).lean(),
        RecipientParticularModel.find({ tenantId: tenantObjectId }).lean(),
        InvoiceModel.find({ tenantId: tenantObjectId }).lean(),
        ConsentRecordModel.find({ tenantId: tenantObjectId }).sort({ acceptedAt: -1 }).lean(),
      ]);

      const sanitizedTenant = tenant
        ? {
            id: tenant._id.toString(),
            name: tenant.name,
            acceptedDpaVersion: tenant.acceptedDpaVersion ?? "",
            companyProfile: {
              ...tenant.companyProfile,
              bankAccounts: (tenant.companyProfile?.bankAccounts ?? []).map((acct) => ({
                accountNumberMasked: maskBankAccountNumber(acct.accountNumber),
                bankName: acct.bankName,
                branch: acct.branch,
                ifsc: acct.ifsc,
                isDefault: acct.isDefault,
              })),
            },
          }
        : null;

      exportBundle.tenant = sanitizedTenant;
      exportBundle.tenantConsentRecords = tenantConsents.map((c) => ({
        document: c.document,
        version: c.version,
        acceptedAt: c.acceptedAt,
        method: c.method,
        signerName: c.signerName,
      }));
      exportBundle.recipients = recipients;
      exportBundle.particulars = particulars;
      exportBundle.invoices = invoices;

      csvFiles["invoices.csv"] = toCsv(
        ["Invoice Number", "Date", "Status", "Payment Status", "Recipient", "Grand Total (Paise)", "Balance Due (Paise)"],
        invoices.map((inv) => [
          inv.invoiceNumber,
          inv.invoiceDate.toISOString().slice(0, 10),
          inv.status,
          inv.paymentStatus,
          inv.recipientName,
          inv.totals.grandTotal,
          inv.totals.balanceDue,
        ]),
      );

      csvFiles["recipients.csv"] = toCsv(
        ["Name", "Short Form", "GSTIN", "Email", "Phone", "City", "State", "State Code"],
        recipients.map((r) => [
          r.name,
          r.shortForm ?? "",
          r.gstin ?? "",
          r.email ?? "",
          r.phone ?? "",
          r.address.city,
          r.address.state,
          r.address.stateCode,
        ]),
      );

      csvFiles["particulars.csv"] = toCsv(
        ["Recipient ID", "Description", "SAC Code", "Tax Type", "Default Amount (Paise)"],
        particulars.map((p) => [
          p.recipientId.toString(),
          p.description,
          p.sacCode,
          p.defaultTaxType,
          p.defaultAmount ?? "",
        ]),
      );

      exportBundle.csv = csvFiles;
      await writeAuditLog({
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "PRIVACY_EXPORT_COMPLETED",
        entity: "PrivacyJob",
        entityId: job._id.toString(),
      });
    }

    const filename =
      job.type === "export_tenant" && tenantId
        ? `invoice-studio-tenant-export-${tenantId}.json`
        : `invoice-studio-account-export-${userId}.json`;
    const buffer = Buffer.from(JSON.stringify(exportBundle, null, 2), "utf8");
    const fileId = await savePrivacyExportFile({
      userId,
      tenantId,
      jobId: job._id.toString(),
      filename,
      contentType: "application/json",
      buffer,
    });

    const expiresAt = new Date(
      Date.now() + LEGAL_OPERATIONAL_DEFAULTS.privacyExportTtlHours * 60 * 60 * 1000,
    );
    job.status = "COMPLETED";
    job.fileId = fileId;
    job.filename = filename;
    job.expiresAt = expiresAt;
    job.completedAt = new Date();
    await job.save();

    const downloadLink = `${appOrigin()}/api/privacy/exports/${job._id.toString()}`;
    sendEmailAsync({
      to: user.email,
      subject: "Your Invoice Studio data export is ready (valid for 24 hours)",
      text: `Hello ${user.name},\n\nYour requested data export is ready.\nDownload it within 24 hours: ${downloadLink}\n\nIf you did not request this export, contact ${LEGAL_PLACEHOLDERS.SUPPORT_EMAIL}.`,
      html: `<p>Hello ${user.name},</p><p>Your requested Invoice Studio data export is ready.</p><p><a href="${downloadLink}">Download data export</a> (valid for 24 hours).</p>`,
    });
  } catch (error) {
    job.status = "FAILED";
    job.errorMessage = error instanceof Error ? error.message : "Export failed";
    await job.save();
  }
}

export async function createPrivacyExportJob(
  ctx: TenantContext,
  scope: "user" | "tenant",
  ip: string,
) {
  await connectToDatabase();
  if (scope === "tenant" && ctx.role !== "OWNER") {
    throw new ForbiddenError("Only the workspace OWNER can export full tenant data");
  }

  const job = await PrivacyJobModel.create({
    userId: toObjectId(ctx.userId, "userId"),
    tenantId: toObjectId(ctx.tenantId, "tenantId"),
    type: scope === "tenant" ? "export_tenant" : "export_user",
    status: "PENDING",
    requestedByIp: ip || "unknown",
  });

  await runPrivacyExportJob(job._id.toString());
  const updated = await PrivacyJobModel.findById(job._id).lean();
  return updated ?? job.toObject();
}

export async function getExportDownloadForUser(ctx: TenantContext, jobId: string) {
  await connectToDatabase();
  const job = await PrivacyJobModel.findOne({
    _id: toObjectId(jobId, "jobId"),
    userId: toObjectId(ctx.userId, "userId"),
    tenantId: toObjectId(ctx.tenantId, "tenantId"),
  }).lean();

  if (!job || job.status !== "COMPLETED" || !job.fileId) {
    throw new NotFoundError("Export file not found");
  }
  if (job.expiresAt && job.expiresAt.getTime() < Date.now()) {
    throw new ValidationError("This export download link has expired after 24 hours");
  }

  return readPrivacyExportFile({
    fileId: job.fileId,
    userId: ctx.userId,
    tenantId: ctx.tenantId,
  });
}

export async function executePrivacyDeletionJob(jobId: string): Promise<void> {
  await connectToDatabase();
  const job = await PrivacyJobModel.findById(jobId);
  if (!job || job.status === "CANCELLED" || job.status === "COMPLETED") {
    return;
  }

  job.status = "PROCESSING";
  await job.save();

  const userId = job.userId.toString();
  const tenantId = job.tenantId?.toString();
  const user = await UserModel.findById(userId).select("email name").lean();

  if (job.type === "delete_tenant" && tenantId) {
    const ctx: TenantContext = { tenantId, userId, role: "OWNER" };
    const tenantObjectId = toObjectId(tenantId, "tenantId");

    const tenantUsers = await UserModel.find({ tenantId: tenantObjectId }).select("_id").lean();
    const userIds = tenantUsers.map((u) => u._id);

    const [invRes, recRes, partRes, cntRes] = await Promise.all([
      scopedDeleteMany(InvoiceModel, ctx, {}),
      scopedDeleteMany(RecipientModel, ctx, {}),
      scopedDeleteMany(RecipientParticularModel, ctx, {}),
      scopedDeleteMany(CounterModel, ctx, {}),
    ]);
    const gridFsDeleted = await deleteAllTenantGridFsFiles(tenantId);

    await Promise.all([
      ConsentRecordModel.deleteMany({ $or: [{ tenantId: tenantObjectId }, { userId: { $in: userIds } }] }),
      PasswordResetRequestModel.deleteMany({ userId: { $in: userIds } }),
      PasswordResetTokenModel.deleteMany({ userId: { $in: userIds } }),
      GrievanceReportModel.deleteMany({ tenantId: tenantObjectId }),
      UserModel.deleteMany({ tenantId: tenantObjectId }),
      TenantModel.deleteOne({ _id: tenantObjectId }),
    ]);

    for (const uid of userIds) {
      invalidateUserSessionCache(uid.toString());
    }
    safeRevalidateTag(dashboardTag(tenantId));

    await AuditLogModel.create({
      tenantId: tenantObjectId,
      userId: job.userId,
      action: "DATA_DELETION_COMPLETED",
      entity: "Tenant",
      entityId: tenantId,
      timestamp: new Date(),
      metadata: {
        deletedInvoices: invRes.deletedCount ?? 0,
        deletedRecipients: recRes.deletedCount ?? 0,
        deletedParticulars: partRes.deletedCount ?? 0,
        deletedCounters: cntRes.deletedCount ?? 0,
        deletedGridFsFiles: gridFsDeleted,
      },
    });
  } else {
    const userObjectId = toObjectId(userId, "userId");
    await Promise.all([
      ConsentRecordModel.deleteMany({ userId: userObjectId }),
      PasswordResetRequestModel.deleteMany({ userId: userObjectId }),
      PasswordResetTokenModel.deleteMany({ userId: userObjectId }),
      UserModel.deleteOne({ _id: userObjectId }),
    ]);
    invalidateUserSessionCache(userId);

    if (tenantId) {
      await writeAuditLog({
        tenantId,
        userId,
        action: "USER_ACCOUNT_DELETED",
        entity: "User",
        entityId: userId,
      });
    }
  }

  job.status = "COMPLETED";
  job.completedAt = new Date();
  await job.save();

  if (user?.email) {
    sendEmailAsync({
      to: user.email,
      subject: "Invoice Studio deletion request completed",
      text: `Hello ${user.name || ""},\n\nYour ${job.type === "delete_tenant" ? "workspace and account" : "account"} deletion request has been processed and completed.\n\nSupport: ${LEGAL_PLACEHOLDERS.SUPPORT_EMAIL}`,
      html: `<p>Hello ${user.name || ""},</p><p>Your Invoice Studio ${job.type === "delete_tenant" ? "workspace and account" : "account"} deletion request has been completed.</p>`,
    });
  }
}

export async function requestAccountOrTenantDeletion(
  ctx: TenantContext,
  input: {
    scope: "user" | "tenant";
    password?: string;
    confirmEmail?: string;
    confirmationText: string;
    executeImmediately?: boolean;
  },
  ip: string,
) {
  await connectToDatabase();

  if (input.scope === "tenant" && ctx.role !== "OWNER") {
    throw new ForbiddenError("Only the workspace OWNER can delete the entire workspace");
  }

  const expectedPhrase = input.scope === "tenant" ? "DELETE WORKSPACE" : "DELETE MY ACCOUNT";
  if (input.confirmationText.trim() !== expectedPhrase) {
    throw new ValidationError(`Type "${expectedPhrase}" to confirm`);
  }

  const user = await UserModel.findById(ctx.userId).select("+passwordHash email name").lean();
  if (!user) {
    throw new NotFoundError("User not found");
  }

  if (user.passwordHash) {
    if (!input.password) {
      throw new ValidationError("Enter your current password to re-authenticate");
    }
    const ok = await bcrypt.compare(input.password, user.passwordHash);
    if (!ok) {
      throw new ValidationError("Current password is incorrect");
    }
  } else {
    if ((input.confirmEmail ?? "").trim().toLowerCase() !== user.email.toLowerCase()) {
      throw new ValidationError("Enter your account email address to confirm");
    }
  }

  const executeNow = input.executeImmediately !== false;
  const scheduledFor = executeNow
    ? new Date()
    : new Date(
        Date.now() + LEGAL_OPERATIONAL_DEFAULTS.accountDeletionGraceDays * 24 * 60 * 60 * 1000,
      );

  const job = await PrivacyJobModel.create({
    userId: toObjectId(ctx.userId, "userId"),
    tenantId: toObjectId(ctx.tenantId, "tenantId"),
    type: input.scope === "tenant" ? "delete_tenant" : "delete_user",
    status: "PENDING",
    scheduledFor,
    requestedByIp: ip || "unknown",
  });

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "DATA_DELETION_REQUESTED",
    entity: input.scope === "tenant" ? "Tenant" : "User",
    entityId: input.scope === "tenant" ? ctx.tenantId : ctx.userId,
    metadata: { scope: input.scope, scheduledFor: scheduledFor.toISOString() },
  });

  if (executeNow) {
    await executePrivacyDeletionJob(job._id.toString());
  }

  return {
    jobId: job._id.toString(),
    status: executeNow ? "COMPLETED" : "PENDING",
    scheduledFor: scheduledFor.toISOString(),
  };
}

export async function submitGrievance(
  ctx: TenantContext,
  input: { subject: string; message: string },
) {
  await connectToDatabase();
  const user = await UserModel.findById(ctx.userId).select("email name").lean();
  if (!user) {
    throw new NotFoundError("User not found");
  }

  const referenceCode = `GRV-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const report = await GrievanceReportModel.create({
    userId: toObjectId(ctx.userId, "userId"),
    tenantId: toObjectId(ctx.tenantId, "tenantId"),
    email: user.email,
    subject: input.subject.trim(),
    message: input.message.trim(),
    referenceCode,
  });

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "GRIEVANCE_SUBMITTED",
    entity: "GrievanceReport",
    entityId: report._id.toString(),
    metadata: { referenceCode },
  });

  if (
    !LEGAL_PLACEHOLDERS.GRIEVANCE_EMAIL.includes("[[") &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(LEGAL_PLACEHOLDERS.GRIEVANCE_EMAIL)
  ) {
    sendEmailAsync({
      to: LEGAL_PLACEHOLDERS.GRIEVANCE_EMAIL,
      subject: `[Privacy Grievance ${referenceCode}] ${input.subject.trim()}`,
      text: `Reference: ${referenceCode}\nFrom: ${user.name} <${user.email}>\nTenant ID: ${ctx.tenantId}\n\n${input.message.trim()}`,
      html: `<p><strong>Reference:</strong> ${referenceCode}</p><p><strong>From:</strong> ${user.name} (${user.email})</p><p>${input.message.trim()}</p>`,
    });
  }

  return {
    id: report._id.toString(),
    referenceCode,
    createdAt: report.createdAt.toISOString(),
  };
}

export async function getPrivacyDashboardState(ctx: TenantContext) {
  await connectToDatabase();
  const [user, jobs, consents] = await Promise.all([
    UserModel.findById(ctx.userId).select("+passwordHash role email name").lean(),
    PrivacyJobModel.find({
      userId: toObjectId(ctx.userId, "userId"),
      tenantId: toObjectId(ctx.tenantId, "tenantId"),
    })
      .sort({ createdAt: -1 })
      .limit(15)
      .lean(),
    getUserConsentHistory(ctx.userId),
  ]);

  return {
    isOwner: ctx.role === "OWNER",
    hasPassword: Boolean(user?.passwordHash),
    userEmail: user?.email ?? "",
    consents,
    jobs: jobs.map((job) => ({
      id: job._id.toString(),
      type: job.type,
      status: job.status,
      filename: job.filename ?? "",
      expiresAt: job.expiresAt?.toISOString() ?? null,
      createdAt: job.createdAt.toISOString(),
      downloadUrl:
        job.status === "COMPLETED" &&
        (job.type === "export_user" || job.type === "export_tenant")
          ? `/api/privacy/exports/${job._id.toString()}`
          : null,
    })),
  };
}
