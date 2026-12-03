import { describe, expect, it } from "vitest";
import { emailSchema, strongPasswordSchema } from "@/schemas/auth";
import { gstIdentitySchema, gstinSchema, ifscSchema, panSchema } from "@/schemas/common";
import { recipientSchema } from "@/schemas/recipient";
import { companyProfileSchema } from "@/schemas/tenant";
import { VALID_COMPANY_FIXTURE, VALID_RECIPIENT_FIXTURE } from "../fixtures/invoice-fixtures";

describe("Zod validation rules", () => {
  it("validates GSTIN format and normalizes lowercase", () => {
    expect(gstinSchema.parse("36aapfu0939f1zv")).toBe("36AAPFU0939F1ZV");
    expect(gstinSchema.safeParse("36AAPFU0939F1Z").success).toBe(false);
    expect(gstinSchema.safeParse("XXAAPFU0939F1ZV").success).toBe(false);
    expect(gstinSchema.safeParse("36123450939F1ZV").success).toBe(false);
  });

  it("validates PAN and IFSC formats", () => {
    expect(panSchema.parse("aapfu0939f")).toBe("AAPFU0939F");
    expect(panSchema.safeParse("AAPFU0939").success).toBe(false);
    expect(panSchema.safeParse("12PFU0939F").success).toBe(false);

    expect(ifscSchema.parse("sbin0001234")).toBe("SBIN0001234");
    expect(ifscSchema.safeParse("SBIN1001234").success).toBe(false);
    expect(ifscSchema.safeParse("SBIN00123").success).toBe(false);
  });

  it("requires GSTIN first two digits to match state code", () => {
    expect(gstIdentitySchema.safeParse({ stateCode: "36", gstin: "36AAPFU0939F1ZV" }).success).toBe(
      true,
    );
    expect(gstIdentitySchema.safeParse({ stateCode: "27", gstin: "36AAPFU0939F1ZV" }).success).toBe(
      false,
    );
    expect(
      recipientSchema.safeParse({
        ...VALID_RECIPIENT_FIXTURE,
        gstin: "27AALCP9141K1ZW",
      }).success,
    ).toBe(false);
  });

  it("requires PAN to match characters 3 to 12 of GSTIN on company profile", () => {
    expect(companyProfileSchema.safeParse(VALID_COMPANY_FIXTURE).success).toBe(true);

    // Spec rule: PAN must match GSTIN chars 3..12 when both are provided.
    const mismatchedPan = companyProfileSchema.safeParse({
      ...VALID_COMPANY_FIXTURE,
      gstin: "36AAPFU0939F1ZV",
      pan: "BBBFU0939F",
    });
    expect(mismatchedPan.success).toBe(false);
  });

  it("validates email normalization and strong password rules", () => {
    expect(emailSchema.parse("  QA.User@Example.COM ")).toBe("qa.user@example.com");
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);

    expect(strongPasswordSchema.safeParse("ValidPass1!").success).toBe(true);
    expect(strongPasswordSchema.safeParse("Val1!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("validpass1!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("VALIDPASS1!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("ValidPass!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("ValidPass1").success).toBe(false);
  });
});
