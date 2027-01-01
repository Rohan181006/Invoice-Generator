import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { AppError } from "@/lib/errors";
import { getTenantContext } from "@/lib/tenancy/context";
import { approveEmployee, listEmployeeAccess, revokeEmployee } from "@/services/access.service";

function failure(error: unknown) {
  return NextResponse.json({ error: error instanceof AppError ? error.message : "Could not update employee access" },
    { status: error instanceof AppError ? error.statusCode : 500 });
}

export async function GET() {
  try { return NextResponse.json(await listEmployeeAccess(await getTenantContext())); }
  catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    const parsed = z.object({ email: z.email().max(254) }).safeParse(await readJsonBody(request));
    if (!parsed.success) return NextResponse.json({ error: "Enter a valid email" }, { status: 400 });
    await approveEmployee(ctx, parsed.data.email);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) { return failure(error); }
}

export async function DELETE(request: Request) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    const parsed = z.object({ id: z.string(), pending: z.boolean() }).safeParse(await readJsonBody(request));
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    await revokeEmployee(ctx, parsed.data.id, parsed.data.pending);
    return NextResponse.json({ ok: true });
  } catch (error) { return failure(error); }
}
