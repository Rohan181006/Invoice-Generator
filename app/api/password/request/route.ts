import { googleOnlyEnabled } from "@/lib/auth/google-policy";
import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api/json";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { assertSameOrigin, clientIp } from "@/lib/auth/request-security";
import { AppError } from "@/lib/errors";
import { forgotPasswordSchema } from "@/schemas/auth";
import { requestPasswordReset } from "@/services/password-reset.service";

export async function POST(request: Request) {
  if (googleOnlyEnabled()) return NextResponse.json({ error: "Password authentication is retired" }, { status: 410 });
  try {
    await assertSameOrigin();

    const ip = clientIp(request.headers);
    const rateLimit = await checkRateLimit(`pw-request-ip:${ip}`, {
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
    const parsed = forgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Enter a valid email address" },
        { status: 400 },
      );
    }

    const outcome = await requestPasswordReset({
      email: parsed.data.email,
      ip,
    });

    return NextResponse.json({
      ok: true,
      message: outcome.message,
      ...(outcome.devCode ? { devCode: outcome.devCode } : {}),
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Password reset request failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
