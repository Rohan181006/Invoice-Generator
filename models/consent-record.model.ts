import { Schema, model, models, type Model, type Types } from "mongoose";

export const CONSENT_DOCUMENTS = ["terms", "privacy", "dpa"] as const;
export type ConsentDocumentType = (typeof CONSENT_DOCUMENTS)[number];

export const CONSENT_METHODS = ["checkbox", "google", "onboarding", "modal"] as const;
export type ConsentMethod = (typeof CONSENT_METHODS)[number];

export interface IConsentRecord {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tenantId?: Types.ObjectId;
  document: ConsentDocumentType;
  version: string;
  acceptedAt: Date;
  ip: string;
  userAgent: string;
  method: ConsentMethod;
  signerName?: string;
}

const consentRecordSchema = new Schema<IConsentRecord>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: "Tenant",
      required: false,
      index: true,
    },
    document: {
      type: String,
      enum: CONSENT_DOCUMENTS,
      required: true,
    },
    version: {
      type: String,
      required: true,
      trim: true,
    },
    acceptedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    ip: {
      type: String,
      required: true,
      default: "unknown",
    },
    userAgent: {
      type: String,
      default: "",
    },
    method: {
      type: String,
      enum: CONSENT_METHODS,
      required: true,
    },
    signerName: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true },
);

consentRecordSchema.index({ userId: 1, document: 1, version: 1 });
consentRecordSchema.index({ tenantId: 1, document: 1, version: 1 });
consentRecordSchema.index({ acceptedAt: -1 });

export const ConsentRecordModel =
  (models.ConsentRecord as Model<IConsentRecord> | undefined) ??
  model<IConsentRecord>("ConsentRecord", consentRecordSchema);
