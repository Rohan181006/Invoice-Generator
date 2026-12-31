import { expect, test } from "@playwright/test";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { apiPost, signInSeededUserViaUi } from "./helpers/control";
import { expectPdfTextNotToContain, expectPdfTextToContain } from "./helpers/pdf-text";
import { buildReferenceInvoiceForm } from "../tests/fixtures/invoice-fixtures";

type PageText = { widthPt: number; heightPt: number; text: string };

async function extractPdf(buffer: Buffer): Promise<{ numPages: number; pages: PageText[] }> {
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
  const pages: PageText[] = [];
  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    pages.push({ widthPt: viewport.width, heightPt: viewport.height, text });
  }
  return { numPages: doc.numPages, pages };
}

function parseRgb(value: string): [number, number, number] {
  const match = value.match(/rgba?\(([^)]+)\)/);
  if (!match) {
    throw new Error(`Not an rgb color: ${value}`);
  }
  const [r, g, b] = (match[1] ?? "").split(",").map((part) => Number(part.trim()));
  return [r!, g!, b!];
}

function channelSrgb(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]: [number, number, number]): number {
  return 0.2126 * channelSrgb(r) + 0.7152 * channelSrgb(g) + 0.0722 * channelSrgb(b);
}

function contrast(a: [number, number, number], b: [number, number, number]): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const ELEVEN_PARTICULARS = [
  { description: "Documentation Charges", sacCode: "996713", taxType: "TAXABLE", amountRupees: 100, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
  { description: "Service Charges", sacCode: "996713", taxType: "TAXABLE", amountRupees: 2000, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
  { description: "Handling Charges", sacCode: "996719", taxType: "TAXABLE", amountRupees: 500, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
  { description: "Clearance Charges", sacCode: "996719", taxType: "TAXABLE", amountRupees: 1000, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
  { description: "Menzil Charges", sacCode: "996791", taxType: "NON_TAXABLE", amountRupees: 3500, cgstPercent: 0, sgstPercent: 0, igstPercent: 0 },
  { description: "EDI Charges", sacCode: "996713", taxType: "NON_TAXABLE", amountRupees: 2200, cgstPercent: 0, sgstPercent: 0, igstPercent: 0 },
  { description: "Customs Duty", sacCode: "996713", taxType: "NON_TAXABLE", amountRupees: 1500, cgstPercent: 0, sgstPercent: 0, igstPercent: 0 },
  { description: "Airlines Charges", sacCode: "996791", taxType: "NON_TAXABLE", amountRupees: 900, cgstPercent: 0, sgstPercent: 0, igstPercent: 0 },
  { description: "Transportation Charges", sacCode: "996791", taxType: "TAXABLE", amountRupees: 750, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
  { description: "Agency Charges", sacCode: "996719", taxType: "TAXABLE", amountRupees: 650, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
  { description: "Miscellaneous Charges", sacCode: "996799", taxType: "TAXABLE", amountRupees: 400, cgstPercent: 9, sgstPercent: 9, igstPercent: 18 },
] as const;

test.describe("Invoice print & PDF contract", () => {
  test("does not prefetch every invoice print page from the list", async ({ page }) => {
    const tag = `list-prefetch-${Date.now()}`;
    await signInSeededUserViaUi(page, {
      companyName: `Invoice list QA ${tag}`,
      name: "Invoice list owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    const recRes = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: "List Prefetch Client",
      address: {
        line1: "1 Cargo Road",
        city: "New Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
    });
    expect(recRes.status).toBe(201);
    const invRes = await apiPost<{ invoice: { id: string } }>(page, "/api/invoices", {
      ...buildReferenceInvoiceForm(recRes.json.recipient.id, {
        invoiceNumber: `INV-LIST-${tag}`,
      }),
    });
    expect(invRes.status).toBe(201);

    const printRequests: string[] = [];
    page.on("request", (request) => {
      const pathname = new URL(request.url()).pathname;
      if (pathname.endsWith("/print") || pathname.endsWith("/edit")) {
        printRequests.push(pathname);
      }
    });

    await page.goto("/invoices");
    await expect(page.getByText(`INV-LIST-${tag}`)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(printRequests).toEqual([]);
  });

  test("prints one clean white A4 sheet with dark bold headings and no platform chrome", async ({
    page,
  }) => {
    const tag = `print-${Date.now()}`;
    const companyName = `Print QA ${tag}`;
    await signInSeededUserViaUi(page, {
      companyName,
      name: "Print QA Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    const recRes = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: "Premier Energies Global Pvt Ltd",
      address: {
        line1: "Plot 12, Industrial Estate",
        line2: "Gachibowli",
        city: "Hyderabad",
        state: "Telangana",
        stateCode: "36",
        pincode: "500032",
      },
      gstin: "36AALCP9141K1ZW",
      email: "accounts@premier.example.in",
      phone: "9848012345",
    });
    expect(recRes.status).toBe(201);
    const recipient = recRes.json.recipient;

    const invoiceNumber = `INV-PRINT-${tag}`;
    const invRes = await apiPost<{ invoice: { id: string } }>(page, "/api/invoices", {
      ...buildReferenceInvoiceForm(recipient.id, {
        invoiceNumber,
        particulars: ELEVEN_PARTICULARS as unknown as ReturnType<
          typeof buildReferenceInvoiceForm
        >["particulars"],
      }),
    });
    expect(invRes.status).toBe(201);
    const invoice = invRes.json.invoice;

    // Live Preview keeps its app panel but adopts the heavy invoice typography.
    await page.goto(`/invoices/${invoice.id}/edit`);
    await expect(page.locator(".invoice-preview")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Live preview" })).toBeVisible();
    const previewHead = page.locator(".invoice-preview .doc-particulars th").first();
    await expect(previewHead).toHaveCSS("font-weight", "800");
    await expect(previewHead).toHaveCSS("color", "rgb(11, 18, 32)");
    await expect(
      page.getByText("In the print dialog, set Margins to None", { exact: false }),
    ).toBeVisible();

    // Dedicated print route: invoice number as document title, no app shell.
    await page.goto(`/invoices/${invoice.id}/print`);
    await expect(page.locator(".invoice-document")).toBeVisible();
    await expect(page).toHaveTitle(invoiceNumber);
    // No app shell: the sidebar (with its account switcher) must not render.
    expect(await page.locator("aside", { hasText: "Business Account" }).count()).toBe(0);
    expect(await page.getByRole("link", { name: "Dashboard" }).count()).toBe(0);
    expect(
      await page.evaluate(() => {
        const wrapper = document.querySelector(".invoice-print-root");
        return Boolean(wrapper && wrapper.parentElement === document.body);
      }),
    ).toBe(true);
    await expect(
      page.getByText("In the print dialog, set Margins to None", { exact: false }),
    ).toBeVisible();

    await page.emulateMedia({ media: "print" });
    await page.waitForTimeout(150);

    const styles = await page.evaluate(() => {
      const doc = document.querySelector(".invoice-document") as HTMLElement;
      const th = document.querySelector(".doc-particulars th") as HTMLElement;
      const noPrint = document.querySelector(".invoice-print-root .no-print") as HTMLElement;
      const weights = Array.from(doc.querySelectorAll<HTMLElement>("*"))
        .filter((el) => (el.textContent ?? "").trim().length > 0)
        .map((el) => Number(getComputedStyle(el).fontWeight));
      const thStyle = getComputedStyle(th);
      const docStyle = getComputedStyle(doc);
      return {
        htmlBg: getComputedStyle(document.documentElement).backgroundColor,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        docBg: docStyle.backgroundColor,
        docWidth: doc.getBoundingClientRect().width,
        fontFamily: docStyle.fontFamily,
        fontSynthesis: docStyle.fontSynthesis,
        minWeight: Math.min(...weights),
        noPrintDisplay: getComputedStyle(noPrint).display,
        thColor: thStyle.color,
        thBg: thStyle.backgroundColor,
        thWeight: Number(thStyle.fontWeight),
        thFontSizePx: Number.parseFloat(thStyle.fontSize),
        thTransform: thStyle.textTransform,
        mutedColor: getComputedStyle(
          document.querySelector(".doc-ink-muted") as HTMLElement,
        ).color,
        subtleColor: getComputedStyle(
          document.querySelector(".doc-ink-subtle") as HTMLElement,
        ).color,
        labelColor: getComputedStyle(
          document.querySelector(".doc-card-label") as HTMLElement,
        ).color,
      };
    });

    expect(styles.htmlBg).toBe("rgb(255, 255, 255)");
    expect(styles.bodyBg).toBe("rgb(255, 255, 255)");
    expect(styles.docBg).toBe("rgb(255, 255, 255)");
    // 210mm at 96dpi.
    expect(styles.docWidth).toBeGreaterThan(792);
    expect(styles.docWidth).toBeLessThan(795);
    expect(styles.fontFamily.toLowerCase()).toContain("inter");
    expect(styles.fontSynthesis).toBe("none");
    expect(styles.minWeight).toBeGreaterThanOrEqual(600);
    expect(styles.noPrintDisplay).toBe("none");
    expect(styles.thColor).toBe("rgb(11, 18, 32)");
    expect(styles.thBg).toBe("rgb(241, 245, 249)");
    expect(styles.thWeight).toBeGreaterThanOrEqual(800);
    expect(styles.thFontSizePx).toBeGreaterThanOrEqual(8 * (96 / 72) - 0.1);
    expect(styles.thTransform).toBe("uppercase");

    expect(contrast(parseRgb(styles.thColor), parseRgb(styles.thBg))).toBeGreaterThanOrEqual(
      12,
    );
    for (const color of [styles.mutedColor, styles.subtleColor, styles.labelColor]) {
      expect(contrast(parseRgb(color), [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    }

    // Platform-injected badges (e.g. "Powered by Netlify") must not print.
    await page.evaluate(() => {
      const badge = document.createElement("div");
      badge.id = "platform-badge";
      badge.textContent = "Powered by Netlify";
      badge.style.cssText =
        "position:fixed;right:8px;bottom:8px;background:#fff;color:#000;padding:8px;z-index:9999";
      document.body.appendChild(badge);
    });
    await expect(page.locator("#platform-badge")).toHaveCSS("display", "none");

    const sheetPng = await page.locator(".invoice-document").screenshot();
    const pixels = await page.evaluate(
      async ({ base64, marginPx }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("No 2d context");
        }
        ctx.drawImage(image, 0, 0);
        const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const sample = (x: number, y: number) => {
          const index = (y * width + x) * 4;
          return [data[index], data[index + 1], data[index + 2]] as [number, number, number];
        };
        let nonWhite = 0;
        for (let y = marginPx; y < height - marginPx; y += 8) {
          for (const x of [marginPx, width - marginPx - 1]) {
            const [r, g, b] = sample(x, y);
            if (!(r >= 250 && g >= 250 && b >= 250)) {
              nonWhite += 1;
            }
          }
        }
        for (let x = marginPx; x < width - marginPx; x += 8) {
          for (const y of [marginPx, height - marginPx - 1]) {
            const [r, g, b] = sample(x, y);
            if (!(r >= 250 && g >= 250 && b >= 250)) {
              nonWhite += 1;
            }
          }
        }
        let candle = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] === 239 && data[i + 1] === 233 && data[i + 2] === 215) {
            candle += 1;
          }
        }
        return { width, height, nonWhite, candle };
      },
      { base64: sheetPng.toString("base64"), marginPx: Math.round((8 / 25.4) * 96) },
    );

    expect(pixels.nonWhite).toBe(0);
    expect(pixels.candle).toBe(0);
  });

  test("PDF output contains only invoice content and paginates 1, 11 and 40 rows correctly", async ({
    page,
  }) => {
    const tag = `print-pdf-${Date.now()}`;
    await signInSeededUserViaUi(page, {
      companyName: `Print PDF QA ${tag}`,
      name: "Print PDF Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    const recRes = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: "Premier Energies Global Pvt Ltd",
      address: {
        line1: "Plot 12, Industrial Estate",
        line2: "Gachibowli",
        city: "Hyderabad",
        state: "Telangana",
        stateCode: "36",
        pincode: "500032",
      },
      gstin: "36AALCP9141K1ZW",
      email: "accounts@premier.example.in",
      phone: "9848012345",
    });
    expect(recRes.status).toBe(201);
    const recipient = recRes.json.recipient;

    async function createInvoice(invoiceNumber: string, particularCount: number) {
      const particulars =
        particularCount === 11
          ? ELEVEN_PARTICULARS
          : Array.from({ length: particularCount }, (_, i) => ({
              description: `Line Item #${i + 1}`,
              sacCode: "996713",
              taxType: "TAXABLE" as const,
              amountRupees: 100,
              cgstPercent: 9,
              sgstPercent: 9,
              igstPercent: 18,
            }));
      const res = await apiPost<{ invoice: { id: string } }>(page, "/api/invoices", {
        ...buildReferenceInvoiceForm(recipient.id, {
          invoiceNumber,
          particulars: particulars as unknown as ReturnType<
            typeof buildReferenceInvoiceForm
          >["particulars"],
        }),
      });
      expect(res.status).toBe(201);
      return res.json.invoice;
    }

    async function readPdf(invoiceId: string) {
      const res = await page.request.get(`/api/invoices/${invoiceId}/pdf`);
      expect(res.status()).toBe(200);
      return extractPdf(await res.body());
    }

    function expectOnlyInvoiceContent(text: string) {
      const lowered = text.toLowerCase();
      for (const forbidden of [
        "netlify",
        "powered by",
        "netlify.app",
        "http",
        "invoice saas",
        "printed on",
        "1/1",
        "page 1 of",
      ]) {
        expect(lowered).not.toContain(forbidden);
      }
    }

    const one = await createInvoice(`INV-1ROW-${tag}`, 1);
    const onePdf = await readPdf(one.id);
    expect(onePdf.numPages).toBe(1);
    expect(onePdf.pages[0]!.widthPt).toBeGreaterThan(590);
    expect(onePdf.pages[0]!.heightPt).toBeGreaterThan(838);
    expectOnlyInvoiceContent(onePdf.pages[0]!.text);
    expectPdfTextToContain(onePdf.pages[0]!.text, "Line Item #1");

    const eleven = await createInvoice(`INV-11ROW-${tag}`, 11);
    const elevenPdf = await readPdf(eleven.id);
    expect(elevenPdf.numPages).toBe(1);
    expectOnlyInvoiceContent(elevenPdf.pages.map((p) => p.text).join(" "));
    for (const description of [
      "Menzil Charges",
      "EDI Charges",
      "Customs Duty",
      "Service Charges",
    ]) {
      expectPdfTextToContain(elevenPdf.pages[0]!.text, description);
    }

    const forty = await createInvoice(`INV-40ROW-${tag}`, 40);
    const fortyPdf = await readPdf(forty.id);
    expect(fortyPdf.numPages).toBeGreaterThanOrEqual(2);
    expectOnlyInvoiceContent(fortyPdf.pages.map((p) => p.text).join(" "));
    expectPdfTextToContain(fortyPdf.pages[0]!.text, "PARTICULARS");
    expectPdfTextToContain(fortyPdf.pages[1]!.text, "PARTICULARS");
    expectPdfTextToContain(
      fortyPdf.pages[fortyPdf.pages.length - 1]!.text,
      "Authorised signatory",
    );
    expectPdfTextNotToContain(fortyPdf.pages[0]!.text, "Authorised signatory");
  });
});
