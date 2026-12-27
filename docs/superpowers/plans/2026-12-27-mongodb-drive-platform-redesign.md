# MongoDB Atlas and Google Drive Platform Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep MongoDB Atlas as the only application database, implement the approved Figma redesign and shipment labels, require separate Google Drive authorization during onboarding, and store invoice PDFs in customer Drive.

**Architecture:** Preserve current MongoDB/Mongoose services and collections. Add recipient payment receipts and allocations, plus tenant-owned Google Drive connections and invoice-PDF metadata with encrypted server-side OAuth tokens. Keep Google sign-in independent from Drive OAuth; deliver MongoDB/payment and UI work first, Drive integration second, then PDF migration.

**Tech Stack:** Next.js 16.4.6, React 19, TypeScript, Auth.js v5, MongoDB Atlas, Mongoose, Google OAuth 2.0, Google Drive API, Vitest, Playwright, Netlify.

**Spec:** `docs/superpowers/specs/2026-12-27-mongodb-drive-platform-redesign-design.md`

## Global Constraints

- Read installed Next.js 16.4.6 docs in `node_modules/next/dist/docs/` before App Router or data-fetching edits.
- Keep MongoDB Atlas as the sole database. Remove all remnants of the retired database design.
- Preserve tenant isolation, existing MongoDB records, legal/privacy behavior, and current Google sign-in.
- Use separate OAuth clients, callback paths, scopes, and token storage for Google sign-in and customer Drive access.
- Require Drive authorization before onboarding completes.
- Never collect or store a customer's Google password, password-reset code, or recovery code.
- Store OAuth refresh tokens only server-side, encrypted at rest with a dedicated key.
- Drive account changes affect new PDFs only. Keep historical PDF references and connection ownership intact.
- Invoice creation succeeds when Drive later becomes unavailable. Retry PDF storage and block download until storage succeeds.
- Retain PDFs until existing invoice retention rules permit permanent deletion.
- Do not access customer Drive accounts or run production migration during tests.
- Write failing tests before product behavior changes. Commit each independently tested task.
- Never commit real OAuth secrets or customer tokens.

## Review Focus

- Cross-tenant access to Drive status, folders, and PDF IDs: assert every query scopes by tenant and connection ownership.
- OAuth callback replay or forged state: reject invalid, expired, mismatched, and replayed state before token persistence.
- Duplicate or concurrent receipts for overlapping invoices: allocate once, preserve request idempotency, and never exceed invoice balances.
- Legacy embedded payment migration exception: show original history once and block writes only on invoices whose history cannot be validated.
- Drive replacement, revocation, or outage: keep historical files with their prior connection, ask for reauthorization when needed, and keep new invoice saves successful while recording retryable PDF failures.

---

## File Map

