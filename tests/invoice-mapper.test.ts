import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import {
  calculateFromForm,
  mergeNotesIntoTerms,
  toInvoiceDraft,
  toInvoiceFormValues,
} from "@/lib/gst/invoice-mapper";
import type { InvoiceFormValues } from "@/schemas/invoice";

const values: InvoiceFormValues = {
  recipientId: new Types.ObjectId().toHexString(),
  invoiceDate: "2026-11-28",
  placeOfSupplyStateCode: "07",
  gstType: "INTRA_STATE",
  gstTypeOverridden: false,
  shipper: "",
  issuerBillNumber: "",
  recipientName: "Acme",
  recipientGstin: "07AAPFU0939F1ZV",
  shipmentRows: [],
  particulars: [
    {
      description: "Freight",
      sacCode: "996512",
      taxType: "TAXABLE",
      amountRupees: 500,
      cgstPercent: 9,
      sgstPercent: 9,
      igstPercent: 18,
    },
  ],
  advancePaidRupees: 100,
  signatureEnabled: true,
  terms: "",
  notes: "",
};

describe("invoice draft mapping", () => {
  it("omits an untouched shipment row from the saved invoice", () => {
    const draft = toInvoiceDraft({
      ...values,
      shipmentRows: [{
        beSbNo: "", beSbDate: "", description: "", dutyRupees: 0,
        assessableValueRupees: 0, packages: 0, weight: 0,
        hawbNo: "", hawbDate: "", mawbNo: "", mawbDate: "",
      }],
    }, "27");
    expect(draft.shipmentRows).toEqual([]);
  });

  it("recomputes GST type and totals server-side from form values", () => {
    const draft = toInvoiceDraft(values, "27");
    expect(draft.gstType).toBe("INTER_STATE");
    expect(draft.particulars[0]?.igstRate).toBe(1800);
    expect(draft.particulars[0]?.igstAmount).toBe(9000);
    expect(draft.totals.grandTotal).toBe(59000);
    expect(draft.totals.balanceDue).toBe(49000);
    expect(draft.totals.amountInWords).toBe("Rupees Five Hundred Ninety Only");
  });

  it("respects an explicit GST type override", () => {
    const draft = toInvoiceDraft({ ...values, gstTypeOverridden: true }, "27");
    expect(draft.gstType).toBe("INTRA_STATE");
    expect(draft.particulars[0]?.cgstAmount).toBe(4500);
    expect(draft.particulars[0]?.sgstAmount).toBe(4500);
  });

  it("maps shipment dates, custom invoice number, and merges notes into terms", () => {
    const draft = toInvoiceDraft(
      {
        ...values,
        invoiceNumber: "SR/2026-27/0042",
        terms: "Payment due in 15 days",
        notes: "All disputes are subjected to Hyderabad jurisdiction",
        shipmentRows: [
          {
            beSbNo: "5279533",
            beSbDate: "2026-11-29",
            description: "AL Frame",
            dutyRupees: 100,
            assessableValueRupees: 200,
            packages: 1,
            weight: 84,
            hawbNo: "H123",
            hawbDate: "2026-11-28",
            mawbNo: "61858660862",
            mawbDate: "2026-11-27",
          },
        ],
      },
      "27",
    );

    expect(draft.invoiceNumber).toBe("SR/2026-27/0042");
    expect(draft.terms).toBe(
      "Payment due in 15 days\nAll disputes are subjected to Hyderabad jurisdiction",
    );
    expect(draft.notes).toBe("");
    expect(draft.shipmentRows[0]).toMatchObject({
      beSbNo: "5279533",
      beSbDate: "2026-11-29",
      description: "AL Frame",
      duty: 10000,
      assessableValue: 20000,
      packages: 1,
      weight: 84,
      hawbNo: "H123",
      hawbDate: "2026-11-28",
      mawbNo: "61858660862",
      mawbDate: "2026-11-27",
    });

    const roundTrip = toInvoiceFormValues({
      recipientId: new Types.ObjectId(),
      invoiceNumber: draft.invoiceNumber,
      invoiceDate: draft.invoiceDate,
      placeOfSupplyStateCode: draft.placeOfSupplyStateCode,
      gstType: draft.gstType,
      gstTypeOverridden: draft.gstTypeOverridden,
      shipper: draft.shipper,
      issuerBillNumber: draft.issuerBillNumber,
      recipientName: draft.recipientName,
      recipientGstin: draft.recipientGstin,
      shipmentRows: draft.shipmentRows.map((row) => ({ ...row, _id: new Types.ObjectId() })),
      particulars: draft.particulars.map((line) => ({ ...line, _id: new Types.ObjectId() })),
      totals: draft.totals,
      signatureEnabled: draft.signatureEnabled,
      terms: draft.terms,
      notes: "All disputes are subjected to Hyderabad jurisdiction",
    });

    expect(roundTrip.invoiceNumber).toBe("SR/2026-27/0042");
    expect(roundTrip.terms).toBe(
      "Payment due in 15 days\nAll disputes are subjected to Hyderabad jurisdiction",
    );
    expect(roundTrip.notes).toBe("");
    expect(roundTrip.shipmentRows[0]).toMatchObject({
      beSbNo: "5279533",
      beSbDate: "2026-11-29",
      description: "AL Frame",
      dutyRupees: 100,
      assessableValueRupees: 200,
      packages: 1,
      weight: 84,
      hawbNo: "H123",
      hawbDate: "2026-11-28",
      mawbNo: "61858660862",
      mawbDate: "2026-11-27",
    });
  });

  it("loads legacy invoices that predate shipment rows", () => {
    const draft = toInvoiceDraft(values, "27");
    const legacyInvoice = {
      ...draft,
      recipientId: new Types.ObjectId(),
      shipmentRows: undefined,
    } as unknown as Parameters<typeof toInvoiceFormValues>[0];

    expect(toInvoiceFormValues(legacyInvoice).shipmentRows).toEqual([]);
  });

  it("does not duplicate notes if already present in terms", () => {
    expect(mergeNotesIntoTerms("Term 1\nNote 1", "Note 1")).toBe("Term 1\nNote 1");
    expect(mergeNotesIntoTerms("", "Note 1")).toBe("Note 1");
  });

  it("handles cleared (NaN) numeric inputs safely in live form calculation", () => {
    const calc = calculateFromForm({
      ...values,
      advancePaidRupees: Number.NaN,
      particulars: [
        {
          ...values.particulars[0]!,
          amountRupees: Number.NaN,
          cgstPercent: Number.NaN,
          sgstPercent: Number.NaN,
          igstPercent: Number.NaN,
        },
      ],
    });
    expect(calc.grandTotal).toBe(0);
    expect(calc.balanceDue).toBe(0);
  });
});
