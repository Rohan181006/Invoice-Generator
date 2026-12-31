import { Schema, model, models, type Model, type Types } from "mongoose";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";

export interface IPaymentCreditApplication {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  recipientId: Types.ObjectId;
  requestId: string;
  requestFingerprint: string;
  invoiceIds: Types.ObjectId[];
  amountApplied: number;
  remainingCreditAfter: number;
  recordedBy: Types.ObjectId;
  auditPending: boolean;
  createdAt: Date;
}

const paymentCreditApplicationSchema = new Schema<IPaymentCreditApplication>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: "Recipient", required: true },
    requestId: { type: String, required: true, trim: true },
    requestFingerprint: { type: String, required: true },
    invoiceIds: { type: [Schema.Types.ObjectId], default: [] },
    amountApplied: { type: Number, required: true, min: 1 },
    remainingCreditAfter: { type: Number, required: true, min: 0 },
    recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    auditPending: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

applyTenantPlugin(paymentCreditApplicationSchema);
paymentCreditApplicationSchema.index({ tenantId: 1, requestId: 1 }, { unique: true });
paymentCreditApplicationSchema.index({ tenantId: 1, recipientId: 1, createdAt: -1 });

export const PaymentCreditApplicationModel =
  (models.PaymentCreditApplication as Model<IPaymentCreditApplication> | undefined) ??
  model<IPaymentCreditApplication>("PaymentCreditApplication", paymentCreditApplicationSchema);