- `models/tenant.model.ts`: persist tenant onboarding state and active Drive connection reference.
- `docs/architecture/mongodb-collections.md`: document existing and new collection purpose, ownership, fields, and indexes.
- `models/payment-receipt.model.ts`, `models/payment-allocation.model.ts`, `models/payment-credit-application.model.ts`: batch receipts, invoice allocations, recipient credit, and idempotent credit use.
- `models/drive-connection.model.ts`: tenant-scoped Drive account and encrypted token history.
- `models/invoice-pdf-file.model.ts`: invoice/version-to-Drive-file metadata and upload status.
- `services/payment.service.ts`, `lib/payments/allocation.ts`: transactional receipt allocation and credit application.
- `app/(app)/payments/page.tsx`, `components/payments/*`: recipient-first payment workspace.
- `app/api/payments/route.ts`, `app/api/payments/apply-credit/route.ts`: payment and credit APIs.
- `components/shell/sidebar.tsx`: Payments navigation.
- `lib/drive/crypto.ts`: encrypt and decrypt refresh tokens using the dedicated environment key.
- `lib/drive/oauth.ts`: build authorization URLs, exchange codes, refresh tokens, and validate state.
- `lib/drive/client.ts`: construct authenticated Drive API clients.
- `lib/drive/invoice-pdfs.ts`: upload, read, retry, and delete invoice PDFs with tenant checks.
- `app/api/drive/oauth/start/route.ts`, `app/api/drive/oauth/callback/route.ts`: separate Drive authorization flow.
- `app/api/drive/status/route.ts`, `app/api/drive/switch/route.ts`: status and account replacement.
- `components/company/onboarding-wizard.tsx`: mandatory Drive authorization step and account-recovery reminder.
- `components/company/drive-connection-card.tsx`: settings status, reconnect, and account-switch warning.
- `app/(app)/settings/company/page.tsx`: render Drive connection controls for admins.
- `components/invoices/invoice-form.tsx`, `schemas/invoice.ts`, `components/invoices/invoice-document.tsx`: shipment labels and layout.
- `app/api/invoices/[id]/pdf/route.ts`, `services/invoice.service.ts`: Drive PDF lifecycle.
- `scripts/migrate-invoice-pdfs-to-drive.ts`: explicit, idempotent migration from existing GridFS PDF files.
- `lib/env.ts`, `.env.example`, `README.md`: configuration validation and local/Netlify setup.
- Tests in `tests/unit`, `tests/integration`, and `e2e`: token security, tenant isolation, onboarding, shipment labels, batch payments, credit, storage, and PDF lifecycle.

Use existing file and service conventions where they differ from this map. Add a file only when its responsibility matches one listed above.

## Phase 1 — MongoDB Architecture and Figma/UI

### Task 1: Remove stale database plans and verify MongoDB-only project

**Files:**
- Delete: `docs/superpowers/specs/2026-12-23-invoice-platform-redesign-design.md`
- Delete: `docs/superpowers/plans/2026-12-23-invoice-platform-redesign.md`
- Inspect/update: `package.json`, `package-lock.json`, `.env.example`, `lib/env.ts`, `README.md`, CI workflows, scripts, tests, and setup docs only if repository search finds retired database remnants.
- Create: `docs/architecture/mongodb-collections.md`

- [x] Search tracked and untracked project files for retired database references, including docs and environment names.
- [x] Remove the two superseded, untracked redesign documents because they specify a conflicting architecture.
- [x] Remove any actual dependency, script, environment variable, CI service, or code path found by the search. Do not remove MongoDB or Mongoose.
- [x] Document current and planned MongoDB collections, tenant ownership, important indexes, payment/credit records, Drive connection history, and PDF metadata in `docs/architecture/mongodb-collections.md`.
- [x] Run repository-wide search again; confirm no retired database reference remains.
- [x] Run `npm run typecheck` and `npm run test:unit`.
- [x] Commit: `docs: define mongodb collection architecture`.

### Task 2: Review and repair Figma section 09

**Files:**
- Figma: existing `Invoice Page` file, section `09 · Redesign — platform updates`.
- Create screenshots under: `docs/figma-redesign/` only if export is available and useful.

- [x] Search current Figma components before editing. Reuse current tokens and components.
- [x] Inspect all applicable desktop and mobile frames: auth, payments, invoice editor, company settings, A4 invoice, and sidebar. Fix shipment-card overlap and show actual fields rather than a compressed label summary.
- [x] Cover frames `Auth / Sign in`, `Auth / Sign up`, all `Payments` states, `Invoice editor / Shared particulars inline`, `Invoice editor / Amount beside description`, `Invoice editor / Auto number read-only`, `Invoice editor / Shipment labels`, `Company settings / Bank account visible`, all three `Invoice A4` frames, and `Shell / Sidebar with Payments`.
- [x] Ensure frame contains BE Number and BE Date, Shipment Description, Duty, Assessable Value, Packages, Weight, HWAB No. and HWAB Date, MWAB No. and MWAB Date.
- [x] Update credentials-only auth frames to preserve Google sign-in alongside credentials.
- [x] Add or update all Payments states: no recipient, recipient selected, invoices selected, allocation preview, credit available, receipt history, and mobile allocation/credit.
- [x] Add or update the onboarding Drive-consent step, required authorization state, account-switch warning, and post-onboarding account-recovery reminder.
- [x] Keep settings and A4 frames aligned with app behavior. Add the Payments sidebar item and retain current features not changed by the approved design.
- [x] Capture screenshot, inspect alignment, spacing, and responsive layout, iterate at most three times, then capture final screenshot.
- [x] Commit: `design: refine shipment and drive onboarding frames`.

