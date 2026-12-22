import ExcelJS from "exceljs";
import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import {
  buildMonthlyTaxBillReport,
  buildTaxBillExcelBuffer,
  computeGmrWarehouseChargesPaise,
  formatNumberAndDate,
} from "@/services/tax-bill.service";

describe("monthly tax bill and excel export", () => {
  it("formats BE/SB and Invoice numbers with DD.MM.YYYY dates", () => {
    expect(formatNumberAndDate("4600993", "2017-12-29")).toBe("4600993/29.12.2017");
    expect(formatNumberAndDate("1061", new Date("2018-01-01T00:00:00.000Z"))).toBe(
      "1061/01.01.2018",
    );
    expect(formatNumberAndDate("", "")).toBe("");
  });

  it("computes GMR Warehouse Charges as 18% of Menziz Charges with SAC 996713", () => {
    expect(
      computeGmrWarehouseChargesPaise([
        { description: "Menziz Charges", sacCode: "996713", nonTaxableAmount: 117500, taxableAmount: 0 },
        { description: "Clearance Charges", sacCode: "996713", nonTaxableAmount: 0, taxableAmount: 50000 },
        { description: "Menziz Charges", sacCode: "996712", nonTaxableAmount: 100000, taxableAmount: 0 },
      ]),
    ).toBe(21150);

    expect(
      computeGmrWarehouseChargesPaise([
        { description: "Warehouse Handling", sacCode: "996713", nonTaxableAmount: 0, taxableAmount: 100000 },
      ]),
    ).toBeNull();
  });

  it("reports stored CGST, SGST and IGST alongside warehouse charges and recipient shortforms", async () => {
    const recPremierId = new Types.ObjectId();
    const recOnyxId = new Types.ObjectId();

    const report = buildMonthlyTaxBillReport({
      companyName: "SR Int",
      month: 11,
      year: 2026,
      recipientShortForms: new Map([[recPremierId.toString(), "PREMIER"]]),
      recipientShortFormsByName: new Map([["onyx industries", "ONYX"]]),
      invoices: [
        {
          _id: new Types.ObjectId(),
          recipientId: recPremierId,
          invoiceNumber: "SR/2026-27/0001",
          invoiceDate: new Date("2026-11-15T00:00:00.000Z"),
          recipientName: "Premier Exports International Pvt Ltd",
          particulars: [
            {
              description: "Terminal Menziz Charges",
              sacCode: "996713",
              nonTaxableAmount: 117500,
              taxableAmount: 0,
            },
            {
              description: "Clearance Charges",
              sacCode: "996713",
              nonTaxableAmount: 0,
              taxableAmount: 300000,
            },
          ],
          shipmentRows: [
            {
              _id: new Types.ObjectId(),
              beSbNo: "5279533",
              beSbDate: "2026-11-14",
              description: "AL Frame",
              duty: 0,
              assessableValue: 0,
              packages: 1,
              weight: 84,
              hawbNo: "",
              hawbDate: "",
              mawbNo: "",
              mawbDate: "",
            },
          ],
          totals: {
            totalNonTaxable: 117500,
            totalTaxable: 300000,
            totalCGST: 7500,
            totalSGST: 7500,
            totalIGST: 0,
            grandTotal: 471500,
            advancePaid: 0,
            balanceDue: 471500,
            amountInWords: "",
          },
        },
        {
          _id: new Types.ObjectId(),
          recipientId: recOnyxId,
          invoiceNumber: "SR/2026-27/0002",
          invoiceDate: new Date("2026-11-20T00:00:00.000Z"),
          recipientName: "Onyx",
          particulars: [],
          shipmentRows: [],
          totals: {
            totalNonTaxable: 0,
            totalTaxable: 2623100,
            totalCGST: 0,
            totalSGST: 0,
            totalIGST: 64800,
            grandTotal: 2687900,
            advancePaid: 0,
            balanceDue: 2623100,
            amountInWords: "",
          },
        },
      ],
    });

    expect(report.companyName).toBe("SR Int");
    expect(report.heading).toBe("Particulars of November 2026");
    expect(report.rows).toHaveLength(2);
    expect(report.rows[0]).toMatchObject({
      serialNo: 1,
      beSbNoAndDate: "5279533/14.11.2026",
      taxableAmountRupees: 3000,
      cgstRupees: 75,
      sgstRupees: 75,
      igstRupees: 0,
      invoiceNoAndDate: "SR/2026-27/0001/15.11.2026",
      gmrWarehouseChargesRupees: 211.5,
      recipientName: "PREMIER",
    });
    expect(report.rows[1]).toMatchObject({
      serialNo: 2,
      taxableAmountRupees: 26231,
      cgstRupees: 0,
      sgstRupees: 0,
      igstRupees: 648,
      gmrWarehouseChargesRupees: null,
      recipientName: "Onyx",
    });

    expect(report.totals.gmrWarehouseChargesRupees).toBe(211.5);

    const bytes = await buildTaxBillExcelBuffer(report);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes) as never);
    const sheet = workbook.getWorksheet("Tax Bill");
    expect(sheet).toBeDefined();
    expect(sheet?.getCell("A1").value).toBe("SR Int");
    expect(sheet?.getCell("A2").value).toBe("Particulars of November 2026");
    expect(sheet?.getRow(3).values).toEqual([
      undefined,
      "S. No.",
      "BE/SB No & Date",
      "Taxable Amount",
      "CGST",
      "SGST",
      "IGST",
      "Invoice No & Date",
      "GMR Warehouse Charges",
      "Recipient Name",
    ]);
    expect(sheet?.getRow(4).getCell(8).value).toBe(211.5);
    expect(sheet?.getRow(4).getCell(9).value).toBe("PREMIER");
    expect(sheet?.getRow(5).getCell(6).value).toBe(648);
    expect(sheet?.getRow(5).getCell(8).value).toBeNull();
    expect(sheet?.getRow(5).getCell(9).value).toBe("Onyx");
  });
});
