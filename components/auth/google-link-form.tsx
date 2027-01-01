"use client";

import { signIn, signOut } from "next-auth/react";
import { useState } from "react";
import { AuthLayout } from "@/components/auth/auth-layout";

export function GoogleLinkForm() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function link() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/account/google-link", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) throw new Error("Could not verify your existing password.");
      await signIn("google", { callbackUrl: "/dashboard" });
    } catch {
      setError("Account linking could not be started. Please try again.");
      setBusy(false);
    }
  }
  return <AuthLayout title="Link your Google account" subtitle="Verify your existing password, then select the Google account you want to use.">
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void link(); }}>
      <label className="block text-sm font-semibold">Existing password
        <input type="password" autoComplete="current-password" required value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="mt-2 block w-full rounded border border-input bg-background p-3" />
      </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="rounded bg-primary px-4 py-3 text-primary-foreground">Verify and link Google</button>
      <button type="button" onClick={() => void signOut({ redirectTo: "/sign-in" })} className="block text-sm underline">Sign out</button>
    </form>
  </AuthLayout>;
}
