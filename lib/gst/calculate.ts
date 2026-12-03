import { ValidationError } from "@/lib/errors";
import { amountInWords } from "./amount-in-words";

export type GstType = "INTRA_STATE" | "INTER_STATE";

export type CalculationLine = {
  nonTaxableAmount: number;
  taxableAmount: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
};

export type CalculatedLine = {
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
};

export type InvoiceCalculation = {
  lines: CalculatedLine[];
  totalNonTaxable: number;
  totalTaxable: number;
  totalCGST: number;
  totalSGST: number;
  totalIGST: number;
  grandTotal: number;
  advancePaid: number;
  balanceDue: number;
  amountInWords: string;
};

function assertInteger(value: number, field: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${field} must be an integer`);
  }
}

function rateAmount(basePaise: number, rateBps: number): number {
  assertInteger(basePaise, "Taxable amount");
  assertInteger(rateBps, "GST rate");
  if (basePaise <= 0 || rateBps <= 0) {
    return 0;
  }
  return Number((BigInt(basePaise) * BigInt(rateBps) + 5000n) / 10000n);
}

export function determineGstType(
  issuerStateCode: string,
  placeOfSupplyStateCode: string,
): GstType {
  return issuerStateCode.trim() === placeOfSupplyStateCode.trim()
    ? "INTRA_STATE"
    : "INTER_STATE";
}

export function calculateInvoice(input: {
  lines: CalculationLine[];
  gstType: GstType;
  advancePaid?: number;
}): InvoiceCalculation {
  const advancePaid = Math.max(0, input.advancePaid ?? 0);
  assertInteger(advancePaid, "Advance paid");

  let totalNonTaxable = 0;
  let totalTaxable = 0;
  let totalCGST = 0;
  let totalSGST = 0;
  let totalIGST = 0;

  const lines = input.lines.map((line) => {
    assertInteger(line.nonTaxableAmount, "Non-taxable amount");
    assertInteger(line.taxableAmount, "Taxable amount");

    const cgstAmount =
      input.gstType === "INTRA_STATE" ? rateAmount(line.taxableAmount, line.cgstRate) : 0;
    const sgstAmount =
      input.gstType === "INTRA_STATE" ? rateAmount(line.taxableAmount, line.sgstRate) : 0;
    const igstAmount =
      input.gstType === "INTER_STATE" ? rateAmount(line.taxableAmount, line.igstRate) : 0;

    totalNonTaxable += line.nonTaxableAmount;
    totalTaxable += line.taxableAmount;
    totalCGST += cgstAmount;
    totalSGST += sgstAmount;
    totalIGST += igstAmount;

    return { cgstAmount, sgstAmount, igstAmount };
  });

  const grandTotal =
    totalNonTaxable + totalTaxable + totalCGST + totalSGST + totalIGST;
  if (advancePaid > grandTotal) {
    throw new ValidationError("Advance paid cannot exceed the grand total");
  }
  const balanceDue = grandTotal - advancePaid;

  return {
    lines,
    totalNonTaxable,
    totalTaxable,
    totalCGST,
    totalSGST,
    totalIGST,
    grandTotal,
    advancePaid,
    balanceDue,
    amountInWords: amountInWords(grandTotal),
  };
}
