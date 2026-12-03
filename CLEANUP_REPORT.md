# Phase 1 Release Audit & Cleanup Report (`CLEANUP_REPORT.md`)

**Status:** Phase 1 READ-ONLY audit complete. **No code, files, routes, packages, or DB fields have been deleted yet.** Awaiting user confirmation before starting Phase 2 removals.

**Applied Deployment Mode:** **Dual (`PRIVATE` + `PUBLIC` configurable)** via `DEPLOYMENT_MODE=PRIVATE|PUBLIC` and `ALLOWED_EMAILS` allowlist, **with public legal/consent/DPA/cookie-banner features marked for removal** per your clarification (`"both private and public but i do not need legal at this point"`).
- **Retained across both modes:** Credentials + Google OAuth sign-in, tenant isolation, server-side invoice/GST recalculation, finalize locking & atomic numbering, GridFS tenant-scoped access checks, tenant data export (`/settings/data-export` or trimmed `/settings/privacy`), retention cleanup job, bank account UI masking, optional `"Internal use only"` footer when `DEPLOYMENT_MODE=PRIVATE`, and GST 72-month record-keeping notes in `README.md`.
- **Planned enhancement upon confirmation (Section 3 gaps):** Add `DEPLOYMENT_MODE` + `ALLOWED_EMAILS` enforcement, startup Zod env validation, `Dockerfile` + `.dockerignore`, `app/not-found.tsx` + `app/error.tsx` + `app/global-error.tsx`, maintenance mode switch, production `next.config.ts` CSP cleanup, `RUNBOOK.md`, updated `.env.example` / `README.md`, and `GO_LIVE_CHECKLIST.md`.

---

## 1. Candidate Removals & Cleanup Scope

### Category 1: Unused Code (Components, Routes, Exports, Lint)

| Candidate | Type | Proof of Non-Use / Redundancy | Risk | Dependents / Action |
|---|---|---|---|---|
| `components/interactive-workspace.tsx` | Unused component (362 lines) | Zero imports in codebase (`knip` + full repo search) | Low | None. Safe to delete. |
| `components/nav-links.tsx` | Unused component (109 lines) | Zero imports in codebase (`knip` + full repo search); replaced by `Sidebar` | Low | None. Safe to delete. |
| `components/auth/sign-out-button.tsx` | Unused component (17 lines) | Zero imports in codebase (`knip` + full repo search); `Sidebar` calls `signOut` directly | Low | None. Safe to delete. |
| `components/invoices/invoice-preview-sheet.tsx` | Unused component (19 lines) | Zero imports in codebase (`knip` + full repo search); `InvoiceForm` renders `InvoiceDocument` directly | Low | None. Safe to delete. |
| `app/(auth)/login/page.tsx` & `components/auth/login-form.tsx` | Duplicate legacy route | Duplicates `/sign-in` (`lib/auth/config.ts` uses `signIn: "/sign-in"`); `login-form.tsx` is a 1-line alias; no UI link points to `/login` | Medium | `lib/auth/config.ts`, `e2e/helpers/control.ts`, `e2e/security.spec.ts`, `docs/TEST_PLAN.md`. Recommend removing or replacing `/login` with a redirect to `/sign-in` and updating test references. |
| `app/(auth)/signup/page.tsx` & `components/auth/signup-form.tsx` | Duplicate legacy route | Duplicates `/sign-up`; `signup-form.tsx` is a 1-line alias; no UI link points to `/signup` (`/api/auth/signup` remains untouched) | Medium | `lib/auth/config.ts`, `e2e/helpers/control.ts`, `docs/TEST_PLAN.md`. Recommend removing or redirecting `/signup` -> `/sign-up` cleanly. |
| ESLint unused symbols (`context`, `recipient` in `e2e/core.spec.ts`; `syncStandaloneAssets` in `e2e/helpers/e2e-server.mjs` & `scripts/qa-perf-and-load.mjs`) | Unused variables/functions | Flagged by `eslint --rule "@typescript-eslint/no-unused-vars: error"` (4 errors) | Low | Test/helper files only. Safe to remove unused identifiers. |
| Unused barrel/helper exports (~71 value + 23 type exports flagged by `knip`, e.g., `CardFooter`, `buttonVariants`, `SwitchProps`, `scopedFindOne`, `getBatchInvoicePrintModels`, regex constants in `schemas/common.ts`) | Internal unused exports | Exported for library/UI completeness or unit-test conventions, zero external runtime impact | Low | Recommend keeping shadcn UI primitive exports (`components/ui/*`) and core domain types; trim truly dead internal exports only where unambiguous. |

