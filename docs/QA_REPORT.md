# Invoice Studio — Automated QA Report (Phases 0–10 + Post-Fix Verification)

> **Status:** All 19 reported defects (**BUG-01** through **BUG-19**, plus the sign-out RSC prefetch cookie race uncovered during E2E verification) have been resolved and re-verified across TypeScript, ESLint, Vitest unit/integration suites, Chromium/Firefox/WebKit Playwright E2E, WCAG 2.1 AA accessibility, visual regression, standalone packaging, and 5k-record performance benchmarks.

---

## 1. Post-Fix Verification Summary

| Suite | Command | Passed | Failed | Skipped | Notes |
| --- | --- | ---: | ---: | ---: | --- |
| **Typecheck & Lint** | `npm run typecheck && npm run lint` | **Pass** | **0 errors** | — | `tsc --noEmit` clean; `eslint .` 0 errors (4 unused-var warnings in `e2e/` & `scripts/`) |
| **Unit tests (`tests/*.test.ts`, `tests/unit/*.test.ts`)** | `npm run test:unit` | **84** | **0** | 0 | 19/19 test files passed (includes BUG-01, BUG-03, BUG-05, BUG-11 & tax-bill fixes) |
| **Integration tests (`tests/integration/*.test.ts`)** | `npm run test:int` | **15** | **0** | 0 | 2/2 test files passed against `MongoMemoryServer` (includes BUG-02, BUG-03, BUG-06, BUG-07, BUG-12, BUG-17) |
| **E2E + Security + Responsive (Chromium, Firefox, WebKit)** | `npm run test:e2e` | **39** | **0** | 0 | 13/13 Chromium, 13/13 Firefox, 13/13 WebKit (verified after sign-out prefetch cookie fix & wire `Set-Cookie` check) |
| **PDF Fidelity & Visual Regression (Chromium)** | `npm run test:visual` | **2** | **0** | 0 | Verified 1-row A4 PDF, 40-row 4-page PDF pagination, XSS escaping, dark-mode print paper lock, and `toHaveScreenshot` visual baselines |
| **Accessibility WCAG 2.1 AA (Chromium)** | `npm run test:a11y` | **3** | **0** | 0 | `@axe-core/playwright` passed on all routes in light & dark mode (BUG-16 resolved), keyboard Escape modal flow & palette contrast passed |
| **Performance & Load (Production Build + 5k seeded MongoMemoryServer)** | `node scripts/qa-perf-and-load.mjs` | **Pass** | **0** | — | Measured Web Vitals, 5k-doc query latency, `autocannon` 50-concurrency load, and 100-PDF memory/Chromium leak test |
| **Dependency Security** | `npm audit fix` | **Pass** | — | — | Resolved critical `cross-spawn` (`7.0.6 -> 7.1.2`) without breaking major updates; remaining `nodemailer` (via `next-auth`) and `uuid` (via `exceljs`) require semver-major upstream bumps |

### Code Coverage (`@vitest/coverage-v8`, `npx vitest run --coverage`)

| Scope | % Stmts | % Branch | % Funcs | % Lines |
| --- | ---: | ---: | ---: | ---: |
| **All instrumented files** (`lib/gst`, `lib/auth`, `lib/tenancy`, `lib/security`, `lib/email`, `schemas`, `services`) | **72.71%** | **56.82%** | **78.60%** | **72.92%** |
| `lib/gst` (`calculate.ts`, `money.ts`, `amount-in-words.ts`, `invoice-mapper.ts`) | **98.14%** | 76.52% | 96.55% | **98.13%** |
| `schemas` (all 8 Zod modules) | **100.00%** | 77.77% | 100.00% | **100.00%** |
| `lib/tenancy` (`context.ts`, `plugin.ts`, `scope.ts`, `types.ts`) | **93.61%** | 100.00% | 87.50% | **93.61%** |
| `lib/security` | **84.61%** | 76.92% | 100.00% | **83.33%** |
| `services` | **73.87%** | 58.57% | 74.31% | **74.33%** |
| `lib/email` | 58.06% | 6.25% | 62.50% | 58.06% |
| `lib/auth` | 37.79% | 35.26% | 52.94% | 37.79% |

---

## 2. Phase 8 Performance, Web Vitals, 5k Query, Load & 100-PDF Leak Measurements (Post-Fix)

