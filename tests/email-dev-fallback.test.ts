import { describe, expect, it } from "vitest";
import { isSmtpConfigured, shouldExposeDevResetCode } from "@/lib/email";

describe("password reset email delivery fallback", () => {
  it("detects a complete SMTP configuration", () => {
    expect(isSmtpConfigured({} as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(
      isSmtpConfigured({
        SMTP_HOST: "smtp.example.com",
        SMTP_USER: "user",
        SMTP_PASS: "pass",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(true);
  });

  it("only exposes the code in development when SMTP is unavailable", () => {
    expect(shouldExposeDevResetCode({ NODE_ENV: "development" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(shouldExposeDevResetCode({ NODE_ENV: "test" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(shouldExposeDevResetCode({ NODE_ENV: "production" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(
      shouldExposeDevResetCode({
        NODE_ENV: "development",
        SMTP_HOST: "smtp.example.com",
        SMTP_USER: "user",
        SMTP_PASS: "pass",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(false);
  });
});
