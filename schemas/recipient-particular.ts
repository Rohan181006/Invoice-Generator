import { z } from "zod";
import { objectIdSchema, paiseSchema, rateBpsSchema } from "./common";

export const taxTypeSchema = z.enum(["NON_TAXABLE", "TAXABLE"]);

export const recipientParticularSchema = z.object({
  recipientId: objectIdSchema,
  description: z.string().trim().min(1).max(500),
  sacCode: z.string().trim().max(20).optional(),
  defaultTaxType: taxTypeSchema,
  defaultAmount: paiseSchema.nullable().optional(),
  defaultCgstRate: rateBpsSchema,
  defaultSgstRate: rateBpsSchema,
  defaultIgstRate: rateBpsSchema,
});

const percentSchema = z.number().min(0).max(100);

export const recipientParticularFormSchema = z.object({
  description: z.string().trim().min(1, "Description is required").max(500),
  sacCode: z.string().trim().max(20).optional(),
  defaultTaxType: taxTypeSchema,
  defaultAmountRupees: z
    .number()
    .min(0)
    .max(Number.MAX_SAFE_INTEGER / 100)
    .nullable()
    .optional(),
  defaultCgstPercent: percentSchema,
  defaultSgstPercent: percentSchema,
  defaultIgstPercent: percentSchema,
});

export type RecipientParticularInput = z.output<typeof recipientParticularSchema>;
export type TaxType = z.output<typeof taxTypeSchema>;
export type RecipientParticularFormValues = z.output<typeof recipientParticularFormSchema>;

export function toRecipientParticularInput(
  recipientId: string,
  values: RecipientParticularFormValues,
): RecipientParticularInput {
  return {
    recipientId,
    description: values.description,
    sacCode: values.sacCode ?? "",
    defaultTaxType: values.defaultTaxType,
    defaultAmount:
      values.defaultAmountRupees == null ? null : Math.round(values.defaultAmountRupees * 100),
    defaultCgstRate: Math.round(values.defaultCgstPercent * 100),
    defaultSgstRate: Math.round(values.defaultSgstPercent * 100),
    defaultIgstRate: Math.round(values.defaultIgstPercent * 100),
  };
}

export function toParticularFormValues(
  particular: Pick<
    RecipientParticularInput,
    | "description"
    | "sacCode"
    | "defaultTaxType"
    | "defaultAmount"
    | "defaultCgstRate"
    | "defaultSgstRate"
    | "defaultIgstRate"
  >,
): RecipientParticularFormValues {
  return {
    description: particular.description,
    sacCode: particular.sacCode ?? "",
    defaultTaxType: particular.defaultTaxType,
    defaultAmountRupees:
      particular.defaultAmount == null ? null : particular.defaultAmount / 100,
    defaultCgstPercent: particular.defaultCgstRate / 100,
    defaultSgstPercent: particular.defaultSgstRate / 100,
    defaultIgstPercent: particular.defaultIgstRate / 100,
  };
}
