import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { requireTenantFilter } from "@/lib/tenancy/plugin";
import {
  assertFileTenant,
  assertTenantOwned,
  buildTenantFilter,
  toObjectId,
} from "@/lib/tenancy/scope";
import { hasRole, type TenantContext } from "@/lib/tenancy/types";
import { gstIdentitySchema, gstinSchema, ifscSchema, panSchema } from "@/schemas/common";

const tenantId = new Types.ObjectId().toHexString();
const otherTenantId = new Types.ObjectId().toHexString();
const ctx: TenantContext = {
  tenantId,
  userId: new Types.ObjectId().toHexString(),
  role: "OWNER",
};

describe("tenant scope helpers", () => {
  it("stamps the session tenant id onto every filter", () => {
    const filter = buildTenantFilter(ctx, {
      tenantId: otherTenantId,
      status: "DRAFT",
    });
    expect(String(filter.tenantId)).toBe(tenantId);
    expect(filter.status).toBe("DRAFT");
  });

  it("rejects queries without a tenant filter", () => {
    expect(() => requireTenantFilter({})).toThrow(ForbiddenError);
    expect(() => requireTenantFilter({ tenantId })).not.toThrow();
  });

  it("rejects documents owned by another tenant", () => {
    expect(() =>
      assertTenantOwned({ tenantId: new Types.ObjectId(otherTenantId) }, ctx),
    ).toThrow(NotFoundError);
    expect(() => assertTenantOwned({ tenantId: new Types.ObjectId(tenantId) }, ctx)).not.toThrow();
  });

  it("rejects GridFS files without a matching tenant in metadata", () => {
    expect(() => assertFileTenant(undefined, ctx)).toThrow(NotFoundError);
    expect(() => assertFileTenant({ tenantId: otherTenantId }, ctx)).toThrow(NotFoundError);
    expect(() => assertFileTenant({ tenantId }, ctx)).not.toThrow();
  });

  it("validates object ids", () => {
    expect(toObjectId(tenantId).toHexString()).toBe(tenantId);
    expect(() => toObjectId("not-an-id")).toThrow();
  });

  it("enforces role hierarchy", () => {
    expect(hasRole("OWNER", "ADMIN")).toBe(true);
    expect(hasRole("STAFF", "ADMIN")).toBe(false);
  });
});

describe("Indian identity validation", () => {
  it("accepts a well-formed GSTIN", () => {
    expect(gstinSchema.safeParse("27AAPFU0939F1ZV").success).toBe(true);
    expect(gstinSchema.safeParse("27AAPFU0939F1Z").success).toBe(false);
  });

  it("requires the GSTIN prefix to match the state code", () => {
    expect(gstIdentitySchema.safeParse({ stateCode: "27", gstin: "27AAPFU0939F1ZV" }).success).toBe(
      true,
    );
    expect(gstIdentitySchema.safeParse({ stateCode: "09", gstin: "27AAPFU0939F1ZV" }).success).toBe(
      false,
    );
  });

  it("validates PAN and IFSC formats", () => {
    expect(panSchema.safeParse("ABCDE1234F").success).toBe(true);
    expect(panSchema.safeParse("abcde1234f").success).toBe(true);
    expect(ifscSchema.safeParse("HDFC0001234").success).toBe(true);
    expect(ifscSchema.safeParse("HDFC11234").success).toBe(false);
  });
});
