import { Schema, model, models, type Model } from "mongoose";

export interface ISignupVerification {
  _id: string;
  challengeId: string;
  codeHash: string;
  attempts: number;
  sends: number;
  windowStartedAt: Date;
  resendAt: Date;
  expiresAt: Date;
  consumedAt?: Date;
  purgeAt: Date;
}

const signupVerificationSchema = new Schema<ISignupVerification>({
  _id: { type: String, required: true },
  challengeId: { type: String, required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, required: true },
  sends: { type: Number, required: true },
  windowStartedAt: { type: Date, required: true },
  resendAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  consumedAt: { type: Date },
  purgeAt: { type: Date, required: true },
});

signupVerificationSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const SignupVerificationModel =
  (models.SignupVerification as Model<ISignupVerification> | undefined) ??
  model<ISignupVerification>("SignupVerification", signupVerificationSchema);
