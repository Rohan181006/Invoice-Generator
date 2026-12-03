"use client";

import {
  Calendar as CalendarIcon,
  ClipboardCheck,
  FilePlus2,
  LayoutGrid,
  Search,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { SignInForm } from "@/components/auth/sign-in-form";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { VerifyCodeForm } from "@/components/auth/verify-code-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover } from "@/components/ui/popover";
import { Select, type SelectOption } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

const SAMPLE_RECIPIENTS: SelectOption[] = [
  {
    value: "premier",
    label: "Premier Energies Global",
    description: "accounts@premierenergies.in",
    leading: (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-foreground">
        PE
      </span>
    ),
  },
  {
    value: "onyx",
    label: "Onyx Logistics Pvt Ltd",
    description: "billing@onyxlogistics.in",
    leading: (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-foreground">
        OL
      </span>
    ),
  },
];

function ShowcasePanel({ mode }: { mode: "light" | "dark" }) {
  const [recipient, setRecipient] = useState("premier");
  const [showPreview, setShowPreview] = useState(true);
  const [dateOpen, setDateOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState("2026-11-30");
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div className={mode === "dark" ? "dark" : ""}>
      <div className="space-y-6 rounded-[20px] border border-border bg-background p-6 text-foreground shadow-soft">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div>
            <Badge>{mode === "dark" ? "Dark theme" : "Light theme"}</Badge>
            <h2 className="mt-2 text-lg font-semibold text-heading">Design System Showcase</h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Show Preview</span>
            <Switch
              aria-label={`Show preview (${mode})`}
              checked={showPreview}
              onCheckedChange={setShowPreview}
            />
          </div>
        </div>

        {/* Mini AppShell preview */}
        <div className="overflow-hidden rounded-[16px] border border-border bg-panel">
          <div className="flex h-12 items-center justify-between border-b border-border bg-background px-4">
            <div className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-placeholder">
              <Search className="h-3.5 w-3.5" />
              <span>Search</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Button variant="gradient" size="sm">
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>New Invoice</span>
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 text-xs">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--sidebar-active-border)] bg-candle px-3 py-1.5 font-semibold text-juniper shadow-soft">
              <LayoutGrid className="h-3.5 w-3.5 fill-coral-fill text-juniper" />
              <span>Invoices (Active)</span>
            </span>
            <span className="text-muted-foreground">Dashboard</span>
            <span className="text-muted-foreground">Recipients</span>
            <span className="text-muted-foreground">Reports</span>
          </div>
        </div>

        {/* Brand Palette */}
        <div className="space-y-2">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Palette &amp; Derived Tokens
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { name: "Candle", swatch: "bg-candle" },
              { name: "Coral", swatch: "bg-coral" },
              { name: "Leaf", swatch: "bg-leaf" },
              { name: "Juniper", swatch: "bg-juniper" },
              { name: "Background", swatch: "bg-background" },
              { name: "Panel", swatch: "bg-panel" },
              { name: "Card", swatch: "bg-card" },
              { name: "Primary Soft", swatch: "bg-primary-soft" },
            ].map((token) => (
              <div
                key={token.name}
                className="flex items-center gap-2.5 rounded-[12px] border border-border bg-card px-2.5 py-2 text-xs"
              >
                <span
                  aria-hidden="true"
                  className={`h-5 w-5 shrink-0 rounded-full border border-input ${token.swatch}`}
                />
                <span className="truncate font-medium text-heading">{token.name}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Buttons & Badges */}
        <div className="space-y-2">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Buttons &amp; Badges
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button>Send Invoice</Button>
            <Button variant="outline">Save as Draft</Button>
            <Button variant="gradient">New Invoice</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="destructive">
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete</span>
            </Button>
            <Badge>Paid</Badge>
            <Badge variant="outline">Draft</Badge>
            <Badge variant="destructive">Unpaid</Badge>
          </div>
        </div>

        {/* Inputs, Select, Calendar Popover */}
        <Card>
          <CardHeader>
            <CardTitle>Invoice details</CardTitle>
            <CardDescription>Pill buttons, Leaf borders, and Coral focus ring.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>Bill to</Label>
              <Select
                value={recipient}
                onValueChange={setRecipient}
                options={SAMPLE_RECIPIENTS}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Invoice number</Label>
                <Input defaultValue="INV/2026-27/0001" />
              </div>
              <div className="space-y-1.5">
                <Label>Due date</Label>
                <Popover
                  open={dateOpen}
                  onOpenChange={setDateOpen}
                  align="right"
                  trigger={
                    <button
                      type="button"
                      onClick={() => setDateOpen((open) => !open)}
                      className="flex h-12 w-full items-center justify-between rounded-[12px] border border-input bg-card px-4 text-sm text-foreground"
                    >
                      <span>{selectedDate}</span>
                      <CalendarIcon className="h-4 w-4 text-muted-foreground" />
                    </button>
                  }
                >
                  <Calendar
                    value={selectedDate}
                    onReset={() => {
                      setSelectedDate("2026-11-30");
                      setDateOpen(false);
                    }}
                    onApply={(iso) => {
                      setSelectedDate(iso);
                      setDateOpen(false);
                    }}
                  />
                </Popover>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Disabled / Auto-computed total</Label>
              <Input disabled value="1,180.00" />
            </div>

            <Button type="button" variant="outline" onClick={() => setDialogOpen(true)}>
              Open Success Dialog
            </Button>
          </CardContent>
        </Card>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen} portal={false}>
          <div className="flex flex-col items-center py-2 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-border bg-juniper text-candle">
              <ClipboardCheck className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-lg font-semibold text-heading">
              Your invoice has been sent successfully 🚀
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Sample modal in {mode} mode.
            </p>
            <Button className="mt-5 w-full" onClick={() => setDialogOpen(false)}>
              Back to Invoices
            </Button>
          </div>
        </Dialog>
      </div>
    </div>
  );
}

