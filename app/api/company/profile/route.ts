import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api/json";
import { DEFAULT_ACCENT_COLOR } from "@/lib/company/accent";
import { assertSameOrigin, clientIp } from "@/lib/auth/request-security";
import { AppError, ForbiddenError } from "@/lib/errors";
import { getAuthSessionUser, getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { companyProfileSchema } from "@/schemas/tenant";
import { getCompanyProfile } from "@/services/company.service";
import { completeOnboardingForUser } from "@/services/tenant.service";

export async function GET() {
  try {
    const ctx = await getTenantContext();
    return NextResponse.json({ profile: await getCompanyProfile(ctx) });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Loading company profile failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    await assertSameOrigin();
    const authUser = await getAuthSessionUser();
    if (authUser.tenantId && !hasRole(authUser.role, "ADMIN")) {
      throw new ForbiddenError();
    }

    const body = await readJsonBody<unknown>(request);
    const payload =
      body && typeof body === "object" && !Array.isArray(body)
        ? { accentColor: DEFAULT_ACCENT_COLOR, ...body }
        : body;
    const parsed = companyProfileSchema.safeParse(payload);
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

    const rawBody = (payload && typeof payload === "object" && !Array.isArray(payload)
      ? payload
      : {}) as Record<string, unknown>;

    const result = await completeOnboardingForUser(authUser, parsed.data, {
      acceptDpa: rawBody.acceptDpa === true,
      dpaSignerName: typeof rawBody.dpaSignerName === "string" ? rawBody.dpaSignerName : "",
      ip: clientIp(request.headers),
      userAgent: request.headers.get("user-agent") ?? "",
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Updating company profile failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
