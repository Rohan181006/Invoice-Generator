import { Schema, model, models, type Model, type Types } from "mongoose";
import { PAYMENT_MODES, type PaymentMode } from "./invoice.model";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";

export interface IPaymentReceipt {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  recipientId: Types.ObjectId;
  amountReceived: number;
  unallocatedCredit: number;
  paidAt: Date;
  mode: PaymentMode;
  reference: string;
  note: string;
  requestId: string;
  requestFingerprint: string;
  selectedInvoiceIds: Types.ObjectId[];
  recordedBy: Types.ObjectId;
  source: "APP" | "MIGRATION";
  createdAt: Date;
  updatedAt: Date;
}

const paymentReceiptSchema = new Schema<IPaymentReceipt>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: "Recipient", required: true },
    amountReceived: { type: Number, required: true, min: 1 },
    unallocatedCredit: { type: Number, required: true, min: 0, default: 0 },
    paidAt: { type: Date, required: true },
    mode: { type: String, enum: PAYMENT_MODES, required: true },
    reference: { type: String, default: "", trim: true },
    note: { type: String, default: "", trim: true },
    requestId: { type: String, required: true, trim: true },
    requestFingerprint: { type: String, required: true },
    selectedInvoiceIds: { type: [Schema.Types.ObjectId], default: [] },
    recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    source: { type: String, enum: ["APP", "MIGRATION"], required: true, default: "APP" },
  },
  { timestamps: true },
);

applyTenantPlugin(paymentReceiptSchema);
paymentReceiptSchema.index({ tenantId: 1, requestId: 1 }, { unique: true });
paymentReceiptSchema.index({ tenantId: 1, recipientId: 1, paidAt: -1 });

export const PaymentReceiptModel =
  (models.PaymentReceipt as Model<IPaymentReceipt> | undefined) ??
  model<IPaymentReceipt>("PaymentReceipt", paymentReceiptSchema);
