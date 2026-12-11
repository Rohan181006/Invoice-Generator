import { z } from "zod";

export const PAYMENT_MODES = ["CASH", "UPI", "NEFT", "RTGS", "CHEQUE", "OTHER"] as const;

export const paymentInputSchema = z.object({
  requestId: z.string().min(16).max(64).regex(/^[\w-]+$/).optional(),
  amountRupees: z
    .number()
    .positive("Amount must be greater than zero")
    .max(Number.MAX_SAFE_INTEGER / 100)
    .refine((amount) => Math.round(amount * 100) / 100 === amount, "Use at most two decimal places"),
  paidAt: z.union([z.string().min(1), z.date()]).pipe(z.coerce.date()),
  mode: z.enum(PAYMENT_MODES),
  reference: z.string().trim().max(100).optional(),
  note: z.string().trim().max(500).optional(),
});

export type PaymentInput = z.output<typeof paymentInputSchema>;
