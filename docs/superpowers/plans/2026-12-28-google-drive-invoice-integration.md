# Google Drive Invoice Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish optional tenant-scoped Google Drive connection management and idempotent invoice PDF uploads without changing Google login or blocking local invoice PDFs.

**Architecture:** Reuse the existing PKCE/state OAuth routes, encrypted refresh-token storage, and `InvoicePdfFileModel`. Add a Drive client that restores credentials server-side. Upload through the existing invoice PDF path, persist retry state, and expose connection/upload recovery controls in Company settings.

**Tech Stack:** Next.js App Router, TypeScript, Auth.js, Mongoose/MongoDB, `googleapis`, Playwright, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-28-google-drive-invoice-integration-design.md`

## Global Constraints

- Keep Drive OAuth independent from `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.
- Request only `https://www.googleapis.com/auth/drive.file`.
- Keep tokens server-only; never log or return token material.
- Preserve tenant scoping and require ADMIN for Drive mutations.
- Drive failures must not fail local invoice PDF responses.
- Disconnect stops future uploads; existing Drive files remain user-managed.
- Do not change production environment variables or deploy.
- Automated Google API tests must use mocks; live consent remains manual.

## Review Focus

- **Cross-tenant IDs:** every upload, retry, connection, and disconnect query must include authenticated `tenantId`. Test tenant A cannot read/retry/disconnect tenant B data in Task 3 and Task 5.
- **Concurrent duplicate PDF requests:** concurrent requests for one invoice/version must not create duplicate Drive files. Test same-key concurrent upload and recovery after Drive create succeeds but Mongo persistence fails in Task 2.
- **Expired or revoked refresh token:** invalid grants must mark the connection reconnect-required and must not fail local PDF delivery. Test refresh success and invalid-grant behavior in Tasks 1 and 4.
- **Drive outage and retry exhaustion:** failed uploads need persisted, sanitized retry state; PDF generation still succeeds. Test bounded retry, backoff eligibility, and local response success in Tasks 2 and 4.
- **OAuth callback cancellation/replay:** canceled authorization, wrong user/tenant state, expired state, and consumed state must not create a connection. Test these paths in Task 3.

---

### Task 1: Restore Drive credentials for server-side API use

**Files:**
- Modify: `lib/drive/client.ts`
- Modify: `lib/drive/oauth.ts`
- Modify: `models/drive-connection.model.ts`
- Test: `tests/unit/drive-models.test.ts`
- Test: `tests/integration/drive-oauth.test.ts`

**Interfaces:**
- Produce `getDriveOAuthClientForTenant(tenantId: string): Promise<ReturnType<typeof createDriveOAuthClient>>` in `lib/drive/oauth.ts`.
- The helper loads the active tenant connection, decrypts its refresh token through `getDriveRefreshToken`, calls `setCredentials({ refresh_token })`, and returns an OAuth2 client.
- Add a connection state that distinguishes active authorization from `REAUTH_REQUIRED`; never expose it with tokens.

- [x] **Step 1: Add failing unit/integration tests** for refresh-token restoration, tenant-scoped connection lookup, and invalid-grant marking.
- [x] **Step 2: Run the focused tests** and verify they fail for missing helper/state behavior.
- [x] **Step 3: Implement the tenant OAuth client helper** and sanitized reconnect-required state handling.
- [x] **Step 4: Run focused tests** and verify they pass.

### Task 2: Add idempotent PDF upload ledger and retry service

**Files:**
- Modify: `models/invoice-pdf-file.model.ts`
- Create: `lib/drive/invoice-pdfs.ts`
- Modify: `lib/drive/client.ts`
- Test: `tests/unit/drive-invoice-pdfs.test.ts`
- Test: `tests/integration/drive-invoice-pdfs.test.ts`

**Interfaces:**
- Reuse the existing unique `{ tenantId, invoiceId, versionKey }` index and fields in `InvoicePdfFileModel`; sanitize `lastError` before persistence.
- Produce `uploadInvoicePdfToDrive(input: { tenantId: string; invoiceId: string; versionKey: string; filename: string; bytes: Buffer }): Promise<DrivePdfUploadResult>`.
- `DrivePdfUploadResult` is `{ state: "UPLOADED" | "ALREADY_UPLOADED" | "RETRY_SCHEDULED" | "REAUTH_REQUIRED" | "FAILED"; driveFileId?: string }`.
- Produce `retryTenantDrivePdfUploads(ctx: TenantContext, limit?: number): Promise<DrivePdfRetrySummary>`.
- `DrivePdfRetrySummary` is `{ attempted: number; uploaded: number; retryScheduled: number; reconnectRequired: boolean }`.
- Export `classifyDriveUploadError(error: unknown): "AUTH_REVOKED" | "PERMISSION_DENIED" | "RATE_LIMITED" | "PROVIDER_UNAVAILABLE"`; never persist raw provider messages.
- Use Drive `appProperties` to recover duplicate-safe retries after a successful remote create and failed database write.

- [x] **Step 1: Add failing tests** for upload success, existing upload reuse, concurrent duplicates, appProperties recovery, outage state, retry backoff, tenant mismatch, and sanitized errors.
- [x] **Step 2: Run focused tests** and verify expected failures.
- [x] **Step 3: Implement the upload ledger and service** with bounded retry and idempotent lookup/create.
- [x] **Step 4: Run focused tests** and verify all cases pass.

### Task 3: Add safe connection management and retry APIs

