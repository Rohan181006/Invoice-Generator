import { NextResponse, type NextRequest } from "next/server";
import { apiError } from "@/lib/api/handler";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { connectToDatabase } from "@/lib/db/mongoose";
import { NotFoundError, ServiceUnavailableError } from "@/lib/errors";
import { getCachedInvoicePdf, saveCachedInvoicePdf } from "@/lib/gridfs/files";
import { renderInvoicePdfFromUrl } from "@/lib/pdf/browser";
import { buildPdfRenderUrl } from "@/lib/pdf/origin";
import { signPdfRenderToken } from "@/lib/pdf/token";
import { ServerTimingCollector } from "@/lib/perf/timing";
import { getTenantContext } from "@/lib/tenancy/context";
import { scopedFindById, toObjectId } from "@/lib/tenancy/scope";
import { InvoiceModel } from "@/models/invoice.model";
import { getInvoicePrintModel } from "@/services/invoice-print.service";
import { uploadInvoicePdfToDrive } from "@/lib/drive/invoice-pdfs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RENDER_VERSION = "pdf-v3";

type RouteContext = { params: Promise<{ id: string }> };

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9-_]/g, "_") || "invoice";
}

function isBrowserMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("Executable doesn't exist") ||
    message.includes("Please run the following command to download new browsers")
  );
}

async function uploadFinalizedPdfBestEffort(
  tenantId: string,
  invoiceId: string,
  invoiceNumber: string,
  versionKey: string,
  bytes: Buffer,
): Promise<void> {
  try {
    await uploadInvoicePdfToDrive({
      tenantId,
      invoiceId,
      versionKey,
      filename: `${safeFilename(invoiceNumber)}.pdf`,
      bytes,
    });
  } catch {
    // Google Drive is optional; local PDF delivery must remain successful.
  }
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const timing = new ServerTimingCollector();
  try {
    const ctx = await timing.measure("auth", () => getTenantContext());
    const { id } = await params;

    await connectToDatabase();
    const meta = await timing.measure("db_meta", () =>
      scopedFindById(InvoiceModel, ctx, toObjectId(id, "invoiceId"))
        .select("status updatedAt invoiceNumber isDeleted snapshotVersion")
        .lean(),
    );

    if (!meta || meta.isDeleted) {
      throw new NotFoundError("Invoice not found");
    }

    const versionKey = `${RENDER_VERSION}-${meta.status}-${new Date(meta.updatedAt).getTime()}`;
    // Legacy documents may still resolve missing snapshot fields from the live profile.
    const cacheable = meta.status === "FINAL" && Boolean(meta.snapshotVersion);
    if (cacheable) {
      const cached = await timing.measure("cache_lookup", () =>
        getCachedInvoicePdf(ctx, id, versionKey),
      );
      if (cached) {
        await uploadFinalizedPdfBestEffort(
          ctx.tenantId,
          id,
          meta.invoiceNumber ?? "invoice",
          versionKey,
          cached,
        );
        return new NextResponse(new Uint8Array(cached), {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="${safeFilename(meta.invoiceNumber ?? "invoice")}.pdf"`,
            "Cache-Control": "private, max-age=300",
            "X-PDF-Cache": "HIT",
            "Server-Timing": timing.toHeaderValue(),
          },
        });
      }
    }

    // Rendering is the expensive path (Chromium). Cached PDFs above stay cheap,
    // so only throttle actual renders per user.
    const pdfRateLimit = await checkRateLimit(`invoice-pdf-render:${ctx.userId}`, {
      limit: 30,
      windowMs: 60 * 1000,
    });
    if (!pdfRateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many PDF renders. Please try again shortly." },
        {
          status: 429,
          headers: { "Retry-After": String(pdfRateLimit.retryAfterSeconds) },
        },
      );
    }

    const model = await timing.measure("db_print_model", () => getInvoicePrintModel(ctx, id));
    if (model.status === "DRAFT" && !(model.issuer.highCourtCity ?? "").trim()) {
      return NextResponse.json(
        { error: "Add High Court city in Company settings before downloading this draft." },
        { status: 400 },
      );
    }
    const token = signPdfRenderToken(ctx, id);
    const renderUrl = buildPdfRenderUrl(id, token);

    const pdf = await timing.measure("pdf_render", () =>
      renderInvoicePdfFromUrl(renderUrl.toString()),
    );

    if (model.status === "FINAL") {
      if (cacheable) {
        await timing.measure("cache_save", () =>
          saveCachedInvoicePdf(ctx, id, versionKey, pdf).catch(() => undefined),
        );
      }
      await uploadFinalizedPdfBestEffort(
        ctx.tenantId,
        id,
        model.invoiceNumber,
        versionKey,
        pdf,
      );
    }

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${safeFilename(model.invoiceNumber)}.pdf"`,
        "Cache-Control": cacheable ? "private, max-age=300" : "private, no-store",
        "X-PDF-Cache": "MISS",
        "Server-Timing": timing.toHeaderValue(),
      },
    });
  } catch (error) {
    if (error instanceof ServiceUnavailableError) {
      return NextResponse.json(
        { error: error.message },
        { status: 503, headers: { "Retry-After": "5" } },
      );
    }
    if (isBrowserMissing(error)) {
      return NextResponse.json(
        { error: "PDF browser is not installed. Run: npx playwright install chromium" },
        { status: 503 },
      );
    }
    return apiError(error, "PDF generation failed");
  }
}
