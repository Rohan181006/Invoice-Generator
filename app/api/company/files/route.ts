import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { AppError, ValidationError } from "@/lib/errors";
import {
  ALLOWED_TENANT_FILE_TYPES,
  MAX_TENANT_FILE_SIZE,
  uploadTenantFile,
  type TenantFileKind,
} from "@/lib/gridfs/files";
import { assertAllowedImage } from "@/lib/security/image-validation";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { writeAuditLog } from "@/services/audit.service";
import { clearCompanyFile, setCompanyFile } from "@/services/company.service";

function parseKind(kind: string | null): TenantFileKind {
  if (kind !== "logo" && kind !== "signature") {
    throw new ValidationError("kind must be logo or signature");
  }
  return kind;
}

export async function POST(request: NextRequest) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");

    const kind = parseKind(request.nextUrl.searchParams.get("kind"));
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new ValidationError("A file is required");
    }
    if (file.size === 0 || file.size > MAX_TENANT_FILE_SIZE) {
      throw new ValidationError("File must be between 1 byte and 2 MB");
    }
    if (
      !ALLOWED_TENANT_FILE_TYPES.includes(file.type as (typeof ALLOWED_TENANT_FILE_TYPES)[number])
    ) {
      throw new ValidationError("Only PNG, JPG and WEBP images are allowed");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    assertAllowedImage(buffer, file.type);

    const fileId = await uploadTenantFile(ctx, {
      buffer,
      filename: file.name,
      contentType: file.type,
      kind,
    });
    const result = await setCompanyFile(ctx, kind, fileId);

    await writeAuditLog({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "UPLOAD_COMPANY_FILE",
      entity: "Tenant",
      entityId: ctx.tenantId,
      metadata: { kind, fileId },
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("File upload failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");

    const kind = parseKind(request.nextUrl.searchParams.get("kind"));
    await clearCompanyFile(ctx, kind);

    await writeAuditLog({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "DELETE_COMPANY_FILE",
      entity: "Tenant",
      entityId: ctx.tenantId,
      metadata: { kind },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("File deletion failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
