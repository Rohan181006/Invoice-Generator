import { NextResponse, type NextRequest } from "next/server";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { exchangeDriveAuthorizationCode } from "@/lib/drive/oauth";
import { driveApiError } from "@/lib/drive/errors";
import { DriveOAuthStateModel } from "@/models/drive-oauth-state.model";
import { connectToDatabase } from "@/lib/db/mongoose";
import { createHash } from "node:crypto";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");
    const providerError = request.nextUrl.searchParams.get("error");
    if (providerError === "access_denied") {
      return NextResponse.redirect(new URL("/settings?drive=authorization-cancelled", request.url));
    }
    const code = request.nextUrl.searchParams.get("code");
    const state = request.nextUrl.searchParams.get("state");
    if (!code || !state) {
      return NextResponse.redirect(new URL("/settings?drive=authorization-failed", request.url));
    }
    await connectToDatabase();
    const stateHash = createHash("sha256").update(state).digest("hex");
    const pendingState = await DriveOAuthStateModel.findOne({
      stateHash,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      expiresAt: { $gt: new Date() },
      consumedAt: { $exists: false },
    }).select("returnTo");
    if (!pendingState) {
      return NextResponse.redirect(new URL("/settings?drive=authorization-expired", request.url));
    }
    await exchangeDriveAuthorizationCode({
      code,
      state,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
    });
    const destination = pendingState.returnTo === "onboarding" ? "/onboarding" : "/settings";
    return NextResponse.redirect(new URL(`${destination}?drive=connected`, request.url));
  } catch (error) {
    return driveApiError(error, "Completing Google Drive authorization failed");
  }
}
