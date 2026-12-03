import { cache } from "react";
import { companyTag, dashboardTag, safeRevalidateTag } from "@/lib/cache/tags";
import { cachedQuery } from "@/lib/cache/server-cache";
import { toCompanyProfileValues } from "@/lib/company/profile";
import { connectToDatabase } from "@/lib/db/mongoose";
import { NotFoundError } from "@/lib/errors";
import type { TenantFileKind } from "@/lib/gridfs/files";
import { deleteTenantFile } from "@/lib/gridfs/files";
import type { TenantContext } from "@/lib/tenancy/types";
import { TenantModel } from "@/models/tenant.model";
import type { CompanyProfileInput, CompanyProfileValues } from "@/schemas/tenant";

export type TenantShellInfo = {
  companyName: string;
  onboardingCompleted: boolean;
};

async function loadTenant(ctx: TenantContext) {
  await connectToDatabase();
  const tenant = await TenantModel.findById(ctx.tenantId).lean();
  if (!tenant) {
    throw new NotFoundError("Tenant not found");
  }
  return tenant;
}

function invalidateCompanyCaches(tenantId: string) {
  safeRevalidateTag(companyTag(tenantId));
  safeRevalidateTag(dashboardTag(tenantId));
}

export const getTenantShellInfo = cache(
  async (ctx: TenantContext): Promise<TenantShellInfo> =>
    cachedQuery(
      ["tenant-shell", ctx.tenantId],
      [companyTag(ctx.tenantId)],
      60,
      async () => {
        await connectToDatabase();
        const tenant = await TenantModel.findById(ctx.tenantId)
          .select("onboardingCompleted companyProfile.name name")
          .lean();
        if (!tenant) {
          throw new NotFoundError("Tenant not found");
        }
        return {
          companyName: tenant.companyProfile?.name || tenant.name || "Company",
          onboardingCompleted: Boolean(tenant.onboardingCompleted),
        };
      },
    ),
);

export const isOnboardingCompleted = cache(async (ctx: TenantContext): Promise<boolean> => {
  const info = await getTenantShellInfo(ctx);
  return info.onboardingCompleted;
});

export const getCompanyProfile = cache(
  async (ctx: TenantContext): Promise<CompanyProfileValues> =>
    cachedQuery(
      ["company-profile", ctx.tenantId],
      [companyTag(ctx.tenantId)],
      60,
      async () => {
        const tenant = await loadTenant(ctx);
        return toCompanyProfileValues(tenant.companyProfile);
      },
    ),
);

export async function updateCompanyProfile(
  ctx: TenantContext,
  input: CompanyProfileInput,
  options: { completeOnboarding?: boolean } = {},
): Promise<CompanyProfileValues> {
  await connectToDatabase();
  const tenant = await TenantModel.findByIdAndUpdate(
    ctx.tenantId,
    {
      $set: {
        companyProfile: input,
        ...(options.completeOnboarding ? { onboardingCompleted: true } : {}),
      },
    },
    { new: true, runValidators: true },
  ).lean();

  if (!tenant) {
    throw new NotFoundError("Tenant not found");
  }
  invalidateCompanyCaches(ctx.tenantId);
  return toCompanyProfileValues(tenant.companyProfile);
}

export async function setCompanyFile(
  ctx: TenantContext,
  kind: TenantFileKind,
  fileId: string,
): Promise<{ fileId: string; url: string }> {
  const tenant = await loadTenant(ctx);
  const field = kind === "logo" ? "logoFileId" : "signatureFileId";
  const previousFileId = tenant.companyProfile[field];

  await TenantModel.updateOne(
    { _id: ctx.tenantId },
    { $set: { [`companyProfile.${field}`]: fileId } },
  );

  if (previousFileId && previousFileId !== fileId) {
    await deleteTenantFile(ctx, previousFileId);
  }

  invalidateCompanyCaches(ctx.tenantId);
  return { fileId, url: `/api/files/${fileId}` };
}

export async function clearCompanyFile(ctx: TenantContext, kind: TenantFileKind): Promise<void> {
  const tenant = await loadTenant(ctx);
  const field = kind === "logo" ? "logoFileId" : "signatureFileId";
  const previousFileId = tenant.companyProfile[field];

  await TenantModel.updateOne({ _id: ctx.tenantId }, { $set: { [`companyProfile.${field}`]: "" } });

  if (previousFileId) {
    await deleteTenantFile(ctx, previousFileId);
  }

  invalidateCompanyCaches(ctx.tenantId);
}
