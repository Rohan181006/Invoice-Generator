import { Schema, model, models, type Model, type Types } from "mongoose";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";

export interface IPaymentAllocation {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  recipientId: Types.ObjectId;
  receiptId?: Types.ObjectId;
  creditApplicationId?: Types.ObjectId;
  invoiceId: Types.ObjectId;
  amount: number;
  balanceAfter: number;
  sourcePaymentId?: Types.ObjectId;
  createdAt: Date;
}

const paymentAllocationSchema = new Schema<IPaymentAllocation>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: "Recipient", required: true },
    receiptId: { type: Schema.Types.ObjectId, ref: "PaymentReceipt" },
    creditApplicationId: { type: Schema.Types.ObjectId, ref: "PaymentCreditApplication" },
    invoiceId: { type: Schema.Types.ObjectId, ref: "Invoice", required: true },
    amount: { type: Number, required: true, min: 1 },
    balanceAfter: { type: Number, required: true, min: 0 },
    sourcePaymentId: { type: Schema.Types.ObjectId },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

applyTenantPlugin(paymentAllocationSchema);
paymentAllocationSchema.index(
  { tenantId: 1, receiptId: 1, invoiceId: 1 },
  { unique: true, partialFilterExpression: { receiptId: { $type: "objectId" } } },
);
paymentAllocationSchema.index(
  { tenantId: 1, creditApplicationId: 1, invoiceId: 1 },
  { unique: true, partialFilterExpression: { creditApplicationId: { $type: "objectId" } } },
);
paymentAllocationSchema.index(
  { tenantId: 1, sourcePaymentId: 1 },
  { unique: true, partialFilterExpression: { sourcePaymentId: { $type: "objectId" } } },
);
paymentAllocationSchema.index({ tenantId: 1, invoiceId: 1, createdAt: -1 });

export const PaymentAllocationModel =
  (models.PaymentAllocation as Model<IPaymentAllocation> | undefined) ??
  model<IPaymentAllocation>("PaymentAllocation", paymentAllocationSchema);