**Files:**
- Modify: `app/api/drive/status/route.ts`
- Create: `app/api/drive/disconnect/route.ts`
- Create: `app/api/drive/retry/route.ts`
- Create: `lib/drive/errors.ts`
- Modify: `app/api/drive/oauth/callback/route.ts`
- Modify: `lib/drive/oauth.ts`
- Test: `tests/integration/drive-oauth.test.ts`
- Test: `tests/integration/drive-invoice-pdfs.test.ts`
- Test: `tests/integration/drive-routes.test.ts`

**Interfaces:**
- `GET /api/drive/status` returns connection state/account email/connected time and sanitized pending or failed upload summary.
- `POST /api/drive/disconnect` requires same-origin and ADMIN, revokes credentials best-effort, removes active credentials, and stops future uploads.
- `POST /api/drive/retry` requires same-origin and ADMIN, scopes retry work to the current tenant, and returns counts without provider details or secrets.
- Preserve existing `/api/drive/oauth/start` and `/api/drive/oauth/callback` paths and state checks.
- Drive route errors return safe messages and log only error names, never provider payloads.

- [x] **Step 1: Add failing route/service tests** for success, OAuth cancellation, invalid/replayed state, unauthorized role, cross-tenant access, revoke failure, and retry isolation.
- [x] **Step 2: Run focused tests** and confirm failures.
- [x] **Step 3: Implement status, disconnect, callback cancellation, and retry behavior** using existing auth/error conventions.
- [x] **Step 4: Run focused tests** and verify all cases pass.

### Task 4: Integrate best-effort uploads with local PDF delivery

**Files:**
- Modify: `app/api/invoices/[id]/pdf/route.ts`
- Modify: `lib/drive/invoice-pdfs.ts`
- Test: `tests/integration/drive-invoice-pdfs.test.ts`
- Test: `e2e/core.spec.ts`

**Interfaces:**
- For finalized invoices, pass the PDF bytes from both cache-hit and render paths to `uploadInvoicePdfToDrive`.
- Keep current tenant-scoped invoice lookup, GridFS cache behavior, and PDF response shape.
- Catch Drive errors, persist retry state, and still return the locally generated/cached PDF.

- [x] **Step 1: Add failing integration tests** for upload on cache miss/hit, version changes, disabled Drive, revoked token, and Drive outage with successful local PDF response.
- [x] **Step 2: Run focused tests** and confirm the expected failures.
- [x] **Step 3: Integrate upload attempts** without changing invoice finalization or payment behavior.
- [x] **Step 4: Run focused tests** and verify PDF responses remain successful under Drive failure.

### Task 5: Add Google Drive controls to Company settings

**Files:**
- Create: `components/settings/drive-connection-card.tsx`
- Modify: `app/(app)/settings/company/page.tsx`
- Test: `e2e/core.spec.ts`
- Test: `e2e/security.spec.ts`

**Interfaces:**
- Show disconnected, connected, reconnect-required, and upload-failure states from `/api/drive/status`.
- Connect and reconnect through `/api/drive/oauth/start?returnTo=settings`.
- Disconnect through `POST /api/drive/disconnect`.
- Retry pending uploads through `POST /api/drive/retry`.
- Hide/disable mutations for non-ADMIN users; do not render token data.

- [x] **Step 1: Add failing E2E tests** for connected/disconnected/reconnect-required status, disconnect, retry, and connect link; STAFF mutation restrictions are covered by route tests.
- [x] **Step 2: Run focused E2E tests** and verify failures.
- [x] **Step 3: Implement the Settings card** using existing Settings navigation and component patterns.
- [x] **Step 4: Run focused E2E tests** and verify behavior and accessibility.

### Task 6: Update privacy and operational documentation

**Files:**
- Create: `content/legal/privacy.v1.1.md`
- Create: `content/legal/subprocessors.v1.1.md`
- Create: `content/legal/dpa.v1.1.md`
- Modify: `legal.config.ts`
- Modify: `README.md`
- Modify: `RUNBOOK.md`
- Modify: `.env.example`

- [x] **Step 1: Add version 1.1 legal documents** describing optional Drive authorization, copied invoice PDFs, Google processing, scopes, and user-managed files after disconnect. Preserve 1.0 documents.
- [x] **Step 2: Update `legal.config.ts`** current versions, dates, summaries, and subprocessor data for the 1.1 documents.
- [x] **Step 3: Update operational docs** with upload/retry/reconnect behavior, local callback, production callback, separate OAuth clients, and key requirements.
- [x] **Step 4: Run legal placeholder validation and `git diff --check`**; confirm no real credentials or tokens appear.

### Task 7: Complete regression and cross-browser validation

**Files:**
- Test: `tests/unit/drive-invoice-pdfs.test.ts`
- Test: `tests/integration/drive-oauth.test.ts`
- Test: `tests/integration/drive-invoice-pdfs.test.ts`
- Test: existing E2E suite

- [x] **Step 1: Run Drive-focused unit tests** with mocked Google APIs.
- [x] **Step 2: Run Drive-focused integration tests** for OAuth, retries, revoked credentials, and tenant isolation.
- [x] **Step 3: Run complete E2E suites** on Chromium, Firefox, and WebKit.
- [x] **Step 4: Run lint, typecheck, all unit/integration tests, and build.**
- [x] **Step 5: Review `git diff --check`, status, and secret scan.** Confirm no production environment or deployment changes.
- [x] **Step 6: Report live OAuth consent as manual and unverified.** Do not deploy.