> **Protected / Verified Active (DO NOT REMOVE):** `components/invoices/invoice-actions.tsx` (used in `app/(app)/invoices/[id]/edit/page.tsx`), `components/invoices/delete-invoice-button.tsx` (used in dashboard, invoice form, and invoices table), `components/status-badge.tsx` (used in `invoice-actions.tsx`).

---

### Category 2: Dependencies, DevDependencies, Duplicate Libraries & Bundle Report

| Package | Finding | Risk | Proof & Recommendation |
|---|---|---|---|
| `@types/bcryptjs` (`devDependencies`) | Unused (`knip`) | Low | `bcryptjs@^3.0.3` ships bundled TypeScript declarations (`package.json`). Safe to remove. |
| `autocannon` & `@types/autocannon` (`devDependencies`) | Unused in app runtime (`knip` & `depcheck`) | Low | Only imported by `scripts/qa-perf-and-load.mjs`. Keep only if `qa-perf-and-load.mjs` is kept; otherwise remove both. |
| `postcss` & `autoprefixer` (`devDependencies`) | Flagged by `depcheck` | Medium | Used implicitly by Tailwind CSS v3 + `postcss.config.js` during `next build`. **Do not remove.** |
| `postcss-load-config` (`postcss.config.js`) | Unlisted dependency (`knip`) | Low | Dev type import in `postcss.config.js` / `next`. Keep as-is or leave dev-only. |
| `exceljs` (`dependencies`, `20.81 MB` in `node_modules`) | Large package | N/A | **KEEP:** Powers active `/api/tax-bill/export` (`services/tax-bill.service.ts`) and tested in `tests/tax-bill.test.ts`. Zero duplicate Excel libraries exist. |
| `playwright` (`dependencies`, `4.83 MB` + browser binary) | Large package | N/A | **KEEP:** Powers core server PDF export (`/api/invoices/[id]/pdf` via `lib/pdf/browser.ts`). |
| `nodemailer` (`<=10.1.3`) & `uuid` (`<11.1.1` via `exceljs`) | `npm audit --omit=dev` (3 high, 2 moderate) | High | Upstream `next-auth@5.0.0-beta.32` / `@auth/core` pulls `nodemailer`, and `exceljs` pulls `uuid`; fixes require semver-major overrides (`needs a human decision`). |

**Pre-Cleanup Bundle Baseline:**
- `.next/static`: **1.56 MB** (`55` files)
- `.next/standalone`: **62.40 MB** (`3,064` files)
- Client JS chunks: `44` chunks, largest chunk **70.0 KB gzipped** (`scripts/check-bundle-budget.mjs` budget: `<= 85 KB gzip` — **PASS**).

---

### Category 3: Dead Assets, Unused Scripts & Point-in-Time Docs

| Path | Proof | Risk | Recommendation |
|---|---|---|---|
| `public/` | Folder does not exist (`0` unused images/fonts/mockups) | N/A | Nothing to remove. |
| `scripts/e2e-auth-flows.mjs` (427 lines) | Standalone legacy auth test script (`knip`: unused); functionality now covered by `e2e/core.spec.ts` | Low | Safe to remove (needs confirmation if kept as manual script). |
| `scripts/audit-db-queries.ts` (206 lines) | Standalone diagnostic script (`knip`: unused; not in `package.json`) | Low | **Needs human decision:** Remove or wire into `package.json` as an ops diagnostic script. |
| `scripts/ensure-indexes.ts` (179 lines) | Referenced in `docs/QA_REPORT.md` (`knip`: unused); useful to create & verify MongoDB `IXSCAN` indexes in production | Low | **Recommend keeping** (wire as `db:ensure-indexes` or run alongside migration/deploy). |
| `scripts/compare-invoice-screenshots.mjs` (106 lines) | Compares invoice print/preview PNG pairs (`knip`: unused) | Low | **Keep through Phase 4** to verify zero pixel diff on invoice preview & `/invoices/[id]/print`, then decide whether to keep or retire. |
| `scripts/qa-perf-and-load.mjs` (475 lines) | Standalone load/perf harness referenced in `docs/QA_REPORT.md` | Low | **Needs human decision:** Keep for release benchmarking or remove alongside `autocannon`. |
| `scripts/check-bundle-budget.mjs` | Used by `.github/workflows/perf.yml` (`knip` missed workflow reference) | N/A | **Keep** (used in CI). |
| `docs/QA_REPORT.md`, `docs/TEST_PLAN.md` | Point-in-time historical QA documentation | Low | **Keep** or move to archive if desired; no production runtime impact. |