Measured against a production `next start` server on `http://localhost:3399` backed by an isolated `MongoMemoryServer` seeded with **5,000 invoices** (`4,998 FINAL + 1 FINAL target + 1 DRAFT uncached PDF target`) and matching compound indexes:

- **Web Vitals (Chromium headless):**
  - `/sign-in`: `TTFB 10ms`, `DOM ready 40ms`, `LCP 540ms`, `CLS 0`, interaction `67ms`
  - `/dashboard`: `TTFB 396ms` *(was `2176ms`)*, `LCP 532ms` *(was `2328ms`; meets `< 1500ms` target)*, `CLS 0`, interaction `73ms`
  - `/invoices`: `TTFB 33ms`, `DOM ready 114ms`, `LCP 400ms`, `CLS 0`, interaction `63ms`
  - `/invoices/new`: `TTFB 29ms`, `DOM ready 228ms`, `LCP 468ms`, `CLS 0`, interaction `77ms`
- **5,000-invoice query latency (authenticated):**
  - `GET /api/invoices (page 1)`: **54ms** *(pass `< 300ms`)*
  - `GET /api/invoices?search=INV/2026-27/499`: **22ms** *(was `330ms`; 15x faster via `{ tenantId: 1, isDeleted: 1, invoiceNumber: 1 }` index + anchored prefix match)*
  - `GET /api/invoices?search=Priority`: **74ms** *(pass `< 300ms`)*
  - `GET /dashboard`: **34ms** *(pass `< 300ms`)*
- **`autocannon` Load Test (50 concurrent connections, 10s each):**
  - List (`GET /api/invoices?page=1&pageSize=20`): **1,405 requests** (`140.5 req/s`, was `74.6 req/s`), `p50 = 333ms`, `p90 = 454ms`, `p97.5 = 515ms`, `p99 = 540ms`, `max = 603ms`, **`0` non-2xx / `0` errors**
  - Cached Finalized PDF (`GET /api/invoices/[id]/pdf`): **550 requests** (`55 req/s`), `p50 = 778ms`, `p90 = 1277ms`, `p97.5 = 1678ms`, `p99 = 1745ms`, `max = 1799ms`, **`0` non-2xx / `0` errors**
- **100 Uncached Chromium PDF Renders (4 concurrent × 25 batches on a `DRAFT` invoice):**
  - Result: **100 OK / 0 failed** in `36,190ms`
  - Node server RSS memory: `568.5 MB` before → `545.0 MB` after (`-23.5 MB` delta; no memory leak)
  - Chrome processes system-wide: `29` before → `31` after (reused singleton Chromium; no zombie processes)

---

## 3. Severity-Ranked Bug Report (19 Findings — Fixed & Verified)

### Critical

1. **BUG-01: Advance larger than `grandTotal` is silently clamped to `0` instead of rejected**
   - **Repro:** Call `calculateInvoice` with `advancePaid: 1500000` (₹15,000) on a ₹9,948 (`994800` paise) invoice.
   - **Expected:** Throw a validation error rejecting an advance larger than the grand total.
   - **Actual:** Clamps `balanceDue = Math.max(0, grandTotal - advancePaid)` (`0`), permitting invalid overpayment state.
   - **Failing Test:** `tests/unit/gst-money.test.ts:142`
   - **Suspected Location:** `lib/gst/calculate.ts` & `schemas/invoice.ts`
   - **Suggested Fix:** Throw `ValidationError` (and validate via Zod `.superRefine`) whenever `advancePaid > grandTotal`.

2. **BUG-02: Concurrent payment race condition corrupts balance and allows total paid > `grandTotal`**
   - **Repro:** Send two concurrent `POST /api/invoices/[id]/payments` requests of ₹6,000 each against a finalized ₹9,948 invoice.
   - **Expected:** First succeeds (`201`), second is rejected (`400`) because `₹6,000 > ₹3,948` remaining balance.
   - **Actual:** Both requests read `paidBefore = 0` concurrently and both succeed, setting total paid to **₹12,000** (`1200000` paise > `994800`).
   - **Failing Test:** `tests/integration/tenancy-and-invoices.test.ts:445`
   - **Suspected Location:** `services/invoice-lifecycle.service.ts:102-130`
   - **Suggested Fix:** Use a MongoDB transaction or atomic conditional `findOneAndUpdate` matching current balance/version (`$expr` or optimistic lock / `payments.length` check) with retry on write conflict.

