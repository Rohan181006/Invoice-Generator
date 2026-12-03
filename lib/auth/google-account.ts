import { connectToDatabase } from "@/lib/db/mongoose";
import { invalidateUserSessionCache } from "@/lib/auth/session-state";
import { getRequiredLegalVersions, recordLegalConsent } from "@/lib/legal/consent";
import type { Role } from "@/lib/tenancy/types";
import { UserModel } from "@/models/user.model";
import { writeAuditLog } from "@/services/audit.service";

export type GoogleOAuthProfile = {
  email?: string | null;
  email_verified?: boolean | null;
  name?: string | null;
  picture?: string | null;
  sub?: string | null;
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
 * Resolve or create a user from a verified Google OIDC profile.
 * Never links when `email_verified !== true` and never trusts tenantId from external input.
 */
export async function resolveGoogleUser(input: {
  profile?: GoogleOAuthProfile | null;
  providerAccountId?: string | null;
  ip?: string;
  userAgent?: string;
}): Promise<ResolvedGoogleUser | null> {
  const profile = input.profile;
  const googleId = (input.providerAccountId || profile?.sub || "").trim();
  const email = (profile?.email || "").trim().toLowerCase();

  if (!profile || profile.email_verified !== true || !email || !googleId) {
    return null;
  }

  await connectToDatabase();

  const existing = await UserModel.findOne({ email });
  if (existing) {
    if (!existing.isActive) {
      return null;
    }
    // Reject if the email is already bound to a different Google subject ID.
    if (existing.googleId && existing.googleId !== googleId) {
      return null;
    }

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

  const displayName = (profile.name || "").trim() || email.split("@")[0] || "User";
  const requiredVersions = getRequiredLegalVersions();
  const created = await UserModel.create({
    name: displayName,
    email,
    authProviders: ["google"],
    googleId,
    avatarUrl: profile.picture || "",
    emailVerified: new Date(),
    role: "OWNER",
    onboardingComplete: false,
    acceptedTermsVersion: requiredVersions.terms,
    acceptedPrivacyVersion: requiredVersions.privacy,
    sessionVersion: 0,
    isActive: true,
    lastLoginAt: new Date(),
  });

  await recordLegalConsent({
    userId: created._id.toString(),
    documents: ["terms", "privacy"],
    method: "google",
    ip: input.ip ?? "unknown",
    userAgent: input.userAgent ?? "",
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
