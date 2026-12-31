import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/lib/errors";

type StoredUser = {
  _id: Types.ObjectId;
  tenantId?: Types.ObjectId;
  name: string;
  email: string;
  passwordHash?: string;
  authProviders: string[];
  googleId?: string;
  avatarUrl?: string;
  emailVerified?: Date;
  sessionVersion: number;
  onboardingComplete: boolean;
  role: "OWNER" | "ADMIN" | "STAFF";
  isActive: boolean;
  lastLoginAt?: Date;
};

type StoredTenant = {
  _id: Types.ObjectId;
  name: string;
  companyProfile: Record<string, unknown>;
  onboardingCompleted: boolean;
};

const mem = vi.hoisted(() => ({
  users: [] as StoredUser[],
  tenants: [] as StoredTenant[],
  authSession: null as { user: Record<string, unknown> } | null,
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/services/audit.service", () => ({
  writeAuditLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/auth/session-state", () => ({
  invalidateUserSessionCache: vi.fn(),
  getUserSessionState: vi.fn(),
}));

vi.mock("@/lib/auth/auth", () => ({
  auth: async () => mem.authSession,
}));

vi.mock("@/models/user.model", () => ({
  UserModel: {
    findOne: (filter: Record<string, unknown>) => {
      const user = mem.users.find((u) => u.email === filter.email) ?? null;
      // Support both `await UserModel.findOne(...)` and `.select(...)` chains.
      const query = {
        select: () => query,
        then: (onFulfilled: (value: StoredUser | null) => unknown, onRejected?: (reason: unknown) => unknown) =>
          Promise.resolve(user).then(onFulfilled, onRejected),
      };
      return query;
    },
    updateOne: async () => ({ modifiedCount: 1 }),
    findOneAndUpdate: (filter: Record<string, unknown>, update: Record<string, unknown>) => {
      const user =
        mem.users.find((u) => {
          if (filter._id && String(u._id) !== String(filter._id)) return false;
          if (filter.$or) {
            return !u.tenantId;
          }
          return true;
        }) ?? null;

      if (user) {
        if (update.$set) Object.assign(user, update.$set as Partial<StoredUser>);
        if (update.$unset) {
          for (const key of Object.keys(update.$unset as Record<string, unknown>)) {
            delete (user as Record<string, unknown>)[key];
          }
        }
        const addToSet = (update.$addToSet ?? {}) as Record<string, string>;
        if (addToSet.authProviders && !user.authProviders.includes(addToSet.authProviders)) {
          user.authProviders.push(addToSet.authProviders);
        }
      }
      return { lean: async () => user };
    },
    create: async (doc: Omit<StoredUser, "_id">) => {
      const created: StoredUser = { ...doc, _id: new Types.ObjectId() };
      mem.users.push(created);
      return created;
    },
    exists: async (filter: Record<string, unknown>) =>
      mem.users.some((u) => u.email === filter.email),
    updateMany: async () => ({ modifiedCount: 0 }),
  },
}));

vi.mock("@/models/tenant.model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/models/tenant.model")>();
  return {
    ...actual,
    TenantModel: {
      create: async (doc: Omit<StoredTenant, "_id">) => {
        const created: StoredTenant = { ...doc, _id: new Types.ObjectId() };
        mem.tenants.push(created);
        return created;
      },
      deleteOne: async (filter: Record<string, unknown>) => {
        mem.tenants = mem.tenants.filter((t) => String(t._id) !== String(filter._id));
        return { deletedCount: 1 };
      },
      updateOne: async () => ({ modifiedCount: 1 }),
      findById: () => ({
        select: () => ({
          lean: async () => null,
        }),
      }),
    },
  };
});

import { authConfig } from "@/lib/auth/config";
import { resolveGoogleUser } from "@/lib/auth/google-account";
import { getAuthSessionUser, getTenantContext } from "@/lib/tenancy/context";
import { saveOnboardingProfileForUser } from "@/services/tenant.service";

beforeEach(() => {
  mem.users = [];
  mem.tenants = [];
  mem.authSession = null;
});