### Task 3: Apply existing-screen redesign and shipment labels

**Files:**
- Modify: `components/invoices/invoice-form.tsx`
- Modify: `components/invoices/invoice-document.tsx`
- Modify: auth sign-in/sign-up, company settings, invoice A4 styles, and shell navigation only where Figma frames specify an approved visual change.
- Modify: `app/invoice-print.css` and invoice print document styles for the A4 frames.
- Modify: `schemas/invoice.ts` only if date/value validation needs adjustment.
- Tests: `tests/unit/shipment-labels.test.ts`, `e2e/workspace-features.spec.ts`, auth e2e, `e2e/pdf-visual.spec.ts`, and accessibility checks.

- [ ] Add a failing test for all exact labels and for each number/date value surviving form submission and PDF rendering.
- [ ] Keep Shipment & GST details as phase two. Keep existing stored properties `beSbNo`, `beSbDate`, `description`, `dutyRupees`, `assessableValueRupees`, `packages`, `weight`, `hawbNo`, `hawbDate`, `mawbNo`, and `mawbDate`.
- [ ] Render labels exactly as `BE Number`, `BE Date`, `Shipment Description`, `Duty`, `Assessable Value`, `Packages`, `Weight`, `HWAB No.`, `HWAB Date`, `MWAB No.`, and `MWAB Date`.
- [ ] Match approved Figma grouping and responsive behavior. Keep optional field behavior unchanged unless validation tests show a required field contract.
- [ ] Preserve Google sign-in in auth UI. Match applicable invoice-editor, company-settings, A4, and shell frames without changing unrelated product behavior.
- [ ] Match the Figma A4 filled-page, repeated-header, and no-monogram states in browser/PDF output. Keep text extraction and invoice values intact.
- [ ] Run shipment unit, invoice/auth e2e, PDF, and accessibility tests.
- [ ] Commit: `feat: update shipment details UI and invoice labels`.

### Task 4: Add recipient-first multi-invoice Payments workspace

**Files:**
- Create: `models/payment-receipt.model.ts`, `models/payment-allocation.model.ts`, `models/payment-credit-application.model.ts`
- Create: `lib/payments/allocation.ts`, `services/payment.service.ts`
- Create: `schemas/payment-batch.ts`
- Create: `app/api/payments/route.ts`, `app/api/payments/apply-credit/route.ts`
- Create: `app/(app)/payments/page.tsx`, `components/payments/payments-workspace.tsx`, `components/payments/recipient-selector.tsx`, `components/payments/invoice-selection-table.tsx`, `components/payments/receipt-form.tsx`, `components/payments/allocation-preview.tsx`, `components/payments/credit-panel.tsx`, `components/payments/receipt-history.tsx`
- Modify: `components/shell/sidebar.tsx`, `services/invoice-lifecycle.service.ts`, `app/api/invoices/[id]/payments/route.ts` only as required for compatibility.
- Modify: `services/invoice-print.service.ts`, `services/privacy.service.ts`, `lib/invoices/serialize.ts`, and `components/invoices/invoice-actions.tsx` to expose receipt/allocation history and link to Payments.
- Create: `scripts/migrate-embedded-payments.ts`
- Tests: `tests/unit/payment-allocation.test.ts`, `tests/integration/payments.test.ts`, `tests/integration/embedded-payment-migration.test.ts`, `e2e/payments.spec.ts`

**Interfaces:**

