import "./setup";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveGoogleUser } from "@/lib/auth/google-account";
import { UserModel } from "@/models/user.model";
import { EmployeeApprovalModel } from "@/models/employee-approval.model";
import { createTenantWithOwner } from "@/services/tenant.service";
import { approveEmployee, beginGoogleLink, finishGoogleLink, listEmployeeAccess, revokeEmployee } from "@/services/access.service";
import { POST as passwordRequest } from "@/app/api/password/request/route";
import { POST as passwordVerify } from "@/app/api/password/verify/route";
import { POST as passwordReset } from "@/app/api/password/reset/route";
import { makeJsonRequest, resetMemoryMongo, startMemoryMongo, stopMemoryMongo } from "./setup";

beforeAll(async () => { await startMemoryMongo(); await Promise.all([UserModel.init(), EmployeeApprovalModel.init()]); });
beforeEach(async () => {
  await resetMemoryMongo();
  vi.stubEnv("DEPLOYMENT_MODE", "PUBLIC");
  vi.stubEnv("APPROVED_OWNER_EMAILS", "owner@gmail.com");
  vi.stubEnv("AUTH_GOOGLE_ONLY", "false");
});
afterEach(() => vi.unstubAllEnvs());
afterAll(stopMemoryMongo);

const profile = (email: string, sub: string, hd?: string) => ({
  providerAccountId: sub, profile: { email, sub, email_verified: true, ...(hd ? { hd } : {}) },
});

describe("Google-only access and migration", () => {
  it("rejects unknown users, untrusted email and subject mismatch", async () => {
    expect(await resolveGoogleUser(profile("unknown@gmail.com", "unknown"))).toBeNull();
    expect(await resolveGoogleUser(profile("owner@gmail.com", "owner"))).not.toBeNull();
    expect(await resolveGoogleUser({ ...profile("other@gmail.com", "x"), providerAccountId: "y" })).toBeNull();
    vi.stubEnv("APPROVED_OWNER_EMAILS", "owner@company.in");
    expect(await resolveGoogleUser(profile("owner@company.in", "third-party"))).toBeNull();
    expect(await resolveGoogleUser(profile("owner@company.in", "workspace", "company.in"))).not.toBeNull();
  });

  it("requires authenticated password proof before linking without changing membership", async () => {
    const { owner, tenant } = await createTenantWithOwner({
      companyName: "Legacy", name: "Owner", email: "legacy@example.com", password: "Password1!",
    });
    expect(await resolveGoogleUser(profile("legacy@example.com", "legacy-sub"))).toBeNull();
    await expect(beginGoogleLink(owner._id.toString(), "incorrect")).rejects.toThrow();
    const token = await beginGoogleLink(owner._id.toString(), "Password1!");
    expect(await finishGoogleLink(token, "legacy-sub", "000000000000000000000001")).toBeNull();
    const linked = await finishGoogleLink(token, "legacy-sub", owner._id.toString());
    expect(linked?._id.toString()).toBe(owner._id.toString());
    expect(linked?.tenantId?.toString()).toBe(tenant._id.toString());
    expect(await finishGoogleLink(token, "another-sub", owner._id.toString())).toBeNull();
    const login = await resolveGoogleUser(profile("changed@gmail.com", "legacy-sub"));
    expect(login?.id).toBe(owner._id.toString());
    expect(login?.role).toBe("OWNER");
  });

  it("rejects linking after session revocation", async () => {
    const { owner } = await createTenantWithOwner({
      companyName: "Legacy", name: "Owner", email: "legacy@example.com", password: "Password1!",
    });
    const token = await beginGoogleLink(owner._id.toString(), "Password1!");
    await UserModel.updateOne({ _id: owner._id }, { $inc: { sessionVersion: 1 } });
    expect(await finishGoogleLink(token, "sub", owner._id.toString())).toBeNull();
  });

  it("limits approval and revocation to tenant staff and revokes sessions", async () => {
    const tenantId = "100000000000000000000001";
    const other = { tenantId: "100000000000000000000002", userId: "100000000000000000000003", role: "ADMIN" as const };
    const admin = { ...other, tenantId };
    await expect(approveEmployee({ ...admin, role: "STAFF" }, "staff@gmail.com")).rejects.toThrow();
    await approveEmployee(admin, "staff@gmail.com");
    const pending = await listEmployeeAccess(admin);
    await expect(revokeEmployee(other, pending.pending[0]!.id, true)).rejects.toThrow();
    const staff = await resolveGoogleUser(profile("staff@gmail.com", "staff-sub"));
    expect(staff?.tenantId).toBe(tenantId);
    expect(staff?.role).toBe("STAFF");
    await expect(revokeEmployee(other, staff!.id, false)).rejects.toThrow();
    await revokeEmployee(admin, staff!.id, false);
    expect(await resolveGoogleUser(profile("staff@gmail.com", "staff-sub"))).toBeNull();
    expect((await UserModel.findById(staff!.id))?.sessionVersion).toBe(1);
  });

  it("retires password recovery when the switch is enabled", async () => {
    vi.stubEnv("AUTH_GOOGLE_ONLY", "true");
    const request = () => makeJsonRequest("http://localhost:3000/api/password/request", "POST", {});
    expect((await passwordRequest(request())).status).toBe(410);
    expect((await passwordVerify(request())).status).toBe(410);
    expect((await passwordReset(request())).status).toBe(410);
  });
});
