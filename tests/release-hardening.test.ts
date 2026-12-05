import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  getAllowedEmails,
  getDeploymentMode,
  isEmailAllowedForDeployment,
  isMaintenanceMode,
  validateServerEnv,
} from "@/lib/env";

describe("Deployment mode, allowlist, env Zod validation, and maintenance switch", () => {
  it("validates required production env vars and rejects placeholder secrets", () => {
    expect(() =>
      validateServerEnv({
        NODE_ENV: "production",
        MONGODB_URI: "mongodb://127.0.0.1:27017/invoice-saas",
        AUTH_SECRET: "replace-with-a-random-32-byte-secret",
      } as unknown as NodeJS.ProcessEnv),
    ).toThrow(/placeholder/i);

    expect(() =>
      validateServerEnv({
        NODE_ENV: "production",
        MONGODB_URI: "",
        AUTH_SECRET: "a-sufficiently-long-production-secret-1234",
      } as unknown as NodeJS.ProcessEnv),
    ).toThrow(/MONGODB_URI/i);

    expect(() =>
      validateServerEnv({
        NODE_ENV: "production",
        MONGODB_URI: "mongodb://127.0.0.1:27017/invoice-saas",
        AUTH_SECRET: "a-sufficiently-long-production-secret-1234",
        DEPLOYMENT_MODE: "PRIVATE",
        ALLOWED_EMAILS: "",
      } as unknown as NodeJS.ProcessEnv),
    ).toThrow(/ALLOWED_EMAILS/i);

    expect(() =>
      validateServerEnv({
        NODE_ENV: "production",
        MONGODB_URI: "mongodb://127.0.0.1:27017/invoice-saas",
        AUTH_SECRET: "a-sufficiently-long-production-secret-1234",
        SMTP_HOST: "smtp.example.com",
        SMTP_USER: "",
        SMTP_PASS: "",
      } as unknown as NodeJS.ProcessEnv),
    ).toThrow(/SMTP_HOST/i);

    expect(() =>
      validateServerEnv({
        NODE_ENV: "production",
        MONGODB_URI: "mongodb://127.0.0.1:27017/invoice-saas",
        AUTH_SECRET: "a-sufficiently-long-production-secret-1234",
        DEPLOYMENT_MODE: "PRIVATE",
        ALLOWED_EMAILS: "owner@company.in, staff@company.in",
        MAINTENANCE_MODE: "",
        SMTP_PORT: " ",
      } as unknown as NodeJS.ProcessEnv),
    ).not.toThrow();
  });

  it("enforces ALLOWED_EMAILS only when DEPLOYMENT_MODE=PRIVATE", () => {
    const publicEnv = { DEPLOYMENT_MODE: "PUBLIC" } as unknown as NodeJS.ProcessEnv;
    expect(getDeploymentMode(publicEnv)).toBe("PUBLIC");
    expect(isEmailAllowedForDeployment("anyone@gmail.com", publicEnv)).toBe(true);

    const privateEnv = {
      DEPLOYMENT_MODE: "PRIVATE",
      ALLOWED_EMAILS: " Owner@Company.IN , accounts@company.in ",
    } as unknown as NodeJS.ProcessEnv;
    expect(getDeploymentMode(privateEnv)).toBe("PRIVATE");
    expect(getAllowedEmails(privateEnv)).toEqual(["owner@company.in", "accounts@company.in"]);
    expect(isEmailAllowedForDeployment("owner@company.in", privateEnv)).toBe(true);
    expect(isEmailAllowedForDeployment("intruder@gmail.com", privateEnv)).toBe(false);
  });

  it("reads MAINTENANCE_MODE flag cleanly and skips placeholder gate in PRIVATE mode", () => {
    expect(isMaintenanceMode({ MAINTENANCE_MODE: "true" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(isMaintenanceMode({ MAINTENANCE_MODE: "false" } as unknown as NodeJS.ProcessEnv)).toBe(false);

    const scriptPath = path.join(process.cwd(), "scripts", "check-legal-placeholders.mjs");
    expect(() =>
      execFileSync(process.execPath, [scriptPath], {
        env: { ...process.env, DEPLOYMENT_MODE: "PRIVATE", ALLOW_LEGAL_PLACEHOLDERS: "0" },
        stdio: "pipe",
      }),
    ).not.toThrow();
  });
});