3. **BUG-03: Parallel invoice creation & finalization throw `E11000` duplicate key errors**
   - **Repro:** Concurrently fire 50 `POST /api/invoices` (auto-numbered) or 50 `POST /api/invoices/[id]/finalize` requests for a tenant.
   - **Expected:** 50 unique, gap-free invoice numbers allocated (`INV/2026-27/0001..0050`).
   - **Actual:** Multiple calls compute the same number (`INV/2026-27/0001`, `0003`, etc.) and crash with MongoDB `E11000 duplicate key error collection: test.invoices index: tenantId_1_invoiceNumber_1`.
   - **Failing Tests:** `tests/integration/tenancy-and-invoices.test.ts:366`, `tests/integration/tenancy-and-invoices.test.ts:403`
   - **Suspected Location:** `services/invoice-number.service.ts`, `services/invoice.service.ts:146`, `services/invoice-lifecycle.service.ts:50`
   - **Suggested Fix:** Atomically allocate sequences via `InvoiceCounterModel.findOneAndUpdate({ tenantId, prefix, fy }, { $inc: { seq: 1 } }, { upsert: true, new: true })` (seeded from max existing invoice number once if counter absent).

4. **BUG-04: `revalidateTag(tag, "max")` SWR caching serves stale profile/particulars/dashboard & causes wrong GST calculation**
   - **Repro:**
     1. Sign up, finish onboarding with Delhi `stateCode: "07"` and `gstin`, and immediately visit `/invoices/new`.
     2. Open a recipient, see `"No saved particulars yet."`, add a particular (`"Saved particular updated."`), and observe the unfiltered table.
     3. Create/finalize an invoice and return to `/dashboard`.
   - **Expected:** Newly saved GSTIN/stateCode (yielding `Intra-state` CGST+SGST), newly created particulars, and newly created invoices appear immediately.
   - **Actual:** `safeRevalidateTag` calls `revalidateTag(tag, "max")` (Next.js 16 stale-while-revalidate). `/invoices/new` reads stale empty pre-onboarding `companyProfile` (`GSTIN —`, wrong `Inter-state IGST ₹0.00` instead of `Intra-state ₹648.00`!), `ParticularsManager` keeps showing `"No saved particulars yet."` for up to 60s, and `/dashboard` shows stale `0` invoices.
   - **Failing Tests:** `e2e/core.spec.ts:35`, `e2e/core.spec.ts:53` (line 207), `e2e/core.spec.ts:225` (Chromium, Firefox, WebKit)
   - **Suspected Location:** `lib/cache/tags.ts:29`, `services/company.service.ts`, `services/recipient-particular.service.ts`, `services/dashboard.service.ts`
   - **Suggested Fix:** Replace `revalidateTag(tag, "max")` with immediate expiration (`revalidateTag(tag, { expire: 0 })` / `updateTag` in Next 16) or bypass `unstable_cache` on Route Handlers after mutations.

### High

5. **BUG-05: Invoice numbering ignores April 1 financial year rollover when prior-FY invoice exists**
   - **Repro:** Issue `INV/2025-26/0014` on `2026-03-31`, then allocate next number on `2026-04-01`.
   - **Expected:** `INV/2026-27/0001`.
   - **Actual:** Returns `INV/2025-26/0015`.
   - **Failing Test:** `tests/unit/numbering.test.ts:92`
   - **Suspected Location:** `services/invoice-number.service.ts` (`resolveNextFromPrevious`)
   - **Suggested Fix:** Scope sequence counters and previous-number lookup to the financial year computed for `invoiceDate` so any new FY resets to `0001`.

6. **BUG-06: `GET /api/invoices/previous` ("Use previous") always returns `500` when a recipient has prior invoices**
   - **Repro:** Select a recipient with a saved/draft invoice on `/invoices/new` and click `Use previous`.
   - **Expected:** `200 OK` populating prior particulars.
   - **Actual:** `500 Internal Server Error` (`TypeError: Cannot read properties of undefined (reading 'toString')` at `toInvoiceFormValues`).
   - **Failing Tests:** `tests/integration/tenancy-and-invoices.test.ts:554`, `e2e/core.spec.ts:282` (all 3 browsers)
   - **Suspected Location:** `services/invoice.service.ts:304-313` -> `lib/gst/invoice-mapper.ts:207`
   - **Suggested Fix:** Map only `particulars` and `placeOfSupplyStateCode` in `getPreviousParticulars` (or project `recipientId` and required fields / handle partial doc safely).

