import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext } from "@/lib/tenancy/context";
import { applyCreditSchema } from "@/schemas/payment-batch";
import { applyCreditToInvoices } from "@/services/payment.service";

export async function POST(request: NextRequest) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    const parsed = applyCreditSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }
    return NextResponse.json(await applyCreditToInvoices(ctx, parsed.data));
  } catch (error) {
    return apiError(error, "Applying recipient credit failed");
  }
}
