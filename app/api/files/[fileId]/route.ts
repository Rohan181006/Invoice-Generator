import { Readable } from "node:stream";
import { headers } from "next/headers";
import { connectToDatabase } from "@/lib/db/mongoose";
import { AppError } from "@/lib/errors";
import { getTenantFile } from "@/lib/gridfs/files";
import { verifyPdfRenderToken } from "@/lib/pdf/token";
import { ServerTimingCollector } from "@/lib/perf/timing";
import { getTenantContext } from "@/lib/tenancy/context";

function errorResponse(error: unknown) {
  if (error instanceof AppError) {
    return Response.json({ error: error.message }, { status: error.statusCode });
  }
  console.error("Tenant file download failed", error);
  return Response.json({ error: "Internal server error" }, { status: 500 });
}

export async function GET(request: Request, context: { params: Promise<{ fileId: string }> }) {
  const timing = new ServerTimingCollector();
  try {
    const { fileId } = await context.params;
    const url = new URL(request.url);
    const pdfToken = url.searchParams.get("pdfToken");

    const tenantContext = await timing.measure("auth", async () => {
      if (pdfToken) {
        const verified = verifyPdfRenderToken(pdfToken);
        if (verified) {
          return verified;
        }
      }
      return getTenantContext();
    });

    await connectToDatabase();
    const file = await timing.measure("gridfs_read", () => getTenantFile(tenantContext, fileId));

    const etag = `"${fileId}-${file.length}"`;
    const requestHeaders = await headers();
    const cacheHeaders = {
      // Every uploaded GridFS fileId is an immutable ObjectId; changing an image creates a new fileId.
      "Cache-Control": "private, max-age=31536000, immutable",
      ETag: etag,
      Vary: "Cookie",
      "Server-Timing": timing.toHeaderValue(),
    };

    if (requestHeaders.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers: cacheHeaders });
    }

    const safeFilename = file.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    const body = Readable.toWeb(file.stream) as ReadableStream<Uint8Array>;

    return new Response(body, {
      headers: {
        ...cacheHeaders,
        "Content-Type": file.contentType,
        "Content-Length": String(file.length),
        "Content-Disposition": `inline; filename="${safeFilename}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
