import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { buildParticularFilter } from "@/services/recipient-particular.service";
import { buildRecipientFilter } from "@/services/recipient.service";
import {
  toParticularFormValues,
  toRecipientParticularInput,
} from "@/schemas/recipient-particular";
import { recipientSchema } from "@/schemas/recipient";
import type { TenantContext } from "@/lib/tenancy/types";

const ctx: TenantContext = {
  tenantId: new Types.ObjectId().toHexString(),
  userId: new Types.ObjectId().toHexString(),
  role: "OWNER",
};
const recipientId = new Types.ObjectId().toHexString();

describe("recipient isolation filters", () => {
  it("scopes saved particulars by both tenant and recipient", () => {
    const filter = buildParticularFilter(ctx, recipientId, {
      tenantId: new Types.ObjectId().toHexString(),
      recipientId: new Types.ObjectId().toHexString(),
    });
    expect(String(filter.tenantId)).toBe(ctx.tenantId);
    expect(String(filter.recipientId)).toBe(recipientId);
  });

  it("scopes recipient searches by tenant", () => {
    const filter = buildRecipientFilter(ctx, "Acme");
    expect(String(filter.tenantId)).toBe(ctx.tenantId);
    expect(filter.$or).toBeDefined();
  });
});

describe("saved particular value conversion", () => {
  it("converts rupee and percent inputs to paise and basis points", () => {
    const input = toRecipientParticularInput(recipientId, {
      description: "Freight",
      sacCode: "996512",
      defaultTaxType: "TAXABLE",
      defaultAmountRupees: 1250.75,
      defaultCgstPercent: 9,
      defaultSgstPercent: 9,
      defaultIgstPercent: 18,
    });
    expect(input.defaultAmount).toBe(125075);
    expect(input.defaultCgstRate).toBe(900);
    expect(input.defaultIgstRate).toBe(1800);
  });

  it("round-trips stored values back into form values", () => {
    const values = toParticularFormValues({
      description: "Freight",
      sacCode: "",
      defaultTaxType: "NON_TAXABLE",
      defaultAmount: 100000,
      defaultCgstRate: 900,
      defaultSgstRate: 900,
      defaultIgstRate: 1800,
    });
    expect(values.defaultAmountRupees).toBe(1000);
    expect(values.defaultCgstPercent).toBe(9);
  });
});

describe("recipient validation", () => {
  it("rejects a GSTIN whose state code differs from the address", () => {
    const result = recipientSchema.safeParse({
      name: "Acme",
      address: {
        line1: "1, Road",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "27AAPFU0939F1ZV",
      email: "",
      phone: "",
    });
    expect(result.success).toBe(false);
  });
});
