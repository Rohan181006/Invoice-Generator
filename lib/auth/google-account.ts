import { connectToDatabase } from "@/lib/db/mongoose";
import { approvedOwnerEmail, googleAuthoritativeEmail } from "@/lib/auth/google-policy";
import { isEmailAllowedForDeployment } from "@/lib/env";
import { invalidateUserSessionCache } from "@/lib/auth/session-state";
import type { Role } from "@/lib/tenancy/types";
import { UserModel } from "@/models/user.model";
import { writeAuditLog } from "@/services/audit.service";

export type GoogleOAuthProfile = {
  email?: string | null;
  email_verified?: boolean | null;
  name?: string | null;
  picture?: string | null;
  sub?: string | null;
  hd?: string | null;
};

export type ResolvedGoogleUser = {
  id: string;
  name: string;
  email: string;
  tenantId: string;
  role: Role;
  sessionVersion: number;
  onboardingComplete: boolean;
  image?: string;
  isNewUser: boolean;
};

/**
 * Resolve by Google subject. Existing accounts are linked only through the
 * authenticated migration flow, never through an email match.
 */
export async function resolveGoogleUser(input: {
  profile?: GoogleOAuthProfile | null;
  providerAccountId?: string | null;
  ip?: string;
  userAgent?: string;
}): Promise<ResolvedGoogleUser | null> {
  const profile = input.profile;
  const googleId = (profile?.sub || "").trim();
  const email = (profile?.email || "").trim().toLowerCase();

  if (!profile || profile.email_verified !== true || !email || !googleId ||
      input.providerAccountId !== googleId) {
    return null;
  }
  if (!isEmailAllowedForDeployment(email)) {
    return null;
  }

  await connectToDatabase();

  const existing = await UserModel.findOne({ googleId });
  if (existing) {
    if (!existing.isActive) return null;

    const updated = await UserModel.findOneAndUpdate(
      { _id: existing._id },
      {
        $addToSet: { authProviders: "google" },
        $set: {
          googleId,
          lastLoginAt: new Date(),
          ...(existing.emailVerified ? {} : { emailVerified: new Date() }),
          ...(existing.avatarUrl || !profile.picture ? {} : { avatarUrl: profile.picture }),
        },
      },
      { new: true },
    ).lean();

    const doc = updated ?? existing;
    const tenantId = doc.tenantId ? doc.tenantId.toString() : "";
    invalidateUserSessionCache(doc._id.toString());

    if (tenantId) {
      await writeAuditLog({
        tenantId,
        userId: doc._id.toString(),
        action: "GOOGLE_LINK_OR_LOGIN",
        entity: "User",
        entityId: doc._id.toString(),
      });
    }

    return {
      id: doc._id.toString(),
      name: doc.name,
      email: doc.email,
      tenantId,
      role: doc.role,
      sessionVersion: doc.sessionVersion ?? 0,
      onboardingComplete: Boolean(doc.onboardingComplete),
      image: doc.avatarUrl || undefined,
      isNewUser: false,
    };
  }

  // Never bind an existing email to a new subject. A user must sign in with
  // their existing credentials and explicitly link the account.
  if (await UserModel.exists({ email })) return null;
  if (!googleAuthoritativeEmail(profile)) return null;
  const { acceptEmployeeApproval } = await import("@/services/access.service");
  const employee = await acceptEmployeeApproval({ email, googleId, name: profile.name, image: profile.picture });
  if (employee) return employee;
  if (!approvedOwnerEmail(email)) return null;

  const displayName = (profile.name || "").trim() || email.split("@")[0] || "User";
  const created = await UserModel.create({
    name: displayName,
    email,
    authProviders: ["google"],
    googleId,
    avatarUrl: profile.picture || "",
    emailVerified: new Date(),
    role: "OWNER",
    onboardingComplete: false,
    sessionVersion: 0,
    isActive: true,
    lastLoginAt: new Date(),
  });

  return {
    id: created._id.toString(),
    name: created.name,
    email: created.email,
    tenantId: "",
    role: created.role,
    sessionVersion: created.sessionVersion ?? 0,
    onboardingComplete: false,
    image: created.avatarUrl || undefined,
    isNewUser: true,
  };
}
