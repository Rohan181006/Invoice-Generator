import { cache } from "react";
import { safeRevalidateTag, sessionTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import type { Role } from "@/lib/tenancy/types";
import { UserModel } from "@/models/user.model";

export type UserSessionState = {
  id: string;
  tenantId: string;
  role: Role;
  sessionVersion: number;
  onboardingComplete: boolean;
  isActive: boolean;
};

/**
 * Deduplicated per-request via React.cache without stale-while-revalidate caching so
 * sessionVersion increments take effect immediately on the very next request.
 */
const fetchUserSessionState = cache(async (userId: string): Promise<UserSessionState | null> => {
  await connectToDatabase();
  const user = await UserModel.findById(userId)
    .select("_id tenantId role sessionVersion onboardingComplete isActive")
    .lean();
  if (!user) {
    return null;
  }
  return {
    id: user._id.toString(),
    tenantId: user.tenantId ? user.tenantId.toString() : "",
    role: user.role,
    sessionVersion: user.sessionVersion ?? 0,
    onboardingComplete: Boolean(user.onboardingComplete),
    isActive: Boolean(user.isActive),
  };
});

async function fetchUserSessionStateUncached(userId: string): Promise<UserSessionState | null> {
  await connectToDatabase();
  const user = await UserModel.findById(userId)
    .select("_id tenantId role sessionVersion onboardingComplete isActive")
    .lean();
  if (!user) {
    return null;
  }
  return {
    id: user._id.toString(),
    tenantId: user.tenantId ? user.tenantId.toString() : "",
    role: user.role,
    sessionVersion: user.sessionVersion ?? 0,
    onboardingComplete: Boolean(user.onboardingComplete),
    isActive: Boolean(user.isActive),
  };
}

export async function getUserSessionState(
  userId: string,
  options: { bypassCache?: boolean } = {},
): Promise<UserSessionState | null> {
  if (!userId) {
    return null;
  }
  if (options.bypassCache) {
    return fetchUserSessionStateUncached(userId);
  }
  return fetchUserSessionState(userId);
}

export function invalidateUserSessionCache(userId: string): void {
  safeRevalidateTag(sessionTag(userId));
}
