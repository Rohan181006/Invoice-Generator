import { Types } from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type StoredUser = {
  _id: Types.ObjectId;
  tenantId?: Types.ObjectId;
  email: string;
  passwordHash?: string;
  authProviders: string[];
  emailVerified?: Date;
  sessionVersion: number;
  isActive: boolean;
};

type StoredResetRequest = {
  _id: Types.ObjectId;
  userId?: Types.ObjectId;
  email: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  consumedAt?: Date;
  createdAt: Date;
  ip: string;
};

type StoredResetToken = {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt?: Date;
  createdAt: Date;
  ip: string;
};

const store = vi.hoisted(() => ({
  users: [] as StoredUser[],
  requests: [] as StoredResetRequest[],
  tokens: [] as StoredResetToken[],
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/services/audit.service", () => ({
  writeAuditLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/auth/session-state", () => ({
  invalidateUserSessionCache: vi.fn(),
}));

function wrapQuery<T>(value: T) {
  return {
    select: () => wrapQuery(value),
    sort: () => wrapQuery(value),
    lean: async () => value,
  };
}

vi.mock("@/models/user.model", () => ({
  UserModel: {
    findOne: (filter: Record<string, unknown>) => {
      const email = typeof filter.email === "string" ? filter.email : undefined;
      const found =
        store.users.find(
          (u) =>
            (!email || u.email === email) &&
            (!filter._id || String(u._id) === String(filter._id)) &&
            (filter.isActive === undefined || u.isActive === filter.isActive),
        ) ?? null;
      return wrapQuery(found);
    },
    updateOne: async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
      const user = store.users.find((u) => String(u._id) === String(filter._id));
      if (!user) return { modifiedCount: 0 };
      const setData = (update.$set ?? {}) as Record<string, unknown>;
      Object.assign(user, setData);
      const addToSet = (update.$addToSet ?? {}) as Record<string, string>;
      if (addToSet.authProviders && !user.authProviders.includes(addToSet.authProviders)) {
        user.authProviders.push(addToSet.authProviders);
      }
      const incData = (update.$inc ?? {}) as Record<string, number>;
      if (typeof incData.sessionVersion === "number") {
        user.sessionVersion += incData.sessionVersion;
      }
      return { modifiedCount: 1 };
    },
  },
}));

vi.mock("@/models/password-reset.model", () => {
  function matchRequest(req: StoredResetRequest, filter: Record<string, unknown>): boolean {
    if (filter._id && String(req._id) !== String(filter._id)) return false;
    if (filter.userId && String(req.userId) !== String(filter.userId)) return false;
    if (filter.email && req.email !== filter.email) return false;
    if (
      filter.consumedAt &&
      typeof filter.consumedAt === "object" &&
      (filter.consumedAt as { $exists?: boolean }).$exists === false &&
      req.consumedAt !== undefined
    ) {
      return false;
    }
    if (
      filter.expiresAt &&
      typeof filter.expiresAt === "object" &&
      (filter.expiresAt as { $gt?: Date }).$gt &&
      !(req.expiresAt > (filter.expiresAt as { $gt: Date }).$gt)
    ) {
      return false;
    }
    if (
      filter.attempts &&
      typeof filter.attempts === "object" &&
      (filter.attempts as { $lt?: number }).$lt !== undefined &&
      !(req.attempts < (filter.attempts as { $lt: number }).$lt!)
    ) {
      return false;
    }
    return true;
  }

  function matchToken(tok: StoredResetToken, filter: Record<string, unknown>): boolean {
    if (filter.userId && String(tok.userId) !== String(filter.userId)) return false;
    if (filter.tokenHash && tok.tokenHash !== filter.tokenHash) return false;
    if (
      filter.consumedAt &&
      typeof filter.consumedAt === "object" &&
      (filter.consumedAt as { $exists?: boolean }).$exists === false &&
      tok.consumedAt !== undefined
    ) {
      return false;
    }
    if (
      filter.expiresAt &&
      typeof filter.expiresAt === "object" &&
      (filter.expiresAt as { $gt?: Date }).$gt &&
      !(tok.expiresAt > (filter.expiresAt as { $gt: Date }).$gt)
    ) {
      return false;
    }
    return true;
  }

  return {
    PasswordResetRequestModel: {
      find: (filter: Record<string, unknown>) => {
        const gte = (filter.createdAt as { $gte?: Date } | undefined)?.$gte;
        const rows = store.requests.filter(
          (r) => matchRequest(r, filter) && (!gte || r.createdAt >= gte),
        );
        return {
          sort: () => ({
            select: () => ({
              lean: async () => [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
            }),
          }),
        };
      },
      findOne: (filter: Record<string, unknown>) => {
        const rows = store.requests
          .filter((r) => matchRequest(r, filter))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return wrapQuery(rows[0] ?? null);
      },
      create: async (doc: Omit<StoredResetRequest, "_id" | "createdAt">) => {
        const created: StoredResetRequest = {
          ...doc,
          _id: new Types.ObjectId(),
          createdAt: new Date(),
        };
        store.requests.push(created);
        return created;
      },
      updateMany: async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        let count = 0;
        for (const r of store.requests) {
          if (matchRequest(r, filter)) {
            Object.assign(r, (update.$set ?? {}) as Partial<StoredResetRequest>);
            count += 1;
          }
        }
        return { modifiedCount: count };
      },
      updateOne: async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        const r = store.requests.find((item) => matchRequest(item, filter));
        if (!r) return { modifiedCount: 0 };
        Object.assign(r, (update.$set ?? {}) as Partial<StoredResetRequest>);
        return { modifiedCount: 1 };
      },
      findOneAndUpdate: (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        const r = store.requests.find((item) => matchRequest(item, filter)) ?? null;
        if (r) {
          if (update.$set) Object.assign(r, update.$set as Partial<StoredResetRequest>);
          if (update.$inc) {
            const inc = update.$inc as { attempts?: number };
            if (typeof inc.attempts === "number") r.attempts += inc.attempts;
          }
        }
        return wrapQuery(r);
      },
    },
    PasswordResetTokenModel: {
      findOne: (filter: Record<string, unknown>) => {
        const t = store.tokens.find((item) => matchToken(item, filter)) ?? null;
        return wrapQuery(t);
      },
      create: async (doc: Omit<StoredResetToken, "_id" | "createdAt">) => {
        const created: StoredResetToken = {
          ...doc,
          _id: new Types.ObjectId(),
          createdAt: new Date(),
        };
        store.tokens.push(created);
        return created;
      },
      updateMany: async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        let count = 0;
        for (const t of store.tokens) {
          if (matchToken(t, filter)) {
            Object.assign(t, (update.$set ?? {}) as Partial<StoredResetToken>);
            count += 1;
          }
        }
        return { modifiedCount: count };
      },
      findOneAndUpdate: (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        const t = store.tokens.find((item) => matchToken(item, filter)) ?? null;
        if (t && update.$set) {
          Object.assign(t, update.$set as Partial<StoredResetToken>);
        }
        return wrapQuery(t);
      },
    },
  };
});

