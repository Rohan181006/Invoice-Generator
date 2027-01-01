import bcrypt from "bcryptjs";
import { approvedOwnerEmail } from "@/lib/auth/google-policy";
import { Types } from "mongoose";
import { invalidateUserSessionCache } from "@/lib/auth/session-state";
import { companyTag, dashboardTag, safeRevalidateTag } from "@/lib/cache/tags";
import { toCompanyProfileValues } from "@/lib/company/profile";
import { connectToDatabase } from "@/lib/db/mongoose";
import { ConflictError, ForbiddenError } from "@/lib/errors";
import type { AuthSessionUser } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { AuditLogModel } from "@/models/audit-log.model";
import { DriveConnectionModel } from "@/models/drive-connection.model";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";
import type { SignupInput } from "@/schemas/auth";
import type { CompanyProfileInput, CompanyProfileValues } from "@/schemas/tenant";
import { writeAuditLog } from "./audit.service";
import { updateCompanyProfile } from "./company.service";

const BCRYPT_ROUNDS = 12;

export async function createTenantWithOwner(input: SignupInput, options?: { emailVerified?: Date }) {
  await connectToDatabase();

  const email = input.email.toLowerCase().trim();
  if (await UserModel.exists({ email })) {
    throw new ConflictError("An account with this email already exists");
  }

  const tenantId = new Types.ObjectId();
  const ownerId = new Types.ObjectId();
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  try {
    const tenant = await TenantModel.create({
      _id: tenantId,
      name: input.companyName,
      companyProfile: { name: input.companyName },
      onboardingCompleted: false,
    });
    // Provisioning and its audit entry must exist before the owner can sign in.
    await writeAuditLog({
      tenantId: tenantId.toString(),
      userId: ownerId.toString(),
      action: "SIGNUP",
      entity: "Tenant",
      entityId: tenantId.toString(),
    });
    const owner = await UserModel.create({
      _id: ownerId,
      tenantId,
      name: input.name,
      email,
      passwordHash,
      emailVerified: options?.emailVerified,
      authProviders: ["credentials"],
      onboardingComplete: false,
      sessionVersion: 0,
      role: "OWNER",
      isActive: true,
    });

    return { tenant, owner };
  } catch (error) {
    // A database acknowledgement can be lost after the owner insert commits.
    const owner = await UserModel.findById(ownerId);
    if (owner) {
      const tenant = await TenantModel.findById(tenantId);
      if (tenant) return { tenant, owner };
    }
    await Promise.all([
      AuditLogModel.deleteOne({ tenantId, userId: ownerId, action: "SIGNUP" }),
      TenantModel.deleteOne({ _id: tenantId }),
    ]);
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      throw new ConflictError("An account with this email already exists");
    }
    throw error;
  }
}

export async function saveOnboardingProfileForUser(
  authUser: AuthSessionUser,
  input: CompanyProfileInput,
): Promise<{ profile: CompanyProfileValues; tenantId: string; onboardingComplete: false }> {
  await connectToDatabase();

  if (!authUser.tenantId) {
    const owner = await UserModel.findOne({ _id: authUser.userId, isActive: true })
      .select("email googleId").lean();
    if (!owner?.googleId || !approvedOwnerEmail(owner.email)) {
      throw new ForbiddenError("Company creation requires an approved Google account");
    }
    const tenant = await TenantModel.create({
      name: input.name,
      companyProfile: input,
      onboardingCompleted: false,
    });

    const boundUser = await UserModel.findOneAndUpdate(
      {
        _id: authUser.userId,
        $or: [{ tenantId: { $exists: false } }, { tenantId: null }],
      },
      {
        $set: {
          tenantId: tenant._id,
          role: "OWNER",
          onboardingComplete: false,
        },
      },
      { new: true },
    ).lean();

    if (!boundUser) {
      await TenantModel.deleteOne({ _id: tenant._id });
      throw new ConflictError("Company has already been created for this user");
    }

    const tenantId = tenant._id.toString();

    invalidateUserSessionCache(authUser.userId);
    safeRevalidateTag(companyTag(tenantId));
    safeRevalidateTag(dashboardTag(tenantId));

    await writeAuditLog({
      tenantId,
      userId: authUser.userId,
      action: "CREATE_TENANT_ONBOARDING",
      entity: "Tenant",
      entityId: tenantId,
    });

    return {
      profile: toCompanyProfileValues(tenant.companyProfile),
      tenantId,
      onboardingComplete: false,
    };
  }

  if (!hasRole(authUser.role, "ADMIN")) {
    throw new ForbiddenError();
  }

  const ctx = {
    tenantId: authUser.tenantId,
    userId: authUser.userId,
    role: authUser.role,
  };
  const profile = await updateCompanyProfile(ctx, input);

  invalidateUserSessionCache(authUser.userId);

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "UPDATE_COMPANY_PROFILE",
    entity: "Tenant",
    entityId: ctx.tenantId,
  });

  return { profile, tenantId: ctx.tenantId, onboardingComplete: false };
}

export async function completeOnboardingForUser(
  authUser: AuthSessionUser,
): Promise<{ tenantId: string; onboardingComplete: true }> {
  await connectToDatabase();
  if (!authUser.tenantId) {
    throw new ConflictError("Save your company profile before completing onboarding");
  }
  if (!hasRole(authUser.role, "ADMIN")) {
    throw new ForbiddenError();
  }

  const tenant = await TenantModel.findById(authUser.tenantId)
    .select("activeDriveConnectionId")
    .lean();
  const connectionId = tenant?.activeDriveConnectionId;
  const connection = connectionId
    ? await DriveConnectionModel.findOne({
        _id: connectionId,
        tenantId: new Types.ObjectId(authUser.tenantId),
        isActive: true,
        authStatus: { $ne: "REAUTH_REQUIRED" },
      })
        .select("_id")
        .lean()
    : null;
  if (!connection) {
    throw new ConflictError("Connect Google Drive before completing onboarding");
  }

  await TenantModel.updateOne(
    { _id: authUser.tenantId },
    { $set: { onboardingCompleted: true } },
  );
  await UserModel.updateMany(
    { tenantId: authUser.tenantId },
    { $set: { onboardingComplete: true } },
  );
  invalidateUserSessionCache(authUser.userId);
  safeRevalidateTag(companyTag(authUser.tenantId));
  safeRevalidateTag(dashboardTag(authUser.tenantId));
  await writeAuditLog({
    tenantId: authUser.tenantId,
    userId: authUser.userId,
    action: "COMPLETE_ONBOARDING",
    entity: "Tenant",
    entityId: authUser.tenantId,
  });

  return { tenantId: authUser.tenantId, onboardingComplete: true };
}
