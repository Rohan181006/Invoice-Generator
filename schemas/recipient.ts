import { z } from "zod";
import { addressSchema, optionalGstinSchema } from "./common";

export const recipientSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    shortForm: z.string().trim().max(50).optional(),
    address: addressSchema,
    gstin: optionalGstinSchema.optional(),
    email: z.union([z.email(), z.literal("")]).optional(),
    phone: z.string().trim().max(20).optional(),
  })
  .refine(
    ({ gstin, address }) => !gstin || gstin.slice(0, 2) === address.stateCode,
    { message: "GSTIN first two digits must match the recipient state code", path: ["gstin"] },
  );

export type RecipientInput = z.output<typeof recipientSchema>;
