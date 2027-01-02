import { z } from "zod";
import {
  objectIdSchema,
  optionalGstinSchema,
  stateCodeSchema,
} from "./common";
import { taxTypeSchema } from "./recipient-particular";

const percentSchema = z.number().min(0).max(100);
const maxRupees = Number.MAX_SAFE_INTEGER / 100;
export const invoiceDateSchema = z.iso.date();
const optionalDateSchema = z
  .union([invoiceDateSchema, z.literal("")])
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
  dutyRupees: z.number().min(0).max(maxRupees).nullable().refine(
    (value): boolean => value !== null, "Enter duty, including 0 if no duty applies",
  ),
  assessableValueRupees: z.number().min(0).max(maxRupees).nullable(),
  packages: z.number().int().min(0).max(1000000).nullable(),
  weight: z.number().min(0).max(1000000).nullable(),
  hawbNo: z.string().trim().max(50).optional(),
  hawbDate: optionalDateSchema,
  mawbNo: z.string().trim().max(50).optional(),
  mawbDate: optionalDateSchema,
});

export const invoiceFormSchema = z.object({
  recipientId: objectIdSchema,
  invoiceNumber: z.string().trim().max(50).optional(),
  invoiceDate: invoiceDateSchema,
  placeOfSupplyStateCode: stateCodeSchema,
  gstType: z.enum(["INTRA_STATE", "INTER_STATE"]),
  gstTypeOverridden: z.boolean(),
  shipper: z.string().trim().max(200).optional(),
  issuerBillNumber: z.string().trim().max(50).optional(),
  recipientName: z.string().trim().min(1).max(200),
  recipientGstin: optionalGstinSchema,
  recipientAddressOverride: z.string().trim().max(500).optional(),
  shipmentRows: z.array(shipmentRowFormSchema).max(100),
  particulars: z.array(invoiceParticularFormSchema).min(1).max(100),
  advancePaidRupees: z.number().min(0).max(maxRupees),
  signatureEnabled: z.boolean(),
  terms: z.string().max(2000).optional(),
  notes: z.string().max(2000).optional(),
});

const invoiceRevisionSchema = z.number().int().nonnegative().optional();

export const invoiceDraftUpdateSchema = invoiceFormSchema.extend({ revision: invoiceRevisionSchema });

export const invoiceFinalizationSchema = z.object({
  revision: invoiceRevisionSchema,
  reviewKey: z.string().regex(/^[a-f\d]{64}$/).optional(),
});

export type InvoiceFormValues = z.output<typeof invoiceFormSchema>;
export type InvoiceParticularFormValue = z.output<typeof invoiceParticularFormSchema>;
export type ShipmentRowFormValue = z.output<typeof shipmentRowFormSchema>;
