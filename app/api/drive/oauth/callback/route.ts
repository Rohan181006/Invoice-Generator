import { NextResponse, type NextRequest } from "next/server";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { exchangeDriveAuthorizationCode } from "@/lib/drive/oauth";
import { driveApiError } from "@/lib/drive/errors";
import { DriveOAuthStateModel } from "@/models/drive-oauth-state.model";
import { connectToDatabase } from "@/lib/db/mongoose";
import { createHash } from "node:crypto";

function destinationFor(returnTo: "onboarding" | "settings", state: string, baseUrl: string): URL {
  const destination = returnTo === "onboarding" ? "/onboarding" : "/settings/company";
  return new URL(`${destination}?drive=${state}`, baseUrl);
}

async function consumeCancelledState(
  rawState: string | null,
  tenantId: string,
  userId: string,
): Promise<"onboarding" | "settings"> {
  if (!rawState) return "settings";
  await connectToDatabase();
  const stateHash = createHash("sha256").update(rawState).digest("hex");
  const pendingState = await DriveOAuthStateModel.findOneAndUpdate(
    {
      stateHash,
      tenantId,
      userId,
      expiresAt: { $gt: new Date() },
      consumedAt: { $exists: false },
    },
    { $set: { consumedAt: new Date() } },
    { new: true },
  ).select("returnTo");
  return pendingState?.returnTo ?? "settings";
}

async function returnToFromState(
  rawState: string | null,
  tenantId: string,
  userId: string,
): Promise<"onboarding" | "settings"> {
  if (!rawState) return "settings";
  await connectToDatabase();
  const stateHash = createHash("sha256").update(rawState).digest("hex");
  const savedState = await DriveOAuthStateModel.findOne({ stateHash, tenantId, userId })
    .select("returnTo")
    .lean();
  return savedState?.returnTo ?? "settings";
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");
    const providerError = request.nextUrl.searchParams.get("error");
    if (providerError === "access_denied") {
      const returnTo = await consumeCancelledState(
        request.nextUrl.searchParams.get("state"),
        ctx.tenantId,
        ctx.userId,
      );
      return NextResponse.redirect(
        destinationFor(returnTo, "authorization-cancelled", request.url),
      );
    }
    const code = request.nextUrl.searchParams.get("code");
    const state = request.nextUrl.searchParams.get("state");
    if (!code || !state) {
      const returnTo = await returnToFromState(state, ctx.tenantId, ctx.userId);
      return NextResponse.redirect(
        destinationFor(returnTo, "authorization-failed", request.url),
      );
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
      const returnTo = await returnToFromState(state, ctx.tenantId, ctx.userId);
      return NextResponse.redirect(
        destinationFor(returnTo, "authorization-expired", request.url),
      );
    }
    try {
      await exchangeDriveAuthorizationCode({
        code,
        state,
        tenantId: ctx.tenantId,
        userId: ctx.userId,
      });
    } catch {
      return NextResponse.redirect(
        destinationFor(pendingState.returnTo, "authorization-failed", request.url),
      );
    }
    return NextResponse.redirect(
      destinationFor(pendingState.returnTo, "connected", request.url),
    );
  } catch (error) {
    return driveApiError(error, "Completing Google Drive authorization failed");
  }
}
