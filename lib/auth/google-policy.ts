import type { GoogleOAuthProfile } from "./google-account";

export function approvedOwnerEmail(
  email: string,
  env: { APPROVED_OWNER_EMAILS?: string } = { APPROVED_OWNER_EMAILS: process.env.APPROVED_OWNER_EMAILS },
): boolean {
  return (env.APPROVED_OWNER_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.trim().toLowerCase());
}

// Google is authoritative for Gmail and verified Workspace hosted domains.
// A third-party address with email_verified alone does not prove current ownership.
export function googleAuthoritativeEmail(profile: GoogleOAuthProfile): boolean {
  if (profile.email_verified !== true || !profile.email) return false;
  const domain = profile.email.trim().toLowerCase().split("@")[1];
  return domain === "gmail.com" || Boolean(domain && profile.hd?.trim().toLowerCase() === domain);
}

export function googleOnlyEnabled(): boolean {
  return process.env.AUTH_GOOGLE_ONLY === "true";
}
