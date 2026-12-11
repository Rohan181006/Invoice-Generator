import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { invalidateUserSessionCache } from "@/lib/auth/session-state";
import { connectToDatabase } from "@/lib/db/mongoose";
import { sendEmailAsync, shouldExposeDevResetCode } from "@/lib/email";
import { getConfiguredAuthSecret } from "@/lib/env";
import {
  passwordChangedEmailTemplate,
  verificationCodeEmailTemplate,
} from "@/lib/email/templates";
import { ServiceUnavailableError, ValidationError } from "@/lib/errors";
import {
  PasswordResetRequestModel,
  PasswordResetTokenModel,
  type IPasswordResetToken,
} from "@/models/password-reset.model";
import { UserModel } from "@/models/user.model";
import { strongPasswordSchema } from "@/schemas/auth";
import { writeAuditLog } from "./audit.service";

export const RESET_CODE_TTL_MS = 10 * 60 * 1000;
export const RESET_TOKEN_TTL_MS = 10 * 60 * 1000;
export const RESET_RESEND_COOLDOWN_MS = 60 * 1000;
export const RESET_MAX_CODES_PER_HOUR = 5;
export const RESET_MAX_ATTEMPTS = 5;
export const RESET_TOKEN_COOKIE_NAME = "pw_reset_token";

const BCRYPT_ROUNDS = 12;

function getResetSecret(): string {
  const secret = getConfiguredAuthSecret();
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") throw new ServiceUnavailableError("Password reset is temporarily unavailable");
  return "dev-password-reset-secret";
}

function activeResetOwner(token: Pick<IPasswordResetToken, "_id" | "userId" | "createdAt">) {
  return {
    _id: token.userId,
    isActive: true,
    $and: [
      { $or: [{ passwordResetTokenId: token._id }, { passwordResetTokenId: { $exists: false } }] },
      { $or: [{ lastPasswordResetAt: { $exists: false } }, { lastPasswordResetAt: { $lt: token.createdAt } }] },
    ],
  };
}

export function generateSixDigitCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashResetCode(email: string, code: string): string {
  const normalizedEmail = email.trim().toLowerCase();
  return crypto
    .createHmac("sha256", getResetSecret())
    .update(`pw-code:${normalizedEmail}:${code.trim()}`)
    .digest("hex");
}

export function generateRawResetToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashResetToken(rawToken: string): string {
  return crypto
    .createHmac("sha256", getResetSecret())
    .update(`pw-token:${rawToken}`)
    .digest("hex");
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function maskEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.indexOf("@");
  if (atIndex <= 0) {
    return "***";
  }
  const local = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);
  return `${local[0] ?? "*"}***@${domain}`;
}

export type RequestResetOutcome = {
  ok: true;
  message: string;
  dispatched: boolean;
  reason?: "UNKNOWN_USER" | "COOLDOWN" | "HOURLY_LIMIT";
  /**
   * Only populated in local development when SMTP is not configured, so the
   * verify page can display the code instead of leaving the user stuck.
   */
  devCode?: string;
};

const GENERIC_REQUEST_MESSAGE = "If an account exists, we've sent a code";

