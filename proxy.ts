import type { NextFetchEvent, NextRequest } from "next/server";
import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth/config";

const authHandler = NextAuth(authConfig).auth as unknown as (
  req: NextRequest,
  ev: NextFetchEvent,
) => Promise<Response>;

export default async function proxy(req: NextRequest, ev: NextFetchEvent) {
  const response = await authHandler(req, ev);

  // `/api/auth/*` owns creating and clearing session cookies; stripping sliding
  // `session-token` Set-Cookie headers from proxy responses prevents in-flight
  // RSC prefetches/requests from resurrecting a session right after sign-out.
  const headers = new Headers(response.headers);
  const setCookies = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  const isSlidingCookie = (cookie: string) =>
    cookie.includes("session-token=") &&
    !cookie.includes("session-token=;") &&
    !cookie.includes("Max-Age=0");

  if (!setCookies.some(isSlidingCookie)) {
    return response;
  }

  headers.delete("set-cookie");
  for (const cookie of setCookies) {
    if (!isSlidingCookie(cookie)) {
      headers.append("set-cookie", cookie);
    }
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const config = {
  matcher: [
    "/((?!api/auth|api/health|api/password|_next/static|_next/image|favicon.ico|sign-in|sign-up|login|signup|forgot-password|verify-code|reset-password|pdf-render|legal|terms|privacy|dpa|subprocessors|cookies|security).*)",
  ],
};
