import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { FilterQuery } from "mongoose";
import { LEGAL_OPERATIONAL_DEFAULTS, LEGAL_PLACEHOLDERS } from "@/legal.config";
import { invalidateUserSessionCache } from "@/lib/auth/session-state";
import { dashboardTag, safeRevalidateTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import { sendEmailAsync } from "@/lib/email";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  deleteAllTenantGridFsFiles,
  deletePrivacyExportFile,
  findPrivacyExportFileIds,
  readPrivacyExportFile,
  savePrivacyExportFile,
} from "@/lib/gridfs/files";
import { maskBankAccountNumber } from "@/lib/privacy/mask";
import { scopedDeleteMany, toObjectId } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import { CounterModel } from "@/models/counter.model";
import { GrievanceReportModel } from "@/models/grievance-report.model";
import { InvoiceModel } from "@/models/invoice.model";
import { PaymentAllocationModel } from "@/models/payment-allocation.model";
import { PaymentCreditApplicationModel } from "@/models/payment-credit-application.model";
import { PaymentReceiptModel } from "@/models/payment-receipt.model";
import {
  PasswordResetRequestModel,
  PasswordResetTokenModel,
} from "@/models/password-reset.model";
import { PrivacyJobModel, type IPrivacyJob } from "@/models/privacy-job.model";
import { RecipientParticularModel } from "@/models/recipient-particular.model";
import { RecipientModel } from "@/models/recipient.model";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";
import { writeAuditLog } from "./audit.service";

