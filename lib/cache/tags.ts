import { revalidateTag } from "next/cache";

export function companyTag(tenantId: string): string {
  return `company:${tenantId}`;
}

export function recipientsTag(tenantId: string): string {
  return `recipients:${tenantId}`;
}

export function particularsTag(tenantId: string, recipientId?: string): string {
  return recipientId ? `particulars:${tenantId}:${recipientId}` : `particulars:${tenantId}`;
}

export function dashboardTag(tenantId: string): string {
  return `dashboard:${tenantId}`;
}

export function invoicesTag(tenantId: string): string {
  return `invoices:${tenantId}`;
}

export function sessionTag(userId: string): string {
  return `session:${userId}`;
}

export function safeRevalidateTag(tag: string): void {
  try {
    revalidateTag(tag, { expire: 0 });
  } catch {
    // Outside Next.js request context (e.g. unit tests / CLI scripts)
  }
}