export function UiShowcase() {
  return (
    <main className="min-h-screen bg-panel p-6 sm:p-10">
      <div className="mx-auto max-w-7xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-heading">
            UI Component Library Preview
          </h1>
          <p className="text-sm text-muted-foreground">
            Every primitive shown in both Light and Dark variants using CSS variable tokens.
          </p>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <ShowcasePanel mode="light" />
          <ShowcasePanel mode="dark" />
        </div>

        <section className="space-y-6 pt-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-heading">
              Authentication Pages (Light &amp; Dark)
            </h2>
            <p className="text-sm text-muted-foreground">
              Split-screen Sign In and Create Account views rendered in both Light and Dark themes.
            </p>
          </div>

          <div className="space-y-4">
            <Badge>Sign In — Light</Badge>
            <SignInForm embedded />
          </div>

          <div className="space-y-4">
            <Badge>Sign In — Dark</Badge>
            <div className="dark">
              <SignInForm embedded />
            </div>
          </div>

          <div className="space-y-4">
            <Badge>Create Account — Light</Badge>
            <SignUpForm embedded />
          </div>

          <div className="space-y-4">
            <Badge>Create Account — Dark</Badge>
            <div className="dark">
              <SignUpForm embedded />
            </div>
          </div>

          <div className="space-y-4">
            <Badge>Forgot Password — Light</Badge>
            <ForgotPasswordForm embedded />
          </div>

          <div className="space-y-4">
            <Badge>Forgot Password — Dark</Badge>
            <div className="dark">
              <ForgotPasswordForm embedded />
            </div>
          </div>

          <div className="space-y-4">
            <Badge>Verify Code — Light</Badge>
            <VerifyCodeForm embedded />
          </div>

          <div className="space-y-4">
            <Badge>Verify Code — Dark</Badge>
            <div className="dark">
              <VerifyCodeForm embedded />
            </div>
          </div>

          <div className="space-y-4">
            <Badge>Reset Password — Light</Badge>
            <ResetPasswordForm embedded />
          </div>

          <div className="space-y-4">
            <Badge>Reset Password — Dark</Badge>
            <div className="dark">
              <ResetPasswordForm embedded />
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
