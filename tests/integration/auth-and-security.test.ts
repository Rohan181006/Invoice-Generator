import "./setup";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Types } from "mongoose";
import { POST as signupHandler } from "@/app/api/auth/signup/route";
import { POST as requestSignupCode } from "@/app/api/auth/signup/verification/route";
import { GET as listInvoicesHandler, POST as createInvoiceHandler } from "@/app/api/invoices/route";
import { POST as finalizeInvoiceHandler } from "@/app/api/invoices/[id]/finalize/route";
import { PATCH as patchCompanyHandler } from "@/app/api/company/profile/route";
import { POST as passwordRequestHandler } from "@/app/api/password/request/route";
import { POST as passwordVerifyHandler } from "@/app/api/password/verify/route";
import { POST as passwordResetHandler } from "@/app/api/password/reset/route";
import { resetRateLimit } from "@/lib/auth/rate-limit";
import { setEmailHookForTest, type SendEmailInput } from "@/lib/email";
import { getUserSessionState } from "@/lib/auth/session-state";
import { PasswordResetRequestModel, PasswordResetTokenModel } from "@/models/password-reset.model";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";
import { createTenantWithOwner } from "@/services/tenant.service";
import { completePasswordReset, generateRawResetToken, hashResetToken } from "@/services/password-reset.service";
import { VALID_COMPANY_FIXTURE } from "../fixtures/invoice-fixtures";
import {
  makeJsonRequest,
  resetDefaultHeadersAndCookies,
  resetMemoryMongo,
  setRequestCookie,
  setRequestHeaders,
  setSessionIdentity,
  startMemoryMongo,
  stopMemoryMongo,
} from "./setup";

const sentEmails: SendEmailInput[] = [];

beforeAll(async () => {
  await startMemoryMongo();
});

