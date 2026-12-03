import { connectToDatabase } from "@/lib/db/mongoose";
import { toObjectId } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import { CounterModel } from "@/models/counter.model";
import { InvoiceModel } from "@/models/invoice.model";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function financialYearForDate(date: Date, startMonth: number): string {
  const month = date.getUTCMonth() + 1;
  const year = date.getUTCFullYear();
  const startYear = month >= startMonth ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

export function formatInvoiceNumber(prefix: string, financialYear: string, sequence: number): string {
  const cleanPrefix = prefix.trim() || "INV";
  return `${cleanPrefix}/${financialYear}/${String(sequence).padStart(4, "0")}`;
}

/** Increment the trailing numeric portion of an invoice number while preserving prefix and zero-padding. */
export function incrementInvoiceNumber(previousNumber: string): string | null {
  const trimmed = previousNumber.trim();
  const match = /^(.*?)(\d+)$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const prefix = match[1] ?? "";
  const digits = match[2] ?? "";
  const nextValue = Number(digits) + 1;
  if (!Number.isSafeInteger(nextValue)) {
    return null;
  }
  return `${prefix}${String(nextValue).padStart(digits.length, "0")}`;
}

function extractTrailingSequence(invoiceNumber: string): number {
  const match = /(\d+)$/.exec(invoiceNumber.trim());
  if (!match) {
    return 0;
  }
  const value = Number(match[1]);
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

async function seedCounterSequenceForFinancialYear(
  tenantId: ReturnType<typeof toObjectId>,
  financialYear: string,
): Promise<number> {
  // Only inspect invoices belonging to the same financial year so April 1 rollovers restart at 0001.
  const fyRegex = new RegExp(`/${escapeRegex(financialYear)}/`);
  const existingInvoices = await InvoiceModel.find({
    tenantId,
    invoiceNumber: { $regex: fyRegex },
  })
    .select("invoiceNumber")
    .lean();

  let maxSeq = 0;
  for (const doc of existingInvoices) {
    if (typeof doc.invoiceNumber === "string") {
      maxSeq = Math.max(maxSeq, extractTrailingSequence(doc.invoiceNumber));
    }
  }

  try {
    const initialized = await CounterModel.findOneAndUpdate(
      { tenantId, financialYear },
      { $max: { sequence: maxSeq } },
      { upsert: true, new: true },
    ).lean();
    return initialized?.sequence ?? maxSeq;
  } catch {
    const afterRace = await CounterModel.findOne({ tenantId, financialYear })
      .select("sequence")
      .lean();
    return Math.max(afterRace?.sequence ?? 0, maxSeq);
  }
}

export async function peekNextInvoiceNumber(
  ctx: TenantContext,
  invoiceDate: Date,
  options: { prefix: string; financialYearStartMonth: number },
): Promise<string> {
  await connectToDatabase();
  const financialYear = financialYearForDate(
    invoiceDate,
    options.financialYearStartMonth || 4,
  );
  const tenantId = toObjectId(ctx.tenantId, "tenantId");
  const currentSeq = await seedCounterSequenceForFinancialYear(tenantId, financialYear);

  let seq = currentSeq + 1;
  for (let i = 0; i < 100; i += 1) {
    const candidate = formatInvoiceNumber(options.prefix, financialYear, seq);
    const exists = await InvoiceModel.exists({
      tenantId,
      invoiceNumber: candidate,
      isDeleted: false,
    });
    if (!exists) {
      return candidate;
    }
    seq += 1;
  }

  return formatInvoiceNumber(options.prefix, financialYear, seq);
}

export async function nextInvoiceNumber(
  ctx: TenantContext,
  invoiceDate: Date,
  options: { prefix: string; financialYearStartMonth: number },
): Promise<{ invoiceNumber: string; financialYear: string }> {
  await connectToDatabase();
  const financialYear = financialYearForDate(
    invoiceDate,
    options.financialYearStartMonth || 4,
  );
  const tenantId = toObjectId(ctx.tenantId, "tenantId");

  await seedCounterSequenceForFinancialYear(tenantId, financialYear);

  for (let attempt = 0; attempt < 200; attempt += 1) {
    const counter = await CounterModel.findOneAndUpdate(
      { tenantId, financialYear },
      { $inc: { sequence: 1 } },
      { upsert: true, new: true },
    ).lean();
    const candidate = formatInvoiceNumber(options.prefix, financialYear, counter.sequence);
    const exists = await InvoiceModel.exists({
      tenantId,
      invoiceNumber: candidate,
      isDeleted: false,
    });
    if (!exists) {
      return { invoiceNumber: candidate, financialYear };
    }
  }

  throw new Error("Could not allocate a unique invoice number");
}

/**
 * Re-sync the financial-year sequence counter to the highest remaining invoice
 * number in MongoDB after an invoice is deleted.
 */
export async function resyncCounterForDate(
  ctx: TenantContext,
  invoiceDate: Date,
  financialYearStartMonth: number,
): Promise<void> {
  await connectToDatabase();
  const financialYear = financialYearForDate(invoiceDate, financialYearStartMonth || 4);
  const tenantId = toObjectId(ctx.tenantId, "tenantId");
  const fyRegex = new RegExp(`/${escapeRegex(financialYear)}/`);

  const remaining = await InvoiceModel.find({
    tenantId,
    invoiceNumber: { $regex: fyRegex },
  })
    .select("invoiceNumber")
    .lean();

  let maxSeq = 0;
  for (const doc of remaining) {
    if (typeof doc.invoiceNumber === "string") {
      maxSeq = Math.max(maxSeq, extractTrailingSequence(doc.invoiceNumber));
    }
  }

  await CounterModel.findOneAndUpdate(
    { tenantId, financialYear },
    { $set: { sequence: maxSeq } },
    { upsert: true },
  );
}
