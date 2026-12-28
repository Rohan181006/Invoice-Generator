import { Schema, model, models, type Model, type Types } from "mongoose";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";

export const INVOICE_PDF_STATES = ["PENDING", "UPLOADED", "FAILED", "DELETED"] as const;
export type InvoicePdfState = (typeof INVOICE_PDF_STATES)[number];

export interface IInvoicePdfFile {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  invoiceId: Types.ObjectId;
  versionKey: string;
  connectionId: Types.ObjectId;
  driveFileId: string;
  filename: string;
  state: InvoicePdfState;
  attemptCount: number;
  lastAttemptAt?: Date;
  nextAttemptAt?: Date;
  lockToken?: string;
  lockExpiresAt?: Date;
  lastError: string;
  uploadedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const invoicePdfFileSchema = new Schema<IInvoicePdfFile>(
  {
    invoiceId: { type: Schema.Types.ObjectId, ref: "Invoice", required: true },
    versionKey: { type: String, required: true, trim: true },
    connectionId: { type: Schema.Types.ObjectId, ref: "DriveConnection", required: true },
    driveFileId: { type: String, default: "", trim: true },
    filename: { type: String, required: true, trim: true },
    state: { type: String, enum: INVOICE_PDF_STATES, required: true, default: "PENDING" },
    attemptCount: { type: Number, required: true, min: 0, default: 0 },
    lastAttemptAt: { type: Date },
    nextAttemptAt: { type: Date },
    lockToken: { type: String, select: false },
    lockExpiresAt: { type: Date },
    lastError: { type: String, default: "" },
    uploadedAt: { type: Date },
  },
  { timestamps: true },
);

applyTenantPlugin(invoicePdfFileSchema);
invoicePdfFileSchema.index(
  { tenantId: 1, invoiceId: 1, versionKey: 1 },
  { unique: true },
);
invoicePdfFileSchema.index({ tenantId: 1, invoiceId: 1 });
invoicePdfFileSchema.index({ tenantId: 1, connectionId: 1, driveFileId: 1 });
invoicePdfFileSchema.index({ tenantId: 1, state: 1, nextAttemptAt: 1 });

const existingInvoicePdfFileModel = models.InvoicePdfFile as Model<IInvoicePdfFile> | undefined;
if (
  existingInvoicePdfFileModel &&
  !existingInvoicePdfFileModel.schema.path("versionKey")
) {
  delete models.InvoicePdfFile;
}

export const InvoicePdfFileModel =
  (models.InvoicePdfFile as Model<IInvoicePdfFile> | undefined) ??
  model<IInvoicePdfFile>("InvoicePdfFile", invoicePdfFileSchema);