import { setEmailHookForTest, type SendEmailInput } from "@/lib/email";
import {
  passwordChangedEmailTemplate,
  verificationCodeEmailTemplate,
} from "@/lib/email/templates";
import {
  completePasswordReset,
  constantTimeEqualHex,
  generateSixDigitCode,
  hashResetCode,
  isValidResetToken,
  maskEmail,
  requestPasswordReset,
  verifyPasswordResetCode,
} from "@/services/password-reset.service";

const capturedEmails: SendEmailInput[] = [];

beforeEach(() => {
  store.users = [];
  store.requests = [];
  store.tokens = [];
  capturedEmails.length = 0;
  setEmailHookForTest((email) => {
    capturedEmails.push(email);
  });
});

afterEach(() => {
  setEmailHookForTest(null);
});

describe("password reset cryptography, masking, and email templates", () => {
  it("generates 6-digit numeric codes and verifies HMAC hashes in constant time", () => {
    const code = generateSixDigitCode();
    expect(code).toMatch(/^\d{6}$/);

    const hashA = hashResetCode("User@Example.COM", code);
    const hashB = hashResetCode("user@example.com", code);
    const wrongHash = hashResetCode("user@example.com", code === "000000" ? "000001" : "000000");

    expect(constantTimeEqualHex(hashA, hashB)).toBe(true);
    expect(constantTimeEqualHex(hashA, wrongHash)).toBe(false);
    expect(constantTimeEqualHex("abcd", hashA)).toBe(false);
  });

  it("masks email addresses safely and renders branded email templates without token links", () => {
    expect(maskEmail("alice@gmail.com")).toBe("a***@gmail.com");

    const codeMail = verificationCodeEmailTemplate({ code: "482910" });
    expect(codeMail.subject).toBe("Your Invoice Studio verification code");
    expect(codeMail.html).toContain("482910");
    expect(codeMail.html).toContain("#EFE9D7");
    expect(codeMail.html).toContain("#343723");
    expect(codeMail.html).toContain("#7D2826");
    expect(codeMail.html).not.toContain("http://");
    expect(codeMail.html).not.toContain("https://");
    expect(codeMail.text).toContain("This code expires in 10 minutes.");

    const changedMail = passwordChangedEmailTemplate();
    expect(changedMail.subject).toBe("Your password was changed");
    expect(changedMail.text).toContain("password for your Invoice Studio account was recently updated");
  });
});

