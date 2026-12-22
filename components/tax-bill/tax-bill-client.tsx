"use client";

import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { sanitizeNumericInput } from "@/lib/utils";
import type { MonthlyTaxBill } from "@/services/tax-bill.service";

const MONTHS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
];

function formatAmount(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function TaxBillClient({ initialReport }: { initialReport: MonthlyTaxBill }) {
  const [month, setMonth] = useState(initialReport.month);
  const [year, setYear] = useState(initialReport.year);
  const [yearText, setYearText] = useState(String(initialReport.year));

  const query = useQuery<MonthlyTaxBill>({
    queryKey: ["tax-bill", month, year],
    initialData:
      month === initialReport.month && year === initialReport.year ? initialReport : undefined,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const response = await fetch(`/api/tax-bill?month=${month}&year=${year}`);
      const data = (await response.json()) as { report?: MonthlyTaxBill; error?: string };
      if (!response.ok || !data.report) {
        throw new Error(data.error ?? "Loading tax bill failed");
      }
      return data.report;
    },
  });

  const report = query.data;

  function handleExportExcel() {
    const anchor = document.createElement("a");
    anchor.href = `/api/tax-bill/export?month=${month}&year=${year}`;
    anchor.download = `Tax_Bill_${month}_${year}.xlsx`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <CardTitle>Select month &amp; year</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={!report || query.isFetching}
              onClick={handleExportExcel}
            >
              <Download className="h-4 w-4" />
              Export Excel (.xlsx)
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="space-y-2">
            <Label htmlFor="taxBillMonth">Month</Label>
            <select
              id="taxBillMonth"
              value={month}
              onChange={(event) => setMonth(Number(event.target.value))}
              className="flex h-12 w-44 rounded-[12px] border border-input bg-card px-4 text-sm text-foreground transition-all duration-150 focus-visible:border-[1.5px] focus-visible:border-ring focus-visible:shadow-glow focus-visible:outline-none"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="taxBillYear">Year</Label>
            <Input
              id="taxBillYear"
              type="text"
              inputMode="numeric"
              value={yearText}
              onChange={(event) => {
                const clean = sanitizeNumericInput(event.target.value, false).slice(0, 4);
                setYearText(clean);
                const next = Number(clean);
                if (clean.length === 4 && Number.isInteger(next) && next >= 2000 && next <= 2100) {
                  setYear(next);
                }
              }}
              placeholder="2026"
              className="w-28"
            />
          </div>
          <FieldError message={query.isError ? "Could not load monthly tax bill." : null} />
        </CardContent>
      </Card>

      {report && (
        <SpotlightCard className="overflow-x-auto">
          <div className="border-b px-4 py-4 text-center">
            <div className="text-lg font-bold tracking-wide">{report.companyName}</div>
            <div className="text-sm font-semibold text-muted-foreground">{report.heading}</div>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-panel text-left">
              <tr>
                <th className="p-3 text-center">S. No.</th>
                <th className="p-3">BE/SB No &amp; Date</th>
                <th className="p-3 text-right">Taxable Amount</th>
                <th className="p-3 text-right">CGST</th>
                <th className="p-3 text-right">SGST</th>
                <th className="p-3 text-right">IGST</th>
                <th className="p-3">Invoice No &amp; Date</th>
                <th className="p-3 text-right">GMR Warehouse Charges</th>
                <th className="p-3">Recipient Name</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row) => (
                <tr key={row.invoiceId} className="border-t transition-colors hover:bg-[var(--table-hover)]">
                  <td className="p-3 text-center">{row.serialNo}</td>
                  <td className="p-3">{row.beSbNoAndDate || "—"}</td>
                  <td className="p-3 text-right">{formatAmount(row.taxableAmountRupees)}</td>
                  <td className="p-3 text-right">{formatAmount(row.cgstRupees)}</td>
                  <td className="p-3 text-right">{formatAmount(row.sgstRupees)}</td>
                  <td className="p-3 text-right">{formatAmount(row.igstRupees)}</td>
                  <td className="p-3">{row.invoiceNoAndDate || "—"}</td>
                  <td className="p-3 text-right">
                    {row.gmrWarehouseChargesRupees === null
                      ? "—"
                      : formatAmount(row.gmrWarehouseChargesRupees)}
                  </td>
                  <td className="p-3 font-medium">{row.recipientName}</td>
                </tr>
              ))}
              {report.rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-muted-foreground">
                    No issued invoices found for {report.monthLabel}.
                  </td>
                </tr>
              )}
            </tbody>
            {report.rows.length > 0 && (
              <tfoot className="border-t bg-muted/30 font-semibold">
                <tr>
                  <td className="p-3" />
                  <td className="p-3">Totals</td>
                  <td className="p-3 text-right">
                    {formatAmount(report.totals.taxableAmountRupees)}
                  </td>
                  <td className="p-3 text-right">{formatAmount(report.totals.cgstRupees)}</td>
                  <td className="p-3 text-right">{formatAmount(report.totals.sgstRupees)}</td>
                  <td className="p-3 text-right">{formatAmount(report.totals.igstRupees)}</td>
                  <td className="p-3" />
                  <td className="p-3 text-right">
                    {formatAmount(report.totals.gmrWarehouseChargesRupees)}
                  </td>
                  <td className="p-3" />
                </tr>
              </tfoot>
            )}
          </table>
        </SpotlightCard>
      )}
    </div>
  );
}
