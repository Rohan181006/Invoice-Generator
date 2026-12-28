# Google Drive invoice integration design

## Intent

Finish optional Google Drive support without replacing the existing OAuth backend or changing Google sign-in. Tenant admins can manage a Drive connection, and generated invoice PDFs can be copied to that tenant's connected Drive.

## Goals

- Add a Google Drive card to Company settings with connection status, Connect, Reconnect, Disconnect, and retry feedback.
- Keep OAuth routes and existing state/PKCE flow. Add only missing management APIs.
- Restore an encrypted refresh token into a server-only Google client for Drive API requests.
- Upload PDFs with tenant/invoice/version identity, prevent duplicates, and retry failures without failing local PDF responses.
- Preserve tenant scoping and ADMIN-only mutations.
- Handle expired/revoked credentials by marking connection state and presenting a reconnect path.
- Update privacy, DPA, subprocessor, and operational documentation to describe copied invoice PDFs and user-controlled Drive retention.
- Keep all secrets and token material server-only.

## Non-goals

- Require Drive during onboarding or invoice finalization.
- Replace MongoDB/GridFS PDF caching or migrate historical PDFs.
- Change authentication, invoice calculations, payments, or recipient workflows.
- Change production Netlify variables or deploy.

## Approaches

1. Upload during invoice finalization. This provides immediate copies but couples finalization to PDF rendering and requires a durable background-job runner not present in current deployment configuration.
2. Upload from the existing invoice PDF endpoint after local render/cache lookup. Persist state, deduplicate through Drive app properties, retry on later PDF requests or an admin retry action, and never fail the local PDF response because Drive failed. **Selected:** it fits current on-demand PDF generation and preserves local invoice behavior.

## Design

- Reuse `/api/drive/oauth/start` and `/api/drive/oauth/callback`. Keep Drive credentials separate from `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.
- Add tenant-scoped, same-origin-protected connection management for disconnect and upload status/retry. Require ADMIN for mutations.
- Add a server-only Drive client helper that loads a tenant's active encrypted refresh token, decrypts it, and sets it on `google.auth.OAuth2`. Let `googleapis` refresh access tokens. Never serialize credentials.
- Extend and use existing `InvoicePdfFileModel` per-tenant/invoice/version metadata with unique idempotency keys, Drive file ID, connection ID, status, retry count, next attempt time, and sanitized failure category. Use Drive `appProperties` to recover from a successful upload followed by a database write failure.
- Upload finalized invoice PDFs from the existing PDF route, including cache hits. Catch and record Drive failures while still returning the local PDF. Retry with bounded attempts and backoff; later PDF requests and an ADMIN retry action can retry eligible failures.
- A revoked or invalid grant marks the connection as requiring reconnection. Keep invoice generation available and return no token details to clients.
- Disconnect stops future uploads and revokes/removes app credentials best-effort. Already-uploaded files remain in the user's Drive and are user-managed. Do not delete the Drive folder or unrelated Drive files.
- Update privacy disclosures and DPA/subprocessor records to identify Google Drive as a processor for invoice PDFs, describe the `drive.file` access, and state the retention behavior of existing Drive copies after disconnect.
- Publish legal updates as version 1.1 and update `legal.config.ts`; preserve version 1.0 files as historical documents.
- Add mocked tests for OAuth success/cancel/state failures, refresh behavior, revoked credentials, upload/idempotency/retry failures, tenant isolation, ADMIN authorization, and local PDF success during Drive outage.
- Extend E2E coverage for settings connection states, actions, reconnect errors, and PDF upload status. Use mock Google endpoints; do not require live consent in CI.

## Constraints and calls

- Production origin is `https://generate-inv.netlify.app`; callback is `https://generate-inv.netlify.app/api/drive/oauth/callback`. Do not alter these deployment values.
- Local callback remains `http://localhost:3000/api/drive/oauth/callback`.
- Google JavaScript origins are not needed because authorization uses server routes.
- Drive upload is triggered by PDF retrieval/generation, not invoice finalization. A durable scheduled background queue is deferred because no scheduler is configured.
- Disconnect does not delete user-owned Drive copies. This behavior must be explicit in UI and legal text.
- Automated Google API tests use mocks. Live production OAuth remains a manual-consent verification step after approval; do not deploy as part of this work.

## Completion criteria

- Settings actions and status work with ADMIN checks and tenant scoping.
- OAuth state and PKCE behavior remain intact.
- Access-token refresh uses only decrypted server-side refresh tokens.
- PDF uploads are idempotent and retryable; Drive errors do not fail local invoice PDF generation.
- Revoked credentials show reconnect guidance without exposing secrets.
- Privacy and operational documents match implemented behavior.
- Unit, integration, and Chromium/Firefox/WebKit E2E suites pass.
- No production environment changes or deployment occur.
