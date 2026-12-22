import { Schema, model, models, type Model, type Types } from "mongoose";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";
import type { TaxType } from "@/models/recipient-particular.model";

export interface IWorkspaceParticular {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  description: string;
  sacCode: string;
  defaultTaxType: TaxType;
  defaultCgstRate: number;
  defaultSgstRate: number;
  defaultIgstRate: number;
  usageCount: number;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const workspaceParticularSchema = new Schema<IWorkspaceParticular>(
  {
    description: { type: String, required: true, trim: true },
    sacCode: { type: String, default: "", trim: true },
    defaultTaxType: {
      type: String,
      enum: ["NON_TAXABLE", "TAXABLE"],
      required: true,
      default: "TAXABLE",
    },
    defaultCgstRate: { type: Number, default: 900, min: 0, max: 10000 },
    defaultSgstRate: { type: Number, default: 900, min: 0, max: 10000 },
    defaultIgstRate: { type: Number, default: 1800, min: 0, max: 10000 },
    usageCount: { type: Number, default: 0, min: 0 },
    lastUsedAt: { type: Date },
  },
  { timestamps: true },
);

applyTenantPlugin(workspaceParticularSchema);
workspaceParticularSchema.index({ tenantId: 1, description: 1 });
workspaceParticularSchema.index({ tenantId: 1, usageCount: -1 });
workspaceParticularSchema.index({ tenantId: 1, lastUsedAt: -1 });

export const WorkspaceParticularModel =
  (models.WorkspaceParticular as Model<IWorkspaceParticular> | undefined) ??
  model<IWorkspaceParticular>("WorkspaceParticular", workspaceParticularSchema);
