# Invoice Studio — Operations Runbook

## 1. Site Down / 5xx Errors
1. Check process/container health and `/api/health`:
   ```bash
   curl -fsS https://your-domain.com/api/health
   ```
   - `200 { "ok": true, "db": "connected" }`: App + MongoDB are healthy; check reverse proxy / TLS / upstream DNS.
   - `503 { "ok": false, "db": "disconnected" }`: MongoDB connectivity issue or Atlas IP allowlist / URI error.
2. Check startup logs for Zod environment failures (`Invalid server environment configuration`) or missing `AUTH_SECRET` / `MONGODB_URI`.
3. To shield users cleanly during an emergency fix or DB maintenance without tearing down containers, set `MAINTENANCE_MODE=true` and restart/reload. Set `MAINTENANCE_MODE=false` once verified.

---

## 2. Database Slow / High Latency
1. Verify index usage (`IXSCAN`, zero `COLLSCAN` on hot collections) and ensure indexes are present:
   ```bash
   npm run db:ensure-indexes
   ```
2. Run query & explain audit against the target database:
   ```bash
   npx tsx scripts/audit-db-queries.ts
   ```
3. Check Atlas connection metrics (`lib/db/mongoose.ts` uses `maxPoolSize: 20, minPoolSize: 2, socketTimeoutMS: 20000`). Check long-running exports or oversized batch prints.

---

## 3. PDF Generation Fails (`/api/invoices/[id]/pdf` returns 500 or 503)
1. `503` indicates Playwright Chromium executable or OS shared libraries are missing:
   - In Docker: rebuild from `Dockerfile` (installs `npx playwright install --with-deps chromium` into `/ms-playwright`).
   - On VM/host: run `npx playwright install --with-deps chromium` under the service user and verify `PLAYWRIGHT_BROWSERS_PATH` permissions.
2. Verify loopback/origin accessibility inside the container (`NEXT_PUBLIC_APP_URL` / `AUTH_URL` reachable, `AUTH_SECRET` consistent across replicas for HMAC `/pdf-render/[id]` tokens).
3. Test an isolated invoice PDF via the smoke script (`npm run smoke`).

---

## 4. Workspace Owner Locked Out
1. **Forgot Password Flow:** Have the user trigger **Forgot password** at `/forgot-password`. Requires valid production SMTP (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`). Password reset invalidates all prior sessions by incrementing `sessionVersion`.
2. **`PRIVATE` Mode Allowlist Block:** If `DEPLOYMENT_MODE=PRIVATE` rejects sign-in or Google login, verify the user's lowercase email is listed in `ALLOWED_EMAILS` and reload env.
3. **Emergency DB Recovery (if `isActive` is `false` or all admins lost access):** Connect with `mongosh` after verifying identity, ensure `isActive: true` and `role: "OWNER"` on the user document, and trigger `/forgot-password` so the owner sets a fresh password. Never store plaintext passwords.

---

## 5. Google Drive Invoice Uploads
1. Drive uses its own OAuth client, separate from Google login. New companies must connect Drive during onboarding; existing companies may connect it in Company settings. Confirm `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REDIRECT_URI`, `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY`, and `DRIVE_PDF_WORKER_SECRET` are configured; never print their values.
2. Local callback is `http://localhost:3000/api/drive/oauth/callback`. Production callback is `https://generate-inv.netlify.app/api/drive/oauth/callback`. Both must exactly match the redirect URI registered for the Drive OAuth client.
3. In Company settings, an ADMIN can reconnect a revoked account or retry failed uploads. Check `/api/drive/status` for sanitized connection and upload counts.
4. Finalization writes a tenant-scoped MongoDB upload job. Netlify invokes `drive-pdf-upload-background`; the function verifies `DRIVE_PDF_WORKER_SECRET`, renders the finalized PDF, and uploads idempotently. Finalization and PDF GET do not wait for Drive. Local dispatch uses `AUTH_URL` or `NEXT_PUBLIC_APP_URL` when Netlify `URL` is unavailable.
5. `drive-pdf-upload-reconcile` runs every five minutes and dispatches at most ten due or expired-lease jobs. Background invocation failures remain recoverable from MongoDB. Netlify retries a failed background invocation after one minute, then two minutes; worker upload retries stop after five attempts with capped exponential backoff.
6. Disconnect removes the stored credential and pauses queued jobs. Reconnect or use ADMIN retry to resume eligible work. Existing Google Drive files remain user-managed; Invoice Studio does not delete them.
7. If authorization is revoked, verify the Drive OAuth consent and callback configuration, then ask the Tenant ADMIN to reconnect. Do not request broader Drive scopes or rotate the token encryption key without a planned reconnect or re-encryption procedure.

---

## 6. Rollback / Database Restore
1. Put app in maintenance mode (`MAINTENANCE_MODE=true`).
2. Restore the latest verified archive:
   ```bash
   mongorestore --uri="$MONGODB_URI" --archive="backup-YYYY-MM-DD.archive.gz" --gzip --drop
   npm run db:ensure-indexes
   ```
3. Redeploy previous good Docker image tag, turn `MAINTENANCE_MODE=false`, and run `npm run smoke`.
