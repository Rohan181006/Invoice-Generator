import mongoose, { Types } from "mongoose";
import { createHash } from "node:crypto";
import { connectToDatabase } from "@/lib/db/mongoose";
import { InvoiceModel, type IInvoice } from "@/models/invoice.model";
import { PaymentAllocationModel } from "@/models/payment-allocation.model";
import { PaymentReceiptModel } from "@/models/payment-receipt.model";
import { writeAuditLog } from "@/services/audit.service";

if (process.env.MONGODB_URI === undefined) {
  try {
    process.loadEnvFile(".env");
  } catch {
    void 0;
  }
}

type LegacyPayment = {
  _id: Types.ObjectId;
  recordedAt: Date;
  amount: number;
  paidAt: Date;
  mode: "CASH" | "UPI" | "NEFT" | "RTGS" | "CHEQUE" | "OTHER";
  reference?: string;
  note?: string;
  recordedBy: Types.ObjectId;
};

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const dryRun = args.includes("--dry-run") || !apply;
  const tenantArgIndex = args.indexOf("--tenant");
  const tenantId = tenantArgIndex >= 0 ? args[tenantArgIndex + 1] : undefined;
  if (tenantArgIndex >= 0 && (!tenantId || !Types.ObjectId.isValid(tenantId))) {
    throw new Error("--tenant requires a valid tenant ID");
  }
  if (apply && dryRun) throw new Error("Use either --dry-run or --apply, not both");
  if (apply && process.env.ALLOW_PAYMENT_MIGRATION !== "1") {
    throw new Error("Set ALLOW_PAYMENT_MIGRATION=1 to authorize payment migration writes");
  }

  await connectToDatabase();
  const filter = {
    ...(tenantId ? { tenantId: new Types.ObjectId(tenantId) } : {}),
    "payments.0": { $exists: true },
    paymentMigrationState: { $ne: "MIGRATED" },
  };
  const invoices = await InvoiceModel.aggregate([
    { $match: filter },
    { $sort: { tenantId: 1, _id: 1 } },
  ]);
  const report = {
    mode: apply ? "apply" : "dry-run",
    invoicesScanned: invoices.length,
    paymentsScanned: invoices.reduce((sum, invoice) => sum + invoice.payments.length, 0),
    migrated: 0,
    exceptions: [] as Array<{ invoiceId: string; error: string }>,
  };

  for (const invoice of invoices) {
    if (dryRun) {
      const invalid = invoice.payments.find(
        (payment: IInvoice["payments"][number]) =>
          !Types.ObjectId.isValid(payment._id) ||
          !Number.isSafeInteger(payment.amount) ||
          payment.amount <= 0 ||
          !Number.isFinite(new Date(payment.paidAt).getTime()) ||
          !payment.recordedAt ||
          !Number.isFinite(new Date(payment.recordedAt).getTime()),
      );
      if (invalid) {
        report.exceptions.push({ invoiceId: invoice._id.toString(), error: "Legacy payment has invalid fields" });
      } else {
        report.migrated += invoice.payments.length;
      }
      continue;
    }

    try {
      const validPayments = [...invoice.payments] as LegacyPayment[];
      if (!invoice.recipientId || !invoice.tenantId || validPayments.length === 0) {
        throw new Error("Invoice is missing recipient, tenant, or payment history");
      }
      if (
        validPayments.some(
          (payment) =>
            !Number.isSafeInteger(payment.amount) ||
            payment.amount <= 0 ||
            !Number.isFinite(new Date(payment.paidAt).getTime()) ||
            !Number.isFinite(new Date(payment.recordedAt).getTime()) ||
            !payment.recordedBy,
        )
      ) {
        throw new Error("Legacy payment has invalid fields");
      }

      const orderedPayments = [...validPayments].sort(
        (left, right) =>
          new Date(left.recordedAt).getTime() - new Date(right.recordedAt).getTime() ||
          left._id.toString().localeCompare(right._id.toString()),
      );
      let balanceAfter = Math.max(0, invoice.totals.grandTotal - invoice.totals.advancePaid);
      const balancesAfter = new Map<string, number>();
      for (const payment of orderedPayments) {
        balanceAfter = Math.max(0, balanceAfter - payment.amount);
        balancesAfter.set(payment._id.toString(), balanceAfter);
      }

      for (const payment of validPayments) {
        const sourcePaymentId = payment._id;
        const requestId = `legacy-${invoice._id.toString()}-${sourcePaymentId.toString()}`;
        const tenantObjectId = invoice.tenantId;
        const session = await InvoiceModel.startSession();
        try {
          await session.withTransaction(async () => {
            const existing = await PaymentAllocationModel.findOne({
              tenantId: tenantObjectId,
              sourcePaymentId,
            })
              .session(session)
              .lean();
            if (existing) return;

            const receiptId = new Types.ObjectId();
            await PaymentReceiptModel.create(
              [
                {
                  _id: receiptId,
                  tenantId: tenantObjectId,
                  recipientId: invoice.recipientId,
                  amountReceived: payment.amount,
                  unallocatedCredit: 0,
                  paidAt: payment.paidAt,
                  mode: payment.mode,
                  reference: payment.reference ?? "",
                  note: payment.note ?? "",
                  requestId,
                  requestFingerprint: `legacy:${invoice._id.toString()}:${sourcePaymentId.toString()}`,
                  selectedInvoiceIds: [invoice._id],
                  recordedBy: payment.recordedBy,
                  source: "MIGRATION",
                },
              ],
              { session },
            );
            await PaymentAllocationModel.create(
              [
                {
                  tenantId: tenantObjectId,
                  recipientId: invoice.recipientId,
                  receiptId,
                  invoiceId: invoice._id,
                  amount: payment.amount,
                  balanceAfter: balancesAfter.get(sourcePaymentId.toString()) ?? invoice.totals.balanceDue,
                  sourcePaymentId,
                },
              ],
              { session },
            );
          });
        } finally {
          await session.endSession();
        }
        report.migrated += 1;
      }

      const auditId = createHash("sha256")
        .update(`MIGRATE_PAYMENT_HISTORY:${invoice.tenantId}:${invoice._id}`)
        .digest("hex")
        .slice(0, 24);
      await writeAuditLog(
        {
          tenantId: invoice.tenantId.toString(),
          userId: invoice.createdBy.toString(),
          action: "MIGRATE_PAYMENT_HISTORY",
          entity: "Invoice",
          entityId: invoice._id.toString(),
          metadata: {
            paymentCount: validPayments.length,
            sourcePaymentIds: validPayments.map((payment) => payment._id.toString()),
          },
        },
        { id: auditId },
      );
      await InvoiceModel.updateOne(
        { _id: invoice._id, tenantId: invoice.tenantId },
        { $set: { paymentMigrationState: "MIGRATED", paymentMigrationError: "" } },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Legacy payment migration failed";
      report.exceptions.push({ invoiceId: invoice._id.toString(), error: message });
      await InvoiceModel.updateOne(
        { _id: invoice._id, tenantId: invoice.tenantId },
        { $set: { paymentMigrationState: "EXCEPTION", paymentMigrationError: message } },
      );
    }
  }

  console.log(JSON.stringify(report, null, 2));
  if (report.exceptions.length > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error("[migrate:embedded-payments:error]", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => undefined);
  });
