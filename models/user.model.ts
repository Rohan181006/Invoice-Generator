import { Schema, model, models, type Model, type Types } from "mongoose";
import { ROLES, type Role } from "@/lib/tenancy/types";

export const AUTH_PROVIDERS = ["credentials", "google"] as const;
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

export interface IUser {
  _id: Types.ObjectId;
  tenantId?: Types.ObjectId;
  name: string;
  email: string;
  passwordHash?: string;
  authProviders: AuthProvider[];
  googleId?: string;
  avatarUrl?: string;
  emailVerified?: Date;
  sessionVersion: number;
  onboardingComplete: boolean;
  acceptedTermsVersion?: string;
  acceptedPrivacyVersion?: string;
  role: Role;
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: "Tenant",
      required: false,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    passwordHash: { type: String, required: false, select: false },
    authProviders: {
      type: [String],
      enum: AUTH_PROVIDERS,
      required: true,
      default: ["credentials"],
    },
    googleId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    avatarUrl: { type: String, default: "" },
    emailVerified: { type: Date },
    sessionVersion: { type: Number, required: true, default: 0 },
    onboardingComplete: { type: Boolean, required: true, default: false },
    acceptedTermsVersion: { type: String, default: "" },
    acceptedPrivacyVersion: { type: String, default: "" },
    role: { type: String, enum: ROLES, required: true, default: "STAFF" },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

userSchema.index({ tenantId: 1, role: 1 });

export const UserModel = (models.User as Model<IUser> | undefined) ?? model<IUser>("User", userSchema);