```ts
export function allocateOldestFirst(
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    invoiceDate: Date;
    grandTotalRupees: number;
    amountPaidRupees: number;
  }>,
  amountReceivedRupees: number,
): {
  allocations: Array<{ invoiceId: string; amountRupees: number; balanceAfterRupees: number }>;
  unallocatedCreditRupees: number;
};

export type BatchPaymentInput = {
  recipientId: string;
  invoiceIds: string[];
  amountReceivedRupees: number;
  paidAt: Date;
  mode: "CASH" | "UPI" | "NEFT" | "RTGS" | "CHEQUE" | "OTHER";
  reference?: string;
  note?: string;
  requestId: string;
};

export type PaymentPageData = {
  recipientId: string;
  availableCreditRupees: number;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    invoiceDate: string;
    grandTotalRupees: number;
    amountPaidRupees: number;
    balanceDueRupees: number;
    paymentStatus: "UNPAID" | "PARTIAL" | "PAID";
  }>;
  receipts: Array<{
    id: string;
    amountReceivedRupees: number;
    allocatedRupees: number;
    unallocatedCreditRupees: number;
    paidAt: string;
    mode: string;
    reference: string;
    note: string;
    allocations: Array<{ invoiceId: string; invoiceNumber: string; amountRupees: number }>;
  }>;
};

export async function getPaymentPageData(
  ctx: TenantContext,
  recipientId: string,
): Promise<PaymentPageData>;

export async function recordBatchPayment(
  ctx: TenantContext,
  input: BatchPaymentInput,
): Promise<{
  receiptId: string;
  allocations: Array<{ invoiceId: string; amountRupees: number; balanceDueRupees: number }>;
  unallocatedCreditRupees: number;
}>;

export async function applyCreditToInvoices(
  ctx: TenantContext,
  input: { recipientId: string; invoiceIds: string[]; requestId: string },
): Promise<{
  allocations: Array<{ invoiceId: string; amountRupees: number; balanceDueRupees: number }>;
  remainingCreditRupees: number;
}>;
```

- [ ] Write failing tests for oldest-first allocation, date/number/ID ties, partial and exact payments, excess credit, zero amount, and cent precision.
- [ ] Add `PaymentReceipt`, `PaymentAllocation`, and `PaymentCreditApplication` MongoDB models. Enforce tenant/request ID idempotency and unique receipt/invoice allocations.
- [ ] Persist monetary values as integer paise. Convert to/from rupees at API and UI boundaries.
- [ ] Record payment and credit audit events. Preserve source payment IDs when migrating embedded history.
- [ ] In one MongoDB transaction, validate selected invoices belong to the selected recipient and tenant, are final/non-cancelled/non-deleted, then allocate oldest first and save excess as recipient credit.
- [ ] Require ADMIN for receipt and credit writes. Allow STAFF to read payment status and history.
- [ ] Add `GET /api/payments?recipientId=...`, `POST /api/payments`, and `POST /api/payments/apply-credit`. Require stable `requestId` for safe retries.
- [ ] Keep `GET /api/invoices/[id]/payments` compatible with existing callers. Make its `POST` delegate to the new receipt service with one selected invoice.
- [ ] Build responsive `/payments`: recipient first; invoice selection; amount received, shared payment date, mode, reference, and note; allocation preview; excess-credit message; receipt history; explicit Apply credit action.
- [ ] Do not auto-apply existing recipient credit during receipt creation. Apply selected credit oldest-first only after explicit confirmation.
- [ ] Preserve archived-recipient receipts and credit. Keep credit usable if recipient is reactivated. Do not add recipient merge.
- [ ] Add idempotent dry-run migration for embedded `invoice.payments`. Convert each legacy payment to a receipt and allocation while retaining source records until validation passes.
- [ ] Implement `tsx scripts/migrate-embedded-payments.ts [--dry-run] [--tenant <tenantId>] [--apply]`. Default to dry-run; require `--apply` and `ALLOW_PAYMENT_MIGRATION=1` for writes.
- [ ] Keep legacy read compatibility until per-invoice migration validates. If a record fails validation, keep history readable and block payment writes only for affected invoices; allow other invoices to proceed.
- [ ] Add a per-invoice migration state and exception record so reads select exactly one source, and writes reject only affected invoices with an actionable error.
- [ ] Update invoice summaries, print models, and privacy exports to read converted receipts and allocations without double-counting legacy embedded payments.
- [ ] Test concurrent payment requests, request-ID reuse with changed payload, tenant mismatch, recipient archive, canceled/deleted invoice rejection, migration partial failure, and no double counting.
- [ ] Add Payments nav link. Capture browser screenshots for selected, empty, credit, history, and mobile states.
- [ ] Run payment unit/integration/e2e and accessibility tests.
- [ ] Commit: `feat: add recipient payments and credit workspace`.

