import { describe, expect, it } from "vitest";
import {
  financialYearForDate,
  formatInvoiceNumber,
  incrementInvoiceNumber,
} from "@/services/invoice-number.service";

describe("invoice numbering", () => {
  it("uses April-to-March financial years by default", () => {
    expect(financialYearForDate(new Date("2026-04-01T00:00:00Z"), 4)).toBe("2026-27");
    expect(financialYearForDate(new Date("2026-03-31T00:00:00Z"), 4)).toBe("2025-26");
  });

  it("supports a calendar-year start month", () => {
    expect(financialYearForDate(new Date("2026-01-15T00:00:00Z"), 1)).toBe("2026-27");
  });

  it("zero-pads the counter and applies the configured prefix", () => {
    expect(formatInvoiceNumber("INV", "2026-27", 1)).toBe("INV/2026-27/0001");
    expect(formatInvoiceNumber("BILL", "2026-27", 12345)).toBe("BILL/2026-27/12345");
  });

  it("increments from the previous invoice number while preserving format", () => {
    expect(incrementInvoiceNumber("INV/2026-27/0001")).toBe("INV/2026-27/0002");
    expect(incrementInvoiceNumber("INV/2026-27/0009")).toBe("INV/2026-27/0010");
    expect(incrementInvoiceNumber("1061")).toBe("1062");
    expect(incrementInvoiceNumber("SR-9")).toBe("SR-10");
    expect(incrementInvoiceNumber("CUSTOM")).toBeNull();
  });
});
