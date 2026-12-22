import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { connectToDatabase } from "@/lib/db/mongoose";
import { isSmtpConfigured, sendEmail } from "@/lib/email";
import { verificationCodeEmailTemplate } from "@/lib/email/templates";
import { getConfiguredAuthSecret } from "@/lib/env";
import { AppError, ServiceUnavailableError, ValidationError } from "@/lib/errors";
import { SignupVerificationModel } from "@/models/signup-verification.model";

const CODE_LIFETIME_MS = 10 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const SEND_WINDOW_MS = 60 * 60_000;
const MAX_SENDS = 5;
const MAX_ATTEMPTS = 5;

function digestCode(email: string, challengeId: string, code: string): Buffer {
  const secret = getConfiguredAuthSecret();
  if (!secret) throw new ServiceUnavailableError("Email verification is temporarily unavailable");
  return createHmac("sha256", secret).update(`signup:${email}:${challengeId}:${code}`).digest();
}

function resendLimited(): AppError {
  return new AppError("Please wait before requesting another code", 429, "RATE_LIMITED");
}

export async function requestSignupVerification(email: string): Promise<void> {
  if (!isSmtpConfigured()) {
    throw new ServiceUnavailableError("Email verification is temporarily unavailable");
  }
  await connectToDatabase();
  const address = email.trim().toLowerCase();
  const now = new Date();
  const previous = await SignupVerificationModel.findById(address).lean();
  const inWindow = previous && now.getTime() - previous.windowStartedAt.getTime() < SEND_WINDOW_MS;
  if (previous && (previous.resendAt > now || (inWindow && previous.sends >= MAX_SENDS))) {
    throw resendLimited();
  }

  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const challengeId = randomUUID();
  const windowStartedAt = inWindow ? previous.windowStartedAt : now;
  const expiresAt = new Date(now.getTime() + CODE_LIFETIME_MS);
  try {
    const reserved = await SignupVerificationModel.findOneAndUpdate(
      { _id: address, challengeId: previous?.challengeId ?? { $exists: false } },
      {
        $set: {
          challengeId,
          codeHash: digestCode(address, challengeId, code).toString("hex"),
          attempts: 0,
          sends: inWindow ? previous.sends + 1 : 1,
          windowStartedAt,
          resendAt: new Date(now.getTime() + RESEND_COOLDOWN_MS),
          expiresAt,
          purgeAt: new Date(Math.max(expiresAt.getTime(), windowStartedAt.getTime() + SEND_WINDOW_MS)),
        },
        $unset: { consumedAt: 1 },
      },
      { upsert: !previous, new: true },
    );
    if (!reserved) throw resendLimited();
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      throw resendLimited();
    }
    throw error;
  }

  try {
    await sendEmail({ to: address, ...verificationCodeEmailTemplate({ code, purpose: "signup" }) });
  } catch {
    const failedAt = new Date();
    await SignupVerificationModel.updateOne(
      { _id: address, challengeId },
      { $set: { expiresAt: failedAt, resendAt: failedAt } },
    );
    throw new ServiceUnavailableError("Could not send the verification code. Try again.");
  }
}

export async function consumeSignupVerification(email: string, code: string): Promise<Date> {
  await connectToDatabase();
  const address = email.trim().toLowerCase();
  const challenge = await SignupVerificationModel.findById(address).lean();
  const now = new Date();
  const invalidCode = new ValidationError("Enter a valid, unexpired email verification code");
  if (!challenge || challenge.consumedAt || challenge.expiresAt <= now || challenge.attempts >= MAX_ATTEMPTS) {
    throw invalidCode;
  }

  const expected = Buffer.from(challenge.codeHash, "hex");
  const actual = digestCode(address, challenge.challengeId, code);
  const matches = expected.length === actual.length && timingSafeEqual(expected, actual);
  const result = await SignupVerificationModel.updateOne(
    {
      _id: address,
      challengeId: challenge.challengeId,
      consumedAt: { $exists: false },
      expiresAt: { $gt: now },
      attempts: { $lt: MAX_ATTEMPTS },
    },
    matches ? { $set: { consumedAt: now } } : { $inc: { attempts: 1 } },
  );
  if (!matches || result.modifiedCount !== 1) throw invalidCode;
  return now;
}
