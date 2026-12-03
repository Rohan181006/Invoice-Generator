import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .pipe(z.email("Enter a valid email address"))
  .transform((value) => value.toLowerCase());

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password is too long")
  .regex(/[A-Z]/, "Password must contain an uppercase letter")
  .regex(/[a-z]/, "Password must contain a lowercase letter")
  .regex(/[0-9]/, "Password must contain a number")
  .regex(/[^A-Za-z0-9]/, "Password must contain a special character");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(72),
});

export const loginFormSchema = loginSchema.extend({
  rememberMe: z.boolean().optional(),
});

const baseSignupFields = {
  companyName: z.string().trim().min(2, "Enter your company name").max(200),
  name: z.string().trim().min(2, "Enter your full name").max(80),
  email: emailSchema,
  password: strongPasswordSchema,
  acceptLegal: z
    .boolean()
    .refine((val) => val === true, "You must agree to the Terms and Conditions and Privacy Policy"),
};

export const signupSchema = z
  .object({
    ...baseSignupFields,
    confirmPassword: z.string().optional(),
  })
  .refine(
    (data) => data.confirmPassword === undefined || data.password === data.confirmPassword,
    {
      message: "Passwords do not match",
      path: ["confirmPassword"],
    },
  );

export const signupFormSchema = z
  .object({
    ...baseSignupFields,
    confirmPassword: z.string().min(1, "Confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const verifyCodeSchema = z.object({
  email: emailSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit verification code"),
});

export const resetPasswordSchema = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z.string().optional(),
  })
  .refine(
    (data) => data.confirmPassword === undefined || data.password === data.confirmPassword,
    {
      message: "Passwords do not match",
      path: ["confirmPassword"],
    },
  );

export const resetPasswordFormSchema = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type LoginInput = z.output<typeof loginSchema>;
export type LoginFormValues = z.output<typeof loginFormSchema>;
export type SignupInput = z.output<typeof signupSchema>;
export type SignupFormValues = z.output<typeof signupFormSchema>;
export type ForgotPasswordInput = z.output<typeof forgotPasswordSchema>;
export type VerifyCodeInput = z.output<typeof verifyCodeSchema>;
export type ResetPasswordInput = z.output<typeof resetPasswordSchema>;
export type ResetPasswordFormValues = z.output<typeof resetPasswordFormSchema>;
