import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { invoiceNumberSetupSchema } from "@/schemas/tenant";
import {
  getInvoiceNumberSetupState,
  setInvoiceNumberSetup,
} from "@/services/company.service";

export async function GET() {
  try {
    const ctx = await getTenantContext();
    return NextResponse.json({ setup: await getInvoiceNumberSetupState(ctx) });
  } catch (error) {
    return apiError(error, "Loading invoice numbering setup failed");
  }
}

export async function POST(request: NextRequest) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "OWNER");
    const parsed = invoiceNumberSetupSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }
    const setup = await setInvoiceNumberSetup(ctx, parsed.data.lastInvoiceNumber);
    return NextResponse.json({ setup });
  } catch (error) {
    return apiError(error, "Saving invoice numbering setup failed");
  }
}
