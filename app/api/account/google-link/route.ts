import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/json";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { AppError } from "@/lib/errors";
import { getAuthSessionUser } from "@/lib/tenancy/context";
import { beginGoogleLink, GOOGLE_LINK_COOKIE } from "@/services/access.service";

export async function POST(request: Request) {
  try {
    await assertSameOrigin();
    const user = await getAuthSessionUser();
    const limit = await checkRateLimit(`google-link:${user.userId}`, { limit: 5, windowMs: 15 * 60 * 1000 });
    if (!limit.allowed) return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
    const parsed = z.object({ password: z.string().min(1).max(128) }).safeParse(await readJsonBody(request));
    if (!parsed.success) return NextResponse.json({ error: "Enter your existing password" }, { status: 400 });
    const token = await beginGoogleLink(user.userId, parsed.data.password);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(GOOGLE_LINK_COOKIE, token, {
      httpOnly: true, secure: new URL(request.url).protocol === "https:",
      sameSite: "lax", path: "/", maxAge: 600,
    });
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof AppError ? error.message : "Could not start account linking" },
      { status: error instanceof AppError ? error.statusCode : 500 });
  }
}