function resolvedSupportContact(): string {
  return LEGAL_PLACEHOLDERS.SUPPORT_EMAIL.includes("[[")
    ? process.env.EMAIL_FROM?.trim() || "your workspace administrator"
    : LEGAL_PLACEHOLDERS.SUPPORT_EMAIL;
}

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

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function singleLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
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

  let newFileId: string | undefined;
  try {
    job.status = "PROCESSING";
    await job.save();

    const userId = job.userId.toString();
    const tenantId = job.tenantId?.toString();
    const user = await UserModel.findById(userId)
      .select("name email role authProviders createdAt")
      .lean();
    if (!user) {
      throw new NotFoundError("User not found");
    }

    const exportBundle: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      scope: job.type === "export_tenant" ? "tenant" : "user",
      user: {
        id: userId,
        name: user.name,
        email: user.email,
        role: user.role,
        authProviders: user.authProviders,
        createdAt: user.createdAt,
      },
    };

    const csvFiles: Record<string, string> = {};

    if (job.type === "export_tenant" && tenantId) {
      const tenantObjectId = toObjectId(tenantId, "tenantId");

      const [tenant, recipients, particulars, invoices, paymentReceipts, paymentAllocations, creditApplications] = await Promise.all([
        TenantModel.findById(tenantObjectId).lean(),
        RecipientModel.find({ tenantId: tenantObjectId }).lean(),
        RecipientParticularModel.find({ tenantId: tenantObjectId }).lean(),
        InvoiceModel.find({ tenantId: tenantObjectId }).lean(),
        PaymentReceiptModel.find({ tenantId: tenantObjectId }).lean(),
        PaymentAllocationModel.find({ tenantId: tenantObjectId }).lean(),
        PaymentCreditApplicationModel.find({ tenantId: tenantObjectId }).lean(),
      ]);

      const sanitizedTenant = tenant
        ? {
            id: tenant._id.toString(),
            name: tenant.name,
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
      exportBundle.recipients = recipients;
      exportBundle.particulars = particulars;
      exportBundle.invoices = invoices.map(({ bankSnapshot, ...invoice }) => {
        const payments =
          invoice.paymentMigrationState === "MIGRATED" ? [] : invoice.payments;
        if (!bankSnapshot) return { ...invoice, payments };
        const { accountNumber, ...bank } = bankSnapshot;
        return {
          ...invoice,
          payments,
          bankSnapshot: { ...bank, accountNumberMasked: maskBankAccountNumber(accountNumber) },
        };
      });
      exportBundle.paymentReceipts = paymentReceipts;
      exportBundle.paymentAllocations = paymentAllocations;
      exportBundle.paymentCreditApplications = creditApplications;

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
    }

    const filename =
      job.type === "export_tenant" && tenantId
        ? `invoice-studio-tenant-export-${tenantId}.json`
        : `invoice-studio-account-export-${userId}.json`;
    const buffer = Buffer.from(JSON.stringify(exportBundle, null, 2), "utf8");
    newFileId = await savePrivacyExportFile({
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
    job.fileId = newFileId;
    job.filename = filename;
    job.expiresAt = expiresAt;
    job.completedAt = new Date();
    await job.save();

    if (tenantId) {
      await writeAuditLog({ tenantId, userId, action: "PRIVACY_EXPORT_COMPLETED", entity: "PrivacyJob", entityId: jobId })
        .catch(() => console.error("Could not write privacy export audit entry"));
    }

    const downloadLink = `${appOrigin()}/api/privacy/exports/${job._id.toString()}`;
    const supportContact = resolvedSupportContact();
    sendEmailAsync({
      to: user.email,
      subject: "Your Invoice Studio data export is ready (valid for 24 hours)",
      text: `Hello ${user.name},\n\nYour requested data export is ready.\nDownload it within 24 hours: ${downloadLink}\n\nIf you did not request this export, contact ${supportContact}.`,
      html: `<p>Hello ${escapeHtmlText(user.name)},</p><p>Your requested Invoice Studio data export is ready.</p><p><a href="${escapeHtmlText(downloadLink)}">Download data export</a> (valid for 24 hours).</p>`,
    });
  } catch (error) {
    if (newFileId) await deletePrivacyExportFile(newFileId).catch(() => undefined);
    job.status = "FAILED";
    job.fileId = "";
    job.filename = "";
    job.errorMessage = "Could not create the export";
    await job.save();
    console.error("Privacy export failed", { jobId, errorName: error instanceof Error ? error.name : "unknown" });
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
  if (!job.expiresAt || job.expiresAt.getTime() <= Date.now()) {
    throw new ValidationError("This export download link has expired after 24 hours");
  }

  return readPrivacyExportFile({
    fileId: job.fileId,
    userId: ctx.userId,
    tenantId: ctx.tenantId,
  });
}

export function runnablePrivacyDeletionFilter(now: Date): FilterQuery<IPrivacyJob> {
  return {
    type: { $in: ["delete_user", "delete_tenant"] },
    $and: [
      { $or: [{ scheduledFor: { $lte: now } }, { scheduledFor: { $exists: false } }] },
      { $or: [
        { status: "PENDING" },
        { status: "PROCESSING", $or: [{ leaseUntil: { $lte: now } }, { leaseUntil: { $exists: false } }] },
      ] },
    ],
  };
}

export async function executePrivacyDeletionJob(jobId: string, options?: { now?: Date }): Promise<boolean> {
  await connectToDatabase();
  const now = options?.now ?? new Date();
  const claimId = crypto.randomUUID();
  const job = await PrivacyJobModel.findOneAndUpdate(
    { _id: toObjectId(jobId, "jobId"), ...runnablePrivacyDeletionFilter(now) },
    { $set: { status: "PROCESSING", claimId, leaseUntil: new Date(Date.now() + 15 * 60_000), errorMessage: "" } },
    { new: true },
  ).lean();
  if (!job) return false;

  const claim = { _id: job._id, claimId, status: "PROCESSING" };
  try {
    return await performPrivacyDeletion(job, claim);
  } catch (error) {
    await PrivacyJobModel.updateOne(claim, {
      $set: { errorMessage: "Deletion interrupted; it will be retried" },
      $unset: { claimId: 1, leaseUntil: 1 },
    });
    throw error;
  }
}

async function performPrivacyDeletion(job: IPrivacyJob, claim: FilterQuery<IPrivacyJob>): Promise<boolean> {
  const userId = job.userId.toString();
  const tenantId = job.tenantId?.toString();
  const user = await UserModel.findById(userId).select("email name").lean();

  if (job.type === "delete_tenant") {
    if (!tenantId) throw new ValidationError("Deletion job has no workspace");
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
      PasswordResetRequestModel.deleteMany({ userId: { $in: userIds } }),
      PasswordResetTokenModel.deleteMany({ userId: { $in: userIds } }),
      GrievanceReportModel.deleteMany({ tenantId: tenantObjectId }),
    ]);
    await UserModel.deleteMany({ tenantId: tenantObjectId });

    for (const uid of userIds) {
      invalidateUserSessionCache(uid.toString());
    }
    await TenantModel.deleteOne({ _id: tenantObjectId });
    safeRevalidateTag(dashboardTag(tenantId));

    await writeAuditLog({
      tenantId,
      userId,
      action: "DATA_DELETION_COMPLETED",
      entity: "Tenant",
      entityId: tenantId,
      metadata: {
        deletedInvoices: invRes.deletedCount ?? 0,
        deletedRecipients: recRes.deletedCount ?? 0,
        deletedParticulars: partRes.deletedCount ?? 0,
        deletedCounters: cntRes.deletedCount ?? 0,
        deletedGridFsFiles: gridFsDeleted,
      },
    }, { id: job._id.toString() });
  } else {
    const userObjectId = toObjectId(userId, "userId");
    await Promise.all([
      PasswordResetRequestModel.deleteMany({ userId: userObjectId }),
      PasswordResetTokenModel.deleteMany({ userId: userObjectId }),
    ]);
    await UserModel.deleteOne({ _id: userObjectId });
    invalidateUserSessionCache(userId);

    if (tenantId) {
      await writeAuditLog({
        tenantId,
        userId,
        action: "USER_ACCOUNT_DELETED",
        entity: "User",
        entityId: userId,
      }, { id: job._id.toString() });
    }
  }

  const completed = await PrivacyJobModel.updateOne(claim, {
    $set: { status: "COMPLETED", completedAt: new Date(), errorMessage: "" },
    $unset: { claimId: 1, leaseUntil: 1 },
  });
  if (!completed.modifiedCount) return false;

  if (user?.email) {
    const supportContact = resolvedSupportContact();
    sendEmailAsync({
      to: user.email,
      subject: "Invoice Studio deletion request completed",
      text: `Hello ${user.name || ""},\n\nYour ${job.type === "delete_tenant" ? "workspace and account" : "account"} deletion request has been processed and completed.\n\nSupport: ${supportContact}`,
      html: `<p>Hello ${escapeHtmlText(user.name || "")},</p><p>Your Invoice Studio ${job.type === "delete_tenant" ? "workspace and account" : "account"} deletion request has been completed.</p>`,
    });
  }
  return true;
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

  // Enforce deletion within 1 day of the request. Immediate execution is the
  // default; if deferred, cap the schedule to the 1-day grace window.
  const executeNow = input.executeImmediately !== false;
  const maxGraceMs = LEGAL_OPERATIONAL_DEFAULTS.accountDeletionGraceDays * 24 * 60 * 60 * 1000;
  const scheduledFor = executeNow ? new Date() : new Date(Date.now() + maxGraceMs);

  const type = input.scope === "tenant" ? "delete_tenant" : "delete_user";
  const targetId = input.scope === "tenant" ? ctx.tenantId : ctx.userId;
  const deletionTarget = `${type}:${targetId}`;
  const jobOwner = {
    userId: toObjectId(ctx.userId, "userId"),
    tenantId: toObjectId(ctx.tenantId, "tenantId"),
  };
  const legacyJob = await PrivacyJobModel.findOne({
    type,
    ...(input.scope === "tenant" ? { tenantId: jobOwner.tenantId } : { userId: jobOwner.userId }),
    status: { $in: ["PENDING", "PROCESSING"] },
  }).lean();
  if (!legacyJob) await PrivacyJobModel.init();
  let job = legacyJob ?? await PrivacyJobModel.findOneAndUpdate(
    { deletionTarget },
    { $setOnInsert: { ...jobOwner, type, status: "PENDING", scheduledFor, requestedByIp: ip || "unknown" } },
    { upsert: true, new: true },
  ).lean().catch(async (error: unknown) => {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      const concurrent = await PrivacyJobModel.findOne({ deletionTarget }).lean();
      if (concurrent) return concurrent;
    }
    throw error;
  });
  if (!job) throw new Error("Could not schedule deletion");
  if (executeNow && job.status === "PENDING" && job.scheduledFor && job.scheduledFor > scheduledFor) {
    job = await PrivacyJobModel.findOneAndUpdate(
      { _id: job._id, status: "PENDING" },
      { $min: { scheduledFor } },
      { new: true },
    ).lean() ?? job;
  }

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "DATA_DELETION_REQUESTED",
    entity: input.scope === "tenant" ? "Tenant" : "User",
    entityId: input.scope === "tenant" ? ctx.tenantId : ctx.userId,
    metadata: { scope: input.scope, scheduledFor: (job.scheduledFor ?? scheduledFor).toISOString() },
  });

  const completed = job.status === "COMPLETED" || (executeNow && await executePrivacyDeletionJob(job._id.toString()));

  return {
    jobId: job._id.toString(),
    status: completed ? "COMPLETED" : "PENDING",
    scheduledFor: (job.scheduledFor ?? scheduledFor).toISOString(),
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
      subject: `[Privacy Grievance ${referenceCode}] ${singleLine(input.subject)}`,
      text: `Reference: ${referenceCode}\nFrom: ${singleLine(user.name)} <${user.email}>\nTenant ID: ${ctx.tenantId}\n\n${input.message.trim()}`,
      html: `<p><strong>Reference:</strong> ${escapeHtmlText(referenceCode)}</p><p><strong>From:</strong> ${escapeHtmlText(user.name)} (${escapeHtmlText(user.email)})</p><p>${escapeHtmlText(input.message.trim()).replace(/\n/g, "<br>")}</p>`,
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
  const [user, jobs] = await Promise.all([
    UserModel.findById(ctx.userId).select("+passwordHash role email name").lean(),
    PrivacyJobModel.find({
      userId: toObjectId(ctx.userId, "userId"),
      tenantId: toObjectId(ctx.tenantId, "tenantId"),
    })
      .sort({ createdAt: -1 })
      .limit(15)
      .lean(),
  ]);
  const now = Date.now();
  const readyExports = jobs.filter((job) =>
    (job.type === "export_user" || job.type === "export_tenant") &&
    job.status === "COMPLETED" && job.fileId && job.expiresAt && job.expiresAt.getTime() > now,
  );
  const availableFiles = await findPrivacyExportFileIds(ctx, readyExports.map((job) => job.fileId ?? ""));
  const downloadableJobs = new Set(readyExports.filter((job) => availableFiles.has(job.fileId ?? "")).map((job) => job._id.toString()));

  return {
    isOwner: ctx.role === "OWNER",
    hasPassword: Boolean(user?.passwordHash),
    userEmail: user?.email ?? "",
    jobs: jobs.map((job) => ({
      id: job._id.toString(),
      type: job.type,
      status: job.status,
      filename: job.filename ?? "",
      expiresAt: job.expiresAt?.toISOString() ?? null,
      createdAt: job.createdAt.toISOString(),
      downloadUrl: downloadableJobs.has(job._id.toString()) ? `/api/privacy/exports/${job._id.toString()}` : null,
    })),
  };
}
