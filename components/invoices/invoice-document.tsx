import Image from "next/image";
import { memo, type CSSProperties } from "react";
import { DEFAULT_ACCENT_COLOR } from "@/lib/company/accent";
import { jurisdictionSentence, termsWithoutJurisdiction } from "@/lib/company/jurisdiction";
import { bpsToPercent, formatINR } from "@/lib/gst/money";
import { SHIPMENT_FIELD_LABELS } from "@/lib/invoices/shipment-labels";
import type { IAddress } from "@/models/tenant.model";
import type { InvoicePrintModel } from "@/services/invoice-print.service";

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split("-");
  if (parts.length !== 3) {
    return isoDate;
  }
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = SHORT_MONTHS[monthIdx];
  if (!month || !Number.isFinite(day)) {
    return isoDate;
  }
  return `${day} ${month} ${year}`;
}

function CompactAddress({ address }: { address: IAddress }) {
  const street = [address.line1, address.line2].filter(Boolean).join(", ");
  const cityState = [address.city, [address.state, address.pincode].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  const stateLine = [cityState, address.stateCode ? `State code ${address.stateCode}` : ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      {street && <div>{street}</div>}
      {stateLine && <div>{stateLine}</div>}
    </>
  );
}

function gstRateShort(model: InvoicePrintModel, index: number): string {
  const line = model.particulars[index];
  if (!line) {
    return "—";
  }
  if (line.igstRate > 0 && model.gstType === "INTER_STATE") {
    return `${bpsToPercent(line.igstRate)}%`;
  }
  if (line.cgstRate > 0 || line.sgstRate > 0) {
    return `${bpsToPercent(line.cgstRate)}% + ${bpsToPercent(line.sgstRate)}%`;
  }
  return "—";
}

function uniformRateSuffix(rates: number[]): string {
  const positive = rates.filter((rate) => rate > 0);
  const [first] = positive;
  if (first === undefined) {
    return "";
  }
  return positive.every((rate) => rate === first) ? ` ${bpsToPercent(first)}%` : "";
}

function tenantFileSrc(fileId: string): string | undefined {
  return fileId ? `/api/files/${fileId}` : undefined;
}

export const InvoiceDocument = memo(function InvoiceDocument({
  model,
  preview = false,
  imageSources,
}: {
  model: InvoicePrintModel;
  preview?: boolean;
  imageSources?: { logo?: string; signature?: string };
}) {
  const logo = imageSources ? imageSources.logo : tenantFileSrc(model.issuer.logoFileId);
  const signature = imageSources ? imageSources.signature : tenantFileSrc(model.issuer.signatureFileId);
  const customAccent =
    model.accentColor?.toUpperCase() !== DEFAULT_ACCENT_COLOR.toUpperCase()
      ? ({ "--invoice-accent": model.accentColor } as CSSProperties)
      : undefined;

  const taxableLines = model.particulars.filter((line) => line.taxableAmount > 0);
  const cgstLabel = `CGST${uniformRateSuffix(taxableLines.map((line) => line.cgstRate))}`;
  const sgstLabel = `SGST${uniformRateSuffix(taxableLines.map((line) => line.sgstRate))}`;
  const igstLabel = `IGST${uniformRateSuffix(taxableLines.map((line) => line.igstRate))}`;
  const isCompactSinglePage =
    model.particulars.length >= 7 && model.particulars.length <= 15;

  return (
    <article
      className={[
        "invoice-theme-lock",
        "invoice-document",
        preview ? "invoice-preview" : "",
        isCompactSinglePage ? "invoice-compact" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={customAccent}
    >
      {/* Top header */}
      <div className="doc-topline">
        <div className="flex items-start gap-3">
          {logo ? (
            <Image
              src={logo}
              alt="Company logo"
              width={48}
              height={48}
              className="rounded-lg object-contain"
              unoptimized
            />
          ) : null}
          <div>
            <h1 className="doc-company-name doc-ink-strong text-[16pt] font-bold leading-tight">
              {model.issuer.name}
            </h1>
            <div className="doc-ink-subtle mt-0.5 text-[8.5pt] leading-snug">
              <CompactAddress address={model.issuer.address} />
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="doc-title-bar">TAX INVOICE</div>
          <div className="doc-ink-subtle text-[8.5pt]">
            Invoice No.{" "}
            <span className="doc-ink-strong font-semibold">{model.invoiceNumber}</span>
          </div>
          <div className="doc-ink-subtle text-[8.5pt]">
            Date{" "}
            <span className="doc-ink-strong font-semibold">
              {formatDisplayDate(model.invoiceDate)}
            </span>
          </div>
          {model.status === "CANCELLED" && (
            <div className="doc-status-cancelled mt-1 text-[8.5pt] font-bold">{model.status}</div>
          )}
        </div>
      </div>

      {/* Rounded Billed To & Shipment Details cards */}
      <div className="doc-parties">
        <div className="doc-card">
          <div className="doc-card-label">Billed to</div>
          <div className="doc-ink-strong mt-1 font-bold">{model.recipient.name}</div>
          <div className="doc-ink-muted mt-0.5 text-[8.5pt] leading-snug">
            {model.recipient.addressText || <CompactAddress address={model.recipient.address} />}
          </div>
          <div className="doc-ink-muted mt-1 text-[8.5pt]">
            GSTIN{" "}
            <span className="doc-ink-strong font-semibold">{model.recipient.gstin || "—"}</span>
          </div>
        </div>
        <div className="doc-card">
          <div className="doc-card-label">Shipment details</div>
          <div className="doc-ink-muted mt-1 space-y-1 text-[8.5pt]">
            <div>
              Shipper{" "}
              <span className="doc-ink-strong font-semibold">{model.shipper || "—"}</span>
            </div>
            <div>
              Supply{" "}
              <span className="doc-ink-strong font-semibold">
                {model.gstType === "INTRA_STATE"
                  ? "Intra-state (CGST + SGST)"
                  : "Inter-state (IGST)"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Shipment table */}
      {model.shipmentRows.length > 0 && (
        <table className="doc-table doc-shipment">
          <thead>
            <tr>
              <th>
                <div>{SHIPMENT_FIELD_LABELS.beSbNo}</div>
                <div>{SHIPMENT_FIELD_LABELS.beSbDate}</div>
              </th>
              <th>{SHIPMENT_FIELD_LABELS.description}</th>
              <th className="text-right">{SHIPMENT_FIELD_LABELS.dutyRupees}</th>
              <th className="text-right">{SHIPMENT_FIELD_LABELS.assessableValueRupees}</th>
              <th className="text-right" aria-label={SHIPMENT_FIELD_LABELS.packages}>PKGS</th>
              <th className="text-right">{SHIPMENT_FIELD_LABELS.weight}</th>
              <th>
                <div>{SHIPMENT_FIELD_LABELS.hawbNo}</div>
                <div>{SHIPMENT_FIELD_LABELS.hawbDate}</div>
              </th>
              <th>
                <div>{SHIPMENT_FIELD_LABELS.mawbNo}</div>
                <div>{SHIPMENT_FIELD_LABELS.mawbDate}</div>
              </th>
            </tr>
          </thead>
          <tbody>
            {model.shipmentRows.map((row) => (
              <tr key={row._id.toString()}>
                <td>
                  <div className="doc-ink-strong font-medium">{row.beSbNo || "—"}</div>
                  <div className="doc-ink-subtle text-[7.5pt]">
                    {row.beSbDate ? formatDisplayDate(row.beSbDate) : "—"}
                  </div>
                </td>
                <td>{row.description || "—"}</td>
                <td className="text-right whitespace-nowrap">{formatINR(row.duty)}</td>
                <td className="text-right whitespace-nowrap">{formatINR(row.assessableValue)}</td>
                <td className="text-right">{row.packages}</td>
                <td className="text-right">{row.weight}</td>
                <td>
                  <div>{row.hawbNo || "—"}</div>
                  <div className="doc-ink-subtle text-[7.5pt]">
                    {row.hawbDate ? formatDisplayDate(row.hawbDate) : "—"}
                  </div>
                </td>
                <td>
                  <div>{row.mawbNo || "—"}</div>
                  <div className="doc-ink-subtle text-[7.5pt]">
                    {row.mawbDate ? formatDisplayDate(row.mawbDate) : "—"}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Particulars table */}
      <table className="doc-table doc-particulars">
        <thead>
          <tr>
            <th className="w-8">#</th>
            <th>Particulars</th>
            <th>SAC</th>
            <th className="text-right">Taxable</th>
            <th className="text-right">Non‑taxable</th>
            <th>GST</th>
            <th className="text-right">Tax</th>
            <th className="text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {model.particulars.map((line, index) => {
            const taxAmount = line.cgstAmount + line.sgstAmount + line.igstAmount;
            const amount = line.nonTaxableAmount + line.taxableAmount + taxAmount;
            return (
              <tr key={line._id.toString()}>
                <td className="doc-ink-subtle">{line.serialNo}</td>
                <td className="doc-ink-strong font-medium">{line.description}</td>
                <td className="doc-ink-muted">{line.sacCode || "—"}</td>
                <td className="text-right whitespace-nowrap">
                  {line.taxableAmount ? formatINR(line.taxableAmount) : "—"}
                </td>
                <td className="text-right whitespace-nowrap">
                  {line.nonTaxableAmount ? formatINR(line.nonTaxableAmount) : "—"}
                </td>
                <td className="doc-ink-muted whitespace-nowrap">{gstRateShort(model, index)}</td>
                <td className="text-right whitespace-nowrap">
                  {taxAmount ? formatINR(taxAmount) : "—"}
                </td>
                <td className="doc-ink-strong text-right font-semibold whitespace-nowrap">
                  {formatINR(amount)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Lower summary: Amount in words (left) + Totals breakdown (right) */}
      <div className="doc-summary-grid">
        <div>
          <div className="doc-card-label">Amount in words</div>
          <div className="doc-ink-strong mt-1 text-[9pt] font-semibold leading-snug">
            {model.totals.amountInWords}
          </div>
        </div>
        <div className="doc-totals-stack">
          <div className="doc-total-row">
            <span>Total taxable</span>
            <span>{formatINR(model.totals.totalTaxable)}</span>
          </div>
          <div className="doc-total-row">
            <span>Total non-taxable</span>
            <span>{formatINR(model.totals.totalNonTaxable)}</span>
          </div>
          {(model.gstType === "INTRA_STATE" ||
            model.totals.totalCGST > 0 ||
            model.totals.totalSGST > 0) && (
              <>
                <div className="doc-total-row">
                  <span>{cgstLabel}</span>
                  <span>{formatINR(model.totals.totalCGST)}</span>
                </div>
                <div className="doc-total-row">
                  <span>{sgstLabel}</span>
                  <span>{formatINR(model.totals.totalSGST)}</span>
                </div>
              </>
            )}
          {(model.gstType === "INTER_STATE" || model.totals.totalIGST > 0) && (
            <div className="doc-total-row">
              <span>{igstLabel}</span>
              <span>{formatINR(model.totals.totalIGST)}</span>
            </div>
          )}
          <div className="doc-total-divider" />
          <div className="doc-total-row doc-ink-strong font-bold">
            <span>Grand total</span>
            <span>{formatINR(model.totals.grandTotal)}</span>
          </div>
          <div className="doc-total-row">
            <span>Advance paid</span>
            <span>{formatINR(model.totals.advancePaid)}</span>
          </div>
          <div className="doc-balance-box">
            <span>Balance due</span>
            <span>{formatINR(model.totals.balanceDue)}</span>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="doc-bottom">
        <div>
          <div className="doc-card-label">Bank details</div>
          {model.bank ? (
            <div className="doc-ink-muted mt-1 space-y-0.5 text-[8.5pt]">
              <div>
                {model.bank.bankName}, {model.bank.branch}
              </div>
              <div>
                A/C No.{" "}
                <span className="doc-ink-strong font-semibold">{model.bank.accountNumber}</span>
              </div>
              <div>
                IFSC <span className="doc-ink-strong font-semibold">{model.bank.ifsc}</span>
              </div>
            </div>
          ) : (
            <div className="doc-ink-subtle mt-1 text-[8.5pt]">—</div>
          )}
        </div>

        <div>
          <div className="doc-card-label">Tax &amp; terms</div>
          <div className="doc-ink-muted mt-1 space-y-0.5 text-[8.5pt]">
            <div>
              GSTIN{" "}
              <span className="doc-ink-strong font-semibold">{model.issuer.gstin || "—"}</span>
            </div>
            {termsWithoutJurisdiction(model.terms, model.issuer.highCourtCity) && (
              <div className="doc-ink-muted whitespace-pre-wrap">
                {termsWithoutJurisdiction(model.terms, model.issuer.highCourtCity)}
              </div>
            )}
            {jurisdictionSentence(model.issuer.highCourtCity) && (
              <div className="doc-ink-strong font-medium">
                {jurisdictionSentence(model.issuer.highCourtCity)}
              </div>
            )}
          </div>
        </div>

        <div className="doc-ink-muted text-center text-[8.5pt]">
          {model.signatureEnabled && signature ? (
            <Image
              src={signature}
              alt="Authorised signature"
              width={130}
              height={46}
              className={
                isCompactSinglePage
                  ? "mx-auto max-h-9 w-auto object-contain"
                  : "mx-auto object-contain"
              }
              unoptimized
            />
          ) : (
            <div className={isCompactSinglePage ? "h-8" : "h-12"} />
          )}
          <div className="doc-sig-line mt-1 pt-1">Authorised signatory</div>
          <div className="doc-ink-strong font-semibold">{model.issuer.name}</div>
        </div>
      </div>

      <div className="doc-generated-note">This is a computer-generated invoice</div>
    </article>
  );
});
