import { describe, expect, it } from "vitest";
import { derivePaymentStatus } from "@/services/invoice-lifecycle.service";

describe("payment status derivation", () => {
  it("maps paid amounts to UNPAID, PARTIAL and PAID", () => {
    expect(derivePaymentStatus(100000, 0)).toBe("UNPAID");
    expect(derivePaymentStatus(100000, 40000)).toBe("PARTIAL");
    expect(derivePaymentStatus(100000, 100000)).toBe("PAID");
    expect(derivePaymentStatus(100000, 120000)).toBe("PAID");
  });
});
