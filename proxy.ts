import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth/config";
import { isMaintenanceMode } from "@/lib/env";

const authHandler = NextAuth(authConfig).auth as unknown as (
  req: NextRequest,
  ev: NextFetchEvent,
) => Promise<Response>;

const MAINTENANCE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maintenance | Invoice Studio</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#EFE8D8;color:#1C1917;font-family:Inter,system-ui,sans-serif;padding:24px}.card{max-width:440px;background:#FAF7F0;border:1px solid #E2D9C6;border-radius:18px;padding:32px;text-align:center}h1{margin:0 0 8px;font-size:20px}p{margin:0;color:#6E675F;font-size:14px;line-height:1.6}</style></head><body><div class="card"><h1>Scheduled Maintenance</h1><p>Invoice Studio is temporarily unavailable while we apply an update. Please try again in a few minutes.</p></div></body></html>`;

export default async function proxy(req: NextRequest, ev: NextFetchEvent) {
  if (isMaintenanceMode()) {
    const pathname = req.nextUrl.pathname;
    if (pathname.startsWith("/api/")) {
      return Response.json(
        { error: "Service is temporarily down for scheduled maintenance" },
        { status: 503, headers: { "Retry-After": "300" } },
      );
    }
    return new Response(MAINTENANCE_HTML, {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Retry-After": "300",
      },
    });
  }

  const pathname = req.nextUrl.pathname;
  if (pathname === "/") {
    return NextResponse.next();
  }
  if (/^\/api\/(auth|password)(\/|$)/.test(pathname)) {
    return NextResponse.next();
  }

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
    "/api/auth/:path*",
    "/api/password/:path*",
    "/((?!api/auth|api/health|api/password|_next/static|_next/image|favicon.ico|.*\\.html$|\\.netlify/functions/drive-pdf-upload-background$|sign-in|sign-up|login|signup|forgot-password|verify-code|reset-password|pdf-render|legal|terms|privacy|dpa|subprocessors|cookies|security).*)",
  ],
};
