import { afterEach, describe, expect, it, vi } from "vitest";
import { approvedOwnerEmail, googleAuthoritativeEmail, googleOnlyEnabled } from "@/lib/auth/google-policy";

afterEach(() => vi.unstubAllEnvs());

describe("Google access policy", () => {
  it("requires an explicit normalized owner allowlist", () => {
    expect(approvedOwnerEmail("owner@example.com", {})).toBe(false);
    expect(approvedOwnerEmail("OWNER@example.com", { APPROVED_OWNER_EMAILS: " other@gmail.com, owner@example.com " })).toBe(true);
    expect(approvedOwnerEmail("owner@example.com.evil", { APPROVED_OWNER_EMAILS: "owner@example.com" })).toBe(false);
  });
  it("only trusts Google-hosted verified email for new approvals", () => {
    expect(googleAuthoritativeEmail({ email: "a@gmail.com", email_verified: true })).toBe(true);
    expect(googleAuthoritativeEmail({ email: "a@company.in", email_verified: true, hd: "company.in" })).toBe(true);
    expect(googleAuthoritativeEmail({ email: "a@company.in", email_verified: true })).toBe(false);
    expect(googleAuthoritativeEmail({ email: "a@company.in", email_verified: true, hd: "other.in" })).toBe(false);
    expect(googleAuthoritativeEmail({ email: "a@gmail.com", email_verified: false })).toBe(false);
  });
  it("keeps the retirement switch explicit", () => {
    vi.stubEnv("AUTH_GOOGLE_ONLY", undefined);
    expect(googleOnlyEnabled()).toBe(false);
    vi.stubEnv("AUTH_GOOGLE_ONLY", "true");
    expect(googleOnlyEnabled()).toBe(true);
  });
});