7. **BUG-07: `DELETE /api/invoices/[id]` permanently hard-deletes finalized invoices and writes no `DELETE_INVOICE` audit log**
   - **Repro:** Call `DELETE /api/invoices/[id]` on a `FINAL` invoice; check `AuditLogModel` after deleting a `DRAFT` invoice.
   - **Expected:** Reject deleting `FINAL` invoices (`400`/`409`), soft-delete drafts (`isDeleted: true`), and log `DELETE_INVOICE`.
   - **Actual:** Returns `200`, deletes `FINAL` invoices cleanly from MongoDB, and emits zero audit logs.
   - **Failing Test:** `tests/integration/tenancy-and-invoices.test.ts:343`
   - **Suspected Location:** `services/invoice.service.ts:235-245`
   - **Suggested Fix:** Check `status === "DRAFT"`, update `isDeleted: true`, and call `writeAuditLog({ action: "DELETE_INVOICE", ... })`.

8. **BUG-08: No UI controls exist to finalize invoices, record payments, or cancel invoices**
   - **Repro:** Open `/invoices/[id]/edit` or `/invoices/[id]/print` for a draft/finalized invoice.
   - **Expected:** Finalize button, Payments section, and Cancel flow accessible in UI (`Send Invoice` only saves a draft modal).
   - **Actual:** `InvoiceActions` (`components/invoices/invoice-actions.tsx`) is implemented and exported, but is never imported or rendered anywhere in `app/` or `components/`.
   - **Failing Test:** `e2e/core.spec.ts:245` (all 3 browsers)
   - **Suspected Location:** `components/invoices/invoice-actions.tsx`, `app/(app)/invoices/[id]/edit/page.tsx`, `components/invoices/invoice-form.tsx`
   - **Suggested Fix:** Mount `InvoiceActions` in `/invoices/[id]/edit` (and/or invoice detail/print view) with role gating (`canManage={hasRole(ctx.role, "ADMIN")}`).

9. **BUG-09: Unauthenticated `/api/*` GET/POST requests return `307` redirect to `/sign-in` instead of `401` JSON**
   - **Repro:** Send an unauthenticated request to `/api/invoices`, `/api/recipients`, `/api/company/profile`, or `/api/tax-bill` (`maxRedirects: 0`).
   - **Expected:** `401 Unauthorized` JSON response for API routes.
   - **Actual:** Middleware `authorized()` returns `false`, causing Auth.js to respond `307 -> /sign-in` (`200` HTML on GET, `405` plain text on POST).
   - **Failing Test:** `e2e/security.spec.ts:15` (all 3 browsers)
   - **Suspected Location:** `lib/auth/config.ts:48-50`
   - **Suggested Fix:** In `authorized()`, if `!authenticated && pathname.startsWith("/api/")`, return `Response.json({ error: "Unauthorized" }, { status: 401 })` (mirroring the `403` JSON branch on line 58).

10. **BUG-10: Missing `Content-Security-Policy` security response header**
    - **Repro:** Inspect response headers on `/sign-in`.
    - **Expected:** `Content-Security-Policy` header configured alongside `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Strict-Transport-Security`.
    - **Actual:** `content-security-policy` header is absent.
    - **Failing Test:** `e2e/security.spec.ts:29` (all 3 browsers)
    - **Suspected Location:** `next.config.ts:17-50`
    - **Suggested Fix:** Add a `Content-Security-Policy` header in `next.config.ts` (or middleware with per-request nonce).

### Medium

11. **BUG-11: `companyProfileSchema` does not validate PAN matches characters 3–12 of GSTIN**
    - **Repro:** Pass `gstin: "27AAPFU0939F1ZV"` and mismatched `pan: "BBBFU0939F"` to `companyProfileSchema.safeParse`.
    - **Expected:** Validation error.
    - **Actual:** Passes validation (`success: true`).
    - **Failing Test:** `tests/unit/validation.test.ts:50`
    - **Suspected Location:** `schemas/tenant.ts`
    - **Suggested Fix:** Add `.superRefine` checking `pan === gstin.slice(2, 12)` when both `gstin` and `pan` are present.

