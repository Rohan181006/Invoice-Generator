import ExcelJS from "exceljs";
import { connectToDatabase } from "@/lib/db/mongoose";
import { formatINR, paiseToRupees } from "@/lib/gst/money";
import { scopedFind, scopedFindOne, toObjectId } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import { InvoiceModel, type IInvoice } from "@/models/invoice.model";
import { RecipientModel } from "@/models/recipient.model";
import { NotFoundError } from "@/lib/errors";
import { formatDotDate } from "./tax-bill.service";

export const RECIPIENT_STATISTICS_STATUSES = ["DRAFT", "FINAL"] as const;

export type RecipientStatisticsRow = {
  invoiceId: string;
  invoiceNumber: string;
  status: "DRAFT" | "FINAL";
  paymentStatus: IInvoice["paymentStatus"];
  invoiceDate: string;
  grandTotal: number;
  amountPaid: number;
  amountDue: number;
};

export type RecipientStatistics = {
  recipientId: string;
  recipientName: string;
  invoiceCount: number;
  draftCount: number;
  finalizedCount: number;
  grandTotal: number;
  amountPaid: number;
  amountDue: number;
  rows: RecipientStatisticsRow[];
};

const ACTIVE_RECIPIENT_INVOICE_FILTER = {
  isDeleted: false,
  status: { $in: [...RECIPIENT_STATISTICS_STATUSES] },
};

export function summarizeRecipientInvoices(
  recipientId: string,
  recipientName: string,
  invoices: Array<
    Pick<
      IInvoice,
      "_id" | "invoiceNumber" | "status" | "paymentStatus" | "invoiceDate" | "totals"
    >
  >,
): RecipientStatistics {
  const rows: RecipientStatisticsRow[] = invoices
    .filter((invoice) => invoice.status === "DRAFT" || invoice.status === "FINAL")
    .map((invoice) => {
      const grandTotal = Math.max(0, invoice.totals?.grandTotal ?? 0);
      const amountDue = Math.min(grandTotal, Math.max(0, invoice.totals?.balanceDue ?? 0));
      return {
        invoiceId: invoice._id.toString(),
        invoiceNumber: invoice.invoiceNumber ?? "",
        status: invoice.status as "DRAFT" | "FINAL",
        paymentStatus: invoice.paymentStatus,
        invoiceDate: new Date(invoice.invoiceDate).toISOString().slice(0, 10),
        grandTotal,
        amountPaid: Math.max(0, grandTotal - amountDue),
        amountDue,
      };
    })
    .sort((a, b) => (a.invoiceDate < b.invoiceDate ? 1 : a.invoiceDate > b.invoiceDate ? -1 : 0));

  const grandTotal = rows.reduce((sum, row) => sum + row.grandTotal, 0);
  const amountPaid = rows.reduce((sum, row) => sum + row.amountPaid, 0);
  const amountDue = rows.reduce((sum, row) => sum + row.amountDue, 0);
  const draftCount = rows.filter((row) => row.status === "DRAFT").length;

  return {
    recipientId,
    recipientName,
    invoiceCount: rows.length,
    draftCount,
    finalizedCount: rows.length - draftCount,
    grandTotal,
    amountPaid,
    amountDue,
    rows,
  };
}

export async function getRecipientStatistics(
  ctx: TenantContext,
  recipientId: string,
): Promise<RecipientStatistics> {
  await connectToDatabase();
  const recipientObjectId = toObjectId(recipientId, "recipientId");
  const recipient = await scopedFindOne(RecipientModel, ctx, {
    _id: recipientObjectId,
  })
    .select("_id name")
    .lean();
  if (!recipient) {
    throw new NotFoundError("Recipient not found");
  }
  const invoices = await scopedFind(InvoiceModel, ctx, {
    recipientId: recipientObjectId,
    ...ACTIVE_RECIPIENT_INVOICE_FILTER,
  })
    .select("_id invoiceNumber status paymentStatus invoiceDate totals")
    .sort({ invoiceDate: -1, createdAt: -1 })
    .lean();
  return summarizeRecipientInvoices(recipient._id.toString(), recipient.name, invoices);
}

export function formatRecipientAmount(paise: number): string {
  return formatINR(paise);
}

export async function buildRecipientStatisticsExcelBuffer(
  stats: RecipientStatistics,
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Recipient Invoices");

  sheet.mergeCells("A1:H1");
  const titleCell = sheet.getCell("A1");
  titleCell.value = `${stats.recipientName} - Invoice statement`;
  titleCell.font = { bold: true, size: 14 };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 24;

  sheet.mergeCells("A2:H2");
  const summaryCell = sheet.getCell("A2");
  summaryCell.value = `Active invoices: ${stats.invoiceCount} (Drafts: ${stats.draftCount}, Finalized: ${stats.finalizedCount})`;
  summaryCell.font = { bold: false, size: 10 };
  summaryCell.alignment = { horizontal: "center", vertical: "middle" };

  const headerRow = sheet.addRow([
    "S. No.",
    "Invoice Number",
    "Status",
    "Payment Status",
    "Invoice Date",
    "Grand Total (INR)",
    "Amount Paid (INR)",
    "Amount Due (INR)",
  ]);
  headerRow.font = { bold: true, size: 10 };
  headerRow.height = 22;
  headerRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = thinBorder();
  });

  stats.rows.forEach((row, index) => {
    const excelRow = sheet.addRow([
      index + 1,
      row.invoiceNumber || "Draft",
      row.status === "DRAFT" ? "Draft" : "Finalized",
      row.paymentStatus,
      formatDotDate(row.invoiceDate),
      paiseToRupees(row.grandTotal),
      paiseToRupees(row.amountPaid),
      paiseToRupees(row.amountDue),
    ]);
    excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.border = thinBorder();
      if (colNumber <= 4 || colNumber === 5) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
      } else {
        cell.alignment = { horizontal: "right", vertical: "middle" };
        cell.numFmt = "#,##0.00";
      }
    });
  });

  const totalsRow = sheet.addRow([
    "",
    "Totals",
    "",
    "",
    "",
    paiseToRupees(stats.grandTotal),
    paiseToRupees(stats.amountPaid),
    paiseToRupees(stats.amountDue),
  ]);
  totalsRow.font = { bold: true, size: 10 };
  totalsRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    cell.border = thinBorder();
    if (colNumber >= 6) {
      cell.alignment = { horizontal: "right", vertical: "middle" };
      cell.numFmt = "#,##0.00";
    }
  });

  sheet.columns = [
    { width: 8 },
    { width: 24 },
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 20 },
    { width: 20 },
    { width: 18 },
  ];

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(arrayBuffer);
}

function thinBorder(): Partial<ExcelJS.Borders> {
  return {
    top: { style: "thin" },
    left: { style: "thin" },
    bottom: { style: "thin" },
    right: { style: "thin" },
  };
}