## Phase 2 — Separate Google Drive OAuth

### Task 5: Add tenant Drive collections and token encryption

**Files:**
- Create: `models/drive-connection.model.ts`
- Create: `models/invoice-pdf-file.model.ts`
- Create: `lib/drive/crypto.ts`
- Modify: `models/tenant.model.ts`, `lib/env.ts`, `.env.example`, `package.json`
- Tests: `tests/unit/drive-token-crypto.test.ts`, `tests/unit/drive-models.test.ts`

**Interfaces:**

```ts
export function encryptDriveRefreshToken(
  token: string,
  key: string,
): { ciphertext: string; iv: string; authTag: string };

export function decryptDriveRefreshToken(
  value: { ciphertext: string; iv: string; authTag: string },
  key: string,
): string;
```

- [ ] Write failing encryption tests for round-trip, wrong key rejection, tampered ciphertext rejection, and empty-token rejection.
- [ ] Add `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REDIRECT_URI`, and `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY` as server-only settings. Keep `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` unchanged for sign-in.
- [ ] Validate Drive variables as an all-or-none set. Do not fail local sign-in when Drive is unconfigured; Drive onboarding must show unavailable and prevent completion.
- [ ] Implement AES-256-GCM encryption. Decode the environment key as base64 and reject any key not exactly 32 bytes.
- [ ] Add a tenant-scoped Drive connection model with account email, folder ID, encrypted refresh token, active flag, and timestamps. Retain inactive connection credentials while historical files reference them.
- [ ] Add invoice PDF metadata with tenant ID, invoice ID, version key, connection ID, Drive file ID, filename, state, and retry metadata. Add unique indexes for idempotent tenant/invoice/version storage.
- [ ] Run unit tests and typecheck.
- [ ] Commit: `feat: add encrypted tenant drive metadata`.

### Task 6: Implement independent Drive OAuth routes and APIs

**Files:**
- Create: `lib/drive/oauth.ts`, `lib/drive/client.ts`
- Create: `app/api/drive/oauth/start/route.ts`, `app/api/drive/oauth/callback/route.ts`
- Create: `app/api/drive/status/route.ts`, `app/api/drive/switch/route.ts`
- Modify: `package.json`, `lib/env.ts`
- Tests: `tests/unit/drive-oauth.test.ts`, `tests/integration/drive-oauth.test.ts`

**Interfaces:**

```ts
export async function createDriveAuthorizationUrl(input: {
  tenantId: string;
  userId: string;
  returnTo: "onboarding" | "settings";
}): Promise<string>;

export async function exchangeDriveAuthorizationCode(input: {
  code: string;
  state: string;
  tenantId: string;
  userId: string;
}): Promise<{ connectionId: string; accountEmail: string }>;

export async function getDriveConnectionStatus(
  tenantId: string,
): Promise<{ connected: boolean; accountEmail?: string; connectedAt?: string }>;
```

