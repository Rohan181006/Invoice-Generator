import { cache } from "react";
import { companyTag, dashboardTag, safeRevalidateTag } from "@/lib/cache/tags";
import { cachedQuery } from "@/lib/cache/server-cache";
import { toCompanyProfileValues } from "@/lib/company/profile";
import { connectToDatabase } from "@/lib/db/mongoose";
import { NotFoundError } from "@/lib/errors";
import type { TenantFileKind } from "@/lib/gridfs/files";
import { toObjectId } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import { CounterModel } from "@/models/counter.model";
import { TenantModel } from "@/models/tenant.model";
import type { CompanyProfileInput, CompanyProfileValues } from "@/schemas/tenant";
import { financialYearForDate, formatInvoiceNumber } from "./invoice-number.service";
import { writeAuditLog } from "./audit.service";

export type TenantShellInfo = {
  companyName: string;
  onboardingCompleted: boolean;
  highCourtCity: string;
  invoiceNumberSetupPending: boolean;
  invoiceNumberSetupLastNumber: number;
  invoiceNumberSetupFinancialYear: string;
};

export type InvoiceNumberSetupState = {
  completed: boolean;
  financialYear: string;
  prefix: string;
  lastInvoiceNumber: number;
  nextSequence: number;
  previewNumber: string;
  previewLabel: string;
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
          .select(
            "onboardingCompleted name companyProfile.name companyProfile.highCourtCity invoiceNumberSetupCompleted invoiceNumberSetupLastNumber invoiceNumberSetupFinancialYear",
          )
          .lean();
        if (!tenant) {
          throw new NotFoundError("Tenant not found");
        }
        return {
          companyName: tenant.companyProfile?.name || tenant.name || "Company",
          onboardingCompleted: Boolean(tenant.onboardingCompleted),
          highCourtCity: tenant.companyProfile?.highCourtCity ?? "",
          // Legacy tenants created before numbering setup existed stay on their sequence.
          invoiceNumberSetupPending: tenant.invoiceNumberSetupCompleted === false,
          invoiceNumberSetupLastNumber: tenant.invoiceNumberSetupLastNumber ?? 0,
          invoiceNumberSetupFinancialYear: tenant.invoiceNumberSetupFinancialYear ?? "",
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
      () => getCurrentCompanyProfile(ctx),
    ),
);

export async function getCurrentCompanyProfile(ctx: TenantContext): Promise<CompanyProfileValues> {
  const tenant = await loadTenant(ctx);
  return toCompanyProfileValues(tenant.companyProfile);
}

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

export function buildInvoiceNumberSetupState(
  profile: Pick<CompanyProfileValues, "invoicePrefix" | "financialYearStartMonth">,
  options: {
    now?: Date;
    completed?: boolean;
    lastInvoiceNumber?: number;
    financialYear?: string;
  } = {},
): InvoiceNumberSetupState {
  const now = options.now ?? new Date();
  const financialYear = options.financialYear || financialYearForDate(now, profile.financialYearStartMonth || 4);
  const lastInvoiceNumber = Math.max(0, Math.floor(options.lastInvoiceNumber ?? 0));
  const nextSequence = lastInvoiceNumber + 1;
  return {
    completed: Boolean(options.completed),
    financialYear,
    prefix: profile.invoicePrefix || "INV",
    lastInvoiceNumber,
    nextSequence,
    previewNumber: formatInvoiceNumber(profile.invoicePrefix || "INV", financialYear, nextSequence),
    previewLabel: `${nextSequence} | ${financialYear}`,
  };
}

export async function getInvoiceNumberSetupState(
  ctx: TenantContext,
): Promise<InvoiceNumberSetupState> {
  await connectToDatabase();
  const tenant = await TenantModel.findById(ctx.tenantId)
    .select(
      "companyProfile.invoicePrefix companyProfile.financialYearStartMonth invoiceNumberSetupCompleted invoiceNumberSetupLastNumber invoiceNumberSetupFinancialYear",
    )
    .lean();
  if (!tenant) {
    throw new NotFoundError("Tenant not found");
  }
  const profile = tenant.companyProfile ?? {};
  const currentFinancialYear = financialYearForDate(
    new Date(),
    profile.financialYearStartMonth || 4,
  );
  const storedFinancialYear = tenant.invoiceNumberSetupFinancialYear || "";
  const lastNumberForCurrentYear =
    storedFinancialYear === currentFinancialYear ? tenant.invoiceNumberSetupLastNumber ?? 0 : 0;
  return buildInvoiceNumberSetupState(profile, {
    completed: tenant.invoiceNumberSetupCompleted !== false,
    lastInvoiceNumber: lastNumberForCurrentYear,
    financialYear: currentFinancialYear,
  });
}

export async function setInvoiceNumberSetup(
  ctx: TenantContext,
  lastInvoiceNumber: number,
): Promise<InvoiceNumberSetupState> {
  await connectToDatabase();
  const tenant = await TenantModel.findById(ctx.tenantId)
    .select("companyProfile.invoicePrefix companyProfile.financialYearStartMonth")
    .lean();
  if (!tenant) {
    throw new NotFoundError("Tenant not found");
  }
  const profile = tenant.companyProfile ?? {};
  const financialYear = financialYearForDate(
    new Date(),
    profile.financialYearStartMonth || 4,
  );
  const safeLastNumber = Math.max(0, Math.floor(lastInvoiceNumber));
  const tenantObjectId = toObjectId(ctx.tenantId, "tenantId");

  await TenantModel.updateOne(
    { _id: tenantObjectId },
    {
      $set: {
        invoiceNumberSetupCompleted: true,
        invoiceNumberSetupLastNumber: safeLastNumber,
        invoiceNumberSetupFinancialYear: financialYear,
      },
    },
  );
  await CounterModel.findOneAndUpdate(
    { tenantId: tenantObjectId, financialYear },
    { $max: { sequence: safeLastNumber }, $set: { seeded: true } },
    { upsert: true },
  );
  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "SET_INVOICE_NUMBER_START",
    entity: "Tenant",
    entityId: ctx.tenantId,
    metadata: { lastInvoiceNumber: safeLastNumber, financialYear },
  });
  invalidateCompanyCaches(ctx.tenantId);
  return buildInvoiceNumberSetupState(profile, {
    completed: true,
    lastInvoiceNumber: safeLastNumber,
    financialYear,
  });
}

export async function setCompanyFile(
  ctx: TenantContext,
  kind: TenantFileKind,
  fileId: string,
): Promise<{ fileId: string; url: string }> {
  await loadTenant(ctx);
  const field = kind === "logo" ? "logoFileId" : "signatureFileId";

  await TenantModel.updateOne(
    { _id: ctx.tenantId },
    { $set: { [`companyProfile.${field}`]: fileId } },
  );

  // Issued invoices hold immutable references to earlier versions.
  invalidateCompanyCaches(ctx.tenantId);
  return { fileId, url: `/api/files/${fileId}` };
}

export async function clearCompanyFile(ctx: TenantContext, kind: TenantFileKind): Promise<void> {
  await loadTenant(ctx);
  const field = kind === "logo" ? "logoFileId" : "signatureFileId";

  await TenantModel.updateOne({ _id: ctx.tenantId }, { $set: { [`companyProfile.${field}`]: "" } });

  invalidateCompanyCaches(ctx.tenantId);
}