beforeEach(async () => {
  await resetMemoryMongo();
  resetDefaultHeadersAndCookies();
  setSessionIdentity(null);
  sentEmails.length = 0;
  setEmailHookForTest((msg) => {
    sentEmails.push(msg);
  });
  await Promise.all([
    resetRateLimit("signup:127.0.0.1"),
    resetRateLimit("signup:unknown"),
    resetRateLimit("signup-ip:127.0.0.1"),
    resetRateLimit("signup-ip:unknown"),
    resetRateLimit("signup-verification:127.0.0.1"),
    resetRateLimit("signup-verification:unknown"),
    resetRateLimit("pw-request-ip:127.0.0.1"),
    resetRateLimit("pw-verify-ip:127.0.0.1"),
    resetRateLimit("pw-reset-ip:127.0.0.1"),
  ]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  setEmailHookForTest(null);
  await stopMemoryMongo();
});

describe("Auth integration, RBAC, CSRF, NoSQL injection, and OWASP API checks", () => {
  it("retires public password registration endpoints", async () => {
    expect((await signupHandler()).status).toBe(410);
    expect((await requestSignupCode()).status).toBe(410);
    expect(await UserModel.countDocuments()).toBe(0);
    expect(await TenantModel.countDocuments()).toBe(0);
  });

  it("can retry a verified password reset after a password write fails", async () => {
    const { owner } = await createTenantWithOwner({
      companyName: "Reset Retry Corp", name: "QA Owner", email: "reset.retry@example.com", password: "Password1!",
    });
    const rawToken = generateRawResetToken();
    await PasswordResetTokenModel.create({
      userId: owner._id, email: owner.email, tokenHash: hashResetToken(rawToken), expiresAt: new Date(Date.now() + 60_000),
    });
    const credentials = { rawToken, password: "NewPassword1!" };
    const failWrite = vi.spyOn(UserModel, "updateOne").mockRejectedValueOnce(new Error("Temporary password write failure"));
    await expect(completePasswordReset(credentials)).rejects.toThrow("Temporary password write failure");
    failWrite.mockRestore();
    await expect(completePasswordReset(credentials)).resolves.toEqual({ userId: owner._id.toString() });
    await expect(completePasswordReset(credentials)).rejects.toThrow(/invalid or expired/i);
    expect((await UserModel.findById(owner._id).lean())?.sessionVersion).toBe(1);
  });

  it("cannot commit a reset after a newer verification becomes active", async () => {
    const { owner } = await createTenantWithOwner({
      companyName: "Reset Generation", name: "QA Owner", email: "generation@example.test", password: "Password1!",
    });
    const newToken = () => {
      const raw = generateRawResetToken();
      return { raw, userId: owner._id, email: owner.email, tokenHash: hashResetToken(raw), expiresAt: new Date(Date.now() + 60_000) };
    };
    const first = newToken();
    await PasswordResetTokenModel.create(first);
    const write = UserModel.updateOne.bind(UserModel);
    let release!: () => void;
    let started!: () => void;
    const interrupted = new Promise<void>((resolve) => { started = resolve; });
    const hold = new Promise<void>((resolve) => { release = resolve; });
    const blockedWrite = vi.spyOn(UserModel, "updateOne").mockImplementationOnce((...args) => {
      const query = write(...args);
      const execute = query.exec.bind(query);
      query.exec = async () => {
        started();
        await hold;
        return execute();
      };
      return query;
    });
    const olderReset = completePasswordReset({ rawToken: first.raw, password: "PriorPassword1!" });
    // Capture the outcome before releasing the blocked request.
    const olderOutcome = olderReset.then(() => "committed", () => "superseded");
    const second = newToken();
    try {
      await Promise.race([interrupted, olderReset]);
      const current = await PasswordResetTokenModel.create(second);
      await UserModel.collection.updateOne({ _id: owner._id }, { $set: { passwordResetTokenId: current._id } });
    } finally {
      release();
      blockedWrite.mockRestore();
    }
    expect(await olderOutcome).toBe("superseded");
    await expect(completePasswordReset({ rawToken: second.raw, password: "CurrentPassword1!" })).resolves.toEqual({ userId: owner._id.toString() });
  });

  it("enforces forgot-password enumeration parity, lockouts, single-use tokens, sessionVersion invalidation, and rate limits", async () => {
    await createTenantWithOwner({
      companyName: "Reset Corp",
      name: "Alice",
      email: "alice@example.com",
      password: "Password1!",
    });

    const tUnknown0 = performance.now();
    const unknownRes = await passwordRequestHandler(
      makeJsonRequest("http://localhost:3000/api/password/request", "POST", {
        email: "missing@example.com",
      }),
    );
    const tUnknown = performance.now() - tUnknown0;

    const tKnown0 = performance.now();
    const knownRes = await passwordRequestHandler(
      makeJsonRequest("http://localhost:3000/api/password/request", "POST", {
        email: "alice@example.com",
      }),
    );
    const tKnown = performance.now() - tKnown0;

    expect(unknownRes.status).toBe(200);
    expect(knownRes.status).toBe(200);
    expect(await unknownRes.json()).toEqual(await knownRes.json());
    expect(Math.abs(tUnknown - tKnown)).toBeLessThan(1000);

    const code = sentEmails[0]?.text.match(/Verification code:\s*(\d{6})/)?.[1] ?? "";
    expect(code).toMatch(/^\d{6}$/);

    // 5 wrong attempts lock the request
    const wrongCode = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i += 1) {
      const bad = await passwordVerifyHandler(
        makeJsonRequest("http://localhost:3000/api/password/verify", "POST", {
          email: "alice@example.com",
          code: wrongCode,
        }),
      );
      expect(bad.status).toBe(400);
    }
    const lockedGood = await passwordVerifyHandler(
      makeJsonRequest("http://localhost:3000/api/password/verify", "POST", {
        email: "alice@example.com",
        code,
      }),
    );
    expect(lockedGood.status).toBe(400);

    // Issue fresh code after clearing cooldown timestamp (bypass mongoose immutable createdAt)
    await PasswordResetRequestModel.collection.updateMany(
      {},
      { $set: { createdAt: new Date(Date.now() - 120_000) } },
    );
    await passwordRequestHandler(
      makeJsonRequest("http://localhost:3000/api/password/request", "POST", {
        email: "alice@example.com",
      }),
    );
    const freshCode = sentEmails.at(-1)?.text.match(/Verification code:\s*(\d{6})/)?.[1] ?? "";
    const verifyOk = await passwordVerifyHandler(
      makeJsonRequest("http://localhost:3000/api/password/verify", "POST", {
        email: "alice@example.com",
        code: freshCode,
      }),
    );
    expect(verifyOk.status).toBe(200);
    const setCookieHeader = verifyOk.headers.get("set-cookie") ?? "";
    expect(setCookieHeader.toLowerCase()).toContain("httponly");
    expect(setCookieHeader.toLowerCase()).toContain("samesite=lax");
    const tokenValue = /pw_reset_token=([^;]+)/.exec(setCookieHeader)?.[1] ?? "";
    expect(tokenValue).toBeTruthy();

    setRequestCookie("pw_reset_token", tokenValue);
    const resetOk = await passwordResetHandler(
      makeJsonRequest("http://localhost:3000/api/password/reset", "POST", {
        password: "ResetStrongPassword1!",
        confirmPassword: "ResetStrongPassword1!",
      }),
    );
    expect(resetOk.status).toBe(200);

    // Single-use token replay must fail
    const replay = await passwordResetHandler(
      makeJsonRequest("http://localhost:3000/api/password/reset", "POST", {
        password: "AnotherPassword1!",
        confirmPassword: "AnotherPassword1!",
      }),
    );
    expect(replay.status).toBe(400);

    // Session version incremented in DB
    const userDoc = await UserModel.findOne({ email: "alice@example.com" }).lean();
    const state = await getUserSessionState(userDoc!._id.toString(), { bypassCache: true });
    expect(state?.sessionVersion).toBe(1);

    // Rate limit (IP 10 per 15 min) triggers 429
    let got429 = false;
    for (let i = 0; i < 12; i += 1) {
      const r = await passwordRequestHandler(
        makeJsonRequest("http://localhost:3000/api/password/request", "POST", {
          email: `flood${i}@example.com`,
        }),
      );
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });

  it("blocks unauthenticated callers, CSRF cross-origin requests, NoSQL injection payloads, and STAFF privilege escalation", async () => {
    // Unauthenticated access -> 401
    expect((await listInvoicesHandler(new NextRequest("http://localhost:3000/api/invoices"))).status).toBe(401);

    const { tenant } = await createTenantWithOwner({
      companyName: "RBAC Co",
      name: "Owner",
      email: "owner@rbac.in",
      password: "Password1!",
    });
    const staff = await UserModel.create({
      tenantId: tenant._id,
      name: "Staff Member",
      email: "staff@rbac.in",
      passwordHash: "hash",
      authProviders: ["credentials"],
      role: "STAFF",
      isActive: true,
    });

    setSessionIdentity({
      id: staff._id.toString(),
      tenantId: tenant._id.toString(),
      role: "STAFF",
    });

    // STAFF cannot update company profile or finalize an invoice (403)
    const staffCompany = await patchCompanyHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", {
        ...VALID_COMPANY_FIXTURE,
        name: "Hacked",
      }),
    );
    expect(staffCompany.status).toBe(403);

    const staffFinalize = await finalizeInvoiceHandler(
      makeJsonRequest(`http://localhost:3000/api/invoices/${new Types.ObjectId().toString()}/finalize`, "POST"),
      { params: Promise.resolve({ id: new Types.ObjectId().toString() }) },
    );
    expect(staffFinalize.status).toBe(403);

    // STAFF calling PATCH /api/company/profile with incomplete payload must get 403 before 400 validation
    const staffMalformedCompany = await patchCompanyHandler(
      makeJsonRequest("http://localhost:3000/api/company/profile", "PATCH", { name: "Hacked" }),
    );
    expect(staffMalformedCompany.status).toBe(403);

    // Cross-origin CSRF rejected (403)
    setRequestHeaders({ origin: "https://evil.attacker.com", host: "localhost:3000" });
    const csrfRes = await createInvoiceHandler(
      makeJsonRequest("http://localhost:3000/api/invoices", "POST", {}),
    );
    expect(csrfRes.status).toBe(403);
    resetDefaultHeadersAndCookies();

    // NoSQL operator injection in search/filter returns safe empty or 400 validation, never leaks
    const nosqlSearch = await listInvoicesHandler(
      new NextRequest("http://localhost:3000/api/invoices?search=%7B%22%24ne%22%3Anull%7D"),
    );
    expect(nosqlSearch.status).toBe(200);
    expect((await nosqlSearch.json()).items).toEqual([]);

    const nosqlRecipient = await listInvoicesHandler(
      new NextRequest("http://localhost:3000/api/invoices?recipientId=%7B%22%24ne%22%3Anull%7D"),
    );
    expect(nosqlRecipient.status).toBe(400);
  });
});
