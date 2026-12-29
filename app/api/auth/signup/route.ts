import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api/json";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { assertSameOrigin, clientIp } from "@/lib/auth/request-security";
import { isEmailAllowedForDeployment, isPrivateDeployment } from "@/lib/env";
import { AppError, ForbiddenError, ValidationError } from "@/lib/errors";
import { signupSchema } from "@/schemas/auth";
import { consumeSignupVerification } from "@/services/signup-verification.service";
import { createTenantWithOwner } from "@/services/tenant.service";

export async function POST(request: Request) {
  try {
    await assertSameOrigin();

    const ip = clientIp(request.headers);
    const ipRateLimit = checkRateLimit(`signup-ip:${ip}`, {
      limit: 30,
      windowMs: 60 * 60 * 1000,
    });
    if (!ipRateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many signup attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(ipRateLimit.retryAfterSeconds) },
        },
      );
    }

    const body = await readJsonBody<unknown>(request);
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Please check the highlighted fields",
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    if (!isEmailAllowedForDeployment(parsed.data.email)) {
      throw new ForbiddenError("Sign-up is restricted to authorized company emails");
    }

    const { verificationCode, ...signup } = parsed.data;
    const email = signup.email.toLowerCase().trim();
    const emailRateLimit = checkRateLimit(`signup-email:${email}`, {
      limit: 5,
      windowMs: 60 * 60 * 1000,
    });
    if (!emailRateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many signup attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(emailRateLimit.retryAfterSeconds) },
        },
      );
    }

    let emailVerified: Date | undefined;
    if (isPrivateDeployment()) {
      if (!verificationCode) throw new ValidationError("Verify your email before creating an account");
      emailVerified = await consumeSignupVerification(signup.email, verificationCode);
    }

    await createTenantWithOwner(signup, { emailVerified });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Signup failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
