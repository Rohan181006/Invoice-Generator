import { z } from "zod";
import { rateBpsSchema } from "./common";

export const workspaceParticularSchema = z.object({
  description: z.string().trim().min(1, "Description is required").max(500),
  sacCode: z.string().trim().max(20).optional(),
  defaultTaxType: z.enum(["NON_TAXABLE", "TAXABLE"]),
  defaultCgstRate: rateBpsSchema,
  defaultSgstRate: rateBpsSchema,
  defaultIgstRate: rateBpsSchema,
});

const percentSchema = z.number().min(0).max(100);

export const workspaceParticularFormSchema = z.object({
  description: z.string().trim().min(1, "Description is required").max(500),
  sacCode: z.string().trim().max(20).optional(),
  defaultTaxType: z.enum(["NON_TAXABLE", "TAXABLE"]),
  defaultCgstPercent: percentSchema,
  defaultSgstPercent: percentSchema,
  defaultIgstPercent: percentSchema,
});

export type WorkspaceParticularInput = z.output<typeof workspaceParticularSchema>;
export type WorkspaceParticularFormValues = z.output<typeof workspaceParticularFormSchema>;

export function toWorkspaceParticularInput(
  values: WorkspaceParticularFormValues,
): WorkspaceParticularInput {
  return {
    description: values.description,
    sacCode: values.sacCode ?? "",
    defaultTaxType: values.defaultTaxType,
    defaultCgstRate: Math.round(values.defaultCgstPercent * 100),
    defaultSgstRate: Math.round(values.defaultSgstPercent * 100),
    defaultIgstRate: Math.round(values.defaultIgstPercent * 100),
  };
}

export function toWorkspaceParticularFormValues(
  particular: Pick<
    WorkspaceParticularInput,
    | "description"
    | "sacCode"
    | "defaultTaxType"
    | "defaultCgstRate"
    | "defaultSgstRate"
    | "defaultIgstRate"
  >,
): WorkspaceParticularFormValues {
  return {
    description: particular.description,
    sacCode: particular.sacCode ?? "",
    defaultTaxType: particular.defaultTaxType,
    defaultCgstPercent: particular.defaultCgstRate / 100,
    defaultSgstPercent: particular.defaultSgstRate / 100,
    defaultIgstPercent: particular.defaultIgstRate / 100,
  };
}
