import { cache } from "react";
import { auth } from "@/lib/auth/auth";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { hasRole, ROLES, type Role, type TenantContext } from "./types";

function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export type AuthSessionUser = {
  userId: string;
  tenantId: string;
  role: Role;
  onboardingComplete: boolean;
};

/**
 * Resolve the authenticated session user (with sessionVersion checked in auth.ts jwt callback).
 * Allows tenantId === "" ONLY for authenticated Google users completing initial /onboarding.
 */
export const getAuthSessionUser = cache(async (): Promise<AuthSessionUser> => {
  const session = await auth();
  const userId = session?.user?.id;
  const tenantId = session?.user?.tenantId ?? "";
  const role = session?.user?.role;

  if (!userId || session?.user?.revoked || !isRole(role)) {
    throw new UnauthorizedError();
  }

  return {
    userId: String(userId),
    tenantId: String(tenantId),
    role,
    onboardingComplete: Boolean(session.user.onboardingComplete),
  };
});

/**
 * Resolve the current tenant context from the signed JWT session once per request
 * via React.cache. Rejects any session lacking a bound tenantId (strict tenant isolation).
 */
export const getTenantContext = cache(async (): Promise<TenantContext> => {
  const authUser = await getAuthSessionUser();
  if (!authUser.tenantId) {
    throw new UnauthorizedError("Company onboarding required");
  }

  return {
    tenantId: authUser.tenantId,
    userId: authUser.userId,
    role: authUser.role,
  };
});

export function requireRole(ctx: TenantContext, minimum: Role): void {
  if (!hasRole(ctx.role, minimum)) {
    throw new ForbiddenError();
  }
}
