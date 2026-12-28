# Invoice Studio

GST-compliant, multi-tenant or single-company invoice generator for Indian businesses built on Next.js 16 (App Router), strict TypeScript, MongoDB/Mongoose, Auth.js v5, Nodemailer, and Playwright Chromium PDF rendering.

---

## 1. Local Setup

1. Copy `.env.example` to `.env` and fill in `MONGODB_URI`, `AUTH_SECRET` (`openssl rand -base64 32`), `AUTH_URL`, and optionally Google OAuth + SMTP settings.
2. Install dependencies:
   ```bash
   npm install
   npx playwright install chromium
   ```
3. Start MongoDB (local or Atlas) and create database indexes:
   ```bash
   npm run db:ensure-indexes
   ```
4. Run the development server:
   ```bash
   npm run dev
   ```
5. Optional local demo seed (`NODE_ENV !== 'production'`; default account `owner@demo.in` / `Demo@12345`):
   ```bash
   npm run seed
   ```

---

## 2. Deployment Modes (`PUBLIC` vs `PRIVATE`)

The application supports both deployment modes via `DEPLOYMENT_MODE`:

- `DEPLOYMENT_MODE=PUBLIC` (default): Standard SaaS sign-up and Google OAuth provisioning; publishes `/legal`, `/terms`, `/privacy`, `/dpa`, `/subprocessors`, `/cookies`, `/security`. Before building a live `PUBLIC` launch release, replace every `[[...]]` placeholder in `legal.config.ts` (`npm run build` fails automatically if any remain unless `ALLOW_LEGAL_PLACEHOLDERS=1` is explicitly passed for pre-launch staging builds).
- `DEPLOYMENT_MODE=PRIVATE`: Restricts credentials sign-up, credentials sign-in, and Google OAuth to addresses in `ALLOWED_EMAILS`. New password accounts require an emailed verification code using the configured SMTP transport. This mode renders `"Internal use only"` in app and auth footers and skips the public legal placeholder build check.

---

## 3. Environment Variables

All required environment variables are validated at server startup via Zod (`lib/env.ts`). Missing or placeholder values (e.g. `replace-with-a-random-32-byte-secret`) abort startup immediately.

| Variable | Required | Description |
|---|---|---|
| `DEPLOYMENT_MODE` | No (default `PUBLIC`) | `PUBLIC` or `PRIVATE`. |
| `ALLOWED_EMAILS` | If `PRIVATE` | Comma-separated lowercase email allowlist for `PRIVATE` mode. |
| `MAINTENANCE_MODE` | No (default `false`) | `true` serves HTTP `503` maintenance responses while leaving `/api/health` reachable. |
| `MONGODB_URI` | Yes | MongoDB connection URI (`mongodb://` or `mongodb+srv://`). |
| `AUTH_SECRET` | Yes | Min 16 chars (32 random bytes base64 recommended) for Auth.js JWT + PDF token HMAC. |
| `AUTH_URL` | Prod recommended | Canonical origin (`https://invoices.yourdomain.com`). Enables `Secure` cookies on `https://`. |
| `PDF_RENDER_ORIGIN` | No | Trusted HTTP(S) origin for Chromium. Defaults to `AUTH_URL` or `NEXTAUTH_URL`, then local loopback on `PORT` (default `3000`). Set explicitly if Chromium must use a different origin. |
| `NEXT_PUBLIC_APP_URL` | No | Public app base URL for links inside export/reset emails. |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | If using Google login | Must both be set together. Redirect URI: `<AUTH_URL>/api/auth/callback/google`. |
| `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET` | If enabling optional invoice PDF uploads | Separate OAuth client from Google login. Request only `drive.file`; never reuse `AUTH_GOOGLE_ID` or `AUTH_GOOGLE_SECRET`. |
| `GOOGLE_DRIVE_REDIRECT_URI` | If enabling optional invoice PDF uploads | Local: `http://localhost:3000/api/drive/oauth/callback`. Production: `https://generate-inv.netlify.app/api/drive/oauth/callback`. Register exact URI in the Drive OAuth client. |
| `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY` | If enabling optional invoice PDF uploads | Base64-encoded 32-byte key (`openssl rand -base64 32`). Keep stable; rotating it without re-encrypting stored tokens requires every Tenant to reconnect. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Yes in production | Transactional email transport used by password reset and privacy notifications. If omitted in local development, emails log to stdout and the password-reset code is shown on the verify page. Production requires SMTP for password reset to deliver codes. |
| `ALLOW_LEGAL_PLACEHOLDERS` | No | Set `1` only for pre-launch staging builds in `PUBLIC` mode. |
| `NEXT_PUBLIC_ANALYTICS_ENABLED` | No | Set `true` only if an optional analytics provider is configured. |
| `PERF_LOG`, `ANALYZE` | No | Diagnostic server-timing logs (`PERF_LOG=true`) or webpack/bundle analyzer (`ANALYZE=true`). |

