import ExcelJS from "exceljs";
import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import {
  jurisdictionSentence,
  isDraftMissingHighCourtCity,
  termsWithoutJurisdiction,
} from "@/lib/company/jurisdiction";
import { workspaceParticularSchema, toWorkspaceParticularInput } from "@/schemas/particular";
import {
  buildRecipientStatisticsExcelBuffer,
  summarizeRecipientInvoices,
} from "@/services/recipient-statistics.service";
import { buildInvoiceNumberSetupState } from "@/services/company.service";

describe("fixed High Court jurisdiction sentence", () => {
  it("renders the exact required sentence", () => {
    expect(jurisdictionSentence("Mumbai")).toBe(
      "Any Disputes are subjected for Mumbai jurisdiction",
    );
    expect(jurisdictionSentence("  ")).toBe("");
  });

  it("removes legacy jurisdiction text from additional terms without touching other terms", () => {
    const terms =
      "Any Disputes are subjected for Mumbai jurisdiction\nPayment due within 15 days.";
    expect(termsWithoutJurisdiction(terms, "Mumbai")).toBe("Payment due within 15 days.");
    expect(termsWithoutJurisdiction("Payment due within 15 days.", "Mumbai")).toBe(
      "Payment due within 15 days.",
    );
    expect(termsWithoutJurisdiction("Payment due within 15 days.", "")).toBe(
      "Payment due within 15 days.",
    );
  });

  it("blocks only drafts that are missing the High Court city", () => {
    const base = {
      status: "DRAFT" as const,
      issuer: { highCourtCity: "" },
    };
    expect(isDraftMissingHighCourtCity(base as never)).toBe(true);
    expect(
      isDraftMissingHighCourtCity({
        status: "DRAFT",
        issuer: { highCourtCity: "Delhi" },
      } as never),
    ).toBe(false);
    expect(
      isDraftMissingHighCourtCity({ status: "FINAL", issuer: { highCourtCity: "" } } as never),
    ).toBe(false);
  });
});

describe("invoice numbering first-run setup", () => {
  it("previews the next number like 143 | 2026-27 and accepts zero", () => {
    const setup = buildInvoiceNumberSetupState(
      { invoicePrefix: "INV", financialYearStartMonth: 4 },
      { completed: false, lastInvoiceNumber: 142, financialYear: "2026-27" },
    );
    expect(setup.previewLabel).toBe("143 | 2026-27");
    expect(setup.nextSequence).toBe(143);
    expect(setup.previewNumber).toBe("INV/2026-27/0143");

    const first = buildInvoiceNumberSetupState(
      { invoicePrefix: "INV", financialYearStartMonth: 4 },
      { completed: false, lastInvoiceNumber: 0, financialYear: "2026-27" },
    );
    expect(first.previewLabel).toBe("1 | 2026-27");
  });
});

describe("workspace shared particulars validation", () => {
  it("stores description, SAC and default tax metadata without an amount", () => {
    const parsed = workspaceParticularSchema.parse({
      description: "Clearance Charges",
      sacCode: "996713",
      defaultTaxType: "TAXABLE",
      defaultCgstRate: 900,
      defaultSgstRate: 900,
      defaultIgstRate: 1800,
    });
    expect(parsed.description).toBe("Clearance Charges");
    expect(parsed.sacCode).toBe("996713");
    expect(parsed).not.toHaveProperty("defaultAmount");
    expect(
      toWorkspaceParticularInput({
        description: "Clearance Charges",
        sacCode: "996713",
        defaultTaxType: "TAXABLE",
        defaultCgstPercent: 9,
        defaultSgstPercent: 9,
        defaultIgstPercent: 18,
      }),
    ).toMatchObject({ defaultCgstRate: 900, defaultIgstRate: 1800 });
  });

  it("rejects empty descriptions", () => {
    expect(
      workspaceParticularSchema.safeParse({
        description: "  ",
        defaultTaxType: "TAXABLE",
        defaultCgstRate: 900,
        defaultSgstRate: 900,
        defaultIgstRate: 1800,
      }).success,
    ).toBe(false);
  });
});

describe("recipient statistics and Excel export", () => {
  const recipientId = new Types.ObjectId().toString();
  const draftId = new Types.ObjectId();
  const finalId = new Types.ObjectId();
  const cancelledId = new Types.ObjectId();

  const invoices = [
    {
      _id: draftId,
      invoiceNumber: undefined,
      status: "DRAFT",
      paymentStatus: "UNPAID",
      invoiceDate: new Date("2026-12-10T00:00:00.000Z"),
      totals: { grandTotal: 500000, balanceDue: 500000 },
    },
    {
      _id: finalId,
      invoiceNumber: "INV/2026-27/0014",
      status: "FINAL",
      paymentStatus: "PARTIAL",
      invoiceDate: new Date("2026-12-01T00:00:00.000Z"),
      totals: { grandTotal: 1250000, balanceDue: 750000 },
    },
    {
      _id: cancelledId,
      invoiceNumber: "INV/2026-27/0012",
      status: "CANCELLED",
      paymentStatus: "UNPAID",
      invoiceDate: new Date("2026-11-20T00:00:00.000Z"),
      totals: { grandTotal: 999900, balanceDue: 999900 },
    },
  ];

  it("includes active drafts and finalized invoices, excludes cancelled", () => {
    const stats = summarizeRecipientInvoices(recipientId, "Alpha Freight", invoices as never);
    expect(stats.invoiceCount).toBe(2);
    expect(stats.draftCount).toBe(1);
    expect(stats.finalizedCount).toBe(1);
    expect(stats.grandTotal).toBe(1750000);
    expect(stats.amountPaid).toBe(500000);
    expect(stats.amountDue).toBe(1250000);
    expect(stats.rows.map((row) => row.invoiceId)).toEqual([
      draftId.toString(),
      finalId.toString(),
    ]);
  });

  it("writes invoice dates, amount due and totals into the Excel export", async () => {
    const stats = summarizeRecipientInvoices(recipientId, "Alpha Freight", invoices as never);
    const bytes = await buildRecipientStatisticsExcelBuffer(stats);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes) as never);
    const sheet = workbook.getWorksheet("Recipient Invoices");
    expect(sheet).toBeDefined();
    expect(sheet?.getCell("A1").value).toBe("Alpha Freight - Invoice statement");
    expect(sheet?.getRow(4).values).toEqual([
      undefined,
      1,
      "Draft",
      "Draft",
      "UNPAID",
      "10.12.2026",
      5000,
      0,
      5000,
    ]);
    expect(sheet?.getRow(5).values).toEqual([
      undefined,
      2,
      "INV/2026-27/0014",
      "Finalized",
      "PARTIAL",
      "01.12.2026",
      12500,
      5000,
      7500,
    ]);
    expect(sheet?.getRow(6).values).toEqual([
      undefined,
      "",
      "Totals",
      "",
      "",
      "",
      17500,
      5000,
      12500,
    ]);
  });
});