describe("password reset service & security guarantees", () => {
  it("returns identical response and performs parity work for unknown vs registered emails", async () => {
    const knownUser: StoredUser = {
      _id: new Types.ObjectId(),
      tenantId: new Types.ObjectId(),
      email: "known@example.com",
      authProviders: ["credentials"],
      sessionVersion: 0,
      isActive: true,
    };
    store.users.push(knownUser);

    const unknownRes = await requestPasswordReset({
      email: "unknown@example.com",
      ip: "127.0.0.1",
    });
    const knownRes = await requestPasswordReset({
      email: "known@example.com",
      ip: "127.0.0.1",
    });

    expect(unknownRes.ok).toBe(true);
    expect(knownRes.ok).toBe(true);
    expect(unknownRes.message).toBe(knownRes.message);
    expect(capturedEmails).toHaveLength(1);
    expect(capturedEmails[0]?.to).toBe("known@example.com");
  });

  it("enforces 60s resend cooldown and 5/hour max code cap", async () => {
    const user: StoredUser = {
      _id: new Types.ObjectId(),
      email: "cooldown@example.com",
      authProviders: ["credentials"],
      sessionVersion: 0,
      isActive: true,
    };
    store.users.push(user);

    const first = await requestPasswordReset({ email: user.email, ip: "127.0.0.1" });
    expect(first.dispatched).toBe(true);

    const secondImmediate = await requestPasswordReset({ email: user.email, ip: "127.0.0.1" });
    expect(secondImmediate.dispatched).toBe(false);
    expect(secondImmediate.reason).toBe("COOLDOWN");
    expect(secondImmediate.message).toBe(first.message);

    // Backdate 4 additional requests inside the last hour (> 60s ago) to hit hourly limit = 5.
    store.requests[0]!.createdAt = new Date(Date.now() - 10 * 60 * 1000);
    for (let i = 0; i < 4; i += 1) {
      store.requests.push({
        _id: new Types.ObjectId(),
        userId: user._id,
        email: user.email,
        codeHash: hashResetCode(user.email, "111111"),
        attempts: 0,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        createdAt: new Date(Date.now() - (i + 2) * 60 * 1000),
        ip: "127.0.0.1",
      });
    }

    const sixth = await requestPasswordReset({ email: user.email, ip: "127.0.0.1" });
    expect(sixth.dispatched).toBe(false);
    expect(sixth.reason).toBe("HOURLY_LIMIT");
    expect(sixth.message).toBe(first.message);
  });

  it("locks verification after 5 wrong code attempts and rejects expired codes", async () => {
    const user: StoredUser = {
      _id: new Types.ObjectId(),
      email: "attempts@example.com",
      authProviders: ["credentials"],
      sessionVersion: 0,
      isActive: true,
    };
    store.users.push(user);

    await requestPasswordReset({ email: user.email, ip: "127.0.0.1" });
    const match = capturedEmails[0]?.text.match(/Verification code:\s*(\d{6})/);
    const realCode = match?.[1] ?? "";
    expect(realCode).toMatch(/^\d{6}$/);
    const badCode = realCode === "000000" ? "111111" : "000000";

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        verifyPasswordResetCode({ email: user.email, code: badCode, ip: "127.0.0.1" }),
      ).rejects.toThrow("Invalid or expired code");
    }

    // Even the correct code is rejected once locked.
    await expect(
      verifyPasswordResetCode({ email: user.email, code: realCode, ip: "127.0.0.1" }),
    ).rejects.toThrow("Invalid or expired code");

    // Test expired code directly.
    store.requests.push({
      _id: new Types.ObjectId(),
      userId: user._id,
      email: user.email,
      codeHash: hashResetCode(user.email, "654321"),
      attempts: 0,
      expiresAt: new Date(Date.now() - 1000),
      createdAt: new Date(),
      ip: "127.0.0.1",
    });
    await expect(
      verifyPasswordResetCode({ email: user.email, code: "654321", ip: "127.0.0.1" }),
    ).rejects.toThrow("Invalid or expired code");
  });

  it("enforces single-use reset tokens, increments sessionVersion, and enables credentials for Google-only users", async () => {
    const googleUser: StoredUser = {
      _id: new Types.ObjectId(),
      tenantId: new Types.ObjectId(),
      email: "googleonly@example.com",
      authProviders: ["google"],
      sessionVersion: 0,
      isActive: true,
    };
    store.users.push(googleUser);

    await requestPasswordReset({ email: googleUser.email, ip: "127.0.0.1" });
    const codeMatch = capturedEmails[0]?.text.match(/Verification code:\s*(\d{6})/);
    const code = codeMatch?.[1] ?? "";

    const { rawResetToken } = await verifyPasswordResetCode({
      email: googleUser.email,
      code,
      ip: "127.0.0.1",
    });
    expect(await isValidResetToken(rawResetToken)).toBe(true);

    await completePasswordReset({ rawToken: rawResetToken, password: "NewStrongPassword1!" });

    expect(googleUser.authProviders).toContain("credentials");
    expect(googleUser.authProviders).toContain("google");
    expect(googleUser.passwordHash).toBeTruthy();
    expect(googleUser.emailVerified).toBeInstanceOf(Date);
    expect(googleUser.sessionVersion).toBe(1);

    // Token cannot be reused.
    expect(await isValidResetToken(rawResetToken)).toBe(false);
    await expect(
      completePasswordReset({ rawToken: rawResetToken, password: "AnotherPassword1!" }),
    ).rejects.toThrow("Invalid or expired reset session");

    // Confirmation email dispatched.
    expect(capturedEmails.some((m) => m.subject === "Your password was changed")).toBe(true);
  });
});