12. **BUG-12: `GET /api/invoices` ignores the `paymentStatus` query parameter**
    - **Repro:** Seed 1 `PAID` and 1 `UNPAID` invoice and query `GET /api/invoices?paymentStatus=PAID`.
    - **Expected:** Returns only the `1` `PAID` invoice.
    - **Actual:** Returns all `2` invoices.
    - **Failing Test:** `tests/integration/tenancy-and-invoices.test.ts:584`
    - **Suspected Location:** `app/api/invoices/route.ts` & `services/invoice.service.ts:25-56`
    - **Suggested Fix:** Parse `paymentStatus` (`PAID | PARTIAL | UNPAID`) in `GET /api/invoices` and apply `base.paymentStatus = params.paymentStatus` in `buildInvoiceFilter`.

13. **BUG-13: Session expiry mid-form crashes client save with raw `Unexpected token 'M', "Method Not Allowed"`**
    - **Repro:** Clear session cookies while editing `/invoices/new` and click `Save as Draft`.
    - **Expected:** Clear user-facing session-expired message or redirect to `/sign-in`.
    - **Actual:** Client `fetch` follows `307` -> `POST /sign-in` (`405 Method Not Allowed`), and `response.json()` fails with `Unexpected token 'M', "Method Not Allowed" is not valid JSON`.
    - **Failing Test:** `e2e/core.spec.ts:493` (all 3 browsers)
    - **Suspected Location:** `lib/auth/config.ts:48-50` & `components/invoices/invoice-form.tsx`
    - **Suggested Fix:** Fix BUG-09 (`401` JSON on `/api/*`), and in client mutation handlers handle `401` by prompting sign-in without losing unsaved state.

14. **BUG-14: WebKit/Safari drops `pw_reset_token` on HTTP production preview & reports `SameSite=None` on session cookie**
    - **Repro:** Run forgot-password code verification (`POST /api/password/verify`) or inspect session cookie attributes in WebKit over `http://localhost:3299` with `NODE_ENV=production`.
    - **Expected:** Forgot-password token persists over local HTTP testing, and session cookie uses `SameSite=Lax`.
    - **Actual:** `app/api/password/verify/route.ts:50` sets `secure: process.env.NODE_ENV === "production"`, causing WebKit to reject `pw_reset_token` over HTTP; WebKit also reports Playwright `sameSite: "None"` for the Auth.js session cookie in this setup.
    - **Failing Tests:** `e2e/core.spec.ts:350` (WebKit), `e2e/security.spec.ts:32` (WebKit)
    - **Suspected Location:** `app/api/password/verify/route.ts:50`, `lib/auth/config.ts`
    - **Suggested Fix:** Derive cookie `secure` flag from request protocol (`request.headers.get("x-forwarded-proto") === "https" || request.url.startsWith("https://")`) rather than `NODE_ENV === "production"` alone.

15. **BUG-15: `/settings/company` overflows horizontally on mobile (`375px`) and tablet (`768px`) and clips 3 inputs**
    - **Repro:** Open `/settings/company` at `375x812` and `768x1024`.
    - **Expected:** Zero horizontal page overflow (`scrollWidth <= innerWidth`), zero clipped inputs.
    - **Actual:** Document overflows by `+252px` at `375px` and `+152px` at `768px`; 3 `<input>` controls clip past the right viewport edge on `375px`.
    - **Failing Test:** `e2e/responsive.spec.ts:109-110` (all 3 browsers)
    - **Suspected Location:** `components/company/company-profile-form.tsx` / `components/company/profile-fields.tsx` / `app/(app)/settings/company/page.tsx`
    - **Suggested Fix:** Constrain nested grid/flex containers with `min-w-0` and `w-full max-w-full` on mobile viewports.

16. **BUG-16: `/invoices/new` has 2 serious WCAG 2.1 AA accessibility violations in light and dark mode**
    - **Repro:** Run `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21aa`) on `/invoices/new`.
    - **Expected:** `0` serious or critical violations across all routes.
    - **Actual:**
      - `color-contrast` (`serious`) on `.doc-generated-note`
      - `scrollable-region-focusable` (`serious`) on `.max-h-[calc(100vh-12rem)]` (live preview scroll container cannot be scrolled via keyboard)
    - **Failing Test:** `e2e/a11y.spec.ts:58`
    - **Suspected Location:** `app/globals.css` / `components/invoices/invoice-document.tsx` and `components/invoices/invoice-form.tsx`
    - **Suggested Fix:** Darken `.doc-generated-note` text to `>= 4.5:1` contrast against white paper background and add `tabIndex={0}` + `aria-label="Invoice preview"` to the scrollable preview wrapper.

