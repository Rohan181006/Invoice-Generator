# Authentication and PDF Test Quality Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Restore strong signup throttling with shared atomic state, isolate E2E setup, and strengthen PDF assertions without changing production credentials or product workflows.

**Architecture:** Store fixed-window rate-limit buckets in MongoDB and use atomic updates across all current limiter call sites. Resolve client IP from Netlify's platform header in deployed functions. Keep production auth tests on the real route, seed unrelated E2E workflows, and make PDF text matching preserve word boundaries.

**Tech Stack:** Next.js 16.4.6 route handlers, Mongoose 8, MongoDB TTL indexes, Vitest, Playwright, pdfjs-dist.

**Spec:** `docs/superpowers/specs/2026-12-30-auth-and-pdf-test-quality-design.md`

## Global Constraints

- Keep signup IP limit at 5 requests per hour and normalized email limit at 5 requests per hour.
- Do not modify production credentials, push, deploy, or add a test-only authentication bypass.
- Keep the deferred Mongoose migration separate.
- Preserve existing user changes and all Google Drive, tenant-isolation, authentication, and invoice behavior.
- Do not weaken assertions, skip tests, add arbitrary sleeps, or change unrelated E2E expectations.
- Do not add invoice quantity fields; assert existing shipment package/weight data where present.
- Use test-first changes and verify Windows and Linux results separately.

## Review Focus

- Mongo write failures must not allow protected requests; test the limiter rejection path.
- Concurrent requests across independent limiter calls must allow exactly the configured count.
- Expiration must reset a bucket even before MongoDB's asynchronous TTL monitor deletes its document.
- Netlify requests with forged forwarding headers must use only the platform client-IP header.
- PDF extraction must tolerate glyph-internal spacing without treating missing word separators as valid text.

---

### Task 1: Shared Atomic Rate Limiter

**Files:**
- Create: `models/rate-limit-bucket.model.ts`
- Modify: `lib/auth/rate-limit.ts`
- Modify: `scripts/ensure-indexes.ts`
- Modify: all current `checkRateLimit()` callers in auth, password, privacy, and invoice PDF routes
- Test: `tests/integration/rate-limit.test.ts`

**Interfaces:**
- Produce: `checkRateLimit(key: string, options: { limit: number; windowMs: number }): Promise<RateLimitResult>`
- Produce: `resetRateLimit(key: string): Promise<void>` for isolated tests only.
- Keep `RateLimitResult` fields: `allowed`, `remaining`, and `retryAfterSeconds`.

- [ ] **Step 1: Add integration tests for Mongo-backed limiter behavior**

Test a fresh key, exact limit, over-limit response and retry seconds, expiry reset, concurrent calls, and database failure. For a limit of 5, launch 20 concurrent calls and assert exactly 5 are allowed.

- [ ] **Step 2: Run the focused test and confirm expected failures**

Run: `npx vitest run tests/integration/rate-limit.test.ts`
Expected: new tests fail because current limiter is synchronous and process-local.

- [ ] **Step 3: Add a bucket model with a TTL index**

Use `_id` as the unique bucket key, numeric count, and `resetAt: Date`. Add `{ resetAt: 1 }` with `expireAfterSeconds: 0`, and register model index creation in `scripts/ensure-indexes.ts`.

- [ ] **Step 4: Implement atomic fixed-window updates**

Use one MongoDB atomic update per check. Set a new window when `resetAt <= now`; otherwise increment count. Compute allow/deny and retry seconds from the returned state. Keep logical expiry independent of TTL monitor timing.

- [ ] **Step 5: Convert every current limiter caller to await the shared API**

Update route handlers and auth callbacks found by `checkRateLimit(`. Preserve each caller's existing configured limit and response behavior.

- [ ] **Step 6: Run limiter integration tests**

Run: `npx vitest run tests/integration/rate-limit.test.ts`
Expected: concurrency, expiry, retry and failure-path assertions pass with MongoDB memory server.

### Task 2: Trusted Netlify Client IP

**Files:**
- Modify: `lib/auth/request-security.ts`
- Test: `tests/request-security.test.ts`

**Interfaces:**
- Keep `clientIp(requestHeaders: Headers): string`.
- Netlify runtime uses validated `x-nf-client-connection-ip`; deployed requests never fall back to client-controlled `x-forwarded-for` or `x-real-ip`.

- [ ] **Step 1: Add tests for Netlify and local header resolution**

Cover valid platform IP, malformed platform IP, forged XFF/X-Real-IP alongside platform IP, and forwarding-only requests in Netlify mode. Verify local non-Netlify behavior remains explicit and deterministic.

- [ ] **Step 2: Run the focused test and confirm expected failures**

Run: `npx vitest run tests/request-security.test.ts`
Expected: Netlify header precedence and rejection cases fail against current XFF-first logic.

- [ ] **Step 3: Implement trusted IP selection**

Use Node's IP validator. In Netlify mode accept only the validated platform header; return the shared `"unknown"` bucket when absent or invalid. Keep non-Netlify development behavior separate from deployed behavior.

- [ ] **Step 4: Run request-security and auth integration tests**

Run: `npx vitest run tests/request-security.test.ts tests/integration/auth-and-security.test.ts`
Expected: trusted-header cases and existing CSRF/auth behavior pass.

### Task 3: Signup Production Policy and HTTP Contract

