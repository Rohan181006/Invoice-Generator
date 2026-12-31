"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type DriveStatus = {
  connected: boolean;
  accountEmail?: string;
  connectedAt?: string;
  authStatus?: "CONNECTED" | "REAUTH_REQUIRED";
  uploads?: { pending: number; paused: number; retryable: number; uploaded: number; failed: number };
};

type DriveRetryResult = {
  attempted: number;
  uploaded: number;
  retryScheduled: number;
  reconnectRequired: boolean;
};

async function readDriveStatus(): Promise<DriveStatus> {
  const response = await fetch("/api/drive/status", { cache: "no-store" });
  const payload = (await response.json()) as DriveStatus & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Could not load Google Drive status.");
  return payload;
}

export function DriveConnectionCard({ canManage }: { canManage: boolean }) {
  const [drive, setDrive] = useState<DriveStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams(window.location.search);
    const callbackState = query.get("drive");
    void readDriveStatus()
      .then((status) => {
        if (!active) return;
        setDrive(status);
        if (callbackState === "connected") setMessage("Google Drive connected.");
        if (callbackState === "authorization-cancelled") {
          setMessage("Google Drive connection cancelled.");
        }
        if (callbackState === "authorization-failed" || callbackState === "authorization-expired") {
          setMessage("Google Drive connection did not complete. Try again.");
        }
      })
      .catch((error: Error) => {
        if (active) setMessage(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function refreshStatus() {
    setDrive(await readDriveStatus());
  }

  async function disconnect() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/drive/disconnect", { method: "POST" });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not disconnect Google Drive.");
      setMessage("Google Drive disconnected. Existing Drive files remain in your account.");
      await refreshStatus();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not disconnect Google Drive.");
    } finally {
      setBusy(false);
    }
  }

  async function retryUploads() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/drive/retry", { method: "POST" });
      const payload = (await response.json()) as DriveRetryResult & { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not retry uploads.");
      setMessage(
        payload.reconnectRequired
          ? "Reconnect Google Drive before retrying uploads."
          : `Uploads queued for retry. ${payload.attempted} scheduled.`,
      );
      await refreshStatus();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not retry uploads.");
    } finally {
      setBusy(false);
    }
  }

  const uploadSummary = drive?.uploads;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Google Drive</CardTitle>
        <CardDescription>
          Save finalized invoice PDFs in your Google Drive account. Google receives only files you
          choose to upload.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading Google Drive status…
          </p>
        ) : drive?.connected ? (
          <div className="space-y-2">
            {drive.authStatus === "REAUTH_REQUIRED" ? (
              <p className="font-medium text-destructive">Google Drive needs to be reconnected.</p>
            ) : (
              <p className="font-medium text-heading">Connected to {drive.accountEmail}</p>
            )}
            {drive.connectedAt && (
              <p className="text-sm text-muted-foreground">
                Connected {new Date(drive.connectedAt).toLocaleDateString()}
              </p>
            )}
            {uploadSummary && (
              <ul aria-label="Invoice PDF upload status" className="space-y-1 text-sm text-muted-foreground">
                <li>{uploadSummary.pending} pending uploads</li>
                <li>{uploadSummary.paused} paused uploads</li>
                <li>{uploadSummary.retryable} retryable uploads</li>
                <li>{uploadSummary.uploaded} uploaded PDFs</li>
                <li>{uploadSummary.failed} terminally failed uploads</li>
              </ul>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Google Drive is not connected.</p>
        )}

        {canManage && !loading && (
          <div className="flex flex-wrap gap-3">
            {!drive?.connected || drive.authStatus === "REAUTH_REQUIRED" ? (
              <Button asChild>
                <Link href="/api/drive/oauth/start?returnTo=settings" prefetch={false}>
                  {drive?.connected ? "Reconnect Google Drive" : "Connect Google Drive"}
                </Link>
              </Button>
            ) : (
              <>
                {((uploadSummary?.pending ?? 0) > 0 ||
                  (uploadSummary?.paused ?? 0) > 0 ||
                  (uploadSummary?.retryable ?? 0) > 0 ||
                  (uploadSummary?.failed ?? 0) > 0) && (
                  <Button type="button" variant="outline" disabled={busy} onClick={retryUploads}>
                    Retry uploads
                  </Button>
                )}
                <Button type="button" variant="outline" disabled={busy} onClick={disconnect}>
                  Disconnect
                </Button>
              </>
            )}
          </div>
        )}
        {message && (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
