import { RateLimitBucketModel } from "@/models/rate-limit-bucket.model";

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export async function checkRateLimit(
  key: string,
  options: { limit: number; windowMs: number },
): Promise<RateLimitResult> {
  const now = Date.now();
  const resetAt = new Date(now + options.windowMs);
  const expired = { $lte: [{ $ifNull: ["$resetAt", new Date(0)] }, new Date(now)] };
  const count = { $ifNull: ["$count", 0] };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const bucket = await RateLimitBucketModel.findOneAndUpdate(
        { _id: key },
        [
          {
            $set: {
              count: {
                $cond: [
                  expired,
                  1,
                  { $min: [options.limit + 1, { $add: [count, 1] }] },
                ],
              },
              resetAt: { $cond: [expired, resetAt, "$resetAt"] },
            },
          },
        ],
        {
          upsert: true,
          new: true,
          lean: true,
          setDefaultsOnInsert: false,
        },
      ).exec();

      if (!bucket) {
        throw new Error("Rate-limit bucket update returned no document");
      }

      const allowed = bucket.count <= options.limit;
      return {
        allowed,
        remaining: Math.max(0, options.limit - bucket.count),
        retryAfterSeconds: allowed
          ? 0
          : Math.max(1, Math.ceil((bucket.resetAt.getTime() - now) / 1000)),
      };
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000 &&
        attempt < 4
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new Error("Rate-limit bucket update failed after duplicate-key retries");
}

export async function resetRateLimit(key: string): Promise<void> {
  await RateLimitBucketModel.deleteOne({ _id: key });
}
