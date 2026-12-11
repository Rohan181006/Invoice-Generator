import { Schema, model, models, type Model, type Types } from "mongoose";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";

export interface ICounter {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  financialYear: string;
  sequence: number;
  seeded?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const counterSchema = new Schema<ICounter>(
  {
    financialYear: { type: String, required: true, trim: true },
    sequence: { type: Number, required: true, default: 0, min: 0 },
    seeded: { type: Boolean },
  },
  { timestamps: true },
);

applyTenantPlugin(counterSchema);
counterSchema.index({ tenantId: 1, financialYear: 1 }, { unique: true });

export const CounterModel =
  (models.Counter as Model<ICounter> | undefined) ?? model<ICounter>("Counter", counterSchema);
