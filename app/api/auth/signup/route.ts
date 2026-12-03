import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api/json";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { assertSameOrigin, clientIp } from "@/lib/auth/request-security";
import { isEmailAllowedForDeployment } from "@/lib/env";
import { AppError, ForbiddenError } from "@/lib/errors";
import { signupSchema } from "@/schemas/auth";
import { createTenantWithOwner } from "@/services/tenant.service";

export async function POST(request: Request) {
  try {
    await assertSameOrigin();

    const rateLimit = checkRateLimit(`signup:${clientIp(request.headers)}`, {
      limit: 5,
      windowMs: 60 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many signup attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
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

    await createTenantWithOwner(parsed.data);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Signup failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
