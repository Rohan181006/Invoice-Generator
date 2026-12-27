import { Schema, model, models, type Model, type Types } from "mongoose";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";
import { addressSchema, type IAddress } from "./tenant.model";

export interface IRecipient {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  shortForm: string;
  address: IAddress;
  gstin: string;
  email: string;
  phone: string;
  archivedAt?: Date;
  paymentCreditRevision: number;
  createdAt: Date;
  updatedAt: Date;
}

const recipientSchema = new Schema<IRecipient>(
  {
    name: { type: String, required: true, trim: true },
    shortForm: { type: String, default: "", trim: true },
    address: { type: addressSchema, required: true },
    gstin: { type: String, default: "", trim: true, uppercase: true },
    email: { type: String, default: "", trim: true, lowercase: true },
    phone: { type: String, default: "", trim: true },
    archivedAt: { type: Date },
    paymentCreditRevision: { type: Number, default: 0, select: false },
  },
  { timestamps: true },
);

applyTenantPlugin(recipientSchema);
recipientSchema.index({ tenantId: 1, name: 1 });
recipientSchema.index({ tenantId: 1, createdAt: -1 });

const existingRecipientModel = models.Recipient as Model<IRecipient> | undefined;
if (
  existingRecipientModel &&
  (!existingRecipientModel.schema.path("archivedAt") ||
    !existingRecipientModel.schema.path("paymentCreditRevision"))
) {
  delete models.Recipient;
}

export const RecipientModel =
  (models.Recipient as Model<IRecipient> | undefined) ??
  model<IRecipient>("Recipient", recipientSchema);
