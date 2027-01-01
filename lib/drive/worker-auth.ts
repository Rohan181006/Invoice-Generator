import { createHash, timingSafeEqual } from "node:crypto";

export function getDriveWorkerOrigin(env: Record<string, string | undefined> = process.env): string | undefined {
  return env.AUTH_URL?.trim() || env.DEPLOY_PRIME_URL?.trim() || env.URL?.trim() ||
    env.NEXT_PUBLIC_APP_URL?.trim() || undefined;
}

export function workerSecretMatches(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const providedHash = createHash("sha256").update(provided).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}
