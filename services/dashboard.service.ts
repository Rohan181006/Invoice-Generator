import { cache } from "react";
import type { Types } from "mongoose";
import { cachedQuery } from "@/lib/cache/server-cache";
import { dashboardTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import type { InvoiceSummary } from "@/lib/invoices/serialize";
import { scopedAggregate, scopedCount } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import { InvoiceModel, type IInvoice } from "@/models/invoice.model";
import { WorkspaceParticularModel } from "@/models/particular.model";
import { RecipientModel } from "@/models/recipient.model";
import { getTenantShellInfo } from "./company.service";

type DashboardFacetResult = {
  totals: Array<{ count: number }>;
  recent: Array<{
    _id: Types.ObjectId | string;
    invoiceNumber?: string;
    status: IInvoice["status"];
    paymentStatus: IInvoice["paymentStatus"];
    recipientName: string;
    invoiceDate: Date | string;
    totals?: { grandTotal?: number; balanceDue?: number };
    cancellationReason?: string;
    updatedAt: Date | string;
  }>;
};

export type DashboardSummary = {
  companyName: string;
  onboardingCompleted: boolean;
  role: string;
  invoiceCount: number;
  recipientCount: number;
  workspaceParticularCount: number;
  highCourtCity: string;
  invoiceNumberSetupPending: boolean;
  recentInvoices: InvoiceSummary[];
};

const DASHBOARD_CACHE_TTL_SECONDS = 45;

export const getDashboardSummary = cache(
  async (ctx: TenantContext): Promise<DashboardSummary> =>
    cachedQuery(
      ["dashboard-summary", ctx.tenantId],
      [dashboardTag(ctx.tenantId)],
      DASHBOARD_CACHE_TTL_SECONDS,
      async () => {
        await connectToDatabase();
        const [shell, aggregateRows, recipientCount, workspaceParticularCount] = await Promise.all([
          getTenantShellInfo(ctx),
          scopedAggregate<IInvoice, DashboardFacetResult>(InvoiceModel, ctx, [
            { $match: { isDeleted: false } },
            {
              $facet: {
                totals: [{ $count: "count" }],
                recent: [
                  { $sort: { updatedAt: -1 } },
                  { $limit: 5 },
                  {
                    $project: {
                      _id: 1,
                      invoiceNumber: 1,
                      status: 1,
                      paymentStatus: 1,
                      recipientName: 1,
                      invoiceDate: 1,
                      "totals.grandTotal": 1,
                      "totals.balanceDue": 1,
                      cancellationReason: 1,
                      updatedAt: 1,
                    },
                  },
                ],
              },
            },
          ]),
          scopedCount(RecipientModel, ctx, { archivedAt: { $exists: false } }),
          scopedCount(WorkspaceParticularModel, ctx, {}),
        ]);

        const facet = aggregateRows[0];
        const invoiceCount = facet?.totals[0]?.count ?? 0;
        const recentInvoices: InvoiceSummary[] = (facet?.recent ?? []).map((doc) => ({
          id: doc._id.toString(),
          invoiceNumber: doc.invoiceNumber ?? "",
          status: doc.status,
          paymentStatus: doc.paymentStatus,
          recipientName: doc.recipientName,
          invoiceDate: new Date(doc.invoiceDate).toISOString().slice(0, 10),
          grandTotal: doc.totals?.grandTotal ?? 0,
          balanceDue: doc.totals?.balanceDue ?? 0,
          cancellationReason: doc.cancellationReason ?? "",
          updatedAt: new Date(doc.updatedAt).toISOString(),
        }));

        return {
          companyName: shell.companyName,
          onboardingCompleted: shell.onboardingCompleted,
          role: ctx.role,
          invoiceCount,
          recipientCount,
          workspaceParticularCount,
          highCourtCity: shell.highCourtCity,
          invoiceNumberSetupPending: shell.invoiceNumberSetupPending,
          recentInvoices,
        };
      },
    ),
);
