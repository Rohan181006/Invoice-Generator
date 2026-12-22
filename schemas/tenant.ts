import { z } from "zod";
import {
  accentColorSchema,
  addressSchema,
  bankAccountSchema,
  objectIdSchema,
  optionalGstinSchema,
  panSchema,
} from "./common";

const optionalFileId = z.union([objectIdSchema, z.literal("")]);

export const companyProfileBaseSchema = z.object({
  name: z.string().trim().min(1, "Company name is required").max(200),
  address: addressSchema,
  email: z.union([z.email(), z.literal("")]).optional(),
  phone: z.string().trim().max(20).optional(),
  logoFileId: optionalFileId.optional(),
  signatureFileId: optionalFileId.optional(),
  accentColor: accentColorSchema,
  gstin: optionalGstinSchema.optional(),
  pan: z.union([panSchema, z.literal("")]).optional(),
  jurisdiction: z.string().trim().max(120).optional(),
  highCourtCity: z.string().trim().max(120).optional(),
  bankAccounts: z.array(bankAccountSchema).max(10),
  invoicePrefix: z.string().trim().min(1).max(20),
  financialYearStartMonth: z.number().int().min(1).max(12),
  defaultTerms: z.string().max(4000).optional(),
  defaultNotes: z.string().max(4000).optional(),
});

export const companyProfileSchema = companyProfileBaseSchema
  .refine(
    ({ gstin, address }) => !gstin || gstin.slice(0, 2) === address.stateCode,
    { message: "GSTIN first two digits must match the company state code", path: ["gstin"] },
  )
  .refine(
    ({ gstin, pan }) => !gstin || !pan || pan === gstin.slice(2, 12),
    { message: "PAN must match characters 3 to 12 of GSTIN", path: ["pan"] },
  );

export const companyIdentityStepSchema = companyProfileBaseSchema.pick({
  name: true,
  email: true,
  phone: true,
});

export const companyAddressStepSchema = companyProfileBaseSchema.pick({ address: true });

export const companyTaxStepSchema = companyProfileBaseSchema.pick({
  gstin: true,
});

export const companyBrandingStepSchema = companyProfileBaseSchema.pick({
  logoFileId: true,
  signatureFileId: true,
});

export const companyBankStepSchema = companyProfileBaseSchema.pick({ bankAccounts: true });

export const companyPreferencesStepSchema = companyProfileBaseSchema.pick({
  invoicePrefix: true,
  financialYearStartMonth: true,
  defaultTerms: true,
});

export const onboardingProfileSchema = companyProfileSchema.refine(
  ({ highCourtCity }) => Boolean(highCourtCity?.trim()),
  { message: "High Court city is required", path: ["highCourtCity"] },
);

export const invoiceNumberSetupSchema = z.object({
  lastInvoiceNumber: z
    .number()
    .int("Last invoice number must be a whole number")
    .min(0, "Last invoice number cannot be negative")
    .max(999999, "Last invoice number is too large"),
});

export type InvoiceNumberSetupInput = z.output<typeof invoiceNumberSetupSchema>;
export type CompanyProfileInput = z.output<typeof companyProfileSchema>;
export type CompanyProfileValues = z.output<typeof companyProfileBaseSchema>;
export type OnboardingProfileValues = z.output<typeof onboardingProfileSchema>;
