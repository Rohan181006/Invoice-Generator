# Invoice SaaS

GST-compliant, multi-tenant invoice generator for Indian businesses.

## Current status

All 7 phases complete: Next.js 16 App Router, strict TypeScript, MongoDB/Mongoose, Auth.js credentials auth with bcrypt, tenant-scoped data access, all core models, shared Zod schemas, signup, company-profile onboarding wizard and settings, GridFS logo/signature uploads with tenant-scoped download, recipients with saved particulars library (TanStack Query/Table), invoice drafts with a shared integer-safe GST engine, live totals, Indian amount-in-words, dynamic shipment/particular rows, saved-particular reuse, previous-invoice cloning, autosave, print-optimized A4 invoice view, Playwright PDF export, finalization with atomic financial-year numbering and snapshots, immutable finalized invoices, payments with derived status, cancellation with audit trail, invoice list filters, an admin audit dashboard, hardened JSON/file validation and security headers, and idempotent demo seeding.

Company assets are served from `/api/files/[fileId]` only after the file's `metadata.tenantId` matches the session tenant; responses use private caching and ETags.

## Setup

1. Copy `.env.example` to `.env` and set `MONGODB_URI`, `AUTH_SECRET`, `AUTH_URL`, Google OAuth credentials, and SMTP settings.
2. Install dependencies: `npm install`
3. Install the Playwright Chromium browser once: `npx playwright install chromium`
4. Start MongoDB (local or Atlas) and run `npm run dev`.
5. Optional demo data: `npm run seed` (defaults: `owner@demo.in` / `Demo@12345`).

### Google OAuth Setup (Google Cloud Console)

1. Open [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **OAuth consent screen**.
2. Choose **External** (or **Internal** for Google Workspace orgs), fill in app name (`Invoice Studio`), support email, and developer contact email, and request only `openid`, `email`, and `profile` scopes.
3. While the consent screen is in **Testing** mode, add every tester's Gmail address under **Test users**.
4. Go to **Credentials** → **Create Credentials** → **OAuth client ID** → **Web application**.
5. Add **Authorized JavaScript origins**:
   - Local: `http://localhost:3000`
   - Production: `https://your-domain.com`
6. Add **Authorized redirect URIs**:
   - Local: `http://localhost:3000/api/auth/callback/google`
   - Production: `https://your-domain.com/api/auth/callback/google`
7. Copy Client ID and Client Secret into `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` in `.env`, and set `AUTH_URL=http://localhost:3000` (or your production origin).

### Email / SMTP Setup (Forgot Password Codes)

Verification codes and password-change confirmations are sent asynchronously via Nodemailer (`lib/email`).

- **Development (Gmail SMTP):**
  1. Enable **2-Step Verification** on your Google Account.
  2. Create a 16-character **App Password** under Google Account → Security → App passwords (do **not** use your regular Gmail password).
  3. Set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER=<your-gmail>`, `SMTP_PASS=<app-password>`, and `EMAIL_FROM="Invoice Studio <your-gmail>"`.
  4. If SMTP env vars are omitted in non-production (`NODE_ENV !== 'production'`), verification emails are printed to the server console.
- **Production recommendation:** Switch from Gmail SMTP to a dedicated transactional email provider such as **Resend**, **Amazon SES**, **Postmark**, or **SendGrid**—Gmail SMTP has strict daily sending caps and higher risk of spam filtering.

## Scripts

- `npm run dev` — development server
- `npm run build` / `npm start` — production build and server
- `npm run typecheck` — TypeScript strict check
- `npm run lint` — ESLint
- `npm test` — Vitest unit tests

## Tenant isolation model

- `Tenant` and `User` are the only collections without a `tenantId`.
- Every other Mongoose schema gets `tenantId` through `applyTenantPlugin`, which adds the indexed, immutable field and blocks any query whose filter lacks `tenantId`.
- All application reads/writes go through `lib/tenancy/scope.ts`, which stamps the session tenant id last so callers cannot override it.
- GridFS files carry `metadata.tenantId`; download and delete verify it before opening a stream.

`AUTH_SECRET` must be set in every environment. Auth routes are rate limited and the signup route requires a same-origin request.

## Operations notes

- PDF export requires Chromium: `npx playwright install chromium` in every environment that serves `GET /api/invoices/[id]/pdf`. If it is missing, the route returns a clear `503` with the install command.
- JSON API bodies are capped at 256 KB. Company logo/signature uploads are limited to 2 MB, checked against MIME type and file signatures, and stored in GridFS with `metadata.tenantId`.
- Security headers (`nosniff`, `SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, and production HSTS) are set in `next.config.ts`.
- All mutations require same-origin requests. Finalization, payment recording, cancellation, file changes and audit-log access require `ADMIN` or `OWNER`; draft editing permits `STAFF`.
- Audit events include signup, login, recipient/particular changes, company settings and file changes, draft creation, finalization, payments and cancellations. `ADMIN`/`OWNER` users can browse them at `/admin/audit`.
- Invoice numbers use an atomic per-tenant, per-financial-year counter with a unique index. Retries after a duplicate-key race can leave harmless gaps; never reuse numbers.
- `npm run seed` is idempotent by owner email. It creates a complete company profile, two recipients with saved particulars, one finalized invoice with a partial payment, and one draft invoice.
