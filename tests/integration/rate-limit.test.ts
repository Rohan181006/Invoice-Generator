import "./setup";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RateLimitBucketModel } from "@/models/rate-limit-bucket.model";
import { checkRateLimit, resetRateLimit } from "@/lib/auth/rate-limit";
import { resetMemoryMongo, startMemoryMongo, stopMemoryMongo } from "./setup";

beforeAll(async () => {
  await startMemoryMongo();
});

beforeEach(async () => {
  await resetMemoryMongo();
});

afterAll(async () => {
  await stopMemoryMongo();
});

describe("Mongo-backed rate limits", () => {
  it("stores bucket state in MongoDB and denies requests after the configured limit", async () => {
    const key = "rate-limit:stored";

    for (let index = 0; index < 5; index += 1) {
      const result = await checkRateLimit(key, { limit: 5, windowMs: 60 * 60 * 1000 });
      expect(result.allowed).toBe(true);
    }

    const bucket = await RateLimitBucketModel.findById(key).lean();
    expect(bucket?.count).toBe(5);

    const denied = await checkRateLimit(key, { limit: 5, windowMs: 60 * 60 * 1000 });
    expect(denied).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: expect.any(Number),
    });
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
    expect(denied.retryAfterSeconds).toBeLessThanOrEqual(60 * 60);
    expect((await RateLimitBucketModel.findById(key).lean())?.count).toBe(6);
  });

  it("allows exactly the configured number of concurrent requests", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        checkRateLimit("rate-limit:concurrent", { limit: 5, windowMs: 60 * 60 * 1000 }),
      ),
    );

    expect(results.filter((result) => result.allowed)).toHaveLength(5);
    expect(results.filter((result) => !result.allowed)).toHaveLength(15);
    expect((await RateLimitBucketModel.findById("rate-limit:concurrent").lean())?.count).toBe(6);
  });

  it("starts a fresh window after logical expiration", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-30T00:00:00.000Z"));
      const key = "rate-limit:expires";
      await checkRateLimit(key, { limit: 1, windowMs: 60_000 });
      expect((await checkRateLimit(key, { limit: 1, windowMs: 60_000 })).allowed).toBe(false);

      vi.setSystemTime(new Date("2026-12-30T00:01:00.001Z"));
      expect((await checkRateLimit(key, { limit: 1, windowMs: 60_000 })).allowed).toBe(true);
      expect((await RateLimitBucketModel.findById(key).lean())?.count).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("creates an expiration TTL index", async () => {
    await RateLimitBucketModel.createIndexes();
    const indexes = await RateLimitBucketModel.collection.indexes();

    expect(
      indexes.some((index) => index.key.resetAt === 1 && index.expireAfterSeconds === 0),
    ).toBe(true);
  });

  it("propagates database failures instead of allowing the request", async () => {
    vi.spyOn(RateLimitBucketModel, "findOneAndUpdate").mockReturnValueOnce({
      exec: () => Promise.reject(new Error("MongoDB unavailable")),
    } as never);

    await expect(
      checkRateLimit("rate-limit:database-error", { limit: 5, windowMs: 60_000 }),
    ).rejects.toThrow("MongoDB unavailable");
  });

  it("clears a test bucket from MongoDB", async () => {
    const key = "rate-limit:reset";
    await checkRateLimit(key, { limit: 5, windowMs: 60_000 });

    await resetRateLimit(key);

    expect(await RateLimitBucketModel.findById(key).lean()).toBeNull();
  });
});
