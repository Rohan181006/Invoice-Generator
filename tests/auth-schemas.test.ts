import { describe, expect, it } from "vitest";
import {
  forgotPasswordSchema,
  loginFormSchema,
  loginSchema,
  resetPasswordFormSchema,
  signupFormSchema,
  signupSchema,
  strongPasswordSchema,
  verifyCodeSchema,
} from "@/schemas/auth";

describe("auth schemas", () => {
  it("normalizes email on login schemas", () => {
    const parsed = loginSchema.parse({ email: " User@Example.com ", password: "secret" });
    expect(parsed.email).toBe("user@example.com");

    const formParsed = loginFormSchema.parse({
      email: " User@Example.com ",
      password: "secret",
      rememberMe: true,
    });
    expect(formParsed.rememberMe).toBe(true);
  });

  it("enforces strong password rules across signup and password reset", () => {
    expect(strongPasswordSchema.safeParse("Short1!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("lowercase1!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("UPPERCASE1!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("NoNumber!!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("NoSpecial1").success).toBe(false);
    expect(strongPasswordSchema.safeParse("StrongPass1!").success).toBe(true);
  });

  it("validates matching passwords and legal consent on signupFormSchema", () => {
    const mismatch = signupFormSchema.safeParse({
      companyName: "SR International",
      name: "Rohan",
      email: "rohan@example.com",
      password: "Password1!",
      confirmPassword: "Password2!",
      acceptLegal: true,
    });
    expect(mismatch.success).toBe(false);

    const missingConsent = signupFormSchema.safeParse({
      companyName: "SR International",
      name: "Rohan",
      email: "rohan@example.com",
      password: "Password1!",
      confirmPassword: "Password1!",
      acceptLegal: false,
    });
    expect(missingConsent.success).toBe(false);

    const valid = signupFormSchema.safeParse({
      companyName: "SR International",
      name: "Rohan",
      email: "rohan@example.com",
      password: "Password1!",
      confirmPassword: "Password1!",
      acceptLegal: true,
    });
    expect(valid.success).toBe(true);
  });

  it("keeps server signupSchema compatible when confirmPassword is omitted", () => {
    const valid = signupSchema.safeParse({
      companyName: "SR International",
      name: "Rohan",
      email: "rohan@example.com",
      password: "Password1!",
      acceptLegal: true,
    });
    expect(valid.success).toBe(true);
  });

  it("validates forgot-password, verify-code, and reset-password schemas", () => {
    expect(forgotPasswordSchema.parse({ email: " Alice@Example.COM " }).email).toBe(
      "alice@example.com",
    );
    expect(verifyCodeSchema.safeParse({ email: "a@b.com", code: "12345" }).success).toBe(false);
    expect(verifyCodeSchema.safeParse({ email: "a@b.com", code: "12a456" }).success).toBe(false);
    expect(verifyCodeSchema.safeParse({ email: "a@b.com", code: "042918" }).success).toBe(true);

    expect(
      resetPasswordFormSchema.safeParse({
        password: "NewPassword1!",
        confirmPassword: "Mismatch1!",
      }).success,
    ).toBe(false);
    expect(
      resetPasswordFormSchema.safeParse({
        password: "NewPassword1!",
        confirmPassword: "NewPassword1!",
      }).success,
    ).toBe(true);
  });
});
