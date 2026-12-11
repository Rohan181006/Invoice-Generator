import { Schema, model, models, type Model, type Types } from "mongoose";

export const PRIVACY_JOB_TYPES = [
  "export_user",
  "export_tenant",
  "delete_user",
  "delete_tenant",
] as const;
export type PrivacyJobType = (typeof PRIVACY_JOB_TYPES)[number];

export const PRIVACY_JOB_STATUSES = [
  "PENDING",
  "PROCESSING",
  "COMPLETED",
  "CANCELLED",
  "FAILED",
] as const;
export type PrivacyJobStatus = (typeof PRIVACY_JOB_STATUSES)[number];

export interface IPrivacyJob {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tenantId?: Types.ObjectId;
  type: PrivacyJobType;
  status: PrivacyJobStatus;
  fileId?: string;
  filename?: string;
  expiresAt?: Date;
  scheduledFor?: Date;
  deletionTarget?: string;
  claimId?: string;
  leaseUntil?: Date;
  completedAt?: Date;
  requestedByIp: string;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const privacyJobSchema = new Schema<IPrivacyJob>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: false, index: true },
    type: { type: String, enum: PRIVACY_JOB_TYPES, required: true },
    status: { type: String, enum: PRIVACY_JOB_STATUSES, required: true, default: "PENDING" },
    fileId: { type: String, default: "" },
    filename: { type: String, default: "" },
    expiresAt: { type: Date },
    scheduledFor: { type: Date },
    deletionTarget: { type: String },
    claimId: { type: String },
    leaseUntil: { type: Date },
    completedAt: { type: Date },
    requestedByIp: { type: String, default: "unknown" },
    errorMessage: { type: String, default: "" },
  },
  { timestamps: true },
);

privacyJobSchema.index({ userId: 1, createdAt: -1 });
privacyJobSchema.index({ tenantId: 1, createdAt: -1 });
privacyJobSchema.index({ status: 1, scheduledFor: 1 });
privacyJobSchema.index({ status: 1, leaseUntil: 1 });
privacyJobSchema.index({ deletionTarget: 1 }, { unique: true, sparse: true });
privacyJobSchema.index({ expiresAt: 1 });

export const PrivacyJobModel =
  (models.PrivacyJob as Model<IPrivacyJob> | undefined) ??
  model<IPrivacyJob>("PrivacyJob", privacyJobSchema);
