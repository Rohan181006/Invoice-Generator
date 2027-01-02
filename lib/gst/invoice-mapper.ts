import type {
  IInvoice,
  IInvoiceParticular,
  IInvoiceTotals,
  IShipmentRow,
} from "@/models/invoice.model";
import type {
  InvoiceFormValues,
  InvoiceParticularFormValue,
} from "@/schemas/invoice";
import {
  calculateInvoice,
  determineGstType,
  type CalculationLine,
  type GstType,
  type InvoiceCalculation,
} from "./calculate";
import { bpsToPercent, paiseToRupees, percentToBps, rupeesToPaise } from "./money";
import { hasShipmentDetails } from "@/lib/invoices/shipment-row";

export type InvoiceDraft = {
  recipientId: string;
  invoiceNumber?: string;
  invoiceDate: Date;
  placeOfSupplyStateCode: string;
  gstType: GstType;
  gstTypeOverridden: boolean;
  shipper: string;
  issuerBillNumber: string;
  recipientName: string;
  recipientGstin: string;
  recipientAddressOverride?: string;
  shipmentRows: Array<Omit<IShipmentRow, "_id">>;
  particulars: Array<Omit<IInvoiceParticular, "_id">>;
  totals: IInvoiceTotals;
  signatureEnabled: boolean;
  terms: string;
  notes: string;
};

/** Combine legacy footer notes into terms without duplicating already-merged text. */
export function mergeNotesIntoTerms(terms?: string, notes?: string): string {
  const cleanTerms = (terms ?? "").trim();
  const cleanNotes = (notes ?? "").trim();
  if (!cleanNotes) {
    return cleanTerms;
  }
  if (!cleanTerms) {
    return cleanNotes;
  }
  if (cleanTerms.includes(cleanNotes)) {
    return cleanTerms;
  }
  return `${cleanTerms}\n${cleanNotes}`;
}

function safeNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

export function toCalculationLines(values: InvoiceFormValues): CalculationLine[] {
  return values.particulars.map((line) => {
    const amount = rupeesToPaise(line.amountRupees);
    return {
      nonTaxableAmount: line.taxType === "NON_TAXABLE" ? amount : 0,
      taxableAmount: line.taxType === "TAXABLE" ? amount : 0,
      cgstRate: percentToBps(line.cgstPercent),
      sgstRate: percentToBps(line.sgstPercent),
      igstRate: percentToBps(line.igstPercent),
    };
  });
}

export function calculateFromForm(values: InvoiceFormValues): InvoiceCalculation {
  const safeValues: InvoiceFormValues = {
    ...values,
    gstType: values.gstType === "INTER_STATE" ? "INTER_STATE" : "INTRA_STATE",
    advancePaidRupees: safeNumber(values.advancePaidRupees),
    particulars: (values.particulars ?? []).map((line) => ({
      ...line,
      amountRupees: safeNumber(line.amountRupees),
      cgstPercent: safeNumber(line.cgstPercent),
      sgstPercent: safeNumber(line.sgstPercent),
      igstPercent: safeNumber(line.igstPercent),
    })),
  };

  const calculationLines = toCalculationLines(safeValues);
  const advancePaid = rupeesToPaise(safeValues.advancePaidRupees);
  try {
    return calculateInvoice({
      lines: calculationLines,
      gstType: safeValues.gstType,
      advancePaid,
    });
  } catch {
    const base = calculateInvoice({
      lines: calculationLines,
      gstType: safeValues.gstType,
      advancePaid: 0,
    });
    return {
      ...base,
      advancePaid,
      balanceDue: 0,
    };
  }
}

export function resolveGstType(
  values: InvoiceFormValues,
  issuerStateCode: string,
): GstType {
  return values.gstTypeOverridden
    ? values.gstType
    : determineGstType(issuerStateCode, values.placeOfSupplyStateCode);
}

