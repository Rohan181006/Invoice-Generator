import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin, clientIp } from "@/lib/auth/request-security";
import { getTenantContext } from "@/lib/tenancy/context";
import { createPrivacyExportJob } from "@/services/privacy.service";

const exportSchema = z.object({
  scope: z.enum(["user", "tenant"]),
});

export async function POST(request: Request) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    const parsed = exportSchema.safeParse(await readJsonBody<unknown>(request));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid export scope" }, { status: 400 });
    }
    const job = await createPrivacyExportJob(ctx, parsed.data.scope, clientIp(request.headers));
    return NextResponse.json({ job }, { status: 201 });
  } catch (error) {
    return apiError(error, "Data export failed");
  }
}
