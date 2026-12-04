type Bucket = { count: number; resetAt: number };
type RateLimitResult = { allowed: boolean; remaining: number; retryAfterSeconds: number };

const buckets = new Map<string, Bucket>();
// Keep memory and CPU bounded even when an attacker floods unique keys. Without
// this cap, the map grows without limit and cleanup becomes O(n) per request.
const MAX_BUCKETS = 10_000;
const SWEEP_INTERVAL_MS = 30_000;
const EVICT_BATCH_SIZE = 64;
let lastSweepAt = 0;

function sweepExpired(now: number): void {
  for (const [entryKey, bucket] of buckets) {
    if (bucket.resetAt <= now) {
      buckets.delete(entryKey);
    }
  }
}

function evictOldest(): void {
  for (let i = 0; i < EVICT_BATCH_SIZE && buckets.size > MAX_BUCKETS; i += 1) {
    const oldest = buckets.keys().next();
    if (oldest.done) {
      break;
    }
    buckets.delete(oldest.value);
  }
}

export function checkRateLimit(
  key: string,
  options: { limit: number; windowMs: number },
): RateLimitResult {
  const now = Date.now();

  if (buckets.size > MAX_BUCKETS) {
    evictOldest();
  }
  if (now - lastSweepAt >= SWEEP_INTERVAL_MS) {
    lastSweepAt = now;
    sweepExpired(now);
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + options.windowMs });
    return {
      allowed: true,
      remaining: options.limit - 1,
      retryAfterSeconds: 0,
    };
  }

  if (bucket.count >= options.limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
    };
  }

  bucket.count += 1;
  return {
    allowed: true,
    remaining: options.limit - bucket.count,
    retryAfterSeconds: 0,
  };
}

export function resetRateLimit(key: string): void {
  buckets.delete(key);
}
