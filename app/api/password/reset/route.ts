import { googleOnlyEnabled } from "@/lib/auth/google-policy";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api/json";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { assertSameOrigin, clientIp } from "@/lib/auth/request-security";
import { AppError } from "@/lib/errors";
import { resetPasswordSchema } from "@/schemas/auth";
import {
  completePasswordReset,
  RESET_TOKEN_COOKIE_NAME,
} from "@/services/password-reset.service";

export async function POST(request: Request) {
  if (googleOnlyEnabled()) return NextResponse.json({ error: "Password authentication is retired" }, { status: 410 });
  try {
    await assertSameOrigin();

    const ip = clientIp(request.headers);
    const rateLimit = await checkRateLimit(`pw-reset-ip:${ip}`, {
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        },
      );
    }

    const body = await readJsonBody<unknown>(request);
    const parsed = resetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Please check the highlighted fields",
        },
        { status: 400 },
      );
    }

    const cookieStore = await cookies();
    const rawToken = cookieStore.get(RESET_TOKEN_COOKIE_NAME)?.value;

    await completePasswordReset({
      rawToken,
      password: parsed.data.password,
    });

    const isHttps =
      request.headers.get("x-forwarded-proto") === "https" ||
      request.url.startsWith("https://");
    const response = NextResponse.json({ ok: true });
    response.cookies.set(RESET_TOKEN_COOKIE_NAME, "", {
      httpOnly: true,
      secure: isHttps,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Password reset failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
