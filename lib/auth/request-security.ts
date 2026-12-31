import { isIP } from "node:net";
import { headers } from "next/headers";
import { ForbiddenError } from "@/lib/errors";

export async function assertSameOrigin(): Promise<void> {
  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin");
  const host = requestHeaders.get("host");

  if (!origin || !host) {
    throw new ForbiddenError("Missing Origin or Host header");
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ForbiddenError("Invalid Origin header");
  }

  if (originHost !== host) {
    throw new ForbiddenError("Cross-origin request rejected");
  }
}

export function clientIp(requestHeaders: Headers): string {
  if (process.env.NETLIFY === "true" || process.env.NODE_ENV === "production") {
    const netlifyIp = requestHeaders.get("x-nf-client-connection-ip")?.trim();
    return netlifyIp && isIP(netlifyIp) !== 0 ? netlifyIp : "unknown";
  }

  const forwarded = requestHeaders.get("x-forwarded-for");
  if (forwarded) {
    const ip = forwarded.split(",")[0]?.trim();
    return ip && isIP(ip) !== 0 ? ip : "unknown";
  }
  const realIp = requestHeaders.get("x-real-ip")?.trim();
  return realIp && isIP(realIp) !== 0 ? realIp : "unknown";
}
