import { describe, expect, it } from "vitest";
import { amountInWords } from "@/lib/gst/amount-in-words";
import { calculateInvoice, determineGstType } from "@/lib/gst/calculate";

const mixedLine = {
  nonTaxableAmount: 10000,
  taxableAmount: 50000,
  cgstRate: 900,
  sgstRate: 900,
  igstRate: 1800,
};

describe("GST calculation", () => {
  it("taxes only the taxable amount for intra-state invoices", () => {
    const result = calculateInvoice({ lines: [mixedLine], gstType: "INTRA_STATE" });
    expect(result.lines[0]).toEqual({ cgstAmount: 4500, sgstAmount: 4500, igstAmount: 0 });
    expect(result.totalNonTaxable).toBe(10000);
    expect(result.totalTaxable).toBe(50000);
    expect(result.totalCGST).toBe(4500);
    expect(result.totalSGST).toBe(4500);
    expect(result.totalIGST).toBe(0);
    expect(result.grandTotal).toBe(69000);
  });

  it("uses IGST only for inter-state invoices", () => {
    const result = calculateInvoice({ lines: [mixedLine], gstType: "INTER_STATE" });
    expect(result.lines[0]).toEqual({ cgstAmount: 0, sgstAmount: 0, igstAmount: 9000 });
    expect(result.totalIGST).toBe(9000);
    expect(result.grandTotal).toBe(69000);
  });

  it("respects per-line rate edits and rounds to whole paise", () => {
    const result = calculateInvoice({
      lines: [{ ...mixedLine, nonTaxableAmount: 0, taxableAmount: 101, cgstRate: 900, sgstRate: 500 }],
      gstType: "INTRA_STATE",
    });
    expect(result.lines[0]?.cgstAmount).toBe(9);
    expect(result.lines[0]?.sgstAmount).toBe(5);
  });

  it("computes balance due after advances", () => {
    const result = calculateInvoice({
      lines: [mixedLine],
      gstType: "INTRA_STATE",
      advancePaid: 10000,
    });
    expect(result.advancePaid).toBe(10000);
    expect(result.balanceDue).toBe(59000);
  });

  it("determines GST type from issuer and place of supply", () => {
    expect(determineGstType("27", "27")).toBe("INTRA_STATE");
    expect(determineGstType("27", "07")).toBe("INTER_STATE");
  });
});

describe("Indian amount in words", () => {
  it("handles thousands, lakhs and crores", () => {
    expect(amountInWords(100000)).toBe("Rupees One Thousand Only");
    expect(amountInWords(123456700)).toBe(
      "Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Only",
    );
    expect(amountInWords(1000000000)).toBe("Rupees One Crore Only");
  });

  it("includes paise when present", () => {
    expect(amountInWords(10050)).toBe("Rupees One Hundred and Fifty Paise Only");
  });

  it("handles zero", () => {
    expect(amountInWords(0)).toBe("Rupees Zero Only");
  });
});
