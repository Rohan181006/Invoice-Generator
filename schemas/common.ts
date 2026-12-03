import { z } from "zod";

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
export const STATE_CODE_REGEX = /^[0-9]{2}$/;
export const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
export const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export const objectIdSchema = z.string().trim().regex(OBJECT_ID_REGEX, "Invalid id");

export const accentColorSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(HEX_COLOR_REGEX, "Use a 6-digit hex color, e.g. #1D4ED8");

export const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(GSTIN_REGEX, "Invalid GSTIN");

export const optionalGstinSchema = z.union([z.literal(""), gstinSchema]);

export const panSchema = z.string().trim().toUpperCase().regex(PAN_REGEX, "Invalid PAN");

export const ifscSchema = z.string().trim().toUpperCase().regex(IFSC_REGEX, "Invalid IFSC");

export const stateCodeSchema = z
  .string()
  .trim()
  .regex(STATE_CODE_REGEX, "State code must be 2 digits");

export const pincodeSchema = z.string().trim().regex(PINCODE_REGEX, "Invalid pincode");

export const paiseSchema = z
  .number()
  .int("Money must be an integer number of paise")
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);

export const signedPaiseSchema = z
  .number()
  .int("Money must be an integer number of paise")
  .max(Number.MAX_SAFE_INTEGER)
  .min(-Number.MAX_SAFE_INTEGER);

export const rateBpsSchema = z
  .number()
  .int("Rates are stored as integer basis points")
  .min(0)
  .max(10000);

export const addressSchema = z.object({
  line1: z.string().trim().min(1).max(160),
  line2: z.string().trim().max(160).optional(),
  city: z.string().trim().min(1).max(80),
  state: z.string().trim().min(1).max(80),
  stateCode: stateCodeSchema,
  pincode: pincodeSchema,
});

export const bankAccountSchema = z.object({
  accountNumber: z.string().trim().min(4).max(34),
  bankName: z.string().trim().min(1).max(120),
  branch: z.string().trim().min(1).max(120),
  ifsc: ifscSchema,
  isDefault: z.boolean().optional(),
});

export const gstIdentitySchema = z
  .object({
    stateCode: stateCodeSchema,
    gstin: optionalGstinSchema.optional(),
  })
  .refine(
    ({ gstin, stateCode }) => !gstin || gstin.slice(0, 2) === stateCode,
    { message: "GSTIN first two digits must match the state code", path: ["gstin"] },
  );

export type AddressInput = z.input<typeof addressSchema>;
export type Address = z.output<typeof addressSchema>;
export type BankAccount = z.output<typeof bankAccountSchema>;
