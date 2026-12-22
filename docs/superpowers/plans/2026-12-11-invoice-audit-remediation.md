# Invoice Studio Audit Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the audit findings from secure enrollment and rendering through consistent invoices, payments, documents, and account jobs.

**Architecture:** Keep the existing services and routes. Commit each unit of business state atomically in MongoDB, and make dependent writes recoverable and idempotent. Derive preview, PDF, and reporting data from the same reviewed and stored values.

**Tech Stack:** Next.js 16.4.6, Auth.js v5, TypeScript, MongoDB/Mongoose, Nodemailer, Playwright, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-11-invoice-audit-remediation-design.md` (reviewed copy: `C:/Users/vujji/AppData/Local/Temp/opencode/2026-12-11-invoice-audit-remediation-design.md`).

## Global Constraints

- Use the existing Next.js, Auth.js, MongoDB, mailer, and print layout. Support standalone MongoDB as documented.
- Apply additive schema changes and keep issued records and numbers intact. Do not attempt to reconstruct records or files already lost.
- Use disposable data for verification and preserve the local print changes. Keep the current A4 layout.
- No live data migration, deployment, or external email is part of implementation verification.
- Read the installed Next.js guidance before changing App Router code. Regression tests must fail for the observed defect before applying each fix.

## Review Focus

- A production build without runtime credentials must still produce a startable artifact; startup with invalid required runtime secrets must fail (Tasks 1 and 12).
- A saved draft whose recipient was previously archived must remain editable and printable after reload (Tasks 7 and 9).
- Two overlapping operations sharing a payment ID must yield one payment and one audit event even if one response is lost (Task 6).
- A manually chosen invoice number that resembles an automatic number must stay unchanged (Task 5).
- A deletion worker interrupted after erasing user records must recover without those records and without duplicate completion entries (Task 11).

---

## Release blocker slice

### Task 1: Validate deployment configuration and isolate PDF rendering

**Files:** `lib/env.ts`, `instrumentation.ts`, `lib/pdf/token.ts`, new `lib/pdf/origin.ts`, `lib/pdf/browser.ts`, `app/api/invoices/[id]/pdf/route.ts`, `app/pdf-render/[id]/page.tsx`, `app/api/files/[fileId]/route.ts`, `components/invoices/invoice-document.tsx`, `lib/gridfs/files.ts` if stream loading needs a reusable reader, `tests/release-hardening.test.ts`, `e2e/pdf-visual.spec.ts`, `README.md`, `.env.example`.

**Interfaces:** `getConfiguredAuthSecret(env?: NodeJS.ProcessEnv): string | undefined`, `getPdfRenderOrigin(env?: NodeJS.ProcessEnv): string`, `buildPdfRenderUrl(invoiceId: string, token: string): URL`. `InvoiceDocument` accepts server-resolved optional brand asset sources for the signed render; HTML print uses normal session-scoped URLs.

- [ ] Add `rejects unknown deployment modes`, `does not sign without configured key`, and `uses the configured render origin` to `tests/release-hardening.test.ts`. Assert `expect(() => getDeploymentMode({ DEPLOYMENT_MODE: 'UNKNOWN' })).toThrow(/DEPLOYMENT_MODE/)`; authorized signing without configuration must throw. Extend the positive PDF browser fixture with an uploaded distinct logo and assert the generated PDF paints that image.
- [ ] Run `npm test -- tests/release-hardening.test.ts`; confirm defects are missing validation or boundaries, then run the mock-backed Chromium PDF test against the disposable app.
- [ ] Preserve the absent mode default and Auth.js legacy secret name. Skip runtime validation during production builds; reject unknown modes and production runtime errors. Sign using a configured secret, bind to the invoice ID, and verify fail-closed. Render with an explicitly configured `PDF_RENDER_ORIGIN` or trusted `AUTH_URL`/`NEXTAUTH_URL`, with a local server fallback where applicable. Constrain resource loads and redirects to the trusted origin. Resolve only the model's tenant logo and signature for the signed render and keep `api/files` session-only. Require a successful response and invoice document before PDF capture. Add a renderer version to the cache key.
- [ ] Run `npm test -- tests/release-hardening.test.ts tests/invoice-theme-lock.test.ts` and the Chromium PDF spec with an isolated production build. Confirm legitimate preview and download, lossless A4 layout, and cache reuse for finalized invoices.
- [ ] Commit `fix: require trusted PDF rendering configuration`.

### Task 2: Require an emailed code for private password signup

**Files:** new `models/signup-verification.model.ts`, new `services/signup-verification.service.ts`, new `app/api/auth/signup/verification/route.ts`, `app/api/auth/signup/route.ts`, `schemas/auth.ts`, `services/tenant.service.ts`, `lib/email/templates.ts`, `components/auth/sign-up-form.tsx`, `app/(auth)/sign-up/page.tsx`, `app/(auth)/signup/page.tsx`, `scripts/ensure-indexes.ts`, `tests/integration/auth-and-security.test.ts`, `README.md`.

**Interfaces:** `requestSignupVerification(email: string): Promise<void>`; `consumeSignupVerification(email: string, code: string): Promise<Date>`; `createTenantWithOwner(input: SignupInput, options?: { emailVerified?: Date })`. POST `/api/auth/signup/verification` accepts `{ email }`; signup accepts `verificationCode` in addition to its existing fields. Both pages pass a server-resolved `requiresEmailVerification` prop.

- [ ] Add `verifies private signup before provisioning an owner` and `keeps signup recoverable after a mail or storage failure`. Use the email hook with a mock SMTP configuration, capture the code from the message, check no new tenant before verification, check `emailVerified` afterward, and check that an interrupted creation permits a fresh challenge. Add expiration and concurrent consumer assertions for one-time codes in the service test path.
- [ ] Run `npm test -- tests/integration/auth-and-security.test.ts` against memory MongoDB. Expect the existing private account path to lack the verification step.
- [ ] Reuse the mailer with an SMTP-configured check and await acceptance. Store a keyed digest per normalized email in MongoDB with 10-minute expiry, 60-second resend cooldown, and five attempts per code; make writes atomic and block repeated sends per mailbox. Keep expiry data long enough to enforce the hourly send cap. Record `emailVerified` only after server-side consumption. Recover or compensate the owner/workspace write if an audit or provisioning write fails; avoid reporting an already committed account as failed. Show the email plus code input, change-email and resend controls using the current form.
- [ ] Run `npm test -- tests/integration/auth-and-security.test.ts tests/google-auth.test.ts tests/email-dev-fallback.test.ts`; confirm public signup and verified Google sign-in still work. Verify the private UI with mock SMTP during browser checks.
- [ ] Commit `fix: verify private signup email ownership`.

### Task 3: Make maintenance and packaging match their documented behavior

**Files:** `proxy.ts`, `Dockerfile`, `tests/release-hardening.test.ts`, `e2e/security.spec.ts` where appropriate.

**Interfaces:** `/api/health` remains reachable; auth and password writes and callbacks receive `503` with `Retry-After` during maintenance. Ordinary Auth.js handlers own their session cookies.

- [ ] Add a maintenance boundary test that expects status `503` for signup, password reset, and sign-in or OAuth callback and verifies health stays accessible. Assert the standalone smoke fixture returns `200` for an existing `public/` asset.
- [ ] Run the focused check before changes; confirm the original matcher excluded those write routes and the image omitted the asset.
- [ ] Match `/api/auth/:path*` and `/api/password/:path*` for maintenance. Bypass normal proxy auth for these paths outside maintenance. Copy `public/` into the standalone Docker runner stage as recommended by the installed Next.js documentation.
- [ ] Run the release-hardening tests, run a standalone smoke check using the Dockerfile copy rules, and run a Docker smoke check if a local daemon is available.
- [ ] Commit `fix: enforce maintenance boundaries and ship public assets`.

## Invoice integrity slice

### Task 4: Update and issue one reviewed draft revision

**Files:** `models/invoice.model.ts`, `lib/invoices/serialize.ts`, `services/invoice.service.ts`, `services/invoice-lifecycle.service.ts`, `services/invoice-print.service.ts`, `app/api/invoices/[id]/route.ts`, `app/api/invoices/[id]/finalize/route.ts`, `components/invoices/invoice-form.tsx`, `components/invoices/invoice-actions.tsx`, `tests/integration/tenancy-and-invoices.test.ts`, `e2e/core.spec.ts`.

**Interfaces:** `InvoiceDetail.revision: number`, `updateDraft(ctx, id, values, expectedRevision?: number): Promise<InvoiceDetail>`, `finalizeInvoice(ctx, id, options?: { revision?: number; reviewKey?: string }): Promise<InvoiceDetail>`. A draft review holds its revision and a key for its effective print model before issuance.

- [ ] Add `rejects a save or finalize against a changed draft` with a gated concurrent update. Assert `expect(response.status).toBe(409)` and `expect(stored.status).toBe('DRAFT')`; stored recipient and preview must agree. Add coverage for an old draft with no revision, a company detail change after review, and editing while autosave is in flight.
- [ ] Run `npm test -- tests/integration/tenancy-and-invoices.test.ts -t 'draft revision'` and confirm stale updates are accepted on the baseline.
- [ ] Conditionally update by tenant, draft state, and observed revision, with missing revision equal to zero. Increment on saves. Review saved values and verify the review key from resolved snapshot inputs before promoting them with the revision filter. Keep one pending latest save per editor and flush before entering the review. Show save, dirty, and conflict states. Preserve compatible calls without a supplied revision.
- [ ] Run the invoice integration tests and the focused Chromium autosave and review check. Confirm saved revisions after reload.
- [ ] Commit `fix: issue only the reviewed draft revision`.

### Task 5: Allocate numbers on issuance and retain issued records

**Files:** `models/invoice.model.ts`, `models/counter.model.ts`, `services/invoice-number.service.ts`, `services/invoice.service.ts`, `services/invoice-lifecycle.service.ts`, `services/retention.service.ts`, `lib/gst/invoice-mapper.ts`, `schemas/invoice.ts`, `components/invoices/invoice-form.tsx`, `components/invoices/invoices-table.tsx`, `tests/integration/tenancy-and-invoices.test.ts`, `scripts/audit-db-queries.ts`.

**Interfaces:** Omitted or blank number on an automatic draft remains pending. An explicit blank number on update opts into automatic mode. `nextInvoiceNumber(ctx, invoiceDate, options)` returns the same shape; final and cancelled numbers remain reserved.

- [ ] Replace tests that require hard-deleting a final invoice or assigning a number at draft creation. Assert automatic drafts stay pending, 50 concurrent successful issuances have a unique contiguous range, and editing a draft across April 1 moves it to the correct sequence. Pin a legacy/manual number matching the standard format and a cancelled number. Assert deletion fails for non-drafts and repeated allocation skips previously used numbers.
- [ ] Run `npm test -- tests/integration/tenancy-and-invoices.test.ts -t 'number|delet'`; confirm the old numbering and deletion behavior fails the revised expectations.
- [ ] Use existing invoice and counter uniqueness indexes, extend them only for measured query shapes, and initialize the counter once from historical numbers. Use atomic increments without downward resync. Allocate only during finalization unless the number is manual. A draft deletion must carry a draft filter in the delete operation; retention must not purge issued rows as draft cleanup.
- [ ] Run invoice integration tests with disposable MongoDB and the numbering/query check on a bounded fixture. Check manual, auto, and legacy drafts and parallel issuance.
- [ ] Commit `fix: preserve issued numbers and allocate on finalization`.

### Task 6: Make payments safe on retries and fix their display time

**Files:** `schemas/payment.ts`, `models/invoice.model.ts`, `services/invoice-lifecycle.service.ts`, `services/audit.service.ts`, `services/retention.service.ts`, `components/invoices/invoice-actions.tsx`, `scripts/seed.ts`, `scripts/smoke-test.mjs`, `tests/integration/tenancy-and-invoices.test.ts`, `e2e/core.spec.ts`.

**Interfaces:** `PaymentInput.requestId?: string` accepts a stable UUID. Existing clients may omit it. A replay with a different payload is a conflict. `derivePaymentStatus(grandTotal, paid)` uses paise; browser payment form uses a local `datetime-local` value.

- [ ] Add `replays a payment after the audit write fails` using a simulated transient audit-write error and a shared UUID, `derives paid status from a full advance`, and a concurrent retry with one final payment and one audit row. Assert no row for sub-paise input. Check the initial user-facing date in an Asia/Kolkata browser context.
- [ ] Run the focused invoice integration tests and confirm the ledger/status results fail on the original code.
- [ ] Put the request ID and audit delivery metadata in the payment record atomically with remaining balance. Check duplicate ID and payload before balance validation, and use a stable audit event ID for delivery/recovery. Record accurate status at issuance and read old ledger records without request IDs. Reuse the form request ID on ambiguous failure; use local date components for `datetime-local`.
- [ ] Run `npm test -- tests/integration/tenancy-and-invoices.test.ts` and the browser payment check. Wait for retry reconciliation before checking recovered audit entries.
- [ ] Commit `fix: make payment recording idempotent`.

### Task 7: Complete invoice workflow and preserve form input

**Files:** `components/invoices/invoice-form.tsx`, `components/invoices/invoice-actions.tsx`, `components/invoices/invoices-table.tsx`, `app/(app)/invoices/[id]/edit/page.tsx`, `app/api/invoices/previous/route.ts`, `app/api/recipients/route.ts`, `services/recipient.service.ts`, `services/invoice.service.ts`, `models/recipient.model.ts`, `schemas/invoice.ts`, `lib/gst/invoice-mapper.ts`, `components/company/profile-fields.tsx`, `tests/integration/tenancy-and-invoices.test.ts`, `e2e/core.spec.ts`.

**Interfaces:** Previous particulars accept optional `excludeInvoiceId`. Recipient list accepts paginated search; archived rows are omitted from search but resolvable for historical invoices. `InvoiceFormValues.recipientAddressOverride` is optional; `INR` is the only currency shown.

- [ ] Write browser regressions for Save draft, Review, Finalize, Manage, Use previous, older recipient lookup, and invalid bank fields. Assert a matching row can be found beyond the first 100, a previous-item lookup never returns current rows, and saved address survives a reload. Test valid leap dates and changing supply: a taxable ₹3,600 row at 18% interstate has `totalIGST: 64800` paise. Verify the previously archived recipient still works for an existing draft.
- [ ] Run focused invoice integration and Chromium workflow checks. Identify fail points for current-draft copying, lost input, and navigation.
- [ ] Remove Send confirmation and wire explicit review-backed finalization. Link issued rows to management and expose print separately. Keep current selected recipient when searching; remove archived rows only from new choices. Store the address override, keep only INR, refresh default GST rates when supply changes, validate dates by round-trip, and render bank-field errors next to the controls.
- [ ] Rerun invoice integration and Chromium workflow checks including reloads. Confirm role restrictions still apply to finalization and payments.
- [ ] Commit `fix: complete draft review and recipient workflows`.

## Documents and reporting slice

### Task 8: Report recorded GST rather than recomputing it

**Files:** `services/tax-bill.service.ts`, tax bill UI and export callers, `tests/tax-bill.test.ts`, `tests/integration/tenancy-and-invoices.test.ts`, `scripts/ensure-indexes.ts` if query checks change.

**Interfaces:** Tax report rows and totals expose `igstRupees`, alongside existing `cgstRupees` and `sgstRupees`; use stored `totalCGST`, `totalSGST`, `totalIGST` and `totalTaxable` amounts. Warehouse fee calculation retains its own column.

- [ ] Add `reports stored GST from finalized invoices`; expect ₹648 IGST and zero CGST/SGST for the interstate example in the report and workbook. Include an intrastate invoice with a rate other than 18%, a cancelled invoice, and a draft.
- [ ] Run the focused tax unit and invoice integration tests; verify fixed percentages or draft inclusion cause failure.
- [ ] Query `FINAL` records only and sum persisted paise. Add the IGST cell in UI and Excel using the same report, adjusting numeric formatting and totals ranges. Verify query plans for status, date and payment filters and add narrow indexes where the fixture demonstrates need.
- [ ] Run the tax tests and invoice integration; open the generated workbook from the fixture and check its totals.
- [ ] Commit `fix: report recorded CGST, SGST and IGST`.

### Task 9: Freeze the document and retain referenced assets

**Files:** `models/invoice.model.ts`, `services/invoice-print.service.ts`, `services/invoice-lifecycle.service.ts`, `services/company.service.ts`, `components/invoices/invoice-form.tsx`, `app/(print)/`, `app/pdf-render/[id]/page.tsx`, `app/api/invoices/[id]/pdf/route.ts`, `tests/integration/tenancy-and-invoices.test.ts`, `e2e/invoice-print.spec.ts`, `e2e/pdf-visual.spec.ts`.

**Interfaces:** `buildInvoiceSnapshots(ctx, invoice, profile, prefetchedRecipient?)` includes resolved terms, address, branding, and explicit absence for a bank; print callers consume `InvoicePrintModel`.

- [ ] Add `keeps print stable after company and recipient changes` with a saved address override, blank bank and replaced logo. Verify single/batch HTML and PDF contain the expected legacy asset behavior, and compare print before and after profile changes without changes to the original A4 layout.
- [ ] Run the invoice integration and print browser checks before source edits; expect old overrides and assets to disappear on the baseline.
- [ ] Reuse the reviewed print model for snapshots. Persist a version that distinguishes new complete snapshots from older partial snapshots. Keep superseded assets available for issued invoices and workspace cleanup. Use scoped file lookups and the cache key version from Task 1. Keep existing print dimensions, typography, and style isolation.
- [ ] Rerun invoice integration, current print, PDF visual, and theme-lock checks. Confirm cancelled and previously issued invoices still print.
- [ ] Commit `fix: preserve reviewed issued documents and assets`.

## Recovery and release slice

### Task 10: Recover password resets and show truthful exports

**Files:** `services/password-reset.service.ts`, `models/password-reset.model.ts`, `models/user.model.ts` if needed for atomic redemption, `services/privacy.service.ts`, `app/api/privacy/export/route.ts`, `components/settings/privacy-settings.tsx`, `tests/password-reset.test.ts`, `tests/integration/`, `e2e/privacy.spec.ts`.

**Interfaces:** A reset session may retry before a durable password change and cannot change it twice after success. Export API returns the persisted job state; UI shows `COMPLETED`, `FAILED`, or pending state without assuming email delivery. Invoice bank snapshots use the same `maskBankAccountNumber` policy as the company profile.

- [ ] Add `can retry reset after a password write fails` and `masks bank numbers in all export records`. Force the export job to fail and check neither UI nor API reports completion. Assert `expect(serializedArchive).not.toContain(fullAccountNumber)` across both JSON and CSV.
- [ ] Run focused password, privacy integration and browser checks; confirm the consumed token and raw snapshot defects.
- [ ] Bind redemption to an atomic conditional password/session update, with recoverable reservation before writes and stable outcome after a successful write. Track export status explicitly and clean partial files if needed. Apply bank masking to the serialized invoice snapshots before building the archive; retain unrelated invoice fields.
- [ ] Rerun the tests, including concurrent reset redemption and a legitimate mock-email download.
- [ ] Commit `fix: recover password writes and preserve export masking`.

### Task 11: Resume interrupted workspace and account deletion

**Files:** `services/privacy.service.ts`, `services/retention.service.ts`, `models/privacy-job.model.ts`, `lib/gridfs/files.ts`, `tests/integration/`, `e2e/privacy.spec.ts`.

**Interfaces:** `executePrivacyDeletionJob(jobId, options?: { now?: Date }): Promise<boolean>` reports successful completion for this claim. `runDataRetentionJob` counts completed jobs, including recovered expired leases. Await and isolate each due job.

- [ ] Add `reclaims an interrupted delete while skipping active and future jobs` and `completes once after users have already been deleted`. Assert a failure leaves resumable state, a later sweep succeeds, and one audit entry exists across concurrent claims.
- [ ] Run focused retention tests; expect sweeps to skip `PROCESSING` jobs before the fix.
- [ ] Claim due or stale jobs atomically and fence state transitions by claim ID. Reuse tenant/user deletion boundaries for retryable steps. Keep grace periods, role checks, and current owner-confirmed whole-workspace erasure behavior. Do not purge a workspace outside a disposable fixture. Record completion idempotently and continue after per-job failure.
- [ ] Rerun retention and privacy suites against disposable MongoDB. Verify stale jobs without a lease as well as new jobs.
- [ ] Commit `fix: reclaim interrupted privacy deletion jobs`.

### Task 12: Include omitted browser coverage and verify the release

**Files:** `package.json`, `.github/workflows/ci.yml`, `playwright.config.ts` or `e2e/helpers/e2e-server.mjs` only if an isolated fixture needs adjustment, `README.md` operational notes.

- [ ] Verify existing `test:all`/CI discovery and capture omissions; assert the normal suite discovers `e2e/privacy.spec.ts` and `e2e/invoice-print.spec.ts` after updating the scripts. Use mock SMTP/Google and isolated MongoDB, no external sends.
- [ ] Run `npm run lint`, non-incremental `npm run typecheck`, `npm test`, `npm run build`, and `node scripts/check-bundle-budget.mjs`. Require exit zero from each; require bundle budget for all client chunks. Verify a credential-free build and a correctly configured standalone startup.
- [ ] Run the browser suites for the configured browser projects and selected visual and accessibility checks. Document actual skips, failures, and runtimes. Recheck the original working tree has no lost print changes and `git diff --check` is clean.
- [ ] Obtain a fresh review of the combined diff, fix confirmed defects and rerun the relevant checks.
- [ ] Commit `test: run privacy and print checks in CI` and record the actual integration state in the delivery summary.
