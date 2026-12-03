import { Schema, model, models, type Model, type Types } from "mongoose";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";

export type TaxType = "NON_TAXABLE" | "TAXABLE";

export interface IRecipientParticular {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  recipientId: Types.ObjectId;
  description: string;
  sacCode: string;
  defaultTaxType: TaxType;
  defaultAmount: number | null;
  defaultCgstRate: number;
  defaultSgstRate: number;
  defaultIgstRate: number;
  usageCount: number;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const recipientParticularSchema = new Schema<IRecipientParticular>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: "Recipient", required: true },
    description: { type: String, required: true, trim: true },
    sacCode: { type: String, default: "", trim: true },
    defaultTaxType: {
      type: String,
      enum: ["NON_TAXABLE", "TAXABLE"],
      required: true,
      default: "TAXABLE",
    },
    defaultAmount: { type: Number, default: null, min: 0 },
    defaultCgstRate: { type: Number, default: 900, min: 0, max: 10000 },
    defaultSgstRate: { type: Number, default: 900, min: 0, max: 10000 },
    defaultIgstRate: { type: Number, default: 1800, min: 0, max: 10000 },
    usageCount: { type: Number, default: 0, min: 0 },
    lastUsedAt: { type: Date },
  },
  { timestamps: true },
);

applyTenantPlugin(recipientParticularSchema);
recipientParticularSchema.index({ tenantId: 1, recipientId: 1, description: 1 });
recipientParticularSchema.index({ tenantId: 1, recipientId: 1, usageCount: -1 });
recipientParticularSchema.index({ tenantId: 1, recipientId: 1, lastUsedAt: -1 });

export const RecipientParticularModel =
  (models.RecipientParticular as Model<IRecipientParticular> | undefined) ??
  model<IRecipientParticular>("RecipientParticular", recipientParticularSchema);
