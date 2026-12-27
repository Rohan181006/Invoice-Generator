import { Schema, model, models, type Model, type Types } from "mongoose";

export interface IDriveOAuthState {
  _id: Types.ObjectId;
  stateHash: string;
  codeVerifier: string;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  returnTo: "onboarding" | "settings";
  expiresAt: Date;
  consumedAt?: Date;
  createdAt: Date;
}

const driveOAuthStateSchema = new Schema<IDriveOAuthState>(
  {
    stateHash: { type: String, required: true, unique: true, index: true },
    codeVerifier: { type: String, required: true, select: false },
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    returnTo: { type: String, enum: ["onboarding", "settings"], required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
    consumedAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

driveOAuthStateSchema.index({ tenantId: 1, userId: 1, createdAt: -1 });

export const DriveOAuthStateModel =
  (models.DriveOAuthState as Model<IDriveOAuthState> | undefined) ??
  model<IDriveOAuthState>("DriveOAuthState", driveOAuthStateSchema);
