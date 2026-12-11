import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { parsePaginationNumber } from "@/lib/pagination";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { recipientSchema } from "@/schemas/recipient";
import { createRecipient, listRecipients, searchRecipientOptions } from "@/services/recipient.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    const params = request.nextUrl.searchParams;
    const filters = {
      search: params.get("search") ?? undefined,
      page: parsePaginationNumber(params.get("page"), 1),
      pageSize: parsePaginationNumber(params.get("pageSize"), 10),
    };
    if (params.get("view") === "options") {
      return NextResponse.json({ items: await searchRecipientOptions(ctx, filters) });
    }
    const result = await listRecipients(ctx, filters);
    return NextResponse.json(result);
  } catch (error) {
    return apiError(error, "Listing recipients failed");
  }
}

export async function POST(request: NextRequest) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");

    const parsed = recipientSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }

    const recipient = await createRecipient(ctx, parsed.data);
    return NextResponse.json({ recipient }, { status: 201 });
  } catch (error) {
    return apiError(error, "Creating recipient failed");
  }
}
