import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext } from "@/lib/tenancy/context";
import { batchPaymentSchema } from "@/schemas/payment-batch";
import { getPaymentPageData, recordBatchPayment } from "@/services/payment.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    const recipientId = new URL(request.url).searchParams.get("recipientId") ?? "";
    return NextResponse.json(await getPaymentPageData(ctx, recipientId));
  } catch (error) {
    return apiError(error, "Loading payments failed");
  }
}

export async function POST(request: NextRequest) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    const parsed = batchPaymentSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }
    const result = await recordBatchPayment(ctx, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return apiError(error, "Recording payment failed");
  }
}