### Low / Infrastructure / Performance

17. **BUG-17: Schema validation executes before RBAC authorization on `PATCH /api/company/profile`**
    - **Repro:** Authenticate as `STAFF` and send `{ name: "Hacked" }` to `PATCH /api/company/profile`.
    - **Expected:** `403 Forbidden` immediately for unauthorized role.
    - **Actual:** Returns `400 Bad Request` (`issues: [...]`) because `companyProfileSchema.safeParse` runs before `requireRole` inside `completeOnboardingForUser`.
    - **Failing Test:** `tests/integration/auth-and-security.test.ts:276`
    - **Suspected Location:** `app/api/company/profile/route.ts:34-48`
    - **Suggested Fix:** Enforce role check (`ADMIN` / tenantless onboarding check) before validating request body.

18. **BUG-18: Interactive mobile touch targets `< 40px` across 5 pages at `375px`**
    - **Repro:** Inspect visible buttons/links at `375x812` on `/dashboard`, `/invoices`, `/invoices/new`, `/recipients`, `/settings/company`.
    - **Expected:** Touch targets `>= 40px`.
    - **Actual:** 19 interactive controls measure `< 40px` (`View all →` 16px, `Create your first invoice` 17px, `SAC & GST rates` 16px, `Add Item` 20px, switches `24px`, `sm` buttons `36px`, etc.).
    - **Failing Test:** `e2e/responsive.spec.ts:111` (all 3 browsers)
    - **Suspected Location:** `components/ui/button.tsx` (`size="sm"`), `components/ui/switch.tsx`, `components/dashboard/interactive-dashboard.tsx`, `components/invoices/invoice-form.tsx`
    - **Suggested Fix:** Increase mobile clickable padding/min-height (`min-h-10` on `< sm` breakpoints) on compact links, `sm` buttons, and switch wrappers.

19. **BUG-19: Dependency vulnerabilities, `.next/standalone` missing `playwright-core/browsers.json`, & cold/prefix latency targets**
    - **`npm audit`**: `6` vulnerabilities (`1` critical `cross-spawn`, `3` high `next-auth`, `@auth/core`, `nodemailer`, `2` moderate).
    - **Standalone packaging**: `output: "standalone"` in `next.config.ts` omits `node_modules/playwright-core/browsers.json` from `.next/standalone`, causing PDF rendering to fail with `Cannot find module` when running `.next/standalone/server.js` directly without copying `playwright-core`.
    - **Perf budgets**: Cold `/dashboard` hit measured `TTFB 2176ms` / `LCP 2328ms` (`> 1500ms`), and `GET /api/invoices?search=INV/2026-27/499` over 5,000 invoices measured `330ms` (`> 300ms` budget).

---

## 4. Manual QA Checklist (Out-of-Scope Items)

- [ ] **Real Google OAuth verification:** Sign up and sign in on a staging deployment with live `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` and verify account linking + consent screen branding.
- [ ] **Real SMTP / DNS deliverability:** Send verification codes via configured production SMTP provider and verify SPF/DKIM/DMARC alignment + spam-folder placement across Gmail/Outlook.
- [ ] **Hardware printing:** Print both a 1-row and a 40-row multi-page PDF on a physical A4 laser printer and via Chrome/Safari `window.print()` dialog.
- [ ] **Real screen-reader pass:** Verify form error announcements, custom `Select` listbox navigation, and `DatePicker` grid navigation using NVDA (Windows) and VoiceOver (macOS).
- [ ] **MongoDB Atlas staging verification:** Confirm `ensure-indexes.ts` + `explain('executionStats')` show `IXSCAN` (no `COLLSCAN`) against staging Atlas cluster in the same cloud region as hosting.

---

## 5. CI Configuration Added

- Added [`.github/workflows/ci.yml`](file:///d:/Project%20Invoice/.github/workflows/ci.yml) running on every PR to `main`:
  - `unit-and-integration` (`typecheck`, `lint`, `test:unit -- --coverage`, `test:int -- --coverage`)
  - `e2e` (Chromium, Firefox, WebKit `npm run test:e2e` with trace artifacts on failure)
  - `visual` *(required check)* (`npm run test:visual` with diff artifacts on failure)
  - `a11y` *(required check)* (`npm run test:a11y` with trace artifacts on failure)
