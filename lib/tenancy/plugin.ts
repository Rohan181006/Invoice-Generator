import { Schema, type Query } from "mongoose";
import { ForbiddenError } from "@/lib/errors";

export function requireTenantFilter(filter: Record<string, unknown>): void {
  if (!filter.tenantId) {
    throw new ForbiddenError("A tenantId filter is required for this query");
  }
}

export function applyTenantPlugin(schema: Schema): void {
  schema.add({
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: "Tenant",
      required: true,
      immutable: true,
      index: true,
    },
  });

  function guard(this: Query<unknown, unknown, unknown>) {
    requireTenantFilter(this.getFilter() as Record<string, unknown>);
  }

  schema.pre(/^(find|count|update|delete|distinct|replace)/, guard);
}
