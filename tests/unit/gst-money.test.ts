import { describe, expect, it } from "vitest";
import { amountInWords } from "@/lib/gst/amount-in-words";
import { calculateInvoice, determineGstType } from "@/lib/gst/calculate";
import { calculateFromForm, resolveGstType, toInvoiceDraft } from "@/lib/gst/invoice-mapper";
import { bpsToPercent, formatINR, paiseToRupees, percentToBps, rupeesToPaise } from "@/lib/gst/money";
import { derivePaymentStatus } from "@/services/invoice-lifecycle.service";
import {
  buildReferenceInvoiceForm,
  REFERENCE_CALC_LINES,
  REFERENCE_EXPECTED,
} from "../fixtures/invoice-fixtures";

describe("Integer paise GST calculation engine", () => {
  it("rejects non-integer floating-point money inputs", () => {
    expect(() =>
      calculateInvoice({
        lines: [{ nonTaxableAmount: 0, taxableAmount: 100.5, cgstRate: 900, sgstRate: 900, igstRate: 0 }],
        gstType: "INTRA_STATE",
      }),
    ).toThrow(/integer/i);

    expect(() =>
      calculateInvoice({
        lines: [{ nonTaxableAmount: 12.34, taxableAmount: 100, cgstRate: 900, sgstRate: 900, igstRate: 0 }],
        gstType: "INTRA_STATE",
      }),
    ).toThrow(/integer/i);

    expect(() =>
      calculateInvoice({
        lines: [{ nonTaxableAmount: 0, taxableAmount: 100, cgstRate: 900, sgstRate: 900, igstRate: 0 }],
        gstType: "INTRA_STATE",
        advancePaid: 50.25,
      }),
    ).toThrow(/integer/i);
  });

  it("handles rounding accurately on 100 paise and odd paise amounts so CGST + SGST matches split rates", () => {
    const at100 = calculateInvoice({
      lines: [{ nonTaxableAmount: 0, taxableAmount: 100, cgstRate: 900, sgstRate: 900, igstRate: 1800 }],
      gstType: "INTRA_STATE",
    });
    expect(at100.lines[0]).toEqual({ cgstAmount: 9, sgstAmount: 9, igstAmount: 0 });
    expect(at100.totalCGST + at100.totalSGST).toBe(18);

    const odd111 = calculateInvoice({
      lines: [{ nonTaxableAmount: 0, taxableAmount: 111, cgstRate: 900, sgstRate: 900, igstRate: 1800 }],
      gstType: "INTRA_STATE",
    });
    // 111 * 900 = 99,900; (99,900 + 5000)/10000 = 10 paise each => 20 total
    expect(odd111.lines[0]).toEqual({ cgstAmount: 10, sgstAmount: 10, igstAmount: 0 });
    expect(odd111.totalCGST + odd111.totalSGST).toBe(20);

    const halfUp56 = calculateInvoice({
      lines: [{ nonTaxableAmount: 0, taxableAmount: 56, cgstRate: 900, sgstRate: 900, igstRate: 1800 }],
      gstType: "INTRA_STATE",
    });
    // 56 * 9% = 5.04 -> 5 paise each
    expect(halfUp56.lines[0]).toEqual({ cgstAmount: 5, sgstAmount: 5, igstAmount: 0 });
  });

  it("applies GST strictly to taxableAmount across zero-taxable, zero-nontaxable, mixed, and crore amounts", () => {
    const zeroTaxable = calculateInvoice({
      lines: [{ nonTaxableAmount: 500000, taxableAmount: 0, cgstRate: 900, sgstRate: 900, igstRate: 1800 }],
      gstType: "INTRA_STATE",
    });
    expect(zeroTaxable.totalCGST).toBe(0);
    expect(zeroTaxable.totalSGST).toBe(0);
    expect(zeroTaxable.grandTotal).toBe(500000);

    const zeroNonTaxable = calculateInvoice({
      lines: [{ nonTaxableAmount: 0, taxableAmount: 500000, cgstRate: 900, sgstRate: 900, igstRate: 1800 }],
      gstType: "INTER_STATE",
    });
    expect(zeroNonTaxable.totalNonTaxable).toBe(0);
    expect(zeroNonTaxable.totalIGST).toBe(90000);
    expect(zeroNonTaxable.grandTotal).toBe(590000);

    // 100 Crore (10,00,00,00,000 paise = ₹100,00,00,000)
    const crores = calculateInvoice({
      lines: [
        { nonTaxableAmount: 5000000000, taxableAmount: 10000000000, cgstRate: 900, sgstRate: 900, igstRate: 1800 },
      ],
      gstType: "INTRA_STATE",
    });
    expect(crores.totalCGST).toBe(900000000);
    expect(crores.totalSGST).toBe(900000000);
    expect(crores.grandTotal).toBe(16800000000);
  });

  it("computes the ₹9,948 reference invoice case exactly", () => {
    const res = calculateInvoice({
      lines: REFERENCE_CALC_LINES,
      gstType: "INTRA_STATE",
      advancePaid: 0,
    });
    expect(res.totalTaxable).toBe(REFERENCE_EXPECTED.totalTaxable);
    expect(res.totalNonTaxable).toBe(REFERENCE_EXPECTED.totalNonTaxable);
    expect(res.totalCGST).toBe(REFERENCE_EXPECTED.totalCGST);
    expect(res.totalSGST).toBe(REFERENCE_EXPECTED.totalSGST);
    expect(res.totalIGST).toBe(REFERENCE_EXPECTED.totalIGST);
    expect(res.grandTotal).toBe(REFERENCE_EXPECTED.grandTotal);
    expect(res.advancePaid).toBe(REFERENCE_EXPECTED.advancePaid);
    expect(res.balanceDue).toBe(REFERENCE_EXPECTED.balanceDue);
    expect(res.amountInWords).toBe(REFERENCE_EXPECTED.amountInWords);

    const formResult = calculateFromForm(
      buildReferenceInvoiceForm("507f1f77bcf86cd799439011"),
    );
    expect(formResult.grandTotal).toBe(994800);
    expect(formResult.amountInWords).toBe(REFERENCE_EXPECTED.amountInWords);
  });

  it("derives intra-state vs inter-state GST and honors manual override", () => {
    expect(determineGstType(" 36 ", "36")).toBe("INTRA_STATE");
    expect(determineGstType("36", "27")).toBe("INTER_STATE");

    const form = buildReferenceInvoiceForm("507f1f77bcf86cd799439011", {
      placeOfSupplyStateCode: "27",
      gstType: "INTRA_STATE",
      gstTypeOverridden: true,
    });
    expect(resolveGstType(form, "36")).toBe("INTRA_STATE");

    const draft = toInvoiceDraft(form, "36");
    expect(draft.gstType).toBe("INTRA_STATE");
    expect(draft.gstTypeOverridden).toBe(true);
  });

  it("updates payment status and rejects advance larger than grand total", () => {
    expect(derivePaymentStatus(994800, 0)).toBe("UNPAID");
    expect(derivePaymentStatus(994800, 400000)).toBe("PARTIAL");
    expect(derivePaymentStatus(994800, 994800)).toBe("PAID");

    // Spec rule: Advance larger than total must be rejected.
    expect(() =>
      calculateInvoice({
        lines: [{ nonTaxableAmount: 0, taxableAmount: 10000, cgstRate: 900, sgstRate: 900, igstRate: 1800 }],
        gstType: "INTRA_STATE",
        advancePaid: 50000,
      }),
    ).toThrow();
  });

  it("formats Indian numbering in words across edge cases and paise", () => {
    expect(amountInWords(0)).toBe("Rupees Zero Only");
    expect(amountInWords(100)).toBe("Rupees One Only");
    expect(amountInWords(9900)).toBe("Rupees Ninety Nine Only");
    expect(amountInWords(10000)).toBe("Rupees One Hundred Only");
    expect(amountInWords(10000000)).toBe("Rupees One Lakh Only");
    expect(amountInWords(12345678900)).toBe(
      "Rupees Twelve Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred Eighty Nine Only",
    );
    expect(amountInWords(150)).toBe("Rupees One and Fifty Paise Only");
    expect(amountInWords(994850)).toBe(
      "Rupees Nine Thousand Nine Hundred Forty Eight and Fifty Paise Only",
    );
  });

  it("formats INR currency and converts paise/basis points cleanly", () => {
    expect(formatINR(10000000)).toBe("₹1,00,000.00");
    expect(formatINR(994800)).toBe("₹9,948.00");
    expect(formatINR(0)).toBe("₹0.00");
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(paiseToRupees(1999)).toBe(19.99);
    expect(percentToBps(9.5)).toBe(950);
    expect(bpsToPercent(950)).toBe(9.5);
  });
});