- [ ] Write failing tests for invalid/expired/replayed OAuth state, missing refresh token, token exchange failure, and cross-tenant status access.
- [ ] Add server dependency `googleapis` and create OAuth client using only `GOOGLE_DRIVE_*` variables.
- [ ] Request offline authorization and the narrow `drive.file` scope. Use authorization code flow with PKCE and state bound to tenant, user, return route, and expiry.
- [ ] Require an authenticated tenant ADMIN for start, callback, and replacement. This matches existing company-profile write permissions.
- [ ] Exchange callback code, obtain and validate Google account email, encrypt refresh token, create or reuse the tenant Invoice Studio folder, then persist the Drive connection.
- [ ] Keep old Drive connections readable for historical PDF files. Mark replaced connection inactive for new writes, but retain its encrypted token while referenced.
- [ ] Add same-origin checks to write routes and return no token material from status APIs.
- [ ] Run OAuth unit/integration tests and typecheck.
- [ ] Commit: `feat: add tenant drive oauth connection`.

### Task 7: Require Drive authorization in onboarding and support account switching

**Files:**
- Modify: `components/company/onboarding-wizard.tsx`
- Create: `components/company/drive-connection-card.tsx`
- Modify: `app/(app)/onboarding/page.tsx`, `app/(app)/settings/company/page.tsx`
- Modify: `app/api/company/profile/route.ts`, `services/tenant.service.ts` only as needed to defer completion.
- Tests: `tests/integration/onboarding-drive.test.ts`, `e2e/workspace-features.spec.ts`, `e2e/a11y.spec.ts`.

- [ ] Add failing integration tests proving onboarding cannot set `onboardingCompleted` or redirect to dashboard before Drive authorization succeeds.
- [ ] Split company-profile save from onboarding completion. Persist the tenant and company profile with onboarding incomplete before starting OAuth, so callback can bind the Drive connection to a tenant.
- [ ] Add a Drive authorization step to the wizard. Explain that invoice PDFs are stored in the customer's Drive, show requested access, and require successful connection before `Finish setup`.
- [ ] After callback, return to the onboarding wizard and verify tenant connection status server-side before enabling completion.
- [ ] Add a non-secret account-recovery checklist item: confirm the connected Google account and recovery access. Never request a password, password reset code, or recovery code.
- [ ] Add Drive status and change-account actions to Company settings for ADMIN users.
- [ ] Before switching, show: existing PDFs stay in the previous Drive; only PDFs stored after the change use the new Drive. Require explicit confirmation.
- [ ] Keep account-switch audit metadata and tenant ownership. Do not move historical files automatically.
- [ ] Test new-tenant and existing-tenant onboarding, OAuth cancel/failure, switch confirmation, STAFF rejection, and accessibility.
- [ ] Commit: `feat: require drive setup during onboarding`.

## Phase 3 — Invoice PDF Storage and Migration

### Task 8: Store and retrieve invoice PDFs in customer Drive

**Files:**
- Create: `lib/drive/invoice-pdfs.ts`
- Modify: `app/api/invoices/[id]/pdf/route.ts`
- Modify: `services/invoice.service.ts`
- Modify: `services/retention.service.ts`
- Tests: `tests/unit/drive-invoice-pdfs.test.ts`, `tests/integration/drive-invoice-pdfs.test.ts`, `e2e/pdf-visual.spec.ts`.

**Interfaces:**

```ts
export async function getInvoicePdfFromDrive(input: {
  tenantId: string;
  invoiceId: string;
  versionKey: string;
}): Promise<Buffer | null>;

export async function storeInvoicePdfInDrive(input: {
  tenantId: string;
  invoiceId: string;
  versionKey: string;
  filename: string;
  bytes: Buffer;
}): Promise<{ driveFileId: string; connectionId: string }>;

export async function deleteInvoicePdfFromDrive(input: {
  tenantId: string;
  invoiceId: string;
}): Promise<void>;
```

