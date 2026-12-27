import { z } from "zod";
import { PAYMENT_MODES } from "./payment";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Enter a valid ID");
const requestId = z.string().trim().min(16).max(64).regex(/^[\w-]+$/);

const selectedInvoiceIds = z
  .array(objectId)
  .min(1, "Select at least one invoice")
  .max(100, "Select no more than 100 invoices")
  .refine((ids) => new Set(ids).size === ids.length, "Each invoice can be selected only once");

export const batchPaymentSchema = z.object({
  recipientId: objectId,
  invoiceIds: selectedInvoiceIds,
  amountReceivedRupees: z
    .number()
    .positive("Amount must be greater than zero")
    .max(Number.MAX_SAFE_INTEGER / 100)
    .refine((amount) => Math.round(amount * 100) / 100 === amount, "Use at most two decimal places"),
  paidAt: z.union([z.string().min(1), z.date()]).pipe(z.coerce.date()),
  mode: z.enum(PAYMENT_MODES),
  reference: z.string().trim().max(100).optional(),
  note: z.string().trim().max(500).optional(),
  requestId,
});

export const applyCreditSchema = z.object({
  recipientId: objectId,
  invoiceIds: selectedInvoiceIds,
  requestId,
});

export type BatchPaymentRequest = z.output<typeof batchPaymentSchema>;
export type ApplyCreditRequest = z.output<typeof applyCreditSchema>;
