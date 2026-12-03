import { cache } from "react";
import { safeRevalidateTag, sessionTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import { evaluateLegalConsentStatus } from "@/lib/legal/consent";
import type { Role } from "@/lib/tenancy/types";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";

export type UserSessionState = {
  id: string;
  tenantId: string;
  role: Role;
  sessionVersion: number;
  onboardingComplete: boolean;
  isActive: boolean;
  legalConsentCurrent: boolean;
  termsPrivacyCurrent: boolean;
};

async function loadUserSessionState(userId: string): Promise<UserSessionState | null> {
  await connectToDatabase();
  const user = await UserModel.findById(userId)
    .select(
      "_id tenantId role sessionVersion onboardingComplete isActive acceptedTermsVersion acceptedPrivacyVersion",
    )
    .lean();
  if (!user) {
    return null;
  }
  const tenantId = user.tenantId ? user.tenantId.toString() : "";
  let acceptedDpaVersion = "";
  if (tenantId) {
    const tenant = await TenantModel.findById(tenantId)
      .select("acceptedDpaVersion")
      .lean();
    acceptedDpaVersion = tenant?.acceptedDpaVersion ?? "";
  }

  const consentStatus = evaluateLegalConsentStatus({
    acceptedTermsVersion: user.acceptedTermsVersion,
    acceptedPrivacyVersion: user.acceptedPrivacyVersion,
    acceptedDpaVersion,
    hasTenant: Boolean(tenantId),
  });

  return {
    id: user._id.toString(),
    tenantId,
    role: user.role,
    sessionVersion: user.sessionVersion ?? 0,
    onboardingComplete: Boolean(user.onboardingComplete),
    isActive: Boolean(user.isActive),
    legalConsentCurrent: consentStatus.allCurrent,
    termsPrivacyCurrent: consentStatus.termsCurrent && consentStatus.privacyCurrent,
  };
}

/**
 * Deduplicated per-request via React.cache without stale-while-revalidate caching so
 * sessionVersion increments and legal consent updates take effect immediately.
 */
const fetchUserSessionState = cache(loadUserSessionState);

export async function getUserSessionState(
  userId: string,
  options: { bypassCache?: boolean } = {},
): Promise<UserSessionState | null> {
  if (!userId) {
    return null;
  }
  if (options.bypassCache) {
    return loadUserSessionState(userId);
  }
  return fetchUserSessionState(userId);
}

export function invalidateUserSessionCache(userId: string): void {
  safeRevalidateTag(sessionTag(userId));
}
