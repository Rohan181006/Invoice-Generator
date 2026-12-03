import type { Metadata } from "next";
import { Download, FileText } from "lucide-react";
import Link from "next/link";
import { LegalShell } from "@/components/legal/legal-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LEGAL_PLACEHOLDERS } from "@/legal.config";
import { getAllCurrentLegalDocuments } from "@/lib/legal/documents";

export const metadata: Metadata = {
  title: "Legal Center | Invoice Studio",
  description:
    "Terms and Conditions, Privacy Policy, Data Processing Agreement, Sub-processors, Cookie Notice, and Security Overview for Invoice Studio.",
  robots: { index: true, follow: true },
};

export default function LegalIndexPage() {
  const docs = getAllCurrentLegalDocuments();

  return (
    <LegalShell>
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Legal &amp; Compliance Documentation
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-heading sm:text-4xl">
            Invoice Studio Legal Center
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
            Plain-language terms, privacy practices, data processing commitments, and infrastructure
            disclosures for businesses using Invoice Studio.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {docs.map(({ meta, version }) => (
            <Card key={meta.slug} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-semibold text-primary-soft-foreground">
                    v{version}
                  </span>
                  <span>Last updated: {meta.lastUpdated}</span>
                </div>
                <CardTitle className="pt-2">{meta.title}</CardTitle>
                <CardDescription className="text-sm leading-relaxed">
                  {meta.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2 pt-0">
                <Button asChild size="sm">
                  <Link href={`/${meta.slug}`}>
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    <span>Read document</span>
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/${meta.slug}?print=1`}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Download as PDF</span>
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Entity &amp; Grievance Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider">Entity</span>
              <span className="text-foreground">{LEGAL_PLACEHOLDERS.COMPANY_LEGAL_NAME}</span>
            </div>
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider">Registration</span>
              <span className="text-foreground">{LEGAL_PLACEHOLDERS.CIN_OR_REG_NO}</span>
            </div>
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider">Support</span>
              <span className="text-foreground">{LEGAL_PLACEHOLDERS.SUPPORT_EMAIL}</span>
            </div>
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider">
                Grievance Officer
              </span>
              <span className="text-foreground">
                {LEGAL_PLACEHOLDERS.GRIEVANCE_OFFICER_NAME_AND_EMAIL}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </LegalShell>
  );
}
