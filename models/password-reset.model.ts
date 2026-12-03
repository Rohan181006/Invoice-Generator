import { Schema, model, models, type Model, type Types } from "mongoose";

export interface IPasswordResetRequest {
  _id: Types.ObjectId;
  userId?: Types.ObjectId;
  email: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  consumedAt?: Date;
  createdAt: Date;
  ip: string;
}

const passwordResetRequestSchema = new Schema<IPasswordResetRequest>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: false,
      index: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    codeHash: { type: String, required: true },
    attempts: { type: Number, required: true, default: 0, min: 0 },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date },
    ip: { type: String, required: true, default: "unknown" },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

passwordResetRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
passwordResetRequestSchema.index({ email: 1, createdAt: -1 });
passwordResetRequestSchema.index({ userId: 1, consumedAt: 1 });

export const PasswordResetRequestModel =
  (models.PasswordResetRequest as Model<IPasswordResetRequest> | undefined) ??
  model<IPasswordResetRequest>("PasswordResetRequest", passwordResetRequestSchema);

export interface IPasswordResetToken {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt?: Date;
  createdAt: Date;
  ip: string;
}

const passwordResetTokenSchema = new Schema<IPasswordResetToken>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date },
    ip: { type: String, required: true, default: "unknown" },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PasswordResetTokenModel =
  (models.PasswordResetToken as Model<IPasswordResetToken> | undefined) ??
  model<IPasswordResetToken>("PasswordResetToken", passwordResetTokenSchema);