describe("Google OAuth account rules, onboarding, and tenant isolation", () => {
  it("rejects Google logins where email_verified is not true", async () => {
    const res = await resolveGoogleUser({
      providerAccountId: "google-sub-1",
      profile: {
        email: "unverified@gmail.com",
        email_verified: false,
        name: "Unverified User",
        sub: "google-sub-1",
      },
    });
    expect(res).toBeNull();
    expect(mem.users).toHaveLength(0);
  });

  it("links Google account to an existing email+password user without duplicating the User", async () => {
    const existingTenantId = new Types.ObjectId();
    mem.users.push({
      _id: new Types.ObjectId(),
      tenantId: existingTenantId,
      name: "Existing Owner",
      email: "owner@company.in",
      passwordHash: "$2a$12$existinghash",
      authProviders: ["credentials"],
      sessionVersion: 0,
      onboardingComplete: true,
      role: "OWNER",
      isActive: true,
    });

    const resolved = await resolveGoogleUser({
      providerAccountId: "google-sub-owner",
      profile: {
        email: "Owner@Company.in",
        email_verified: true,
        name: "Existing Owner",
        picture: "https://example.com/avatar.png",
        sub: "google-sub-owner",
      },
    });

    expect(resolved).not.toBeNull();
    expect(resolved?.isNewUser).toBe(false);
    expect(resolved?.tenantId).toBe(existingTenantId.toString());
    expect(mem.users).toHaveLength(1);
    expect(mem.users[0]?.authProviders).toEqual(["credentials", "google"]);
    expect(mem.users[0]?.googleId).toBe("google-sub-owner");
    // Pre-hijack defense: the first verified Google link revokes the password.
    expect(mem.users[0]?.passwordHash).toBeUndefined();
    expect(resolved?.sessionVersion).toBe(1);
  });

  it("creates a tenant-less User on first Google signup and forces /onboarding in middleware until company creation", async () => {
    const created = await resolveGoogleUser({
      providerAccountId: "google-sub-new",
      profile: {
        email: "new.founder@gmail.com",
        email_verified: true,
        name: "New Founder",
        sub: "google-sub-new",
      },
    });

    expect(created).not.toBeNull();
    expect(created?.isNewUser).toBe(true);
    expect(created?.tenantId).toBe("");
    expect(created?.onboardingComplete).toBe(false);

    // Middleware forces any session without a tenantId to /onboarding and blocks app/API routes.
    const sessionWithoutTenant = {
      user: {
        id: created!.id,
        tenantId: "",
        role: "OWNER",
        sessionVersion: 0,
        onboardingComplete: false,
      },
    };
    const dashboardResp = authConfig.callbacks.authorized({
      auth: sessionWithoutTenant as never,
      request: {
        nextUrl: new URL("http://localhost:3000/dashboard"),
        url: "http://localhost:3000/dashboard",
      } as never,
    });
    expect(dashboardResp).toBeInstanceOf(Response);
    expect((dashboardResp as Response).headers.get("location")).toContain("/onboarding");

    const invoicesApiResp = authConfig.callbacks.authorized({
      auth: sessionWithoutTenant as never,
      request: {
        nextUrl: new URL("http://localhost:3000/api/invoices"),
        url: "http://localhost:3000/api/invoices",
      } as never,
    });
    expect((invoicesApiResp as Response).status).toBe(403);

    const onboardingAllowed = authConfig.callbacks.authorized({
      auth: sessionWithoutTenant as never,
      request: {
        nextUrl: new URL("http://localhost:3000/onboarding"),
        url: "http://localhost:3000/onboarding",
      } as never,
    });
    expect(onboardingAllowed).toBe(true);

    // Server tenant isolation: getTenantContext() rejects sessions with empty tenantId.
    mem.authSession = sessionWithoutTenant;
    await expect(getTenantContext()).rejects.toThrow(UnauthorizedError);

    // Save profile creates an incomplete Tenant and assigns user as OWNER.
    const authUser = await getAuthSessionUser();
    const onboarded = await saveOnboardingProfileForUser(
      authUser,
      {
        name: "New Founder Studio",
        address: {
          line1: "10 MG Road",
          line2: "",
          city: "Bengaluru",
          state: "Karnataka",
          stateCode: "29",
          pincode: "560001",
        },
        email: "billing@newfounder.in",
        phone: "9999999999",
        logoFileId: "",
        signatureFileId: "",
        accentColor: "#1D4ED8",
        gstin: "",
        pan: "",
        jurisdiction: "",
        bankAccounts: [],
        invoicePrefix: "INV",
        financialYearStartMonth: 4,
        defaultTerms: "",
        defaultNotes: "",
      },
    );

    expect(onboarded.onboardingComplete).toBe(false);
    expect(onboarded.tenantId).toBeTruthy();
    expect(mem.tenants).toHaveLength(1);
    expect(mem.users[0]?.tenantId?.toString()).toBe(onboarded.tenantId);
    expect(mem.users[0]?.role).toBe("OWNER");
    expect(mem.users[0]?.onboardingComplete).toBe(false);
    expect(mem.tenants[0]?.onboardingCompleted).toBe(false);
  });
});
