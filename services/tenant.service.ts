import bcrypt from "bcryptjs";
import { invalidateUserSessionCache } from "@/lib/auth/session-state";
import { companyTag, dashboardTag, safeRevalidateTag } from "@/lib/cache/tags";
import { toCompanyProfileValues } from "@/lib/company/profile";
import { connectToDatabase } from "@/lib/db/mongoose";
import { ConflictError, ForbiddenError, ValidationError } from "@/lib/errors";
import { getRequiredLegalVersions, recordLegalConsent } from "@/lib/legal/consent";
import type { AuthSessionUser } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";
import type { SignupInput } from "@/schemas/auth";
import type { CompanyProfileInput, CompanyProfileValues } from "@/schemas/tenant";
import { writeAuditLog } from "./audit.service";
import { updateCompanyProfile } from "./company.service";

const BCRYPT_ROUNDS = 12;

export async function createTenantWithOwner(
  input: SignupInput,
  requestMeta: { ip?: string; userAgent?: string } = {},
) {
  await connectToDatabase();

  const email = input.email.toLowerCase().trim();
  if (await UserModel.exists({ email })) {
    throw new ConflictError("An account with this email already exists");
  }

  const requiredVersions = getRequiredLegalVersions();
  const tenant = await TenantModel.create({
    name: input.companyName,
    companyProfile: {
      name: input.companyName,
    },
    onboardingCompleted: false,
  });

  try {
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const owner = await UserModel.create({
      tenantId: tenant._id,
      name: input.name,
      email,
      passwordHash,
      authProviders: ["credentials"],
      onboardingComplete: false,
      acceptedTermsVersion: requiredVersions.terms,
      acceptedPrivacyVersion: requiredVersions.privacy,
      sessionVersion: 0,
      role: "OWNER",
      isActive: true,
    });

    await recordLegalConsent({
      userId: owner._id.toString(),
      tenantId: tenant._id.toString(),
      documents: ["terms", "privacy"],
      method: "checkbox",
      ip: requestMeta.ip ?? "unknown",
      userAgent: requestMeta.userAgent ?? "",
    });

    await writeAuditLog({
      tenantId: tenant._id.toString(),
      userId: owner._id.toString(),
      action: "SIGNUP",
      entity: "Tenant",
      entityId: tenant._id.toString(),
    });

    return { tenant, owner };
  } catch (error) {
    await TenantModel.deleteOne({ _id: tenant._id });
    throw error;
  }
}

export async function completeOnboardingForUser(
  authUser: AuthSessionUser,
  input: CompanyProfileInput,
  dpaConsent?: {
    acceptDpa?: boolean;
    dpaSignerName?: string;
    ip?: string;
    userAgent?: string;
  },
): Promise<{ profile: CompanyProfileValues; tenantId: string; onboardingComplete: boolean }> {
  await connectToDatabase();
  const requiredVersions = getRequiredLegalVersions();

  if (!authUser.tenantId) {
    if (!dpaConsent?.acceptDpa) {
      throw new ValidationError("You must accept the Data Processing Agreement to create your company");
    }
    const signerName = (dpaConsent.dpaSignerName ?? "").trim();
    if (signerName.length < 2) {
      throw new ValidationError("Enter the authorized signer's full name for the DPA");
    }

    const tenant = await TenantModel.create({
      name: input.name,
      companyProfile: input,
      onboardingCompleted: true,
      acceptedDpaVersion: requiredVersions.dpa,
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
          onboardingComplete: true,
        },
      },
      { new: true },
    ).lean();

    if (!boundUser) {
      await TenantModel.deleteOne({ _id: tenant._id });
      throw new ConflictError("Company has already been created for this user");
    }

    const tenantId = tenant._id.toString();
    await recordLegalConsent({
      userId: authUser.userId,
      tenantId,
      documents: ["dpa"],
      method: "onboarding",
      ip: dpaConsent.ip ?? "unknown",
      userAgent: dpaConsent.userAgent ?? "",
      signerName,
    });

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
      onboardingComplete: true,
    };
  }

  if (!hasRole(authUser.role, "ADMIN")) {
    throw new ForbiddenError();
  }

  const existingTenant = await TenantModel.findById(authUser.tenantId)
    .select("onboardingCompleted acceptedDpaVersion")
    .lean();

  const needsDpa = !existingTenant?.acceptedDpaVersion || !existingTenant?.onboardingCompleted;
  if (needsDpa && existingTenant?.acceptedDpaVersion !== requiredVersions.dpa) {
    if (!dpaConsent?.acceptDpa) {
      throw new ValidationError("You must accept the Data Processing Agreement to finish setup");
    }
    const signerName = (dpaConsent.dpaSignerName ?? "").trim();
    if (signerName.length < 2) {
      throw new ValidationError("Enter the authorized signer's full name for the DPA");
    }
  }

  const ctx = {
    tenantId: authUser.tenantId,
    userId: authUser.userId,
    role: authUser.role,
  };
  const profile = await updateCompanyProfile(ctx, input, { completeOnboarding: true });
  await UserModel.updateMany(
    { tenantId: ctx.tenantId },
    { $set: { onboardingComplete: true } },
  );

  if (dpaConsent?.acceptDpa) {
    await recordLegalConsent({
      userId: authUser.userId,
      tenantId: ctx.tenantId,
      documents: ["dpa"],
      method: "onboarding",
      ip: dpaConsent.ip ?? "unknown",
      userAgent: dpaConsent.userAgent ?? "",
      signerName: (dpaConsent.dpaSignerName ?? "").trim() || input.name,
    });
  }

  invalidateUserSessionCache(authUser.userId);

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "UPDATE_COMPANY_PROFILE",
    entity: "Tenant",
    entityId: ctx.tenantId,
  });

  return { profile, tenantId: ctx.tenantId, onboardingComplete: true };
}