export function ratesForChangedSupply(line: InvoiceParticularFormValue, gstType: GstType) {
  if (line.taxType !== "TAXABLE") return;
  if (gstType === "INTER_STATE" && !line.igstPercent && (line.cgstPercent || line.sgstPercent)) {
    return { igstPercent: bpsToPercent(percentToBps(line.cgstPercent) + percentToBps(line.sgstPercent)) };
  }
  if (gstType === "INTRA_STATE" && !line.cgstPercent && !line.sgstPercent && line.igstPercent) {
    const total = percentToBps(line.igstPercent);
    const central = Math.floor(total / 2);
    return { cgstPercent: bpsToPercent(central), sgstPercent: bpsToPercent(total - central) };
  }
}

export function toInvoiceDraft(values: InvoiceFormValues, issuerStateCode: string): InvoiceDraft {
  const gstType = resolveGstType(values, issuerStateCode);
  const lines = gstType === values.gstType ? values.particulars : values.particulars.map((line) => ({
    ...line,
    ...ratesForChangedSupply(line, gstType),
  }));
  const calculation = calculateInvoice({
    lines: toCalculationLines({ ...values, particulars: lines }),
    gstType,
    advancePaid: rupeesToPaise(values.advancePaidRupees),
  });

  const particulars = lines.map((line, index) => {
    const amount = rupeesToPaise(line.amountRupees);
    const cgstRate = percentToBps(line.cgstPercent);
    const sgstRate = percentToBps(line.sgstPercent);
    const igstRate = percentToBps(line.igstPercent);
    const calculated = calculation.lines[index];

    return {
      serialNo: index + 1,
      description: line.description,
      sacCode: line.sacCode ?? "",
      nonTaxableAmount: line.taxType === "NON_TAXABLE" ? amount : 0,
      taxableAmount: line.taxType === "TAXABLE" ? amount : 0,
      cgstRate,
      sgstRate,
      igstRate,
      cgstAmount: calculated?.cgstAmount ?? 0,
      sgstAmount: calculated?.sgstAmount ?? 0,
      igstAmount: calculated?.igstAmount ?? 0,
    };
  });

  const shipmentRows = values.shipmentRows.filter(hasShipmentDetails).map((row) => ({
    beSbNo: row.beSbNo ?? "",
    beSbDate: row.beSbDate ?? "",
    description: row.description ?? "",
    duty: rupeesToPaise(row.dutyRupees ?? 0),
    assessableValue: rupeesToPaise(row.assessableValueRupees ?? 0),
    packages: row.packages ?? 0,
    weight: row.weight ?? 0,
    hawbNo: row.hawbNo ?? "",
    hawbDate: row.hawbDate ?? "",
    mawbNo: row.mawbNo ?? "",
    mawbDate: row.mawbDate ?? "",
  }));

  const totals: IInvoiceTotals = {
    totalNonTaxable: calculation.totalNonTaxable,
    totalTaxable: calculation.totalTaxable,
    totalCGST: calculation.totalCGST,
    totalSGST: calculation.totalSGST,
    totalIGST: calculation.totalIGST,
    grandTotal: calculation.grandTotal,
    advancePaid: calculation.advancePaid,
    balanceDue: calculation.balanceDue,
    amountInWords: calculation.amountInWords,
  };

  const trimmedInvoiceNumber = values.invoiceNumber?.trim();

  return {
    recipientId: values.recipientId,
    ...(trimmedInvoiceNumber ? { invoiceNumber: trimmedInvoiceNumber } : {}),
    invoiceDate: new Date(`${values.invoiceDate}T00:00:00.000Z`),
    placeOfSupplyStateCode: values.placeOfSupplyStateCode,
    gstType,
    gstTypeOverridden: values.gstTypeOverridden,
    shipper: values.shipper ?? "",
    issuerBillNumber: values.issuerBillNumber ?? "",
    recipientName: values.recipientName,
    recipientGstin: values.recipientGstin,
    ...(values.recipientAddressOverride === undefined ? {} : { recipientAddressOverride: values.recipientAddressOverride }),
    shipmentRows,
    particulars,
    totals,
    signatureEnabled: values.signatureEnabled,
    terms: mergeNotesIntoTerms(values.terms, values.notes),
    notes: "",
  };
}