- [ ] Write failing tests for upload/read, tenant mismatch, revoked credentials, Drive outage, duplicate requests, and old-connection reads after account switch.
- [ ] Replace GridFS PDF cache lookup with MongoDB PDF metadata and Drive download. Preserve current invoice rendering and rate limits.
- [ ] On cache miss, render PDF, upload to the active Drive, and persist metadata only after Drive confirms the upload. Use a deterministic app property or metadata key to make retries idempotent.
- [ ] If invoice creation succeeds but Drive later fails, persist retryable upload state and show a clear PDF storage error. Do not return PDF success until Drive confirms storage.
- [ ] Return stored PDFs through tenant-scoped server routes. Do not expose refresh tokens or unrestricted Drive URLs.
- [ ] On invoice update, generate a new version in the active Drive. Keep previous version file metadata and old connection reference.
- [ ] Delete Drive PDFs only when invoice retention permanently deletes the invoice. Do not delete on account switch or ordinary invoice edit.
- [ ] Test PDF text, filename, cache hit/miss, version invalidation, tenant isolation, outage behavior, and retention cleanup.
- [ ] Commit: `feat: store invoice pdfs in customer drive`.

### Task 9: Add dry-run and idempotent GridFS-to-Drive PDF migration

**Files:**
- Create: `scripts/migrate-invoice-pdfs-to-drive.ts`
- Create: `tests/unit/invoice-pdf-migration.test.ts`
- Create: `tests/integration/invoice-pdf-migration.test.ts`
- Modify: `package.json`, `README.md`

- [ ] Write failing tests for dry-run no-write behavior, missing source blobs, duplicate destination metadata, retries, and checksum/count reporting.
- [ ] Implement CLI `tsx scripts/migrate-invoice-pdfs-to-drive.ts [--dry-run] [--tenant <tenantId>] [--apply]`.
- [ ] Default to dry-run. Require `--apply` and `ALLOW_DRIVE_PDF_MIGRATION=1` before writing customer Drive files.
- [ ] Enumerate existing GridFS invoice PDF files, validate tenant/invoice/version references, and report missing blobs without fabricating files.
- [ ] Upload with deterministic idempotency keys. Preserve source GridFS files until Drive download verification and metadata checks pass.
- [ ] Report counts by tenant, skipped files, failures, and successful validations. Never print OAuth tokens or PDF contents.
- [ ] Document backup, dry-run review, apply procedure, retry, and rollback. Do not run against production.
- [ ] Run fixture migration tests.
- [ ] Commit: `feat: add safe invoice pdf drive migration`.

### Task 10: Document Google Cloud and Netlify setup; complete verification

**Files:**
- Modify: `.env.example`, `README.md`, `RUNBOOK.md`
- Tests: env validation tests, full project suites.

- [ ] Document two separate Google OAuth clients: existing sign-in and Drive authorization. Include local and production authorized origins/callback URIs and Drive `drive.file` scope.
- [ ] Document local `.env` names for `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REDIRECT_URI`, and `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY`.
- [ ] Document Netlify Site configuration → Environment variables, server-only scope, production/preview contexts, redeploy after updates, and key rotation guidance. Do not include real values.
- [ ] Document tenant onboarding requirements, account switching behavior, prior Drive PDF ownership, revoked access recovery, and migration procedure.
- [ ] Add env tests for complete, missing, and partial Drive configuration. Verify existing sign-in variables remain independent.
- [ ] Run `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run test:int`, `npm run test:e2e`, `npm run test:visual`, `npm run test:a11y`, and `npm run build`.
- [ ] Run final repository-wide search for retired database remnants and confirm zero matches.
- [ ] Review `git diff`, commit final documentation and fixes, then push the branch to the configured remote.

## Completion Criteria

- MongoDB Atlas is the sole application database and the repository has no retired database remnants.
- Google sign-in still works independently of Drive authorization.
- New onboarding cannot finish until Drive authorization succeeds.
- Tenant admins can switch Drive accounts with the required warning; old files remain associated with their old Drive.
- Shipment phase two and PDF show all requested labels and values.
- Invoice PDF upload, read, retries, retention, and migration are tenant-safe and tested.
- Local and Netlify setup instructions explain both OAuth configurations without exposing secrets.
- All required checks pass; changes are committed and pushed.
