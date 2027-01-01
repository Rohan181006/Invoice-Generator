import { googleOnlyEnabled } from "@/lib/auth/google-policy";
import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api/json";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { assertSameOrigin, clientIp } from "@/lib/auth/request-security";
import { AppError } from "@/lib/errors";
import { verifyCodeSchema } from "@/schemas/auth";
import {
  RESET_TOKEN_COOKIE_NAME,
  RESET_TOKEN_TTL_MS,
  verifyPasswordResetCode,
} from "@/services/password-reset.service";

export async function POST(request: Request) {
  if (googleOnlyEnabled()) return NextResponse.json({ error: "Password authentication is retired" }, { status: 410 });
  try {
    await assertSameOrigin();

    const ip = clientIp(request.headers);
    const rateLimit = await checkRateLimit(`pw-verify-ip:${ip}`, {
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        },
      );
    }

    const body = await readJsonBody<unknown>(request);
    const parsed = verifyCodeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid or expired code" },
        { status: 400 },
      );
    }

    const { rawResetToken } = await verifyPasswordResetCode({
      email: parsed.data.email,
      code: parsed.data.code,
      ip,
    });

    const isHttps =
      request.headers.get("x-forwarded-proto") === "https" ||
      request.url.startsWith("https://");
    const response = NextResponse.json({ ok: true });
    response.cookies.set(RESET_TOKEN_COOKIE_NAME, rawResetToken, {
      httpOnly: true,
      secure: isHttps,
      sameSite: "lax",
      path: "/",
      maxAge: Math.floor(RESET_TOKEN_TTL_MS / 1000),
    });
    return response;
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Code verification failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