---

### Category 4: Dev-Only Items, Demo Credentials, Mock Hooks & Debug Config

| Candidate | Proof / Current Behavior | Risk | Recommendation |
|---|---|---|---|
| `app/dev/ui/page.tsx` & `components/dev/ui-showcase.tsx` | Currently gated via `if (process.env.NODE_ENV === "production") notFound();` | Low | Remove completely if dev gallery is no longer needed, OR keep production-gated behind `NODE_ENV !== "production"`. |
| `app/dev/theme/page.tsx` & `components/theme-toggle.tsx` | Currently gated via `if (process.env.NODE_ENV === "production") notFound();`; `ThemeToggle` is only used on `/dev/theme` | Low | Remove `/dev/theme` + `components/theme-toggle.tsx` if unneeded, OR keep gated behind `NODE_ENV !== "production"`. |
| `next.config.ts:20` (`http://127.0.0.1:4199` in CSP `form-action`) | Hardcoded mock OIDC E2E port included even in `NODE_ENV === "production"` builds | **High (Security)** | Gate `http://127.0.0.1:4199` strictly behind `!isProd` (`NODE_ENV !== "production"`). |
| `lib/auth/auth.ts` (`AUTH_GOOGLE_MOCK_ISSUER`) | Enables test/mock Google OIDC issuer when env var is set | **High (Security)** | Restrict mock OIDC issuer handling to `process.env.NODE_ENV !== "production"`. |
| `scripts/seed.ts` (demo `owner@demo.in` / `Demo@12345`) | CLI-only script (`npm run seed`); never imported by Next.js runtime | Low | Keep only for local dev/E2E (`e2e/helpers/*` uses `seed` helpers), and refuse execution in `NODE_ENV === "production"` unless explicit override is passed. |
| `components/legal/legal-shell.tsx` (`"DRAFT: requires legal review before launch."`) | Non-production draft banner inside legal layout | Low | Removed with legal pages in Category 5. |

---

### Category 5: Features Removed Per `"do not need legal at this point"` & Dual-Mode (`PRIVATE` + `PUBLIC`) Rules

Because you asked to support **both `PRIVATE` and `PUBLIC` modes** while **not needing legal pages/consent flows at this point**:

1. **Legal Routes, Markdown Docs, Consent Gates & Cookie Notice to REMOVE:**
   - **Routes:** `app/(legal)/legal/page.tsx`, `app/(legal)/terms/page.tsx`, `app/(legal)/terms/[version]/page.tsx`, `app/(legal)/privacy/page.tsx`, `app/(legal)/privacy/[version]/page.tsx`, `app/(legal)/dpa/page.tsx`, `app/(legal)/dpa/[version]/page.tsx`, `app/(legal)/subprocessors/page.tsx`, `app/(legal)/cookies/page.tsx`, `app/(legal)/security/page.tsx`, `app/(legal)/consent/page.tsx`, `app/api/legal/consent/route.ts`.
   - **Legal Content & Config:** `content/legal/*` (`terms.v1.0.md`, `privacy.v1.0.md`, `dpa.v1.0.md`, `subprocessors.v1.0.md`, `cookies.v1.0.md`, `security.v1.0.md`), `legal.config.ts`, `LEGAL_REVIEW_NOTES.md`, `scripts/check-legal-placeholders.mjs`.
   - **Legal Components & Helpers:** `components/legal/legal-shell.tsx`, `components/legal/legal-doc-layout.tsx`, `components/legal/legal-actions.tsx`, `components/legal/consent-gate-modal.tsx`, `components/legal/cookie-banner.tsx` (note: keep a lightweight `components/legal/public-footer.tsx` OR move an `"Internal use only"` / workspace footer cleanly), `lib/legal/documents.ts`, `lib/legal/markdown.ts`, `lib/legal/page-helpers.ts`, `lib/legal/consent.ts`.
   - **Coupled Auth / Middleware / UI Legal Hooks to Simplify Cleanly:**
     - `package.json`: restore `"build": "next build"` (removing `check-legal-placeholders.mjs`).
     - `.github/workflows/ci.yml`: remove `ALLOW_LEGAL_PLACEHOLDERS: "1"`.
     - `components/auth/sign-up-form.tsx`, `schemas/auth.ts`, `app/api/auth/signup/route.ts`: remove required `acceptLegal` checkbox and `ConsentRecord` writes; strip Google Terms/Privacy notice in `components/auth/google-auth-button.tsx`.
     - `components/company/onboarding-wizard.tsx`, `schemas/tenant.ts`, `app/api/company/profile/route.ts`, `services/tenant.service.ts`: remove `acceptDpa` checkbox and `acceptedDpaVersion` requirement.
     - `lib/auth/config.ts`, `lib/auth/auth.ts`, `lib/auth/session-state.ts`, `lib/auth/google-account.ts`, `types/next-auth.d.ts`, `proxy.ts`: remove `termsPrivacyCurrent`, `legalConsentCurrent`, `/consent` redirect gate, and public legal path exclusions (`isPublicLegalPath`).
     - `components/providers.tsx`: remove `<CookieBanner />`.
     - `components/shell/help-center-dialog.tsx`: remove legal doc link strip (`Terms`, `Privacy`, `Security`, etc.).
     - `app/globals.css`: remove `.legal-print-main` / `.legal-print-article` print-only rules.
     - `components/settings/privacy-settings.tsx` & `services/privacy.service.ts`: remove Privacy Grievance form & Consent History table; **retain** tenant/user **Data Export (ZIP)** + **Account/Workspace Deletion** + **Data Retention notice** (renamed/kept neatly as Data & Export settings).
   - **Tests coupled only to Legal/Consent/Grievance:** `e2e/legal-and-privacy.spec.ts`, `tests/legal-and-consent.test.ts`, `tests/integration/legal-consent-and-privacy.test.ts` (keep data-export + deletion + GridFS cleanup tests moved/retained in `tests/integration/tenancy-and-invoices.test.ts` or updated data-export test!). Also refresh `e2e/pdf-visual.spec.ts-snapshots/sign-in-light-chromium-win32.png` and `sign-up-light-chromium-win32.png` back to clean legal-free auth layout.

2. **Dual Deployment Mode (`PRIVATE` + `PUBLIC`) Support to Add/Verify:**
   - Add `DEPLOYMENT_MODE` (`"PUBLIC"` | `"PRIVATE"`, default `"PUBLIC"`) and `ALLOWED_EMAILS` (comma-separated lowercase allowlist).
   - When `DEPLOYMENT_MODE=PRIVATE`, restrict both credentials sign-up and Google OAuth sign-in/auto-provisioning to emails in `ALLOWED_EMAILS`, and render `"Internal use only"` in the auth/app footer. When `DEPLOYMENT_MODE=PUBLIC`, allow standard multi-tenant sign-up and Google sign-in.

---

### Category 6: Database Leftovers & Migration Strategy

Once legal/consent/grievance workflows are removed, the following DB structures become obsolete:
- **Collections:**
  1. `consentrecords` (`models/consent-record.model.ts` — `ConsentRecord`)
  2. `grievancereports` (`models/grievance-report.model.ts` — `GrievanceReport`)
- **Fields on active collections:**
  1. `users`: `acceptedTermsVersion`, `acceptedPrivacyVersion` (`models/user.model.ts`)
  2. `tenants`: `acceptedDpaVersion` (`models/tenant.model.ts`)
- **Retained Collections (Essential):** `users`, `tenants`, `recipients`, `recipientparticulars`, `invoices`, `counters`, `auditlogs`, `passwordresetrequests`, `passwordresettokens`, `privacyjobs` (powers async/sync data export & verified workspace/user deletion jobs and retention cleanup), `tenant_files.*` & `invoice_pdfs.*` GridFS buckets.

