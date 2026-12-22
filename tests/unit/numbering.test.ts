import { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";

type StoredNumberDoc = {
  tenantId: Types.ObjectId;
  invoiceNumber?: string;
  isDeleted: boolean;
  createdAt: Date;
};

const memInvoices: StoredNumberDoc[] = [];

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: vi.fn().mockResolvedValue(undefined),
}));

const memCounters = new Map<string, number>();

vi.mock("@/models/counter.model", () => ({
  CounterModel: {
    findOne: (filter: Record<string, unknown>) => ({
      select: () => ({
        lean: async () => {
          const key = `${String(filter.tenantId)}:${String(filter.financialYear)}`;
          const sequence = memCounters.get(key);
          return sequence !== undefined ? { sequence } : null;
        },
      }),
    }),
    findOneAndUpdate: (
      filter: Record<string, unknown>,
      update: { $inc?: { sequence?: number }; $setOnInsert?: { sequence?: number } },
    ) => ({
      lean: async () => {
        const key = `${String(filter.tenantId)}:${String(filter.financialYear)}`;
        let seq = memCounters.get(key);
        if (seq === undefined) {
          seq = update.$setOnInsert?.sequence ?? 0;
        }
        if (update.$inc?.sequence) {
          seq += update.$inc.sequence;
        }
        memCounters.set(key, seq);
        return { sequence: seq };
      },
    }),
  },
}));

vi.mock("@/models/tenant.model", () => ({
  TenantModel: {
    findById: () => ({
      select: () => ({
        lean: async () => null,
      }),
    }),
  },
}));

vi.mock("@/models/invoice.model", () => ({
  InvoiceModel: {
    find: (filter: Record<string, unknown>) => {
      const regexSpec = filter.invoiceNumber as { $regex?: RegExp } | undefined;
      const matching = memInvoices
        .filter(
          (doc) =>
            String(doc.tenantId) === String(filter.tenantId) &&
            doc.isDeleted === Boolean(filter.isDeleted) &&
            typeof doc.invoiceNumber === "string" &&
            (!regexSpec?.$regex || regexSpec.$regex.test(doc.invoiceNumber)),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return {
        select: () => ({
          lean: async () => matching,
        }),
      };
    },
    exists: async (filter: Record<string, unknown>) =>
      memInvoices.some(
        (doc) =>
          String(doc.tenantId) === String(filter.tenantId) &&
          doc.invoiceNumber === filter.invoiceNumber &&
          doc.isDeleted === Boolean(filter.isDeleted),
      ),
  },
}));

import {
  financialYearForDate,
  formatInvoiceNumber,
  incrementInvoiceNumber,
  nextInvoiceNumber,
} from "@/services/invoice-number.service";

afterEach(() => {
  vi.useRealTimers();
  memInvoices.length = 0;
  memCounters.clear();
});

describe("Invoice numbering & financial year rollover", () => {
  it("formats INV/2026-27/0001 and increments preserving prefix and padding", () => {
    expect(formatInvoiceNumber("INV", "2026-27", 1)).toBe("INV/2026-27/0001");
    expect(incrementInvoiceNumber("INV/2026-27/0009")).toBe("INV/2026-27/0010");
    expect(incrementInvoiceNumber("BILL-0099")).toBe("BILL-0100");
  });

  it("rolls over Indian financial year strictly on April 1 (frozen clock)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-31T23:59:59.000Z"));
    expect(financialYearForDate(new Date(), 4)).toBe("2025-26");

    vi.setSystemTime(new Date("2026-04-01T00:00:00.000Z"));
    expect(financialYearForDate(new Date(), 4)).toBe("2026-27");
  });

  it("isolates invoice sequences per tenant and restarts on April 1 rollover", async () => {
    const tenantA = new Types.ObjectId();
    const tenantB = new Types.ObjectId();

    memInvoices.push({
      tenantId: tenantA,
      invoiceNumber: "INV/2025-26/0014",
      isDeleted: false,
      createdAt: new Date("2026-03-30T10:00:00Z"),
    });

    const nextAOnApr1 = await nextInvoiceNumber(
      { tenantId: tenantA.toString(), userId: new Types.ObjectId().toString(), role: "OWNER" },
      new Date("2026-04-01T00:00:00Z"),
      { prefix: "INV", financialYearStartMonth: 4 },
    );
    // On April 1 rollover, new FY 2026-27 should start at 0001 rather than continuing 2025-26 sequence
    expect(nextAOnApr1.financialYear).toBe("2026-27");
    expect(nextAOnApr1.invoiceNumber).toBe("INV/2026-27/0001");

    const firstB = await nextInvoiceNumber(
      { tenantId: tenantB.toString(), userId: new Types.ObjectId().toString(), role: "OWNER" },
      new Date("2026-04-01T00:00:00Z"),
      { prefix: "INV", financialYearStartMonth: 4 },
    );
    expect(firstB.invoiceNumber).toBe("INV/2026-27/0001");
  });
});
