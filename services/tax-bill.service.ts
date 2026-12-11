import ExcelJS from "exceljs";
import type { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db/mongoose";
import { paiseToRupees } from "@/lib/gst/money";
import { scopedFind } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import { InvoiceModel, type IInvoice } from "@/models/invoice.model";
import { RecipientModel } from "@/models/recipient.model";
import { getCompanyProfile } from "./company.service";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export type TaxBillRow = {
  serialNo: number;
  invoiceId: string;
  beSbNoAndDate: string;
  taxableAmountRupees: number;
  cgstRupees: number;
  sgstRupees: number;
  igstRupees: number;
  invoiceNoAndDate: string;
  gmrWarehouseChargesRupees: number | null;
  recipientName: string;
};

export type MonthlyTaxBill = {
  companyName: string;
  month: number;
  year: number;
  monthLabel: string;
  heading: string;
  rows: TaxBillRow[];
  totals: {
    taxableAmountRupees: number;
    cgstRupees: number;
    sgstRupees: number;
    igstRupees: number;
    gmrWarehouseChargesRupees: number;
  };
};

/** Formats a YYYY-MM-DD string or Date as DD.MM.YYYY for bill registers. */
export function formatDotDate(value: Date | string | undefined): string {
  if (!value) {
    return "";
  }
  const iso =
    value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  const parts = iso.split("-");
  if (parts.length !== 3) {
    return iso;
  }
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function formatNumberAndDate(numberValue?: string, dateValue?: Date | string): string {
  const num = (numberValue ?? "").trim();
  const date = formatDotDate(dateValue);
  if (num && date) {
    return `${num}/${date}`;
  }
  return num || date;
}

export const GMR_SAC_CODE = "996713";
export const GMR_PARTICULAR_KEYWORD = "menziz charges";

export function eighteenPercentPaise(amountPaise: number): number {
  if (amountPaise <= 0) {
    return 0;
  }
  return Number((BigInt(amountPaise) * 1800n + 5000n) / 10000n);
}

export function isMenzizChargesParticular(particular: {
  description?: string;
  sacCode?: string;
}): boolean {
  if ((particular.sacCode ?? "").trim() !== GMR_SAC_CODE) {
    return false;
  }
  const normalizedDesc = (particular.description ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  return normalizedDesc.includes(GMR_PARTICULAR_KEYWORD);
}

export function computeGmrWarehouseChargesPaise(
  particulars?: ReadonlyArray<{
    description?: string;
    sacCode?: string;
    nonTaxableAmount?: number;
    taxableAmount?: number;
  }>,
): number | null {
  if (!particulars || particulars.length === 0) {
    return null;
  }
  let hasMatch = false;
  let basePaise = 0;
  for (const item of particulars) {
    if (!isMenzizChargesParticular(item)) {
      continue;
    }
    hasMatch = true;
    basePaise += (item.nonTaxableAmount ?? 0) + (item.taxableAmount ?? 0);
  }
  if (!hasMatch || basePaise <= 0) {
    return null;
  }
  return eighteenPercentPaise(basePaise);
}

export type TaxBillInvoiceInput = Pick<
  IInvoice,
  "_id" | "invoiceNumber" | "invoiceDate" | "recipientName" | "shipmentRows" | "totals"
> & {
  recipientId?: Types.ObjectId | string;
  particulars?: ReadonlyArray<{
    description?: string;
    sacCode?: string;
    nonTaxableAmount?: number;
    taxableAmount?: number;
  }>;
};

export function buildMonthlyTaxBillReport(input: {
  companyName: string;
  month: number;
  year: number;
  invoices: TaxBillInvoiceInput[];
  recipientShortForms?: ReadonlyMap<string, string>;
  recipientShortFormsByName?: ReadonlyMap<string, string>;
}): MonthlyTaxBill {
  const monthLabel = `${MONTH_NAMES[input.month - 1] ?? "Month"} ${input.year}`;
  let totalTaxablePaise = 0;
  let totalCgstPaise = 0;
  let totalSgstPaise = 0;
  let totalIgstPaise = 0;
  let totalGmrPaise = 0;

  const rows: TaxBillRow[] = input.invoices.map((invoice, index) => {
    const taxablePaise = invoice.totals?.totalTaxable ?? 0;
    const cgstPaise = invoice.totals?.totalCGST ?? 0;
    const sgstPaise = invoice.totals?.totalSGST ?? 0;
    const igstPaise = invoice.totals?.totalIGST ?? 0;
    const gmrPaise = computeGmrWarehouseChargesPaise(invoice.particulars);

    totalTaxablePaise += taxablePaise;
    totalCgstPaise += cgstPaise;
    totalSgstPaise += sgstPaise;
    totalIgstPaise += igstPaise;
    if (gmrPaise !== null) {
      totalGmrPaise += gmrPaise;
    }

    const beSbNoAndDate = (invoice.shipmentRows ?? [])
      .map((row) => formatNumberAndDate(row.beSbNo, row.beSbDate))
      .filter(Boolean)
      .join(", ");

    const recKey = invoice.recipientId ? String(invoice.recipientId) : "";
    const nameKey = (invoice.recipientName ?? "").trim().toLowerCase();
    const shortForm =
      ((recKey ? input.recipientShortForms?.get(recKey) : undefined) ??
        (nameKey ? input.recipientShortFormsByName?.get(nameKey) : undefined) ??
        "").trim();

    return {
      serialNo: index + 1,
      invoiceId: invoice._id.toString(),
      beSbNoAndDate,
      taxableAmountRupees: paiseToRupees(taxablePaise),
      cgstRupees: paiseToRupees(cgstPaise),
      sgstRupees: paiseToRupees(sgstPaise),
      igstRupees: paiseToRupees(igstPaise),
      invoiceNoAndDate: formatNumberAndDate(invoice.invoiceNumber ?? "", invoice.invoiceDate),
      gmrWarehouseChargesRupees: gmrPaise !== null ? paiseToRupees(gmrPaise) : null,
      recipientName: shortForm || invoice.recipientName,
    };
  });

  return {
    companyName: input.companyName,
    month: input.month,
    year: input.year,
    monthLabel,
    heading: `Particulars of ${monthLabel}`,
    rows,
    totals: {
      taxableAmountRupees: paiseToRupees(totalTaxablePaise),
      cgstRupees: paiseToRupees(totalCgstPaise),
      sgstRupees: paiseToRupees(totalSgstPaise),
      igstRupees: paiseToRupees(totalIgstPaise),
      gmrWarehouseChargesRupees: paiseToRupees(totalGmrPaise),
    },
  };
}

export async function getMonthlyTaxBill(
  ctx: TenantContext,
  params: { month: number; year: number },
): Promise<MonthlyTaxBill> {
  await connectToDatabase();
  const start = new Date(Date.UTC(params.year, params.month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(params.year, params.month, 0, 23, 59, 59, 999));

  const [profile, invoices] = await Promise.all([
    getCompanyProfile(ctx),
    scopedFind(InvoiceModel, ctx, {
      status: "FINAL",
      isDeleted: false,
      invoiceDate: { $gte: start, $lte: end },
    })
      .select("recipientId invoiceNumber invoiceDate recipientName shipmentRows particulars totals")
      .sort({ invoiceDate: 1, invoiceNumber: 1, createdAt: 1 })
      .lean(),
  ]);

  const uniqueRecipientIds = Array.from(
    new Map(
      invoices
        .map((inv) => inv.recipientId)
        .filter((id): id is Types.ObjectId => Boolean(id))
        .map((id) => [id.toString(), id]),
    ).values(),
  );
  const recipientNames = Array.from(
    new Set(
      invoices
        .map((inv) => (inv.recipientName ?? "").trim())
        .filter(Boolean),
    ),
  );

  const recipientShortForms = new Map<string, string>();
  const recipientShortFormsByName = new Map<string, string>();
  if (uniqueRecipientIds.length > 0 || recipientNames.length > 0) {
    const recipients = await scopedFind(RecipientModel, ctx, {
      $or: [
        ...(uniqueRecipientIds.length > 0 ? [{ _id: { $in: uniqueRecipientIds } }] : []),
        ...(recipientNames.length > 0 ? [{ name: { $in: recipientNames } }] : []),
      ],
    })
      .select("_id name shortForm")
      .lean();
    for (const recipient of recipients) {
      const trimmed = (recipient.shortForm ?? "").trim();
      if (trimmed) {
        recipientShortForms.set(recipient._id.toString(), trimmed);
        const normName = (recipient.name ?? "").trim().toLowerCase();
        if (normName) {
          recipientShortFormsByName.set(normName, trimmed);
        }
      }
    }
  }

  return buildMonthlyTaxBillReport({
    companyName: profile.name,
    month: params.month,
    year: params.year,
    invoices,
    recipientShortForms,
    recipientShortFormsByName,
  });
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin" },
  left: { style: "thin" },
  bottom: { style: "thin" },
  right: { style: "thin" },
};

export async function buildTaxBillExcelBuffer(report: MonthlyTaxBill): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Tax Bill");

  // Row 1: Company Name heading
  sheet.mergeCells("A1:I1");
  const companyCell = sheet.getCell("A1");
  companyCell.value = report.companyName;
  companyCell.font = { bold: true, size: 14 };
  companyCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 24;

  // Row 2: Particulars of <Month> <Year>
  sheet.mergeCells("A2:I2");
  const subCell = sheet.getCell("A2");
  subCell.value = report.heading;
  subCell.font = { bold: true, size: 11 };
  subCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(2).height = 20;

  // Row 3: Column headers
  const headers = [
    "S. No.",
    "BE/SB No & Date",
    "Taxable Amount",
    "CGST",
    "SGST",
    "IGST",
    "Invoice No & Date",
    "GMR Warehouse Charges",
    "Recipient Name",
  ];
  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true, size: 10 };
  headerRow.height = 22;
  headerRow.eachCell((cell, colNumber) => {
    cell.border = THIN_BORDER;
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF1F5F9" },
    };
    cell.alignment = {
      horizontal: colNumber === 1 ? "center" : isTaxAmountColumn(colNumber) ? "right" : "left",
      vertical: "middle",
    };
  });

  // Data rows
  for (const row of report.rows) {
    const excelRow = sheet.addRow([
      row.serialNo,
      row.beSbNoAndDate || "—",
      row.taxableAmountRupees,
      row.cgstRupees,
      row.sgstRupees,
      row.igstRupees,
      row.invoiceNoAndDate || "—",
      row.gmrWarehouseChargesRupees,
      row.recipientName,
    ]);

    excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.border = THIN_BORDER;
      if (colNumber === 1) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
      } else if (isTaxAmountColumn(colNumber)) {
        cell.alignment = { horizontal: "right", vertical: "middle" };
        if (typeof cell.value === "number") {
          cell.numFmt = "#,##0.00";
        }
      } else {
        cell.alignment = { horizontal: "left", vertical: "middle" };
      }
    });
  }

  // Totals row
  const totalsRow = sheet.addRow([
    "",
    "Totals",
    report.totals.taxableAmountRupees,
    report.totals.cgstRupees,
    report.totals.sgstRupees,
    report.totals.igstRupees,
    "",
    report.totals.gmrWarehouseChargesRupees,
    "",
  ]);
  totalsRow.font = { bold: true, size: 10 };
  totalsRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    cell.border = THIN_BORDER;
    if (isTaxAmountColumn(colNumber)) {
      cell.alignment = { horizontal: "right", vertical: "middle" };
      cell.numFmt = "#,##0.00";
    }
  });

  sheet.columns = [
    { width: 8 },
    { width: 24 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 24 },
    { width: 24 },
    { width: 24 },
  ];

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(arrayBuffer);
}

function isTaxAmountColumn(column: number): boolean {
  return (column >= 3 && column <= 6) || column === 8;
}