**Safe Migration Plan (to generate in Phase 2):**
1. Backup first: `mongodump --uri="$MONGODB_URI" --archive="backup-pre-cleanup.archive" --gzip`.
2. Idempotent script `scripts/migrate-release-cleanup.ts` supporting `--dry-run` (default) and `--apply`:
   - Counts documents with `acceptedTermsVersion`/`acceptedPrivacyVersion` on `users` and `acceptedDpaVersion` on `tenants`, plus doc counts in `consentrecords` and `grievancereports`.
   - Under `--apply`, unsets the 3 unused version fields idempotently (`$unset`), and archives/drops `consentrecords` / `grievancereports` only if explicitly confirmed (`--drop-unused-collections`), never touching invoice, recipient, company, or GST financial records.

---

### Category 7: Config Clutter & Environment Variables

- **Tracked `process.env` audit vs `.env.example`:**
  - `.env.example` has `21` lines (`MONGODB_URI`, `AUTH_SECRET`, `AUTH_TRUST_HOST`, `AUTH_URL`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `NEXT_PUBLIC_APP_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`).
  - `AUTH_TRUST_HOST` in `.env.example` is redundant (`lib/auth/config.ts` sets `trustHost: true`).
  - App code also reads:
    - `NEXTAUTH_SECRET` fallback in `lib/pdf/token.ts` and `services/password-reset.service.ts` (normalize on `AUTH_SECRET` or document clearly).
    - `PERF_LOG` in `lib/perf/timing.ts` (undocumented optional debug flag).
    - Removed once legal is dropped: `ALLOW_LEGAL_PLACEHOLDERS`, `LEGAL_TERMS_VERSION`, `LEGAL_PRIVACY_VERSION`, `LEGAL_DPA_VERSION`, `NEXT_PUBLIC_ANALYTICS_ENABLED`.
  - `.github/workflows/perf.yml`: runs `npm run build` without `ALLOW_LEGAL_PLACEHOLDERS` — currently broken until legal placeholder check is removed.

---

## 2. Section 3 Production Readiness Audit (PASS / FAIL)

