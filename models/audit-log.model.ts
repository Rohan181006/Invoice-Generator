import { Schema, model, models, type Model, type Types } from "mongoose";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";

export interface IAuditLog {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  action: string;
  entity: string;
  entityId: string;
  timestamp: Date;
  metadata: Record<string, unknown>;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true, trim: true },
    entity: { type: String, required: true, trim: true },
    entityId: { type: String, required: true, trim: true },
    timestamp: { type: Date, required: true, default: () => new Date() },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

applyTenantPlugin(auditLogSchema);
auditLogSchema.index({ tenantId: 1, timestamp: -1 });
auditLogSchema.index({ tenantId: 1, entity: 1, entityId: 1 });

export const AuditLogModel =
  (models.AuditLog as Model<IAuditLog> | undefined) ?? model<IAuditLog>("AuditLog", auditLogSchema);
