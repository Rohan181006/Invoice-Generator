import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext } from "@/lib/tenancy/context";
import { submitGrievance } from "@/services/privacy.service";

const grievanceSchema = z.object({
  subject: z.string().trim().min(3, "Enter a short subject").max(160),
  message: z.string().trim().min(10, "Describe your concern (at least 10 characters)").max(4000),
});

export async function POST(request: Request) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    const rateLimit = await checkRateLimit(`privacy-grievance:${ctx.userId}`, {
      limit: 10,
      windowMs: 60 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many grievance submissions. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
      );
    }

    const parsed = grievanceSchema.safeParse(await readJsonBody<unknown>(request));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Check your message" },
        { status: 400 },
      );
    }

    const report = await submitGrievance(ctx, parsed.data);
    return NextResponse.json({ report }, { status: 201 });
  } catch (error) {
    return apiError(error, "Submitting grievance failed");
  }
}
