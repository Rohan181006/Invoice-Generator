import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { AppError } from "@/lib/errors";
import { getAuthSessionUser } from "@/lib/tenancy/context";
import { completeOnboardingForUser } from "@/services/tenant.service";

export async function POST() {
  try {
    await assertSameOrigin();
    const authUser = await getAuthSessionUser();
    return NextResponse.json(await completeOnboardingForUser(authUser));
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Completing company onboarding failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