export async function requestPasswordReset(input: {
  email: string;
  ip: string;
}): Promise<RequestResetOutcome> {
  await connectToDatabase();
  const email = input.email.trim().toLowerCase();
  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

  const [user, recentRequests] = await Promise.all([
    UserModel.findOne({ email, isActive: true }).select("_id email").lean(),
    PasswordResetRequestModel.find({
      email,
      createdAt: { $gte: oneHourAgo },
    })
      .sort({ createdAt: -1 })
      .select("_id createdAt consumedAt")
      .lean(),
  ]);

  const latest = recentRequests[0];
  if (latest && now.getTime() - new Date(latest.createdAt).getTime() < RESET_RESEND_COOLDOWN_MS) {
    // Perform dummy hash work for timing parity and return the same generic response.
    hashResetCode(email, generateSixDigitCode());
    return {
      ok: true,
      message: GENERIC_REQUEST_MESSAGE,
      dispatched: false,
      reason: "COOLDOWN",
    };
  }

  if (recentRequests.length >= RESET_MAX_CODES_PER_HOUR) {
    hashResetCode(email, generateSixDigitCode());
    return {
      ok: true,
      message: GENERIC_REQUEST_MESSAGE,
      dispatched: false,
      reason: "HOURLY_LIMIT",
    };
  }

  const code = generateSixDigitCode();
  const codeHash = hashResetCode(email, code);

  if (!user) {
    // Record rate-limited attempt parity without linking a userId and skip emailing.
    await PasswordResetRequestModel.create({
      email,
      codeHash: hashResetCode(email, generateSixDigitCode()),
      attempts: 0,
      expiresAt: new Date(now.getTime() + RESET_CODE_TTL_MS),
      consumedAt: now,
      ip: input.ip,
    });
    return {
      ok: true,
      message: GENERIC_REQUEST_MESSAGE,
      dispatched: false,
      reason: "UNKNOWN_USER",
    };
  }

  await PasswordResetRequestModel.updateMany(
    { userId: user._id, consumedAt: { $exists: false } },
    { $set: { consumedAt: now } },
  );

  await PasswordResetRequestModel.create({
    userId: user._id,
    email,
    codeHash,
    attempts: 0,
    expiresAt: new Date(now.getTime() + RESET_CODE_TTL_MS),
    ip: input.ip,
  });

  const emailTemplate = verificationCodeEmailTemplate({ code });
  sendEmailAsync({
    to: email,
    subject: emailTemplate.subject,
    html: emailTemplate.html,
    text: emailTemplate.text,
  });

  return {
    ok: true,
    message: GENERIC_REQUEST_MESSAGE,
    dispatched: true,
    ...(shouldExposeDevResetCode() ? { devCode: code } : {}),
  };
}

export async function verifyPasswordResetCode(input: {
  email: string;
  code: string;
  ip: string;
}): Promise<{ rawResetToken: string; expiresAt: Date }> {
  await connectToDatabase();
  const email = input.email.trim().toLowerCase();
  const now = new Date();
  const candidateHash = hashResetCode(email, input.code);

  const request = await PasswordResetRequestModel.findOne({
    email,
    consumedAt: { $exists: false },
  })
    .sort({ createdAt: -1 })
    .lean();

  if (!request || !request.userId || new Date(request.expiresAt) <= now) {
    constantTimeEqualHex(candidateHash, hashResetCode(email, "000000"));
    throw new ValidationError("Invalid or expired code");
  }

  if (request.attempts >= RESET_MAX_ATTEMPTS) {
    await PasswordResetRequestModel.updateOne(
      { _id: request._id, consumedAt: { $exists: false } },
      { $set: { consumedAt: now } },
    );
    throw new ValidationError("Invalid or expired code");
  }

  const matches = constantTimeEqualHex(candidateHash, request.codeHash);
  if (!matches) {
    const incremented = await PasswordResetRequestModel.findOneAndUpdate(
      { _id: request._id, consumedAt: { $exists: false } },
      { $inc: { attempts: 1 } },
      { new: true },
    ).lean();

    if (incremented && incremented.attempts >= RESET_MAX_ATTEMPTS) {
      await PasswordResetRequestModel.updateOne(
        { _id: request._id, consumedAt: { $exists: false } },
        { $set: { consumedAt: now } },
      );
    }
    throw new ValidationError("Invalid or expired code");
  }

  const consumed = await PasswordResetRequestModel.findOneAndUpdate(
    {
      _id: request._id,
      consumedAt: { $exists: false },
      expiresAt: { $gt: now },
      attempts: { $lt: RESET_MAX_ATTEMPTS },
    },
    { $set: { consumedAt: now } },
    { new: true },
  ).lean();

  if (!consumed || !consumed.userId) {
    throw new ValidationError("Invalid or expired code");
  }

  const user = await UserModel.findOne({ _id: consumed.userId, isActive: true })
    .select("_id email")
    .lean();
  if (!user) {
    throw new ValidationError("Invalid or expired code");
  }

  const rawResetToken = generateRawResetToken();
  const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS);

  const token = await PasswordResetTokenModel.create({
    userId: user._id,
    email: user.email,
    tokenHash: hashResetToken(rawResetToken),
    expiresAt,
    ip: input.ip,
  });
  // One atomic user write establishes which verification may change the password.
  const active = await UserModel.updateOne(
    { _id: user._id, isActive: true },
    { $set: { passwordResetTokenId: token._id } },
  );
  if (!active.modifiedCount) throw new ValidationError("Invalid or expired code");

  return { rawResetToken, expiresAt };
}

