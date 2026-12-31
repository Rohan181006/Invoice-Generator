import { MongoMemoryReplSet, MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { NextRequest } from "next/server";
import { vi } from "vitest";
import type { Role } from "@/lib/tenancy/types";

export type MockSessionIdentity = {
  id: string;
  tenantId: string;
  role: Role;
  email?: string;
  name?: string;
  sessionVersion?: number;
  onboardingComplete?: boolean;
} | null;

const testState = vi.hoisted(() => ({
  session: null as MockSessionIdentity,
  headers: new Map<string, string>([
    ["host", "localhost:3000"],
    ["origin", "http://localhost:3000"],
    ["x-forwarded-for", "127.0.0.1"],
  ]),
  cookies: new Map<string, string>(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(Array.from(testState.headers.entries())),
  cookies: async () => ({
    get: (name: string) => {
      const value = testState.cookies.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
  }),
}));

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));

vi.mock("@/lib/auth/auth", () => ({
  auth: async () =>
    testState.session
      ? {
          user: {
            id: testState.session.id,
            tenantId: testState.session.tenantId,
            role: testState.session.role,
            email: testState.session.email ?? "qa@example.com",
            name: testState.session.name ?? "QA User",
            sessionVersion: testState.session.sessionVersion ?? 0,
            onboardingComplete: testState.session.onboardingComplete ?? true,
          },
        }
      : null,
}));

let mongoServer: MongoMemoryServer | MongoMemoryReplSet | null = null;

export async function startMemoryMongo(options?: { replicaSet?: boolean }): Promise<void> {
  mongoServer = options?.replicaSet !== false
    ? await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    : await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongoServer.getUri();
  process.env.AUTH_SECRET = "qa-integration-test-secret-32bytes-min";
  // Reset any cached connection from another file
  const globalForMongoose = globalThis as typeof globalThis & {
    mongooseCache?: { conn: unknown; promise: unknown };
  };
  globalForMongoose.mongooseCache = { conn: null, promise: null };
  await mongoose.connect(process.env.MONGODB_URI);
}

export async function resetMemoryMongo(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) return;
  const collections = await db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

export async function stopMemoryMongo(): Promise<void> {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
  }
}

export function setSessionIdentity(identity: MockSessionIdentity): void {
  testState.session = identity;
}

export function setRequestHeaders(entries: Record<string, string | null>): void {
  for (const [k, v] of Object.entries(entries)) {
    if (v === null) {
      testState.headers.delete(k.toLowerCase());
    } else {
      testState.headers.set(k.toLowerCase(), v);
    }
  }
}

export function resetDefaultHeadersAndCookies(): void {
  testState.headers = new Map([
    ["host", "localhost:3000"],
    ["origin", "http://localhost:3000"],
    ["x-forwarded-for", "127.0.0.1"],
  ]);
  testState.cookies.clear();
}

export function setRequestCookie(name: string, value: string | null): void {
  if (value === null) {
    testState.cookies.delete(name);
  } else {
    testState.cookies.set(name, value);
  }
}

export function makeJsonRequest(
  url: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: unknown,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}
