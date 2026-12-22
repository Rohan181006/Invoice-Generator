import type { CalculationLine } from "@/lib/gst/calculate";
import type { InvoiceFormValues } from "@/schemas/invoice";

/**
 * Canonical ₹9,948 reference invoice specified in Section 1 of the QA spec:
 * - Taxable: ₹100 + ₹2,000 + ₹500 + ₹1,000 = ₹3,600 (360,000 paise) @ 9% CGST + 9% SGST
 * - Non-taxable: ₹3,500 + ₹2,200 = ₹5,700 (570,000 paise)
 * - CGST ₹324 + SGST ₹324 = ₹648 (64,800 paise)
 * - Grand total ₹9,948 (994,800 paise), Advance ₹0, Balance ₹9,948
 */
export const REFERENCE_CALC_LINES: CalculationLine[] = [
  { nonTaxableAmount: 0, taxableAmount: 10000, cgstRate: 900, sgstRate: 900, igstRate: 1800 },
  { nonTaxableAmount: 0, taxableAmount: 200000, cgstRate: 900, sgstRate: 900, igstRate: 1800 },
  { nonTaxableAmount: 0, taxableAmount: 50000, cgstRate: 900, sgstRate: 900, igstRate: 1800 },
  { nonTaxableAmount: 0, taxableAmount: 100000, cgstRate: 900, sgstRate: 900, igstRate: 1800 },
  { nonTaxableAmount: 350000, taxableAmount: 0, cgstRate: 0, sgstRate: 0, igstRate: 0 },
  { nonTaxableAmount: 220000, taxableAmount: 0, cgstRate: 0, sgstRate: 0, igstRate: 0 },
];

export const REFERENCE_EXPECTED = {
  totalTaxable: 360000,
  totalNonTaxable: 570000,
  totalCGST: 32400,
  totalSGST: 32400,
  totalIGST: 0,
  grandTotal: 994800,
  advancePaid: 0,
  balanceDue: 994800,
  amountInWords: "Rupees Nine Thousand Nine Hundred Forty Eight Only",
} as const;

export const VALID_COMPANY_FIXTURE = {
  name: "SR International",
  address: {
    line1: "501, A-Block, Srija Homes",
    line2: "Satyadev Enclave",
    city: "Hyderabad",
    state: "Telangana",
    stateCode: "36",
    pincode: "500079",
  },
  email: "billing@srinternational.in",
  phone: "9876543210",
  logoFileId: "",
  signatureFileId: "",
  accentColor: "#1D4ED8",
  gstin: "36AAPFU0939F1ZV",
  pan: "AAPFU0939F",
  jurisdiction: "Hyderabad",
  highCourtCity: "Hyderabad",
  bankAccounts: [
    {
      accountNumber: "123456789012",
      bankName: "State Bank of India",
      branch: "Madhapur",
      ifsc: "SBIN0001234",
      isDefault: true,
    },
  ],
  invoicePrefix: "INV",
  financialYearStartMonth: 4,
  defaultTerms: "Payment due within 15 days.",
  defaultNotes: "",
};

export const VALID_RECIPIENT_FIXTURE = {
  name: "Premier Energies Global Pvt Ltd",
  address: {
    line1: "Plot 12, Industrial Estate",
    line2: "Gachibowli",
    city: "Hyderabad",
    state: "Telangana",
    stateCode: "36",
    pincode: "500032",
  },
  gstin: "36AALCP9141K1ZW",
  email: "accounts@premier.example.in",
  phone: "9848012345",
};

export function buildReferenceInvoiceForm(
  recipientId: string,
  overrides: Partial<InvoiceFormValues> = {},
): InvoiceFormValues {
  return {
    recipientId,
    invoiceDate: "2026-11-29",
    placeOfSupplyStateCode: "36",
    gstType: "INTRA_STATE",
    gstTypeOverridden: false,
    shipper: "PT Double Fish Energy",
    issuerBillNumber: "BILL-101",
    recipientName: VALID_RECIPIENT_FIXTURE.name,
    recipientGstin: VALID_RECIPIENT_FIXTURE.gstin,
    shipmentRows: [
      {
        beSbNo: "5279533",
        beSbDate: "2026-11-24",
        description: "AL Frame",
        dutyRupees: 9591,
        assessableValueRupees: 19573,
        packages: 1,
        weight: 84,
        hawbNo: "",
        hawbDate: "",
        mawbNo: "61858660862",
        mawbDate: "2026-11-24",
      },
    ],
    particulars: [
      { description: "Documentation Charges", sacCode: "996713", taxType: "TAXABLE", amountRupees: 100, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
      { description: "Service Charges", sacCode: "996713", taxType: "TAXABLE", amountRupees: 2000, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
      { description: "Handling Charges", sacCode: "996719", taxType: "TAXABLE", amountRupees: 500, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
      { description: "Clearance Charges", sacCode: "996719", taxType: "TAXABLE", amountRupees: 1000, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
      { description: "Transportation Charges", sacCode: "996791", taxType: "NON_TAXABLE", amountRupees: 3500, cgstPercent: 0, sgstPercent: 0, igstPercent: 0 },
      { description: "Customs Receipted Fee", sacCode: "996713", taxType: "NON_TAXABLE", amountRupees: 2200, cgstPercent: 0, sgstPercent: 0, igstPercent: 0 },
    ],
    advancePaidRupees: 0,
    signatureEnabled: true,
    terms: "Payment due within 15 days.",
    notes: "",
    ...overrides,
  };
}