Google Drive is optional. An ADMIN connects one account in Company settings. Finalized invoice PDFs upload best-effort after local render/cache lookup; failed uploads retry from cached PDFs. Disconnect stops future uploads, but files already in Google Drive remain user-managed. Drive failures do not block local PDF delivery. See `RUNBOOK.md` for reconnect and retry operations.

---

## 4. Transactional Email & DNS (SPF / DKIM / DMARC)

Do **not** use personal Gmail SMTP in production (strict sending quotas and high spam probability). Use **Resend**, **Amazon SES**, **Postmark**, or **SendGrid** on your verified domain and publish:

1. **SPF (`TXT @`):** Include your ESP's SPF mechanism (e.g. `v=spf1 include:amazonses.com ~all`).
2. **DKIM (`CNAME` / `TXT`):** Publish the 2048-bit selector records provided by your ESP.
3. **DMARC (`TXT _dmarc`):** Start with `v=DMARC1; p=quarantine; rua=mailto:postmaster@yourdomain.com; pct=100` and move to `p=reject` once aligned.

Verify live SMTP connection & credentials anytime:
```bash
npm run smtp:verify
# Optional test dispatch:
npm run smtp:verify -- --to=you@yourdomain.com
```

---

## 5. Production Deployment (Docker Standalone + Playwright)

```bash
# 1. Build standalone image with Chromium + Playwright OS libs (runs as non-root user `nextjs`)
docker build --build-arg DEPLOYMENT_MODE=PRIVATE -t invoice-studio:latest .

# 2. Ensure MongoDB indexes exist
npm run db:ensure-indexes

# 3. Start container
docker run -d --name invoice-studio -p 3000:3000 --env-file .env.production invoice-studio:latest
```

### Creating the First Production Admin / Owner
- Ensure **no default accounts** exist (`scripts/seed.ts` refuses to run in `NODE_ENV=production`).
- If `DEPLOYMENT_MODE=PRIVATE`, add the owner's email to `ALLOWED_EMAILS` first.
- Open `/sign-up` (or sign in via Google OAuth), create the workspace owner account, and complete the Company Setup wizard (`/onboarding`). In `PRIVATE` mode with password signup, enter the code sent to the owner's email before account creation.

For a standalone build outside Docker, copy `public/` and `.next/static/` into the standalone directory. Supply the runtime environment and run `node scripts/start-standalone.mjs .next/standalone` so configuration is checked before the server listens.

---

## 6. Database Migration, Backup, Restore & GST Retention

### Idempotent Cleanup Migration (Dry-Run First)
```bash
# Preview counts with zero mutations
npm run migrate:cleanup -- --dry-run

# After backing up, remove obsolete legacy consent fields
npm run migrate:cleanup -- --apply
```

### Backup & Restore (`mongodump` / `mongorestore`)
Take a compressed archive backup (captures all collections + GridFS `fs.files`/`fs.chunks`):
```bash
mongodump --uri="$MONGODB_URI" --archive="backup-$(date +%F).archive.gz" --gzip
```
Restore into a staging/recovery database and verify health + invoice counts:
```bash
mongorestore --uri="$MONGODB_URI" --archive="backup-YYYY-MM-DD.archive.gz" --gzip --drop
npm run db:ensure-indexes
```

### Statutory GST Retention Note & Retention Job
- **GST Record-Keeping (Section 36, CGST Act, 2017):** Registered Indian taxpayers must generally retain books of accounts, invoices, and credit/debit notes for at least **72 months** from the due date of furnishing the annual return for the relevant year.
- **Self-Service Data Export & Retention Job:** Workspace owners can export full Tenant JSON + CSV bundles from `/settings/privacy`. Schedule `npm run retention:run` daily via cron to purge expired password-reset tokens, expired export archives (`24h` TTL), and scheduled deletion jobs (`30`-day grace default) **without** prematurely altering statutory invoice records unless an `OWNER` explicitly confirms workspace deletion.

---

## 7. Verification & Smoke Test

- Run full verification suite: `npm run test:all`
- Run post-deploy smoke test against staging/production URL:
  ```bash
  SMOKE_BASE_URL=https://invoices.yourdomain.com SMOKE_EMAIL=owner@co.in SMOKE_PASSWORD="..." npm run smoke
  ```
