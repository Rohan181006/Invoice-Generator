import { ServiceUnavailableError } from "@/lib/errors";

function parseHttpUrl(value: string): URL | undefined {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    return;
  }
  return url;
}

export function isPdfRenderOrigin(value: string): boolean {
  const url = parseHttpUrl(value);
  return !!url && url.pathname === "/" && !url.search && !url.hash;
}

export function getPdfRenderOrigin(env: NodeJS.ProcessEnv = process.env): string {
  const renderOrigin = env.PDF_RENDER_ORIGIN?.trim();
  const configured = renderOrigin || env.AUTH_URL?.trim() || env.NEXTAUTH_URL?.trim();
  if (configured) {
    const url = parseHttpUrl(configured);
    if (url && (!renderOrigin || isPdfRenderOrigin(renderOrigin))) {
      return url.origin;
    }
    throw new ServiceUnavailableError("PDF render origin is not configured correctly");
  }

  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ServiceUnavailableError("PDF render origin is not configured correctly");
  }
  return new URL(`http://127.0.0.1:${port}`).origin;
}

export function buildPdfRenderUrl(invoiceId: string, token: string): URL {
  const url = new URL(`/pdf-render/${encodeURIComponent(invoiceId)}`, getPdfRenderOrigin());
  url.searchParams.set("token", token);
  return url;
}
