import { LEGAL_OPERATIONAL_DEFAULTS } from "@/legal.config";
import { connectToDatabase } from "@/lib/db/mongoose";
import { deleteCachedInvoicePdfs, deletePrivacyExportFile } from "@/lib/gridfs/files";
import { AuditLogModel } from "@/models/audit-log.model";
import { InvoiceModel, type IInvoice } from "@/models/invoice.model";
import {
  PasswordResetRequestModel,
  PasswordResetTokenModel,
} from "@/models/password-reset.model";
import { PrivacyJobModel } from "@/models/privacy-job.model";
import { executePrivacyDeletionJob, runnablePrivacyDeletionFilter } from "./privacy.service";
import { writeAuditLog } from "./audit.service";
import { deliverFinalizationAudit, deliverPaymentAudit } from "./invoice-lifecycle.service";

export type RetentionRunReport = {
  ranAt: string;
  purgedResetRequests: number;
  purgedResetTokens: number;
  purgedExpiredExports: number;
  executedScheduledDeletions: number;
  purgedSoftDeletedInvoices: number;
  purgedAuditLogs: number;
};

export async function runDataRetentionJob(options: {
  now?: Date;
  auditLogRetentionDays?: number;
  softDeletedRetentionDays?: number;
} = {}): Promise<RetentionRunReport> {
  await connectToDatabase();
  const now = options.now ?? new Date();

  const pendingInvoiceAudits = InvoiceModel.collection.find<Pick<IInvoice,
    "_id" | "tenantId" | "invoiceNumber" | "finalizationAuditPending" | "finalizedBy" | "finalizedAt" | "payments"
  >>({
    $or: [{ finalizationAuditPending: true }, { "payments.auditPending": true }],
  }, {
    projection: { _id: 1, tenantId: 1, invoiceNumber: 1, finalizationAuditPending: 1, finalizedBy: 1, finalizedAt: 1, payments: 1 },
  });
  for await (const invoice of pendingInvoiceAudits) {
    await deliverFinalizationAudit(invoice);
    for (const payment of invoice.payments ?? []) {
      await deliverPaymentAudit(invoice.tenantId.toString(), invoice._id.toString(), payment);
    }
  }

  const softDeleteCutoff = new Date(
    now.getTime() -
      (options.softDeletedRetentionDays ?? LEGAL_OPERATIONAL_DEFAULTS.softDeletedRetentionDays) *
        24 *
        60 *
        60 *
        1000,
  );
  const auditLogCutoff = new Date(
    now.getTime() -
      (options.auditLogRetentionDays ?? LEGAL_OPERATIONAL_DEFAULTS.auditLogRetentionDays) *
        24 *
        60 *
        60 *
        1000,
  );

  // 1. Purge expired password reset requests & tokens
  const [reqRes, tokRes] = await Promise.all([
    PasswordResetRequestModel.deleteMany({ expiresAt: { $lte: now } }),
    PasswordResetTokenModel.deleteMany({ expiresAt: { $lte: now } }),
  ]);

  // 2. Purge expired privacy export files from GridFS & clear file references
  const expiredExports = await PrivacyJobModel.find({
    type: { $in: ["export_user", "export_tenant"] },
    status: "COMPLETED",
    expiresAt: { $lte: now },
    fileId: { $ne: "" },
  }).lean();

  let purgedExpiredExports = 0;
  for (const job of expiredExports) {
    try {
      if (job.fileId) await deletePrivacyExportFile(job.fileId);
      await PrivacyJobModel.updateOne(
        { _id: job._id },
        { $set: { fileId: "", filename: "" } },
      );
      purgedExpiredExports += 1;
    } catch {
      console.error("Expired privacy export will be retried", { jobId: job._id.toString() });
    }
  }

  // 3. Execute scheduled user/tenant deletions past grace window
  const dueDeletions = await PrivacyJobModel.find(runnablePrivacyDeletionFilter(now))
    .select("_id")
    .lean();

  let executedScheduledDeletions = 0;
  for (const job of dueDeletions) {
    try {
      if (await executePrivacyDeletionJob(job._id.toString(), { now })) executedScheduledDeletions += 1;
    } catch {
      console.error("Privacy deletion will be retried", { jobId: job._id.toString() });
    }
  }

  // 4. Purge soft-deleted invoices past retention window (plus their cached PDFs)
  const softDeletedInvoices = await InvoiceModel.collection
    .find(
      { status: "DRAFT", isDeleted: true, deletedAt: { $lte: softDeleteCutoff } },
      { projection: { _id: 1, tenantId: 1 } },
    )
    .toArray();

  let purgedSoftDeletedInvoices = 0;
  for (const inv of softDeletedInvoices) {
    const id = inv._id.toString();
    const tenantId = inv.tenantId ? inv.tenantId.toString() : "";
    if (tenantId) {
      await deleteCachedInvoicePdfs({ tenantId, userId: "system", role: "OWNER" }, id);
    }
    await InvoiceModel.collection.deleteOne({ _id: inv._id });
    purgedSoftDeletedInvoices += 1;
  }

  // 5. Purge audit logs older than retention window (bypass tenant guard via collection for global sweep)
  const auditRes = await AuditLogModel.collection.deleteMany({
    timestamp: { $lte: auditLogCutoff },
  });

  const report: RetentionRunReport = {
    ranAt: now.toISOString(),
    purgedResetRequests: reqRes.deletedCount ?? 0,
    purgedResetTokens: tokRes.deletedCount ?? 0,
    purgedExpiredExports,
    executedScheduledDeletions,
    purgedSoftDeletedInvoices,
    purgedAuditLogs: auditRes.deletedCount ?? 0,
  };

  // Write per-tenant audit entry where retention actions occurred (system marker)
  const sampleTenantIds = Array.from(
    new Set(
      softDeletedInvoices
        .map((i) => (i.tenantId ? i.tenantId.toString() : ""))
        .filter(Boolean),
    ),
  );
  for (const tenantId of sampleTenantIds) {
    await writeAuditLog({
      tenantId,
      userId: "000000000000000000000000",
      action: "RETENTION_JOB_RUN",
      entity: "System",
      entityId: tenantId,
      metadata: report,
    });
  }

  return report;
}