| Requirement | Status | Evidence & Gap |
|---|---|---|
| Production build (`output: 'standalone'`, `next build`, `/api/health`) | **PARTIAL / FAIL** | `output: "standalone"` & `/api/health` **PASS**. However, `npm run build` blocks without `ALLOW_LEGAL_PLACEHOLDERS=1`, emits a `Cache-Control` header warning for `/_next/static/:path*`, and **no `Dockerfile` / `.dockerignore`** exists for Playwright non-root container deployment. |
| Environment (`.env.example`, Zod startup validation, no secrets in repo/client bundle) | **PARTIAL / FAIL** | Git history secret scan passed (`0` matches in `git log`), `.env` is untracked (`git ls-files .env*` shows only `.env.example`). **FAIL:** No Zod startup env validation exists (fails lazily instead of failing fast on missing/placeholder `AUTH_SECRET`/`MONGODB_URI`), and `.env.example` omits `PERF_LOG` and planned `DEPLOYMENT_MODE`/`ALLOWED_EMAILS`. |
| Database (indexes, pooling, backup/restore procedure, idempotent migration) | **PARTIAL / PASS** | `connectToDatabase` configures pooling (`maxPoolSize: 20, minPoolSize: 2`), `scripts/ensure-indexes.ts` verifies `IXSCAN`. **FAIL:** Backup/restore runbook procedure is not yet documented/tested in `README.md`, and idempotent cleanup migration script is pending Phase 2. |
| Auth (cookie flags, `AUTH_URL`/Google redirects, rate limits, no default accounts) | **PASS** (with hardening note) | `lib/auth/config.ts` enforces `httpOnly: true`, `sameSite: "lax"`, `secure` on `https://`, rate limits exist on sign-in (`lib/auth/auth.ts`), `/api/auth/signup`, and `/api/password/*`, no default accounts seeded automatically. Harden `AUTH_GOOGLE_MOCK_ISSUER` to non-production only. |
| Email (production provider config, SPF/DKIM/DMARC, templates tested) | **PARTIAL / FAIL** | Templates and test hooks exist; `.env.example` defaults `SMTP_HOST=smtp.gmail.com`. `README.md` mentions dedicated providers, but **SPF/DKIM/DMARC setup records are not documented**. |
| Security (CSP/HSTS/headers, CORS/same-origin, `npm audit`, uploads, lockfile) | **PARTIAL / FAIL** | Security headers (`CSP`, `HSTS` in prod, `X-Frame-Options: SAMEORIGIN`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`), same-origin checks (`assertSameOrigin`), MIME+magic-byte upload validation (`lib/security/image-validation.ts`, 2 MB limit), and `package-lock.json` **PASS**. **FAIL:** `next.config.ts` CSP leaks `http://127.0.0.1:4199` into production CSP, and `npm audit --omit=dev` reports **5 vulnerabilities (3 high in `nodemailer`, 2 moderate in `uuid`)**. |
| Reliability (error monitoring/safe logging, 404/500/offline UI, loading/empty states, maintenance switch) | **FAIL** | Route `loading.tsx` skeletons and structured invoice/PDF errors exist, and no passwords/tokens/full bank numbers are logged. **FAIL:** `app/not-found.tsx`, `app/error.tsx`, and `app/global-error.tsx` are **MISSING**, and **no maintenance mode switch** exists. |
| Performance (bundle budgets <= 85 KB gzip, Lighthouse) | **PASS** (bundle) | `node scripts/check-bundle-budget.mjs` **PASS** (max chunk `70 KB` <= `85 KB` gzip across `44` client chunks). |
| Data (tenant export, retention job, deletion cleans GridFS & PDFs) | **PASS** | `services/privacy.service.ts` + `services/retention.service.ts` + `lib/gridfs/files.ts` verified via integration tests (`19/19`). Needs route/component decoupling from legal grievance/consent UI during Phase 2. |
| Docs (`README.md` & `RUNBOOK.md`) | **FAIL** | `README.md` exists but lacks backup/restore procedure, first-admin setup instructions, production Dockerfile run, maintenance mode, and `DEPLOYMENT_MODE` docs. **`RUNBOOK.md` is MISSING.** |

---

## 3. Items Needing a Human Decision

1. **Public Legal & Consent Removal Scope:** Confirm deleting all legal/consent routes, Markdown docs, `ConsentRecord`, `GrievanceReport`, cookie banner, and `legal.config.ts`, while keeping Data Export + Deletion + retention job (`scripts/run-retention.ts`) + GST 72-month retention note + optional `"Internal use only"` footer in `PRIVATE` mode.
2. **Legacy `/login` and `/signup` Routes:** Confirm deleting `app/(auth)/login/page.tsx`, `app/(auth)/signup/page.tsx`, `components/auth/login-form.tsx`, and `components/auth/signup-form.tsx` (or replacing them with lightweight server redirects to `/sign-in` and `/sign-up`).
3. **Dev Routes (`/dev/ui` and `/dev/theme`):** Confirm whether to delete `app/dev/*`, `components/dev/ui-showcase.tsx`, and `components/theme-toggle.tsx` completely, or leave them gated behind `NODE_ENV === "production"` -> `notFound()`.
4. **Ops / Benchmark Scripts (`scripts/audit-db-queries.ts`, `scripts/qa-perf-and-load.mjs` + `autocannon`, `scripts/e2e-auth-flows.mjs`):** Confirm which standalone scripts to keep vs. delete.
5. **`npm audit` Findings (`nodemailer` via `next-auth`, `uuid` via `exceljs`):** Both upgrades involve breaking upstream changes (`nodemailer@10`, `exceljs@3.4.0` downgrade warning); confirm whether to accept upstream risk for now, pin via `overrides` and re-test thoroughly, or migrate `exceljs`/mailer.
6. **External Business Sign-Off Before Launch:** Accountant sign-off on sample GST invoices & HSN/SAC tax rules, and Google OAuth consent screen publishing (`Testing` -> `In production` in Google Cloud Console for `PUBLIC` mode, or `Internal` for Google Workspace `PRIVATE` mode).

---

**Reply with confirmation (and your choices on any "needs a human decision" items above) before I begin Phase 2 cleanup commits.**