**Files:**
- Modify: `app/api/auth/signup/route.ts`
- Modify: `tests/integration/auth-and-security.test.ts`
- Modify: `tests/integration/legal-consent-and-privacy.test.ts` only for async test cleanup if required

**Interfaces:**
- Signup IP bucket: `signup-ip:<trusted-ip>`, limit 5 per hour.
- Signup email bucket: `signup-email:<trimmed-lowercase-email>`, limit 5 per hour.

- [ ] **Step 1: Add route integration tests**

Assert five distinct emails from one IP can reach account creation and the sixth returns 429 with a positive numeric `Retry-After`. Assert one normalized email is limited across case/outer-whitespace variants, and distinct emails use distinct buckets.

- [ ] **Step 2: Run focused signup tests and confirm expected failures**

Run: `npx vitest run tests/integration/auth-and-security.test.ts`
Expected: current route fails distinct-email and normalized-email rate-limit assertions.

- [ ] **Step 3: Implement the signup buckets**

Restore the IP limit to 5 per hour. Add the normalized per-email check after schema validation and deployment allowlisting. Keep same-origin, verification, tenant creation, status codes, and error handling unchanged.

- [ ] **Step 4: Verify 429 and Retry-After behavior**

Run: `npx vitest run tests/integration/auth-and-security.test.ts`
Expected: tests assert exact 429 status and parseable retry seconds for IP and email denials.

### Task 4: E2E Account Isolation

**Files:**
- Modify: `e2e/pdf-visual.spec.ts`
- Modify: `e2e/helpers/control.ts` only if a narrowly scoped seeded-user fixture helper is needed
- Preserve: signup-flow E2E cases in `e2e/core.spec.ts` and `e2e/workspace-features.spec.ts`

- [ ] **Step 1: Run the existing PDF E2E test as the refactor baseline**

Run: `npx playwright test --project=chromium e2e/pdf-visual.spec.ts`
Expected: current PDF suite performs UI signup before PDF assertions.

- [ ] **Step 2: Switch PDF setup to the existing seeded-user helper**

Replace only the PDF suite's signup setup with `signInSeededUserViaUi`. Retain dedicated signup UI tests and API policy integration tests.

- [ ] **Step 3: Run the PDF E2E setup test**

Run: `npx playwright test --project=chromium e2e/pdf-visual.spec.ts`
Expected: PDF test authenticates through seeded fixture and reaches its existing assertions.

### Task 5: PDF Text and Invoice Assertions

**Files:**
- Create: `e2e/helpers/pdf-text.ts`
- Modify: `e2e/pdf-visual.spec.ts`
- Modify: `e2e/invoice-print.spec.ts`
- Create: `tests/pdf-text.test.ts`

- [ ] **Step 1: Add normalizer tests**

Assert extraction text `PAR T ICUL AR S` matches `PARTICULARS`; `Globa l Im por te r s` matches `Global Importers`; and `GlobalImporters` does not match `Global Importers`.

- [ ] **Step 2: Run the focused normalizer test and confirm expected failures**

Run: `npx vitest run tests/pdf-text.test.ts`
Expected: test fails because no PDF text helper exists in this worktree.

- [ ] **Step 3: Implement expected-aware PDF text matching**

Permit whitespace between glyphs inside each expected word. Require meaningful separators between expected words. Preserve the existing PDF header assertions by using the helper on page 1 and page 2.

- [ ] **Step 4: Add reference-invoice PDF content assertions**

Use `buildReferenceInvoiceForm` and `REFERENCE_EXPECTED` to assert invoice number, recipient, line descriptions, shipment packages `1`, weight `84`, taxable total ₹3,600, non-taxable total ₹5,700, CGST ₹324, SGST ₹324, grand total ₹9,948, amount in words, one-page layout, and cache equality. Assert IGST only if the PDF renders a zero-value IGST field.

- [ ] **Step 5: Preserve multi-page content assertions**

Assert 40-row pagination, repeated `PARTICULARS` header on first two pages, final signature on the last page, and no signature on page one. Keep 15-row single-page assertions.

- [ ] **Step 6: Run PDF unit and visual tests**

Run: `npx vitest run tests/pdf-text.test.ts`
Run: `npx playwright test --project=chromium e2e/pdf-visual.spec.ts e2e/invoice-print.spec.ts`
Expected: whitespace tests pass and extracted PDF data/pagination assertions pass.

### Task 6: Full Verification and Review

**Files:** No additional code files.

- [ ] **Step 1: Run Windows build, lint, typecheck, unit, and integration checks**

Run: `npm run build`
Run: `npm run lint`
Run: `npm run typecheck`
Run: `npm run test:unit`
Run: `npm run test:int`
Record each result and any environment limitation.

- [ ] **Step 2: Run Windows cross-browser E2E, PDF visual, and accessibility suites**

Run: `npm run test:e2e`
Run: `npm run test:visual`
Run: `npm run test:a11y`
Record browser-specific failures without weakening tests.

- [ ] **Step 3: Verify Linux using an existing approved environment**

Run the same commands in an already authorized Linux runner or local Linux environment. Do not push, deploy, or trigger remote CI without approval.

- [ ] **Step 4: Review diff and report security/test evidence**

Confirm no production credentials, unrelated user changes, deferred migration files, or test-only auth bypasses changed. Report live Netlify ingress verification as unconfirmed unless an approved deployment provides evidence.
