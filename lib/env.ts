import { z } from "zod";
import { isPdfRenderOrigin } from "./pdf/origin";

export type DeploymentMode = "PUBLIC" | "PRIVATE";

const PLACEHOLDER_TOKENS = [
  "replace-with-a-random-32-byte-secret",
  "changeme",
  "[[",
] as const;

function hasPlaceholderValue(val: string | undefined): boolean {
  if (!val) return false;
  const lower = val.toLowerCase();
  return PLACEHOLDER_TOKENS.some((token) => lower.includes(token));
}

const deploymentModeSchema = z.enum(["PUBLIC", "PRIVATE"]).default("PUBLIC");
const authSecretSchema = z
  .string()
  .min(16, "AUTH_SECRET must be at least 16 characters")
  .refine((val) => !hasPlaceholderValue(val), "AUTH_SECRET still contains a placeholder value");

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).optional(),
  DEPLOYMENT_MODE: deploymentModeSchema,
  ALLOWED_EMAILS: z.string().optional(),
  MAINTENANCE_MODE: z.enum(["true", "false"]).optional(),
  MONGODB_URI: z
    .string()
    .trim()
    .min(1, "MONGODB_URI is required")
    .refine(
      (val) => val.startsWith("mongodb://") || val.startsWith("mongodb+srv://"),
      "MONGODB_URI must start with mongodb:// or mongodb+srv://",
    )
    .refine((val) => !hasPlaceholderValue(val), "MONGODB_URI still contains a placeholder value"),
  AUTH_SECRET: authSecretSchema,
  AUTH_URL: z.string().trim().url("AUTH_URL must be a valid URL").optional(),
  PDF_RENDER_ORIGIN: z.string().refine(isPdfRenderOrigin, "Expected an HTTP(S) origin").optional(),
  NEXT_PUBLIC_APP_URL: z
    .string()
    .trim()
    .url("NEXT_PUBLIC_APP_URL must be a valid URL")
    .optional(),
  AUTH_GOOGLE_ID: z.string().trim().optional(),
  AUTH_GOOGLE_SECRET: z.string().trim().optional(),
  GOOGLE_DRIVE_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_DRIVE_CLIENT_SECRET: z.string().trim().optional(),
  GOOGLE_DRIVE_REDIRECT_URI: z.string().trim().url("GOOGLE_DRIVE_REDIRECT_URI must be a valid URL").optional(),
  GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY: z.string().trim().optional(),
  DRIVE_PDF_WORKER_SECRET: z
    .string()
    .trim()
    .min(32, "DRIVE_PDF_WORKER_SECRET must be at least 32 characters")
    .refine((val) => !hasPlaceholderValue(val), "DRIVE_PDF_WORKER_SECRET still contains a placeholder value")
    .optional(),
  SMTP_HOST: z.string().trim().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_USER: z.string().trim().optional(),
  SMTP_PASS: z.string().trim().optional(),
  EMAIL_FROM: z.string().trim().optional(),
});

export function getDeploymentMode(env: NodeJS.ProcessEnv = process.env): DeploymentMode {
  const parsed = deploymentModeSchema.safeParse(env.DEPLOYMENT_MODE?.trim().toUpperCase());
  if (!parsed.success) {
    throw new Error("Invalid server environment configuration: DEPLOYMENT_MODE must be PUBLIC or PRIVATE");
  }
  return parsed.data;
}

function readAuthSecret(env: NodeJS.ProcessEnv): string {
  return env.AUTH_SECRET?.trim() || env.NEXTAUTH_SECRET?.trim() || "";
}

export function getConfiguredAuthSecret(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const parsed = authSecretSchema.safeParse(readAuthSecret(env));
  return parsed.success ? parsed.data : undefined;
}

export function isPrivateDeployment(env: NodeJS.ProcessEnv = process.env): boolean {
  return getDeploymentMode(env) === "PRIVATE";
}

export function isMaintenanceMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.MAINTENANCE_MODE?.trim().toLowerCase() === "true";
}

export function getAllowedEmails(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = env.ALLOWED_EMAILS ?? "";
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

export function isEmailAllowedForDeployment(
  email: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!isPrivateDeployment(env)) {
    return true;
  }
  const allowed = getAllowedEmails(env);
  if (allowed.length === 0) {
    return false;
  }
  return allowed.includes(email.trim().toLowerCase());
}

/**
 * Validates required runtime environment variables using Zod.
 * Throws an actionable error if required config is missing or still uses placeholder defaults.
 */