export async function isValidResetToken(rawToken?: string | null): Promise<boolean> {
  if (!rawToken) {
    return false;
  }
  await connectToDatabase();
  const doc = await PasswordResetTokenModel.findOne({
    tokenHash: hashResetToken(rawToken),
    consumedAt: { $exists: false },
    expiresAt: { $gt: new Date() },
  })
    .select("_id userId createdAt")
    .lean();
  return Boolean(doc && await UserModel.findOne(activeResetOwner(doc)).select("_id").lean());
}

export async function completePasswordReset(input: {
  rawToken?: string | null;
  password: string;
}): Promise<{ userId: string }> {
  if (!input.rawToken) {
    throw new ValidationError("Invalid or expired reset session");
  }

  const parsedPassword = strongPasswordSchema.safeParse(input.password);
  if (!parsedPassword.success) {
    throw new ValidationError(
      parsedPassword.error.issues[0]?.message ?? "Password does not meet complexity requirements",
    );
  }

  await connectToDatabase();
  const now = new Date();
  const tokenHash = hashResetToken(input.rawToken);

  const resetToken = await PasswordResetTokenModel.findOne({
    tokenHash,
    consumedAt: { $exists: false },
    expiresAt: { $gt: now },
  }).lean();

  if (!resetToken) {
    throw new ValidationError("Invalid or expired reset session");
  }

  const existingUser = await UserModel.findOne(activeResetOwner(resetToken))
    .select("_id email tenantId emailVerified")
    .lean();

  if (!existingUser) {
    throw new ValidationError("Invalid or expired reset session");
  }

  const passwordHash = await bcrypt.hash(parsedPassword.data, BCRYPT_ROUNDS);
  const completedAt = new Date();
  if (resetToken.expiresAt <= completedAt) {
    throw new ValidationError("Invalid or expired reset session");
  }
  const update = await UserModel.updateOne(
    activeResetOwner(resetToken),
    {
      $set: {
        passwordHash,
        lastPasswordResetAt: completedAt,
        passwordResetTokenId: resetToken._id,
        ...(existingUser.emailVerified ? {} : { emailVerified: now }),
      },
      $addToSet: { authProviders: "credentials" },
      $inc: { sessionVersion: 1 },
    },
  );

  if (update.modifiedCount !== 1) throw new ValidationError("Invalid or expired reset session");

  invalidateUserSessionCache(existingUser._id.toString());

  // The password write fences token replays even if marking the token fails.
  await PasswordResetTokenModel.updateMany(
    { tokenHash, consumedAt: { $exists: false } },
    { $set: { consumedAt: completedAt } },
  ).catch(() => console.error("Could not mark completed password reset tokens"));

  if (existingUser.tenantId) {
    await writeAuditLog({
      tenantId: existingUser.tenantId.toString(),
      userId: existingUser._id.toString(),
      action: "PASSWORD_RESET",
      entity: "User",
      entityId: existingUser._id.toString(),
    }, { id: resetToken._id.toString(), timestamp: completedAt })
      .catch(() => console.error("Could not write password reset audit entry"));
  }

  const confirmation = passwordChangedEmailTemplate();
  sendEmailAsync({
    to: existingUser.email,
    subject: confirmation.subject,
    html: confirmation.html,
    text: confirmation.text,
  });

  return { userId: existingUser._id.toString() };
}
