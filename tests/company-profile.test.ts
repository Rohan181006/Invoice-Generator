import { describe, expect, it } from "vitest";
import { DEFAULT_ACCENT_COLOR } from "@/lib/company/accent";
import { toCompanyProfileValues } from "@/lib/company/profile";
import { companyProfileSchema, onboardingProfileSchema } from "@/schemas/tenant";

const baseProfile = {
  name: "Demo Traders",
  address: {
    line1: "12, MG Road",
    line2: "",
    city: "Mumbai",
    state: "Maharashtra",
    stateCode: "27",
    pincode: "400001",
  },
  email: "billing@demo.in",
  phone: "9876543210",
  logoFileId: "",
  signatureFileId: "",
  accentColor: DEFAULT_ACCENT_COLOR,
  gstin: "27AAPFU0939F1ZV",
  pan: "AAPFU0939F",
  jurisdiction: "Mumbai",
  bankAccounts: [
    {
      accountNumber: "12345678901",
      bankName: "HDFC Bank",
      branch: "Fort",
      ifsc: "HDFC0001234",
      isDefault: true,
    },
  ],
  invoicePrefix: "INV",
  financialYearStartMonth: 4,
  defaultTerms: "Payment due in 15 days",
  defaultNotes: "",
};

describe("company profile validation", () => {
  it("accepts a profile whose GSTIN matches its state code", () => {
    expect(companyProfileSchema.safeParse(baseProfile).success).toBe(true);
  });

  it("rejects a GSTIN from a different state", () => {
    const result = companyProfileSchema.safeParse({
      ...baseProfile,
      gstin: "09AAPFU0939F1Z9",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid bank IFSC", () => {
    const result = companyProfileSchema.safeParse({
      ...baseProfile,
      bankAccounts: [{ ...baseProfile.bankAccounts[0], ifsc: "INVALID" }],
    });
    expect(result.success).toBe(false);
  });

  it("accepts legacy profiles without a High Court city but requires it during onboarding", () => {
    expect(companyProfileSchema.safeParse(baseProfile).success).toBe(true);
    expect(onboardingProfileSchema.safeParse(baseProfile).success).toBe(false);
    expect(
      onboardingProfileSchema.safeParse({ ...baseProfile, highCourtCity: "Mumbai" }).success,
    ).toBe(true);
  });

  it("accepts a hex accent color and rejects invalid values", () => {
    expect(companyProfileSchema.parse(baseProfile).accentColor).toBe(DEFAULT_ACCENT_COLOR);
    expect(companyProfileSchema.safeParse({ ...baseProfile, accentColor: "blue" }).success).toBe(
      false,
    );
  });
});

describe("company profile serialization", () => {
  it("drops stored bank account ids before sending values to a form", () => {
    const values = toCompanyProfileValues({
      ...baseProfile,
      accentColor: undefined,
      bankAccounts: baseProfile.bankAccounts.map((account) => ({ ...account, _id: "stored-id" })),
    });

    expect(values.bankAccounts).toHaveLength(1);
    expect(values.bankAccounts[0]).not.toHaveProperty("_id");
    expect(values.bankAccounts[0]?.ifsc).toBe("HDFC0001234");
    expect(values.invoicePrefix).toBe("INV");
    expect(values.accentColor).toBe(DEFAULT_ACCENT_COLOR);
  });

  it("maps the optional High Court city for legacy and current profiles", () => {
    expect(toCompanyProfileValues(baseProfile).highCourtCity).toBe("");
    expect(
      toCompanyProfileValues({ ...baseProfile, highCourtCity: "Mumbai" }).highCourtCity,
    ).toBe("Mumbai");
  });
});
