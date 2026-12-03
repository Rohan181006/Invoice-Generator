"use client";

import { AlertCircle, Cookie, Download, MailCheck, ShieldAlert, Trash2 } from "lucide-react";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { useState } from "react";
import { openCookiePreferencesModal } from "@/components/legal/public-footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LEGAL_PLACEHOLDERS } from "@/legal.config";

export type PrivacyStatePayload = {
  isOwner: boolean;
  hasPassword: boolean;
  userEmail: string;
  consents: Array<{
    id: string;
    document: string;
    version: string;
    acceptedAt: string;
    method: string;
    signerName?: string;
  }>;
  jobs: Array<{
    id: string;
    type: string;
    status: string;
    filename: string;
    expiresAt: string | null;
    createdAt: string;
    downloadUrl: string | null;
  }>;
};

export function PrivacySettingsClient({ initialState }: { initialState: PrivacyStatePayload }) {
  const [state, setState] = useState<PrivacyStatePayload>(initialState);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const [deleteScope, setDeleteScope] = useState<"user" | "tenant">(
    initialState.isOwner ? "tenant" : "user",
  );
  const [password, setPassword] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [confirmationText, setConfirmationText] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [grievanceSubject, setGrievanceSubject] = useState("");
  const [grievanceMessage, setGrievanceMessage] = useState("");
  const [grievanceStatus, setGrievanceStatus] = useState<string | null>(null);
  const [submittingGrievance, setSubmittingGrievance] = useState(false);

  async function refreshJobs() {
    const res = await fetch("/api/privacy/jobs");
    if (res.ok) {
      setState((await res.json()) as PrivacyStatePayload);
    }
  }

  async function requestExport(scope: "user" | "tenant") {
    setExportStatus(null);
    setExporting(scope);
    try {
      const res = await fetch("/api/privacy/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error ?? "Could not start export");
      }
      await refreshJobs();
      setExportStatus("Export created and emailed. Download link stays active for 24 hours.");
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : "Could not export data");
    } finally {
      setExporting(null);
    }
  }

  async function submitDeletion(event: React.FormEvent) {
    event.preventDefault();
    setDeleteError(null);
    setDeleting(true);
    try {
      const res = await fetch("/api/privacy/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: deleteScope,
          ...(state.hasPassword ? { password } : { confirmEmail }),
          confirmationText,
          executeImmediately: true,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error ?? "Deletion failed");
      }
      await signOut({ callbackUrl: "/sign-in" });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete account");
      setDeleting(false);
    }
  }

  async function handleGrievanceSubmit(event: React.FormEvent) {
    event.preventDefault();
    setGrievanceStatus(null);
    setSubmittingGrievance(true);
    try {
      const res = await fetch("/api/privacy/grievance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: grievanceSubject, message: grievanceMessage }),
      });
      const payload = (await res.json()) as {
        error?: string;
        report?: { referenceCode: string };
      };
      if (!res.ok) {
        throw new Error(payload.error ?? "Could not submit privacy concern");
      }
      setGrievanceSubject("");
      setGrievanceMessage("");
      setGrievanceStatus(
        `Concern logged (Reference: ${payload.report?.referenceCode ?? "SUBMITTED"}) and forwarded to ${LEGAL_PLACEHOLDERS.GRIEVANCE_EMAIL}.`,
      );
    } catch (err) {
      setGrievanceStatus(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmittingGrievance(false);
    }
  }

  const expectedPhrase = deleteScope === "tenant" ? "DELETE WORKSPACE" : "DELETE MY ACCOUNT";

  return (
    <div className="space-y-6">
      {/* 1. Download my data */}
      <Card>
        <CardHeader>
          <CardTitle>Download my data</CardTitle>
          <CardDescription>
            Export your personal account records or (for workspace OWNERs) full Tenant JSON &amp;
            CSV bundles (invoices, recipients, and particulars). Export links remain active for 24
            hours.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(exporting)}
              onClick={() => void requestExport("user")}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{exporting === "user" ? "Preparing export..." : "Export account data"}</span>
            </Button>
            {state.isOwner && (
              <Button
                type="button"
                disabled={Boolean(exporting)}
                onClick={() => void requestExport("tenant")}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>
                  {exporting === "tenant"
                    ? "Preparing workspace export..."
                    : "Export workspace data (JSON + CSV)"}
                </span>
              </Button>
            )}
          </div>

          {exportStatus && <p className="text-sm text-muted-foreground">{exportStatus}</p>}

          {state.jobs.some((j) => j.type.startsWith("export_")) && (
            <div className="overflow-x-auto rounded-[14px] border border-border">
              <table className="w-full text-left text-sm">
                <thead className="bg-panel text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Created</th>
                    <th className="px-4 py-2.5">Expires</th>
                    <th className="px-4 py-2.5 text-right">File</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {state.jobs
                    .filter((j) => j.type.startsWith("export_"))
                    .map((job) => (
                      <tr key={job.id}>
                        <td className="px-4 py-2.5 font-medium text-heading">{job.type}</td>
                        <td className="px-4 py-2.5">{job.status}</td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">
                          {job.createdAt.slice(0, 10)}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">
                          {job.expiresAt ? job.expiresAt.slice(0, 16).replace("T", " ") : "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {job.downloadUrl ? (
                            <a
                              href={job.downloadUrl}
                              className="font-semibold text-primary underline underline-offset-2"
                            >
                              Download
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Accepted legal documents & cookie consent */}
      <Card>
        <CardHeader>
          <CardTitle>Accepted legal documents &amp; cookie consent</CardTitle>
          <CardDescription>
            History of agreements accepted for your account and workspace, plus cookie consent
            management.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-panel p-4">
            <div className="flex items-center gap-3">
              <Cookie className="h-5 w-5 text-heading" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-heading">Cookie &amp; tracking settings</p>
                <p className="text-xs text-muted-foreground">
                  Review essential cookies or withdraw optional analytics consent anytime.
                </p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={openCookiePreferencesModal}>
              Withdraw consent / manage cookies
            </Button>
          </div>

          <div className="overflow-x-auto rounded-[14px] border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-panel text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Document</th>
                  <th className="px-4 py-2.5">Version</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Accepted At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {state.consents.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-4 text-center text-muted-foreground">
                      No consent records recorded yet.
                    </td>
                  </tr>
                ) : (
                  state.consents.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-2.5 font-medium text-heading">
                        <Link href={`/${item.document}`} className="underline underline-offset-2">
                          {item.document.toUpperCase()}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">v{item.version}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{item.method}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">
                        {item.acceptedAt.slice(0, 16).replace("T", " ")} UTC
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* 3. Delete my account / workspace */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            <span>Delete account or workspace</span>
          </CardTitle>
          <CardDescription>
            Deletes database records, GridFS uploads, cached PDFs, and active sessions. Certain
            statutory GST tax records may require retention under applicable law — export your data
            first before deleting. Grace period: {LEGAL_PLACEHOLDERS.ACCOUNT_CLOSURE_RETENTION_DAYS}{" "}
            days (immediate deletion runs when confirmed here).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void submitDeletion(e)} className="space-y-4 max-w-xl">
            <div className="space-y-2 text-xs text-muted-foreground rounded-[12px] border border-border bg-panel p-3.5">
              <p className="font-semibold text-heading">What gets removed:</p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  {deleteScope === "tenant"
                    ? "All Tenant users, company profile, recipients, particulars, invoices, GridFS logos/signatures, and cached PDFs."
                    : "Your user profile, login credentials, password reset tokens, and personal consent records."}
                </li>
                <li>An audit entry and confirmation email are recorded upon completion.</li>
              </ul>
            </div>

            {state.isOwner && (
              <div className="space-y-1.5">
                <Label htmlFor="deleteScopeSelect">Deletion scope</Label>
                <select
                  id="deleteScopeSelect"
                  value={deleteScope}
                  onChange={(e) => setDeleteScope(e.target.value as "user" | "tenant")}
                  className="flex h-12 w-full rounded-[12px] border border-input bg-card px-4 text-sm text-foreground"
                >
                  <option value="tenant">Delete entire company workspace &amp; all data</option>
                  <option value="user">Delete my personal user account only</option>
                </select>
              </div>
            )}

            {state.hasPassword ? (
              <div className="space-y-1.5">
                <Label htmlFor="deletePassword">Current password (re-authentication)</Label>
                <Input
                  id="deletePassword"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="deleteConfirmEmail">
                  Confirm account email ({state.userEmail})
                </Label>
                <Input
                  id="deleteConfirmEmail"
                  type="email"
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  placeholder={state.userEmail}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="deletePhrase">Type {expectedPhrase} to confirm</Label>
              <Input
                id="deletePhrase"
                value={confirmationText}
                onChange={(e) => setConfirmationText(e.target.value)}
                placeholder={expectedPhrase}
              />
            </div>

            <FieldError message={deleteError} />

            <Button type="submit" variant="destructive" disabled={deleting}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{deleting ? "Deleting..." : "Confirm permanent deletion"}</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* 4. Grievance Officer & Report a Privacy Concern */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MailCheck className="h-5 w-5 text-heading" aria-hidden="true" />
            <span>Contact Grievance Officer / Report a privacy concern</span>
          </CardTitle>
          <CardDescription>
            Contact {LEGAL_PLACEHOLDERS.GRIEVANCE_OFFICER_NAME_AND_EMAIL} directly or submit a
            logged concern below.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleGrievanceSubmit(e)} className="space-y-4 max-w-xl">
            <div className="space-y-1.5">
              <Label htmlFor="grievanceSubject">Subject</Label>
              <Input
                id="grievanceSubject"
                value={grievanceSubject}
                onChange={(e) => setGrievanceSubject(e.target.value)}
                placeholder="Privacy question, data correction, or grievance"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grievanceMessage">Details</Label>
              <textarea
                id="grievanceMessage"
                rows={4}
                value={grievanceMessage}
                onChange={(e) => setGrievanceMessage(e.target.value)}
                placeholder="Describe your privacy request or concern"
                required
                className="flex w-full rounded-[12px] border border-input bg-card px-4 py-3 text-sm text-foreground transition-all duration-150 placeholder:text-placeholder focus-visible:border-[1.5px] focus-visible:border-ring focus-visible:shadow-glow focus-visible:outline-none"
              />
            </div>
            {grievanceStatus && (
              <p className="flex items-center gap-2 text-sm text-foreground">
                <AlertCircle className="h-4 w-4 shrink-0 text-heading" aria-hidden="true" />
                <span>{grievanceStatus}</span>
              </p>
            )}
            <Button type="submit" variant="outline" disabled={submittingGrievance}>
              {submittingGrievance ? "Sending..." : "Submit privacy concern"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
