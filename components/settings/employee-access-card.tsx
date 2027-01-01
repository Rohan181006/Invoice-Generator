"use client";

import { useState } from "react";

type Access = {
  pending: { id: string; email: string }[];
  users: { id: string; email: string; name: string }[];
};

export function EmployeeAccessCard({ initialAccess }: { initialAccess: Access }) {
  const [access, setAccess] = useState<Access>(initialAccess);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    const response = await fetch("/api/company/employee-access", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load employee access.");
    setAccess(await response.json() as Access);
  }
  async function change(method: "POST" | "DELETE", body: object) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/company/employee-access", {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not update access.");
      if (method === "POST") setEmail("");
      await refresh();
      setMessage("Access updated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update access.");
    } finally { setBusy(false); }
  }
  return <section className="space-y-4 rounded-lg border border-border bg-card p-5">
    <h2 className="text-xl font-semibold">Employee access</h2>
    <p className="text-sm text-muted-foreground">Approve a Google Workspace or Gmail address for staff access. Existing users must link their own accounts.</p>
    <form className="flex flex-wrap gap-3" onSubmit={(event) => { event.preventDefault(); void change("POST", { email }); }}>
      <input aria-label="Employee email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)}
        className="min-h-11 min-w-0 rounded border border-input bg-background p-2" />
      <button disabled={busy} className="min-h-11 rounded bg-primary px-4 py-2 text-primary-foreground">Approve employee</button>
    </form>
    {[...access.pending.map((item) => ({ ...item, pending: true })),
      ...access.users.map((item) => ({ ...item, pending: false }))].map((item) =>
      <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{item.email} {item.pending ? "· Pending" : "· Staff"}</span>
        <button disabled={busy} className="min-h-11 px-3 underline" onClick={() => void change("DELETE", { id: item.id, pending: item.pending })}>Revoke</button>
      </div>)}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
