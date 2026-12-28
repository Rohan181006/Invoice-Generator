import { Schema, model, models, type Model, type Types } from "mongoose";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";
import type { EncryptedDriveRefreshToken } from "@/lib/drive/crypto";

export interface IDriveConnection {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  accountEmail: string;
  folderId: string;
  encryptedRefreshToken: EncryptedDriveRefreshToken;
  connectedBy: Types.ObjectId;
  isActive: boolean;
  authStatus?: "CONNECTED" | "REAUTH_REQUIRED";
  connectedAt: Date;
  disconnectedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const encryptedRefreshTokenSchema = new Schema<EncryptedDriveRefreshToken>(
  {
    ciphertext: { type: String, required: true, select: false },
    iv: { type: String, required: true, select: false },
    authTag: { type: String, required: true, select: false },
  },
  { _id: false },
);

const driveConnectionSchema = new Schema<IDriveConnection>(
  {
    accountEmail: { type: String, required: true, trim: true, lowercase: true },
    folderId: { type: String, required: true, trim: true },
    encryptedRefreshToken: { type: encryptedRefreshTokenSchema, required: true, select: false },
    connectedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    isActive: { type: Boolean, required: true, default: true },
    authStatus: {
      type: String,
      enum: ["CONNECTED", "REAUTH_REQUIRED"],
      default: "CONNECTED",
    },
    connectedAt: { type: Date, required: true, default: () => new Date() },
    disconnectedAt: { type: Date },
  },
  { timestamps: true },
);

applyTenantPlugin(driveConnectionSchema);
driveConnectionSchema.index({ tenantId:  1, isActive: 1 });
driveConnectionSchema.index({ tenantId: 1, accountEmail: 1 });

const existingDriveConnectionModel = models.DriveConnection as Model<IDriveConnection> | undefined;
if (existingDriveConnectionModel && !existingDriveConnectionModel.schema.path("encryptedRefreshToken")) {
  delete models.DriveConnection;
}

export const DriveConnectionModel =
  (models.DriveConnection as Model<IDriveConnection> | undefined) ??
  model<IDriveConnection>("DriveConnection", driveConnectionSchema);