export function validateServerEnv(env: NodeJS.ProcessEnv = process.env): void {
  const candidate = {
    NODE_ENV: env.NODE_ENV?.trim() || undefined,
    DEPLOYMENT_MODE: env.DEPLOYMENT_MODE?.trim().toUpperCase(),
    ALLOWED_EMAILS: env.ALLOWED_EMAILS,
    MAINTENANCE_MODE: env.MAINTENANCE_MODE?.trim().toLowerCase() || undefined,
    MONGODB_URI: env.MONGODB_URI,
    AUTH_SECRET: readAuthSecret(env),
    AUTH_URL: env.AUTH_URL?.trim() || undefined,
    PDF_RENDER_ORIGIN: env.PDF_RENDER_ORIGIN?.trim() || undefined,
    NEXT_PUBLIC_APP_URL: env.NEXT_PUBLIC_APP_URL?.trim() || undefined,
    AUTH_GOOGLE_ID: env.AUTH_GOOGLE_ID,
    AUTH_GOOGLE_SECRET: env.AUTH_GOOGLE_SECRET,
    GOOGLE_DRIVE_CLIENT_ID: env.GOOGLE_DRIVE_CLIENT_ID,
    GOOGLE_DRIVE_CLIENT_SECRET: env.GOOGLE_DRIVE_CLIENT_SECRET,
    GOOGLE_DRIVE_REDIRECT_URI: env.GOOGLE_DRIVE_REDIRECT_URI?.trim() || undefined,
    GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY: env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY,
    DRIVE_PDF_WORKER_SECRET: env.DRIVE_PDF_WORKER_SECRET?.trim() || undefined,
    SMTP_HOST: env.SMTP_HOST,
    SMTP_PORT: env.SMTP_PORT?.trim() || undefined,
    SMTP_USER: env.SMTP_USER,
    SMTP_PASS: env.SMTP_PASS,
    EMAIL_FROM: env.EMAIL_FROM,
  };

  const parsed = serverEnvSchema.safeParse(candidate);
  if (!parsed.success) {
    const messages = parsed.error.issues.map(
      (issue) => `  - ${issue.path.join(".") || "env"}: ${issue.message}`,
    );
    throw new Error(`Invalid server environment configuration:\n${messages.join("\n")}`);
  }

  const hasGoogleId = Boolean(parsed.data.AUTH_GOOGLE_ID);
  const hasGoogleSecret = Boolean(parsed.data.AUTH_GOOGLE_SECRET);
  if (hasGoogleId !== hasGoogleSecret) {
    throw new Error(
      "Invalid server environment configuration:\n  - AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET must both be set when configuring Google OAuth",
    );
  }

  const driveValues = [
    parsed.data.GOOGLE_DRIVE_CLIENT_ID,
    parsed.data.GOOGLE_DRIVE_CLIENT_SECRET,
    parsed.data.GOOGLE_DRIVE_REDIRECT_URI,
    parsed.data.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY,
  ];
  if (driveValues.some(Boolean) && !driveValues.every(Boolean)) {
    throw new Error(
      "Invalid server environment configuration:\n  - GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REDIRECT_URI, and GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY must all be set together",
    );
  }
  if (driveValues.every(Boolean)) {
    const key = parsed.data.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY ?? "";
    const decodedKey = Buffer.from(key, "base64");
    const canonicalKey = decodedKey.toString("base64").replace(/=+$/, "");
    if (
      decodedKey.length !== 32 ||
      canonicalKey !== key.replace(/=+$/, "") ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(key) ||
      hasPlaceholderValue(key)
    ) {
      throw new Error(
        "Invalid server environment configuration:\n  - GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key",
      );
    }
    if (!parsed.data.DRIVE_PDF_WORKER_SECRET) {
      throw new Error(
        "Invalid server environment configuration:\n  - DRIVE_PDF_WORKER_SECRET must be set when configuring Google Drive uploads",
      );
    }
  }

  const smtpParts = [
    Boolean(parsed.data.SMTP_HOST),
    Boolean(parsed.data.SMTP_USER),
    Boolean(parsed.data.SMTP_PASS),
  ];
  if (smtpParts.some(Boolean) && !smtpParts.every(Boolean)) {
    throw new Error(
      "Invalid server environment configuration:\n  - SMTP_HOST, SMTP_USER, and SMTP_PASS must all be set together when configuring SMTP",
    );
  }
  if (hasPlaceholderValue(parsed.data.SMTP_PASS) || hasPlaceholderValue(parsed.data.SMTP_USER)) {
    throw new Error(
      "Invalid server environment configuration:\n  - SMTP credentials still contain a placeholder value",
    );
  }

  if (parsed.data.DEPLOYMENT_MODE === "PRIVATE") {
    const emails = getAllowedEmails(env);
    if (emails.length === 0) {
      throw new Error(
        "Invalid server environment configuration:\n  - ALLOWED_EMAILS must contain at least one email address when DEPLOYMENT_MODE=PRIVATE",
      );
    }
    const emailValidator = z.email();
    const invalid = emails.filter((e) => !emailValidator.safeParse(e).success);
    if (invalid.length > 0) {
      throw new Error(
        "Invalid server environment configuration:\n  - ALLOWED_EMAILS contains an invalid email address",
      );
    }
  }
}

const globalForEnvCheck = globalThis as typeof globalThis & {
  __startupEnvInvalidKeys?: string[];
};

/**
 * Extracts only the affected variable names (never secret values) from a
 * validateServerEnv() error message for safe health diagnostics.
 */
export function extractInvalidEnvKeys(message: string): string[] {
  const keys = new Set<string>();
  for (const match of message.matchAll(/\b([A-Z][A-Z0-9_]{2,})\b/g)) {
    if (match[1]) {
      keys.add(match[1]);
    }
  }
  return Array.from(keys);
}

export function checkServerEnvSafe(): { ok: boolean; invalidKeys: string[] } {
  try {
    validateServerEnv();
    globalForEnvCheck.__startupEnvInvalidKeys = [];
    return { ok: true, invalidKeys: [] };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const invalidKeys = extractInvalidEnvKeys(msg);
    globalForEnvCheck.__startupEnvInvalidKeys = invalidKeys;
    return { ok: false, invalidKeys };
  }
}

export function getStartupEnvInvalidKeys(): string[] {
  return globalForEnvCheck.__startupEnvInvalidKeys ?? [];
}
