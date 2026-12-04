# Invoice Studio — Go-Live Checklist & Release Report

**Applied Deployment Mode:** Dual (`PUBLIC` + `PRIVATE` via `DEPLOYMENT_MODE` & `ALLOWED_EMAILS`), keeping public legal pages, Cookie Notice, Privacy Grievance reporting, and Data Export/Deletion/Retention intact while removing `ConsentRecord` and all consent/re-consent gates per owner instruction.

---

## 1. Section 3 Production Readiness Checklist

| Item | Status | Verified Evidence |
|---|---|---|
| **Production build (`output: "standalone"`, `/api/health`, `Dockerfile`)** | **PASS** (local `next build` & `Dockerfile` created; `docker build` not executed on host) | `ALLOW_LEGAL_PLACEHOLDERS=1 npm run build` & `DEPLOYMENT_MODE=PRIVATE` check exited `0` with zero Next.js warnings (`Cache-Control` warning resolved). `output: "standalone"` configured in [next.config.ts](file:///d:/Project%20Invoice/next.config.ts), `/api/health` verified `200`, non-root Playwright [Dockerfile](file:///d:/Project%20Invoice/Dockerfile) & [.dockerignore](file:///d:/Project%20Invoice/.dockerignore) added. |
| **Environment (`.env.example`, Zod startup check, zero leaked secrets)** | **PASS** | [lib/env.ts](file:///d:/Project%20Invoice/lib/env.ts) validates required vars at server boot ([instrumentation.ts](file:///d:/Project%20Invoice/instrumentation.ts)), rejecting missing/placeholder `MONGODB_URI`/`AUTH_SECRET` and verifying `ALLOWED_EMAILS` in `PRIVATE` mode (tested in `tests/release-hardening.test.ts`). Git log secret scan = `0` matches; `.env` is untracked. |
| **Database (pooling, indexes, backup/restore docs, idempotent migration)** | **PASS** | [lib/db/mongoose.ts](file:///d:/Project%20Invoice/lib/db/mongoose.ts) sets `maxPoolSize: 20, minPoolSize: 2`; [scripts/ensure-indexes.ts](file:///d:/Project%20Invoice/scripts/ensure-indexes.ts) verifies `IXSCAN`. [scripts/migrate-release-cleanup.ts](file:///d:/Project%20Invoice/scripts/migrate-release-cleanup.ts) (`--dry-run` / `--apply`) verified `--dry-run` against live MongoDB (`0` mutations). Backup/restore `mongodump`/`mongorestore` steps documented in [README.md](file:///d:/Project%20Invoice/README.md). |
| **Auth (`httpOnly`, `SameSite=Lax`, `Secure`, `AUTH_URL`, rate limits, no defaults)** | **PASS** | Verified in `e2e/security.spec.ts` (`httpOnly: true`, `SameSite=Lax`, `secure` when `AUTH_URL` starts with `https://`). Rate limiting verified on credentials sign-in (`lib/auth/auth.ts`), `/api/auth/signup`, and `/api/password/*`. `AUTH_GOOGLE_MOCK_ISSUER` gated off in production; [scripts/seed.ts](file:///d:/Project%20Invoice/scripts/seed.ts) refuses `NODE_ENV=production`. `PRIVATE` allowlist enforced via `ALLOWED_EMAILS`. |
| **Email (transactional SMTP config, SPF/DKIM/DMARC docs, templates)** | **PASS** (live SMTP auth verified; prod DNS pending deploy) | `.env` SMTP credentials verified via `npm run smtp:verify` (`verifySmtpConnection()`). Partial SMTP credentials fail fast in [lib/env.ts](file:///d:/Project%20Invoice/lib/env.ts); SPF/DKIM/DMARC documented in [README.md](file:///d:/Project%20Invoice/README.md); templates & reset delivery tested in `tests/password-reset.test.ts` and `e2e/core.spec.ts`. |
| **Security (CSP, HSTS, headers, same-origin, `npm audit`, uploads, lockfile)** | **PASS / ATTENTION** | CSP (production `form-action` cleaned of mock `127.0.0.1:4199`), `X-Frame-Options: SAMEORIGIN`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS, magic-byte upload checks ([lib/security/image-validation.ts](file:///d:/Project%20Invoice/lib/security/image-validation.ts)), and `package-lock.json` **PASS**. **`npm audit --omit=dev`**: reports `5` upstream vulnerabilities (`3` high in `nodemailer` via `next-auth`/`@auth/core`; `2` moderate in `uuid` via `exceljs`), each requiring semver-breaking upstream changes (flagged under Human Decisions). |
| **Reliability (safe logging, 404/500 boundaries, maintenance switch)** | **PASS** | Added [app/not-found.tsx](file:///d:/Project%20Invoice/app/not-found.tsx) (verified `404` HTML on `/terms/v99-not-found`), [app/error.tsx](file:///d:/Project%20Invoice/app/error.tsx), [app/global-error.tsx](file:///d:/Project%20Invoice/app/global-error.tsx), and `MAINTENANCE_MODE=true` HTTP `503` handler in [proxy.ts](file:///d:/Project%20Invoice/proxy.ts). |
| **Performance (bundle budgets)** | **PASS** | `node scripts/check-bundle-budget.mjs`: all `46` client chunks `<= 85 KB` gzipped (largest `71.6 KB`). |
| **Data (tenant export, retention job, deletion & GridFS cleanup)** | **PASS** | Verified in `tests/integration/legal-consent-and-privacy.test.ts` (`2/2`) and `e2e/legal-and-privacy.spec.ts` (`2/2`): tenant-scoped JSON+CSV export, masked bank details, full tenant deletion purging invoices, GridFS logos/signatures, and cached PDFs, plus `runDataRetentionJob`. |
| **Docs (`README.md` & `RUNBOOK.md`)** | **PASS** | [README.md](file:///d:/Project%20Invoice/README.md) covers local setup, env vars, `PUBLIC`/`PRIVATE` modes, SPF/DKIM/DMARC, Docker deploy, first-admin creation, backup/restore, CGST 72-month retention, and migration. [RUNBOOK.md](file:///d:/Project%20Invoice/RUNBOOK.md) covers incident response, DB slowness, PDF failures, and owner lockouts. |

---

## 2. Final Verification Results (After Final Edits)

- **Invoice Preview / Print Screenshot Diff (`scripts/compare-invoice-screenshots.mjs`):** **0 pixel differences** against pre-cleanup baseline:
  - `print-light.png`: `diffPixels=0/873705`
  - `print-dark.png`: `diffPixels=0/873705`
  - `print-media.png`: `diffPixels=0/924560`
  - `preview-light.png`: `diffPixels=0/331200`
  - `preview-dark.png`: `diffPixels=0/331200`
  - **Generated PDF:** `1 page(s)`, `1,350` extracted characters, `106,220` bytes — text and layout verified identical before vs. after cleanup.
- **Typecheck (`npm run typecheck`):** PASS (`0` errors).
- **Lint (`npm run lint`):** PASS (`0` errors, `0` warnings).
- **Unit Tests (`npm run test:unit`):** PASS (`21` files, `91` tests).
- **Integration Tests (`npm run test:int`):** PASS (`3` files, `17` tests — including tenant isolation, concurrency, GST calculation, and data export/deletion).
- **Playwright Chromium Suite (`npx playwright test --project=chromium`):** PASS (`20/20` tests across `a11y.spec.ts`, `core.spec.ts`, `legal-and-privacy.spec.ts`, `pdf-visual.spec.ts`, `responsive.spec.ts`, `security.spec.ts`).
- **Deployed-URL Smoke Test (`scripts/smoke-test.mjs`):** PASS against built test server (`sign in` -> `create recipient` -> `create & finalize invoice` -> `download & verify %PDF-` -> `record payment` -> `sign out`).
- **Cleanup Migration Dry-Run (`npm run migrate:cleanup -- --dry-run`):** PASS.

---

## 3. Bundle & Cleanup Summary

- **Bundle Comparison (Before vs. After Phase 2):**
  - `.next/static`: `1.56 MB` (`55` files) -> `1.56 MB` (`57` files — +2 small error-boundary assets)
  - `.next/standalone`: `62.40 MB` (`3,064` files) -> `62.38 MB` (`3,038` files, **-26 files**)
  - Largest client JS chunk: `70.0 KB` -> `71.6 KB` gzip (within `<= 85 KB` budget)
- **Removed Files:**
  - Dead UI components: `components/auth/sign-out-button.tsx`, `components/interactive-workspace.tsx`, `components/invoices/invoice-preview-sheet.tsx`, `components/nav-links.tsx`
  - `ConsentRecord` & consent gate modules: `models/consent-record.model.ts`, `lib/legal/consent.ts`, `app/(legal)/consent/page.tsx`, `app/api/legal/consent/route.ts`, `components/legal/consent-gate-modal.tsx`
- **Removed Dependencies (`package.json`):** `@types/bcryptjs` (`devDependencies`, superseded by `bcryptjs` bundled types)
- **Removed Routes:** `/consent`, `/api/legal/consent`
- **Removed Unused Lint Variables:** unused `context`/`recipient` in `e2e/core.spec.ts`, unused `syncStandaloneAssets`/`fs` in `e2e/helpers/e2e-server.mjs`, unused `syncStandaloneAssets` in `scripts/qa-perf-and-load.mjs`
- **Removed DB Schema Fields / Collections:** `ConsentRecord` collection (`consentrecords`), `users.acceptedTermsVersion`, `users.acceptedPrivacyVersion`, `tenants.acceptedDpaVersion` (with idempotent cleanup script `scripts/migrate-release-cleanup.ts`)
- **Removed Env Vars from Active Auth/Consent Flow:** `LEGAL_TERMS_VERSION`, `LEGAL_PRIVACY_VERSION`, `LEGAL_DPA_VERSION`

---

## 4. Needs a Human Decision / Pre-Launch Owner Actions

1. **`DEPLOYMENT_MODE` & Placeholder Gate:** Decide whether production runs as `DEPLOYMENT_MODE=PRIVATE` (set `ALLOWED_EMAILS` before launch; skips public legal placeholder check) or `DEPLOYMENT_MODE=PUBLIC` (must fill all `[[...]]` placeholders in `legal.config.ts` and obtain legal counsel review in [LEGAL_REVIEW_NOTES.md](file:///d:/Project%20Invoice/LEGAL_REVIEW_NOTES.md) before running an unflagged `npm run build`).
2. **Accountant Sign-Off:** Review sample generated GST invoices (intra-state CGST/SGST vs. inter-state IGST, HSN/SAC codes, and rounding) before issuing live tax invoices.
3. **Google OAuth Publishing:** In Google Cloud Console, switch the OAuth consent screen from **Testing** to **In production** (for `PUBLIC` mode) or **Internal** (for Google Workspace `PRIVATE` mode), and verify authorized production origin + callback `<AUTH_URL>/api/auth/callback/google`.
4. **Production Transactional Email + DNS:** Provision Resend / Amazon SES / Postmark / SendGrid credentials and publish SPF, DKIM, and DMARC records on your sending domain.
5. **Production Container & Backup Drill:** Run `docker build` in your target CI/registry environment and execute one staging `mongodump` -> `mongorestore` restore verification + `npm run smoke` against your deployed URL.
6. **`npm audit --omit=dev` Upstream Advisories:** Decide whether to defer upstream `nodemailer` (`next-auth`) and `uuid` (`exceljs`) updates until non-breaking upstream releases ship, or test `package.json` overrides manually.
7. **Legacy Aliases & Standalone Scripts Kept Per Confirmation:** `/login`, `/signup`, `/dev/ui`, `/dev/theme`, public legal pages, and standalone scripts (`scripts/audit-db-queries.ts`, `scripts/qa-perf-and-load.mjs`, `scripts/e2e-auth-flows.mjs`) remain in the repository per your instruction (`/dev/*` remain gated by `NODE_ENV === "production"` -> `notFound()`).
