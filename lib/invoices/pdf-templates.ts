export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const PRINT_TEXT_COLOR = "#111827";

const shellStyle =
  `font-family:Arial,Helvetica,sans-serif;font-size:8pt;color:${PRINT_TEXT_COLOR};width:100%;padding:0 10mm;display:flex;justify-content:space-between;`;

export function buildPdfHeaderTemplate(input: {
  companyName: string;
  invoiceNumber: string;
}): string {
  return `<div style="${shellStyle}"><span>${escapeHtml(input.companyName)}</span><span>Invoice ${escapeHtml(input.invoiceNumber)}</span></div>`;
}

export function buildPdfFooterTemplate(input: { gstin: string }): string {
  return `<div style="${shellStyle}"><span>GSTIN ${escapeHtml(input.gstin)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;
}