function toDateInput(value: Date | string): string {
  return new Date(value).toISOString().slice(0, 10);
}

export function toInvoiceParticularFormValue(
  line: IInvoice["particulars"][number],
): InvoiceParticularFormValue {
  return {
    key: line._id?.toString(),
    description: line.description,
    sacCode: line.sacCode,
    taxType: line.nonTaxableAmount > 0 && line.taxableAmount === 0 ? "NON_TAXABLE" : "TAXABLE",
    amountRupees: paiseToRupees(line.nonTaxableAmount + line.taxableAmount),
    cgstPercent: bpsToPercent(line.cgstRate),
    sgstPercent: bpsToPercent(line.sgstRate),
    igstPercent: bpsToPercent(line.igstRate),
  };
}

export function toInvoiceFormValues(
  invoice: Pick<
    IInvoice,
    | "recipientId"
    | "invoiceNumber"
    | "invoiceDate"
    | "placeOfSupplyStateCode"
    | "gstType"
    | "gstTypeOverridden"
    | "shipper"
    | "issuerBillNumber"
    | "recipientName"
    | "recipientGstin"
    | "recipientAddressOverride"
    | "shipmentRows"
    | "particulars"
    | "totals"
    | "signatureEnabled"
    | "terms"
    | "notes"
  >,
  options?: { resetAdvance?: boolean },
): InvoiceFormValues {
  return {
    recipientId: invoice.recipientId.toString(),
    invoiceNumber: invoice.invoiceNumber ?? "",
    invoiceDate: toDateInput(invoice.invoiceDate),
    placeOfSupplyStateCode: invoice.placeOfSupplyStateCode,
    gstType: invoice.gstType,
    gstTypeOverridden: invoice.gstTypeOverridden,
    shipper: invoice.shipper,
    issuerBillNumber: invoice.issuerBillNumber,
    recipientName: invoice.recipientName,
    recipientGstin: invoice.recipientGstin || "",
    recipientAddressOverride: invoice.recipientAddressOverride ?? "",
    advancePaidRupees: options?.resetAdvance ? 0 : paiseToRupees(invoice.totals.advancePaid),
    signatureEnabled: invoice.signatureEnabled,
    terms: mergeNotesIntoTerms(invoice.terms, invoice.notes),
    notes: "",
    shipmentRows: (invoice.shipmentRows ?? []).map((row) => ({
      key: row._id?.toString(),
      beSbNo: row.beSbNo,
      beSbDate: row.beSbDate ?? "",
      description: row.description,
      dutyRupees: paiseToRupees(row.duty),
      assessableValueRupees: paiseToRupees(row.assessableValue),
      packages: row.packages,
      weight: row.weight,
      hawbNo: row.hawbNo,
      hawbDate: row.hawbDate ?? "",
      mawbNo: row.mawbNo,
      mawbDate: row.mawbDate ?? "",
    })),
    particulars: invoice.particulars.map(toInvoiceParticularFormValue),
  };
}

export function toLibraryParticularInput(
  recipientId: string,
  line: InvoiceParticularFormValue,
) {
  const amount = rupeesToPaise(line.amountRupees);
  return {
    recipientId,
    description: line.description,
    sacCode: line.sacCode ?? "",
    defaultTaxType: line.taxType,
    defaultAmount: amount,
    defaultCgstRate: percentToBps(line.cgstPercent),
    defaultSgstRate: percentToBps(line.sgstPercent),
    defaultIgstRate: percentToBps(line.igstPercent),
  };
}
