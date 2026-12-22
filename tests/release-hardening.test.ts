import { execFileSync } from "node:child_process";
import path from "node:path";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest, type NextFetchEvent } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "../instrumentation";
import proxy, { config as proxyConfig } from "../proxy";
import {
  getAllowedEmails,
  getDeploymentMode,
  isEmailAllowedForDeployment,
  isMaintenanceMode,
  validateServerEnv,
} from "@/lib/env";
import { signPdfRenderToken } from "@/lib/pdf/token";

vi.mock("next-auth", () => ({ default: () => ({ auth: () => {
  throw new Error("Maintenance responses must not call Auth.js");
} }) }));

afterEach(() => vi.unstubAllEnvs());

describe("Deployment mode, allowlist, env Zod validation, and maintenance switch", () => {
  it("rejects an unknown deployment mode", () => {
    expect(() => getDeploymentMode({ NODE_ENV: "test", DEPLOYMENT_MODE: "UNKNOWN" })).toThrow(/DEPLOYMENT_MODE/);
  });

  it("rejects a render origin that is not an HTTP origin", () => {
    expect(() => validateServerEnv({
      NODE_ENV: "test",
      MONGODB_URI: "mongodb://127.0.0.1:27017/invoice-saas",
      AUTH_SECRET: "fixture-runtime-secret-long-enough",
      PDF_RENDER_ORIGIN: "file:///invoice-studio",
    })).toThrow(/PDF_RENDER_ORIGIN/);
  });

  it("does not sign an invoice render grant without a configured key", () => {
    vi.stubEnv("AUTH_SECRET", undefined);
    vi.stubEnv("NEXTAUTH_SECRET", undefined);
    expect(() => signPdfRenderToken({
      tenantId: "100000000000000000000001",
      userId: "100000000000000000000002",
      role: "OWNER",
    }, "100000000000000000000003")).toThrow(/signing.*configured/i);
  });

  it("uses the validated legacy auth key when the primary value is blank", async () => {
    vi.stubEnv("AUTH_SECRET", "  ");
    vi.stubEnv("NEXTAUTH_SECRET", "legacy-runtime-key-for-fixture");
    vi.resetModules();
    const { authConfig } = await import("@/lib/auth/config");
    expect(authConfig.secret).toBe("legacy-runtime-key-for-fixture");
  });

  it("aborts production startup on missing runtime configuration", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NEXT_PHASE", undefined);
    vi.stubEnv("STRICT_STARTUP_ENV", undefined);
    vi.stubEnv("MONGODB_URI", undefined);
    vi.stubEnv("AUTH_SECRET", undefined);
    vi.stubEnv("NEXTAUTH_SECRET", undefined);
    await expect(register()).rejects.toThrow(/AUTH_SECRET/);
  });

  it("blocks auth and password operations during maintenance while leaving health reachable", async () => {
    vi.stubEnv("MAINTENANCE_MODE", "true");
    const matches = (url: string) => unstable_doesMiddlewareMatch({
      config: proxyConfig, nextConfig: {}, url,
    });

    for (const [method, route] of [
      ["POST", "/api/auth/signup"],
      ["POST", "/api/password/reset"],
      ["GET", "/api/auth/callback/google"],
    ] as const) {
      expect(matches(route), route).toBe(true);
      const response = await proxy(new NextRequest(`http://localhost:3000${route}`, { method }), {} as NextFetchEvent);
      expect(response.status).toBe(503);
      expect(response.headers.get("retry-after")).toBe("300");
    }
    expect(matches("/api/health")).toBe(false);
  });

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
