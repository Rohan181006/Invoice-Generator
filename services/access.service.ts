import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db/mongoose";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { googleOnlyEnabled } from "@/lib/auth/google-policy";
import { invalidateUserSessionCache } from "@/lib/auth/session-state";
import { hasRole, type TenantContext } from "@/lib/tenancy/types";
import { EmployeeApprovalModel } from "@/models/employee-approval.model";
import { UserModel } from "@/models/user.model";

export const GOOGLE_LINK_COOKIE = "invoice-google-link";
const LINK_TTL_MS = 10 * 60 * 1000;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const normalizeEmail = (email: string) => email.trim().toLowerCase();

export async function beginGoogleLink(userId: string, password: string): Promise<string> {
  if (googleOnlyEnabled()) throw new ForbiddenError();
  await connectToDatabase();
  const user = await UserModel.findOne({ _id: userId, isActive: true }).select("+passwordHash");
  if (!user?.passwordHash || user.googleId || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new ForbiddenError("Could not verify your existing account");
  }
  const token = randomBytes(32).toString("base64url");
  const updated = await UserModel.updateOne(
    { _id: user._id, isActive: true, passwordHash: user.passwordHash, googleId: { $exists: false }, sessionVersion: user.sessionVersion },
    { $set: { googleLinkHash: hash(token), googleLinkExpiresAt: new Date(Date.now() + LINK_TTL_MS),
      googleLinkSessionVersion: user.sessionVersion ?? 0 } },
  );
  if (!updated.modifiedCount) throw new ConflictError("Account changed. Please sign in again.");
  return token;
}

export async function finishGoogleLink(token: string, googleId: string, userId: string) {
  await connectToDatabase();
  const user = await UserModel.findOneAndUpdate(
    { _id: userId, googleLinkHash: hash(token), googleLinkExpiresAt: { $gt: new Date() }, isActive: true,
      googleId: null, $expr: { $eq: [{ $ifNull: ["$sessionVersion", 0] }, "$googleLinkSessionVersion"] } },
    {
      $set: { googleId, googleLinkedAt: new Date(), lastLoginAt: new Date() },
      $addToSet: { authProviders: "google" },
      $unset: { googleLinkHash: 1, googleLinkExpiresAt: 1, googleLinkSessionVersion: 1 },
      $inc: { sessionVersion: 1 },
    },
    { new: true },
  ).lean();
  if (user) invalidateUserSessionCache(user._id.toString());
  return user;
}

function requireAccessAdmin(ctx: TenantContext) {
  if (!ctx.tenantId || !hasRole(ctx.role, "ADMIN")) throw new ForbiddenError();
}

export async function approveEmployee(ctx: TenantContext, rawEmail: string) {
  requireAccessAdmin(ctx);
  const email = normalizeEmail(rawEmail);
  await connectToDatabase();
  if (await UserModel.exists({ email })) throw new ConflictError("This account already exists. Existing users must link their own Google account.");
  try {
    await EmployeeApprovalModel.create({ email, tenantId: ctx.tenantId, approvedBy: ctx.userId });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      throw new ConflictError("This email already has a pending approval");
    }
    throw error;
  }
}

export async function acceptEmployeeApproval(input: {
  email: string; googleId: string; name?: string | null; image?: string | null;
}) {
  await connectToDatabase();
  const session = await UserModel.startSession();
  try {
    return await session.withTransaction(async () => {
      const approval = await EmployeeApprovalModel.findOneAndDelete({ email: input.email }, { session });
      if (!approval) return null;
      const [user] = await UserModel.create([{
        email: input.email,
        name: input.name?.trim() || input.email.split("@")[0],
        avatarUrl: input.image || "",
        googleId: input.googleId,
        googleLinkedAt: new Date(),
        emailVerified: new Date(),
        authProviders: ["google"],
        tenantId: approval.tenantId,
        role: "STAFF",
        isActive: true,
        onboardingComplete: true,
        sessionVersion: 0,
        lastLoginAt: new Date(),
      }], { session });
      if (!user) throw new Error("Could not create employee account");
      return {
        id: user._id.toString(), name: user.name, email: user.email,
        tenantId: approval.tenantId.toString(), role: user.role,
        sessionVersion: 0, onboardingComplete: true, image: user.avatarUrl || undefined,
        isNewUser: true,
      };
    });
  } finally {
    await session.endSession();
  }
}

export async function listEmployeeAccess(ctx: TenantContext) {
  requireAccessAdmin(ctx);
  await connectToDatabase();
  const [pending, users] = await Promise.all([
    EmployeeApprovalModel.find({ tenantId: ctx.tenantId }).select("_id email").lean(),
    UserModel.find({ tenantId: ctx.tenantId, role: "STAFF", isActive: true }).select("_id name email").lean(),
  ]);
  return {
    pending: pending.map((item) => ({ id: item._id.toString(), email: item.email })),
    users: users.map((item) => ({ id: item._id.toString(), email: item.email, name: item.name })),
  };
}

export async function revokeEmployee(ctx: TenantContext, id: string, pending: boolean) {
  requireAccessAdmin(ctx);
  if (!Types.ObjectId.isValid(id)) throw new NotFoundError();
  await connectToDatabase();
  if (pending) {
    // Serialize against acceptance of the same approval in the transaction.
    const result = await EmployeeApprovalModel.deleteOne({ _id: id, tenantId: ctx.tenantId });
    if (!result.deletedCount) throw new NotFoundError();
  } else {
    const result = await UserModel.updateOne(
      { _id: id, tenantId: ctx.tenantId, role: "STAFF", isActive: true },
      { $set: { isActive: false }, $inc: { sessionVersion: 1 } },
    );
    if (!result.modifiedCount) throw new NotFoundError();
    invalidateUserSessionCache(id);
  }
}
