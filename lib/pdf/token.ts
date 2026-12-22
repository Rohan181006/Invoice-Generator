import crypto from "node:crypto";
import { getConfiguredAuthSecret } from "@/lib/env";
import { ServiceUnavailableError } from "@/lib/errors";
import { ROLES, type Role, type TenantContext } from "@/lib/tenancy/types";

type PdfTokenPayload = {
  invoiceId: string;
  tenantId: string;
  userId: string;
  role: Role;
  exp: number;
};

function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function signPdfRenderToken(
  ctx: TenantContext,
  invoiceId: string,
  ttlSeconds = 90,
): string {
  const secret = getConfiguredAuthSecret();
  if (!secret) {
    throw new ServiceUnavailableError("PDF signing key is not configured");
  }
  const payload: PdfTokenPayload = {
    invoiceId,
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    role: ctx.role,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`invoice-pdf:${encoded}`)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyPdfRenderToken(
  token: string,
  expectedInvoiceId: string,
): TenantContext | null {
  const secret = getConfiguredAuthSecret();
  if (!secret) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, sig] = parts;
  if (!encoded || !sig) {
    return null;
  }

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`invoice-pdf:${encoded}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<PdfTokenPayload>;
    if (
      typeof decoded.invoiceId !== "string" ||
      typeof decoded.tenantId !== "string" ||
      typeof decoded.userId !== "string" ||
      !isRole(decoded.role) ||
      typeof decoded.exp !== "number" ||
      !Number.isSafeInteger(decoded.exp) ||
      decoded.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    if (decoded.invoiceId !== expectedInvoiceId) {
      return null;
    }
    return {
      tenantId: decoded.tenantId,
      userId: decoded.userId,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}
