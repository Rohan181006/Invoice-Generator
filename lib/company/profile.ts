import { DEFAULT_ACCENT_COLOR } from "@/lib/company/accent";
import type { IBankAccount, ICompanyProfile } from "@/models/tenant.model";
import type { CompanyProfileValues } from "@/schemas/tenant";

type StoredBankAccount = Omit<IBankAccount, "_id"> & { _id?: unknown };

type StoredCompanyProfile = Omit<ICompanyProfile, "bankAccounts"> & {
  bankAccounts?: StoredBankAccount[];
};

export function toCompanyProfileValues(profile: StoredCompanyProfile): CompanyProfileValues {
  return {
    name: profile.name ?? "",
    address: {
      line1: profile.address?.line1 ?? "",
      line2: profile.address?.line2 ?? "",
      city: profile.address?.city ?? "",
      state: profile.address?.state ?? "",
      stateCode: profile.address?.stateCode ?? "",
      pincode: profile.address?.pincode ?? "",
    },
    email: profile.email ?? "",
    phone: profile.phone ?? "",
    logoFileId: profile.logoFileId ?? "",
    signatureFileId: profile.signatureFileId ?? "",
    accentColor: profile.accentColor ?? DEFAULT_ACCENT_COLOR,
    gstin: profile.gstin ?? "",
    pan: profile.pan ?? "",
    jurisdiction: profile.jurisdiction ?? "",
    highCourtCity: profile.highCourtCity ?? "",
    bankAccounts: (profile.bankAccounts ?? []).map((account) => ({
      accountNumber: account.accountNumber ?? "",
      bankName: account.bankName ?? "",
      branch: account.branch ?? "",
      ifsc: account.ifsc ?? "",
      isDefault: account.isDefault ?? false,
    })),
    invoicePrefix: profile.invoicePrefix ?? "INV",
    financialYearStartMonth: profile.financialYearStartMonth ?? 4,
    defaultTerms: profile.defaultTerms ?? "",
    defaultNotes: profile.defaultNotes ?? "",
  };
}
