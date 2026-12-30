import { NextResponse } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { assertSameOrigin, clientIp } from "@/lib/auth/request-security";
import { isEmailAllowedForDeployment, isPrivateDeployment } from "@/lib/env";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { forgotPasswordSchema } from "@/schemas/auth";
import { requestSignupVerification } from "@/services/signup-verification.service";

export async function POST(request: Request) {
  try {
    await assertSameOrigin();
    if (!isPrivateDeployment()) throw new NotFoundError();

    const limit = await checkRateLimit(`signup-verification:${clientIp(request.headers)}`, {
      limit: 10,
      windowMs: 60 * 60_000,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many code requests. Please try again later." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
      );
    }

    const parsed = forgotPasswordSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }
    if (!isEmailAllowedForDeployment(parsed.data.email)) {
      throw new ForbiddenError("Sign-up is restricted to authorized company emails");
    }

    await requestSignupVerification(parsed.data.email);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, "Sending signup verification failed");
  }
}
