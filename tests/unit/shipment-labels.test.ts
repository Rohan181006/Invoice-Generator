import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { SHIPMENT_FIELD_LABELS } from "@/lib/invoices/shipment-labels";
import type { InvoicePrintModel } from "@/services/invoice-print.service";

describe("shipment field labels", () => {
  const labels = [
    "BE Number",
    "BE Date",
    "Shipment Description",
    "Duty",
    "Assessable Value",
    "Packages",
    "Weight",
    "HAWB No.",
    "HAWB Date",
    "MAWB No.",
    "MAWB Date",
  ];

  it("defines exact display labels without changing stored shipment field names", () => {
    expect(Object.values(SHIPMENT_FIELD_LABELS)).toEqual(labels);
    expect(Object.keys(SHIPMENT_FIELD_LABELS)).toEqual([
      "beSbNo",
      "beSbDate",
      "description",
      "dutyRupees",
      "assessableValueRupees",
      "packages",
      "weight",
      "hawbNo",
      "hawbDate",
      "mawbNo",
      "mawbDate",
    ]);
  });

  it("renders exact shipment labels and preserves each shipment value in the invoice PDF document", () => {
    const model = {
      id: "shipment-label-test",
      invoiceNumber: "INV/2026-27/0142",
      status: "FINALIZED",
      paymentStatus: "UNPAID",
      payments: [],
      invoiceDate: "2026-12-23",
      gstType: "INTRA_STATE",
      placeOfSupplyStateCode: "27",
      shipper: "Invoice Studio",
      issuerBillNumber: "",
      issuer: {
        name: "Invoice Studio",
        address: {
          line1: "1 Trade Avenue",
          line2: "",
          city: "Mumbai",
          state: "Maharashtra",
          stateCode: "27",
          pincode: "400001",
        },
        email: "",
        phone: "",
        gstin: "27AAPFU0939F1ZV",
        pan: "",
        jurisdiction: "",
        highCourtCity: "",
        logoFileId: "",
        signatureFileId: "",
      },
      recipient: {
        name: "Global Importers",
        address: {
          line1: "2 Port Road",
          line2: "",
          city: "Mumbai",
          state: "Maharashtra",
          stateCode: "27",
          pincode: "400002",
        },
        addressText: "",
        gstin: "27AABCU9603R1ZM",
      },
      shipmentRows: [
        {
          _id: { toString: () => "shipment-1" },
          beSbNo: "BE-2026-0142",
          beSbDate: "2026-12-23",
          description: "Industrial machinery parts",
          duty: 240000,
          assessableValue: 4800000,
          packages: 12,
          weight: 840,
          hawbNo: "HWAB-90814",
          hawbDate: "2026-12-22",
          mawbNo: "MWAB-23104",
          mawbDate: "2026-12-23",
        },
      ],
      particulars: [],
      totals: {
        totalTaxable: 0,
        totalNonTaxable: 0,
        totalCGST: 0,
        totalSGST: 0,
        totalIGST: 0,
        grandTotal: 0,
        advancePaid: 0,
        balanceDue: 0,
        amountInWords: "Zero Only",
      },
      terms: "",
      signatureEnabled: false,
      accentColor: "#8E0D3C",
    } as unknown as InvoicePrintModel;

    const markup = renderToStaticMarkup(createElement(InvoiceDocument, { model }));
    const shipmentTable = markup.match(
      /<table class="doc-table doc-shipment">([\s\S]*?)<\/table>/,
    )?.[1];

    expect(shipmentTable).toBeDefined();
    expect(shipmentTable?.match(/<th(?:\s|>)/g)).toHaveLength(8);
    expect(markup).not.toContain("doc-monogram");
    expect(shipmentTable).toContain(">PKGS</th>");
    for (const label of labels.filter((label) => label !== "Packages")) {
      expect(markup).toContain(label);
    }
    for (const value of [
      "BE-2026-0142",
      "23 Dec 2026",
      "Industrial machinery parts",
      "₹2,400.00",
      "₹48,000.00",
      "12",
      "840",
      "HWAB-90814",
      "22 Dec 2026",
      "MWAB-23104",
    ]) {
      expect(markup).toContain(value);
    }
    expect(markup.match(/23 Dec 2026/g)).toHaveLength(3);
  });
});
