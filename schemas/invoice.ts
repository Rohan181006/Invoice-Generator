import { z } from "zod";
import {
  objectIdSchema,
  optionalGstinSchema,
  stateCodeSchema,
} from "./common";
import { taxTypeSchema } from "./recipient-particular";

const percentSchema = z.number().min(0).max(100);
const maxRupees = Number.MAX_SAFE_INTEGER / 100;
const optionalDateSchema = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"), z.literal("")])
  .optional();

export const invoiceParticularFormSchema = z.object({
  key: z.string().optional(),
  libraryId: objectIdSchema.optional(),
  description: z.string().trim().min(1, "Description is required").max(500),
  sacCode: z.string().trim().max(20).optional(),
  taxType: taxTypeSchema,
  amountRupees: z.number().min(0).max(maxRupees),
  cgstPercent: percentSchema,
  sgstPercent: percentSchema,
  igstPercent: percentSchema,
});

export const shipmentRowFormSchema = z.object({
  key: z.string().optional(),
  beSbNo: z.string().trim().max(50).optional(),
  beSbDate: optionalDateSchema,
  description: z.string().trim().max(500).optional(),
  dutyRupees: z.number().min(0).max(maxRupees),
  assessableValueRupees: z.number().min(0).max(maxRupees),
  packages: z.number().int().min(0).max(1000000),
  weight: z.number().min(0).max(1000000),
  hawbNo: z.string().trim().max(50).optional(),
  hawbDate: optionalDateSchema,
  mawbNo: z.string().trim().max(50).optional(),
  mawbDate: optionalDateSchema,
});

export const invoiceFormSchema = z.object({
  recipientId: objectIdSchema,
  invoiceNumber: z.string().trim().max(50).optional(),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  placeOfSupplyStateCode: stateCodeSchema,
  gstType: z.enum(["INTRA_STATE", "INTER_STATE"]),
  gstTypeOverridden: z.boolean(),
  shipper: z.string().trim().max(200).optional(),
  issuerBillNumber: z.string().trim().max(50).optional(),
  recipientName: z.string().trim().min(1).max(200),
  recipientGstin: optionalGstinSchema,
  shipmentRows: z.array(shipmentRowFormSchema).max(100),
  particulars: z.array(invoiceParticularFormSchema).min(1).max(100),
  advancePaidRupees: z.number().min(0).max(maxRupees),
  signatureEnabled: z.boolean(),
  terms: z.string().max(2000).optional(),
  notes: z.string().max(2000).optional(),
});

export type InvoiceFormValues = z.output<typeof invoiceFormSchema>;
export type InvoiceParticularFormValue = z.output<typeof invoiceParticularFormSchema>;
export type ShipmentRowFormValue = z.output<typeof shipmentRowFormSchema>;
