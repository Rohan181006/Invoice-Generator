import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin, clientIp } from "@/lib/auth/request-security";
import { getTenantContext } from "@/lib/tenancy/context";
import { requestAccountOrTenantDeletion } from "@/services/privacy.service";

const deleteRequestSchema = z.object({
  scope: z.enum(["user", "tenant"]),
  password: z.string().optional(),
  confirmEmail: z.string().optional(),
  confirmationText: z.string().min(1),
  executeImmediately: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    const parsed = deleteRequestSchema.safeParse(await readJsonBody<unknown>(request));
    if (!parsed.success) {
      return NextResponse.json({ error: "Complete all required deletion fields" }, { status: 400 });
    }

    const result = await requestAccountOrTenantDeletion(
      ctx,
      parsed.data,
      clientIp(request.headers),
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return apiError(error, "Deletion request failed");
  }
}
