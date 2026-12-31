import { describe, expect, it } from "vitest";
import { allocateOldestFirst } from "@/lib/payments/allocation";

const invoice = (
  id: string,
  invoiceNumber: string,
  invoiceDate: string,
  grandTotalRupees: number,
  amountPaidRupees = 0,
) => ({
  id,
  invoiceNumber,
  invoiceDate: new Date(`${invoiceDate}T00:00:00.000Z`),
  grandTotalRupees,
  amountPaidRupees,
});

describe("allocateOldestFirst", () => {
  it("allocates partial and exact payments oldest first", () => {
    expect(
      allocateOldestFirst(
        [
          invoice("new", "INV-002", "2026-02-01", 20),
          invoice("old", "INV-001", "2026-01-01", 10),
        ],
        15,
      ),
    ).toEqual({
      allocations: [
        { invoiceId: "old", amountRupees: 10, balanceAfterRupees: 0 },
        { invoiceId: "new", amountRupees: 5, balanceAfterRupees: 15 },
      ],
      unallocatedCreditRupees: 0,
    });
  });

  it("breaks same-date ties by invoice number and ID", () => {
    expect(
      allocateOldestFirst(
        [
          invoice("b", "INV-002", "2026-01-01", 1),
          invoice("z", "INV-001", "2026-01-01", 1),
          invoice("a", "INV-001", "2026-01-01", 1),
        ],
        3,
      ).allocations.map((allocation) => allocation.invoiceId),
    ).toEqual(["a", "z", "b"]);
  });

  it("returns excess as credit and handles an exact total", () => {
    expect(allocateOldestFirst([invoice("one", "INV-1", "2026-01-01", 10)], 15)).toEqual({
      allocations: [{ invoiceId: "one", amountRupees: 10, balanceAfterRupees: 0 }],
      unallocatedCreditRupees: 5,
    });
    expect(allocateOldestFirst([invoice("one", "INV-1", "2026-01-01", 10)], 10)).toEqual({
      allocations: [{ invoiceId: "one", amountRupees: 10, balanceAfterRupees: 0 }],
      unallocatedCreditRupees: 0,
    });
  });

  it("rejects zero payment", () => {
    expect(() => allocateOldestFirst([invoice("one", "INV-1", "2026-01-01", 10)], 0)).toThrow(
      "Payment amount must be greater than zero",
    );
  });

  it("keeps paise precision for decimal rupee inputs", () => {
    expect(
      allocateOldestFirst(
        [
          invoice("one", "INV-1", "2026-01-01", 0.3),
          invoice("two", "INV-2", "2026-01-02", 0.1),
        ],
        0.1 + 0.2,
      ),
    ).toEqual({
      allocations: [{ invoiceId: "one", amountRupees: 0.3, balanceAfterRupees: 0 }],
      unallocatedCreditRupees: 0,
    });
  });
});
