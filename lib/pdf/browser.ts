import type { Browser, Page } from "playwright";
import { ServiceUnavailableError } from "@/lib/errors";

type PdfJobOptions = {
  headerTemplate: string;
  footerTemplate: string;
};

const MAX_CONCURRENT_PDF_JOBS = 4;
// Bound the wait queue so an authenticated user cannot exhaust memory by
// enqueuing unlimited renders faster than Chromium can drain them.
const MAX_QUEUED_PDF_JOBS = 32;

const globalForPdf = globalThis as typeof globalThis & {
  __pdfBrowser?: Browser;
  __pdfBrowserPromise?: Promise<Browser>;
  __pdfActiveJobs?: number;
  __pdfQueue?: Array<() => void>;
};

async function acquireSlot(): Promise<void> {
  const active = globalForPdf.__pdfActiveJobs ?? 0;
  if (active < MAX_CONCURRENT_PDF_JOBS) {
    globalForPdf.__pdfActiveJobs = active + 1;
    return;
  }
  const queue = globalForPdf.__pdfQueue ?? [];
  if (queue.length >= MAX_QUEUED_PDF_JOBS) {
    throw new ServiceUnavailableError(
      "PDF rendering is busy. Please try again in a few moments.",
    );
  }
  await new Promise<void>((resolve) => {
    queue.push(() => {
      globalForPdf.__pdfActiveJobs = (globalForPdf.__pdfActiveJobs ?? 0) + 1;
      resolve();
    });
    globalForPdf.__pdfQueue = queue;
  });
}

function releaseSlot(): void {
  globalForPdf.__pdfActiveJobs = Math.max(0, (globalForPdf.__pdfActiveJobs ?? 1) - 1);
  const next = globalForPdf.__pdfQueue?.shift();
  if (next) {
    next();
  }
}

function isServerlessLinuxRuntime(): boolean {
  return (
    process.platform === "linux" &&
    Boolean(
      process.env.NETLIFY ||
        process.env.AWS_LAMBDA_FUNCTION_NAME ||
        process.env.VERCEL,
    )
  );
}

async function launchChromiumBrowser(): Promise<Browser> {
  const { chromium } = await import("playwright");
  const customExecutablePath =
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim() ||
    process.env.CHROMIUM_EXECUTABLE_PATH?.trim();

  if (customExecutablePath) {
    return chromium.launch({
      executablePath: customExecutablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
  }

  if (isServerlessLinuxRuntime()) {
    const { default: chromiumPack } = await import("@sparticuz/chromium");
    chromiumPack.setGraphicsMode = false;
    const executablePath = await chromiumPack.executablePath();
    return chromium.launch({
      executablePath,
      headless: true,
      args: Array.from(
        new Set([...chromiumPack.args, "--no-sandbox", "--disable-dev-shm-usage"]),
      ),
    });
  }

  return chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
}

export async function getPdfBrowser(): Promise<Browser> {
  if (globalForPdf.__pdfBrowser?.isConnected()) {
    return globalForPdf.__pdfBrowser;
  }
  if (!globalForPdf.__pdfBrowserPromise) {
    globalForPdf.__pdfBrowserPromise = (async () => {
      const browser = await launchChromiumBrowser();
      browser.on("disconnected", () => {
        if (globalForPdf.__pdfBrowser === browser) {
          globalForPdf.__pdfBrowser = undefined;
          globalForPdf.__pdfBrowserPromise = undefined;
        }
      });
      globalForPdf.__pdfBrowser = browser;
      return browser;
    })().catch((error: unknown) => {
      globalForPdf.__pdfBrowserPromise = undefined;
      throw error;
    });
  }
  return globalForPdf.__pdfBrowserPromise;
}

export async function warmPdfBrowser(): Promise<void> {
  await getPdfBrowser();
}

async function waitForAssets(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const images = Array.from(document.querySelectorAll("img"));
    await Promise.all(
      images.map((img) => {
        if (img.complete) {
          return Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          img.addEventListener("load", () => resolve(), { once: true });
          img.addEventListener("error", () => resolve(), { once: true });
        });
      }),
    );
  });
}

export async function renderInvoicePdfFromUrl(
  url: string,
  options: PdfJobOptions,
): Promise<Buffer> {
  await acquireSlot();
  try {
    const browser = await getPdfBrowser();
    const targetOrigin = new URL(url).origin;
    const context = await browser.newContext({
      viewport: { width: 1240, height: 1754 },
    });

    try {
      const page = await context.newPage();
      await page.route("**/*", (route) => {
        const reqUrl = route.request().url();
        if (
          reqUrl.startsWith(targetOrigin) ||
          reqUrl.startsWith("data:") ||
          reqUrl.startsWith("blob:")
        ) {
          return route.continue();
        }
        return route.abort();
      });

      await page.goto(url, { waitUntil: "load", timeout: 15000 });
      await waitForAssets(page);
      await page.emulateMedia({ media: "print" });

      const pdfBuffer = await page.pdf({
        format: "A4",
        printBackground: true,
        preferCSSPageSize: false,
        displayHeaderFooter: true,
        headerTemplate: options.headerTemplate,
        footerTemplate: options.footerTemplate,
        margin: { top: "16mm", right: "10mm", bottom: "16mm", left: "10mm" },
      });
      return Buffer.from(pdfBuffer);
    } finally {
      await context.close();
    }
  } finally {
    releaseSlot();
  }
}
