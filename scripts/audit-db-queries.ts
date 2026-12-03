import mongoose from "mongoose";
import { connectToDatabase, getDatabase } from "@/lib/db/mongoose";
import { TENANT_FILES_BUCKET } from "@/lib/gridfs/files";
import { InvoiceModel } from "@/models/invoice.model";
import { RecipientParticularModel } from "@/models/recipient-particular.model";
import { RecipientModel } from "@/models/recipient.model";
import { UserModel } from "@/models/user.model";
import { getCompanyProfile, getTenantShellInfo } from "@/services/company.service";
import { getDashboardSummary } from "@/services/dashboard.service";
import { peekNextInvoiceNumber } from "@/services/invoice-number.service";
import { getInvoicePrintModel } from "@/services/invoice-print.service";
import { listInvoices } from "@/services/invoice.service";
import { listParticulars } from "@/services/recipient-particular.service";
import { listRecipientOptions } from "@/services/recipient.service";

if (process.env.MONGODB_URI === undefined) {
  try {
    process.loadEnvFile(".env");
  } catch {
    void 0;
  }
}

type QueryRecord = {
  collection: string;
  method: string;
  filter: unknown;
};

function summarizeExplain(label: string, plan: Record<string, unknown>) {
  const exec = (plan.executionStats ?? {}) as Record<string, unknown>;
  const qp = (plan.queryPlanner ?? {}) as Record<string, unknown>;
  const winning = (qp.winningPlan ?? {}) as Record<string, unknown>;
  const stages: string[] = [];
  let cursor: Record<string, unknown> | undefined = winning;
  while (cursor) {
    if (typeof cursor.stage === "string") {
      stages.push(cursor.stage);
    }
    cursor = (cursor.inputStage as Record<string, unknown> | undefined) ?? undefined;
  }
  console.log(
    `[explain] ${label}: stage=${stages.join("->")} nReturned=${exec.nReturned} docsExamined=${exec.totalDocsExamined} keysExamined=${exec.totalKeysExamined} execMs=${exec.executionTimeMillis}`,
  );
}

async function measureQueries(label: string, fn: () => Promise<void>, logs: QueryRecord[]) {
  const startIdx = logs.length;
  const start = performance.now();
  await fn();
  const durationMs = performance.now() - start;
  const count = logs.length - startIdx;
  console.log(`[page-audit] ${label}: queries=${count} durationMs=${durationMs.toFixed(1)}`);
}

async function main() {
  const queryLogs: QueryRecord[] = [];
  mongoose.set("debug", (collectionName: string, methodName: string, ...args: unknown[]) => {
    queryLogs.push({ collection: collectionName, method: methodName, filter: args[0] });
    if (process.env.VERBOSE_MONGO_DEBUG === "1") {
      console.log(`  Mongoose: ${collectionName}.${methodName}(${JSON.stringify(args[0])})`);
    }
  });

  await connectToDatabase();
  const db = await getDatabase();

  // Check serverStatus / hello region info if available
  const user = await UserModel.findOne({
    isActive: true,
    tenantId: { $exists: true, $ne: null },
  }).lean();
  if (!user || !user.tenantId) {
    console.log("No active user with tenantId found in DB; skipping per-tenant audit.");
    return;
  }
  const ctx = {
    tenantId: user.tenantId.toString(),
    userId: user._id.toString(),
    role: user.role,
  };
  const tenantObjId = new mongoose.Types.ObjectId(ctx.tenantId);
  const firstRecipient = await RecipientModel.findOne({ tenantId: tenantObjId }).lean();
  const firstInvoice = await InvoiceModel.findOne({ tenantId: tenantObjId, isDeleted: false }).lean();

  queryLogs.length = 0;

  // Simulate optimized App Router pages (uncached cold miss per query; JWT auth = 0 UserModel queries)
  await measureQueries(
    "Dashboard (layout + page, uncached miss)",
    async () => {
      await Promise.all([getTenantShellInfo(ctx), getDashboardSummary(ctx)]);
    },
    queryLogs,
  );

  await measureQueries(
    "Invoices list (layout + page, uncached miss)",
    async () => {
      await getTenantShellInfo(ctx);
      await Promise.all([
        listInvoices(ctx, { page: 1, pageSize: 20 }),
        listRecipientOptions(ctx),
      ]);
    },
    queryLogs,
  );

  await measureQueries(
    "New invoice (layout + page, uncached miss)",
    async () => {
      await getTenantShellInfo(ctx);
      const [, profile] = await Promise.all([
        listRecipientOptions(ctx),
        getCompanyProfile(ctx),
      ]);
      await peekNextInvoiceNumber(ctx, new Date(), {
        prefix: profile.invoicePrefix,
        financialYearStartMonth: profile.financialYearStartMonth,
      });
    },
    queryLogs,
  );

  if (firstInvoice) {
    await measureQueries(
      "Invoice print (layout + page, uncached miss)",
      async () => {
        await getTenantShellInfo(ctx);
        await getInvoicePrintModel(ctx, firstInvoice._id.toString());
      },
      queryLogs,
    );
  }

  // Explain plans on real queries
  console.log("\n--- EXPLAIN PLANS ---");
  summarizeExplain(
    "invoices.list (sort updatedAt -1)",
    (await InvoiceModel.find({ tenantId: tenantObjId, isDeleted: false })
      .sort({ updatedAt: -1 })
      .limit(20)
      .explain("executionStats")) as unknown as Record<string, unknown>,
  );
  summarizeExplain(
    "invoices.filterByRecipient",
    (await InvoiceModel.find({
      tenantId: tenantObjId,
      isDeleted: false,
      ...(firstRecipient ? { recipientId: firstRecipient._id } : {}),
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .explain("executionStats")) as unknown as Record<string, unknown>,
  );
  summarizeExplain(
    "invoices.filterByStatusDate",
    (await InvoiceModel.find({
      tenantId: tenantObjId,
      isDeleted: false,
      status: "DRAFT",
      invoiceDate: { $gte: new Date("2026-01-01"), $lte: new Date("2026-12-31") },
    }).explain("executionStats")) as unknown as Record<string, unknown>,
  );
  summarizeExplain(
    "invoices.searchAnchoredPrefix",
    (await InvoiceModel.find({
      tenantId: tenantObjId,
      isDeleted: false,
      $or: [{ invoiceNumber: /^INV/i }, { recipientName: /^INV/i }],
    }).explain("executionStats")) as unknown as Record<string, unknown>,
  );
  summarizeExplain(
    "recipients.list",
    (await RecipientModel.find({ tenantId: tenantObjId })
      .sort({ name: 1 })
      .limit(20)
      .explain("executionStats")) as unknown as Record<string, unknown>,
  );
  if (firstRecipient) {
    await listParticulars(ctx, firstRecipient._id.toString());
    summarizeExplain(
      "recipientParticulars.listByLastUsed",
      (await RecipientParticularModel.find({
        tenantId: tenantObjId,
        recipientId: firstRecipient._id,
      })
        .sort({ lastUsedAt: -1 })
        .explain("executionStats")) as unknown as Record<string, unknown>,
    );
  }
  const filesExplain = await db
    .collection(`${TENANT_FILES_BUCKET}.files`)
    .find({ "metadata.tenantId": ctx.tenantId })
    .explain("executionStats");
  summarizeExplain("gridfs.files.byTenant", filesExplain as unknown as Record<string, unknown>);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
