import mongoose from "mongoose";
import { connectToDatabase, getDatabase } from "@/lib/db/mongoose";
import { ensureGridFsIndexes, INVOICE_PDFS_BUCKET, TENANT_FILES_BUCKET } from "@/lib/gridfs/files";
import { CounterModel } from "@/models/counter.model";
import { InvoiceModel } from "@/models/invoice.model";
import {
  PasswordResetRequestModel,
  PasswordResetTokenModel,
} from "@/models/password-reset.model";
import { PrivacyJobModel } from "@/models/privacy-job.model";
import { RateLimitBucketModel } from "@/models/rate-limit-bucket.model";
import { RecipientParticularModel } from "@/models/recipient-particular.model";
import { RecipientModel } from "@/models/recipient.model";
import { SignupVerificationModel } from "@/models/signup-verification.model";
import { UserModel } from "@/models/user.model";

if (process.env.MONGODB_URI === undefined) {
  try {
    process.loadEnvFile(".env");
  } catch {
    void 0;
  }
}

function extractStages(plan: Record<string, unknown>): string[] {
  const qp = (plan.queryPlanner ?? {}) as Record<string, unknown>;
  const winning = (qp.winningPlan ?? {}) as Record<string, unknown>;
  const stages: string[] = [];
  let cursor: Record<string, unknown> | undefined = winning;
  while (cursor) {
    if (typeof cursor.stage === "string") {
      stages.push(cursor.stage);
    }
    if (Array.isArray(cursor.inputStages) && cursor.inputStages.length > 0) {
      for (const child of cursor.inputStages) {
        if (child && typeof child === "object" && typeof (child as { stage?: unknown }).stage === "string") {
          stages.push(String((child as { stage: string }).stage));
        }
      }
      break;
    }
    cursor = (cursor.inputStage as Record<string, unknown> | undefined) ?? undefined;
  }
  return stages;
}

function assertIndexedPlan(label: string, plan: Record<string, unknown>): void {
  const exec = (plan.executionStats ?? {}) as Record<string, unknown>;
  const stages = extractStages(plan);
  const stageStr = stages.join("->");
  console.log(
    `[explain] ${label}: stage=${stageStr} nReturned=${exec.nReturned} docsExamined=${exec.totalDocsExamined} keysExamined=${exec.totalKeysExamined} execMs=${exec.executionTimeMillis}`,
  );
  if (stages.includes("COLLSCAN")) {
    throw new Error(`Unexpected COLLSCAN on ${label}: ${stageStr}`);
  }
}

async function main() {
  await connectToDatabase();
  const db = await getDatabase();

  console.log("Creating Mongoose & GridFS indexes...");
  await Promise.all([
    InvoiceModel.createIndexes(),
    RecipientModel.createIndexes(),
    RecipientParticularModel.createIndexes(),
    CounterModel.createIndexes(),
    UserModel.createIndexes(),
    PasswordResetRequestModel.createIndexes(),
    PasswordResetTokenModel.createIndexes(),
    PrivacyJobModel.createIndexes(),
    RateLimitBucketModel.createIndexes(),
    SignupVerificationModel.createIndexes(),
    ensureGridFsIndexes(),
  ]);

  const user = await UserModel.findOne({ isActive: true }).select("_id tenantId").lean();
  if (!user) {
    console.log("Indexes created. No active user in DB for explain verification.");
    return;
  }

  const tenantObjId = new mongoose.Types.ObjectId(String(user.tenantId));
  const tenantStr = String(user.tenantId);
  const firstRecipient = await RecipientModel.findOne({ tenantId: tenantObjId }).select("_id").lean();

  console.log("\nVerifying explain('executionStats') plans (no COLLSCAN allowed)...");

  assertIndexedPlan(
    "invoices.list (updatedAt -1)",
    (await InvoiceModel.find({ tenantId: tenantObjId, isDeleted: false })
      .sort({ updatedAt: -1 })
      .limit(20)
      .explain("executionStats")) as unknown as Record<string, unknown>,
  );

  assertIndexedPlan(
    "invoices.createdAtDesc",
    (await InvoiceModel.find({ tenantId: tenantObjId })
      .sort({ createdAt: -1 })
      .limit(20)
      .explain("executionStats")) as unknown as Record<string, unknown>,
  );

  assertIndexedPlan(
    "invoices.byRecipient",
    (await InvoiceModel.find({
      tenantId: tenantObjId,
      ...(firstRecipient ? { recipientId: firstRecipient._id } : {}),
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .explain("executionStats")) as unknown as Record<string, unknown>,
  );

  assertIndexedPlan(
    "invoices.byStatusDate",
    (await InvoiceModel.find({
      tenantId: tenantObjId,
      status: "DRAFT",
      invoiceDate: { $gte: new Date("2026-01-01"), $lte: new Date("2026-12-31") },
    }).explain("executionStats")) as unknown as Record<string, unknown>,
  );

  assertIndexedPlan(
    "invoices.searchAnchoredPrefix",
    (await InvoiceModel.find({
      tenantId: tenantObjId,
      isDeleted: false,
      $or: [{ invoiceNumber: /^INV/i }, { recipientName: /^PREMIER/i }],
    }).explain("executionStats")) as unknown as Record<string, unknown>,
  );

  assertIndexedPlan(
    "recipients.listByName",
    (await RecipientModel.find({ tenantId: tenantObjId })
      .sort({ name: 1 })
      .limit(20)
      .explain("executionStats")) as unknown as Record<string, unknown>,
  );

  if (firstRecipient) {
    assertIndexedPlan(
      "recipientParticulars.listByLastUsed",
      (await RecipientParticularModel.find({
        tenantId: tenantObjId,
        recipientId: firstRecipient._id,
      })
        .sort({ lastUsedAt: -1 })
        .explain("executionStats")) as unknown as Record<string, unknown>,
    );
  }

  assertIndexedPlan(
    "gridfs.tenant_files.byTenant",
    (await db
      .collection(`${TENANT_FILES_BUCKET}.files`)
      .find({ "metadata.tenantId": tenantStr })
      .explain("executionStats")) as unknown as Record<string, unknown>,
  );

  assertIndexedPlan(
    "gridfs.invoice_pdfs.byVersion",
    (await db
      .collection(`${INVOICE_PDFS_BUCKET}.files`)
      .find({
        "metadata.tenantId": tenantStr,
        "metadata.invoiceId": "sample",
        "metadata.versionKey": "v1",
      })
      .explain("executionStats")) as unknown as Record<string, unknown>,
  );

  console.log("\nAll index checks passed with IXSCAN (zero COLLSCAN).");
}

main()
  .catch((error) => {
    console.error("Index migration failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
