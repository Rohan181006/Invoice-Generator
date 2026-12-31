# MongoDB Atlas and Google Drive platform redesign

## Intent

Update Invoice Studio around the existing MongoDB application, implement the Figma `09 · Redesign — platform updates` designs, and store invoice PDFs in each customer's Google Drive. Keep user Google sign-in separate from Drive authorization. During onboarding, clearly explain Drive access and require authorization before onboarding can finish.

## Goals

- Keep MongoDB Atlas as the only application database.
- Use MongoDB collections for users and tenants, recipients and invoice particulars, password and signup verification records, grievance reports and privacy jobs, and invoice metadata.
- Add recipient-level payment receipts, invoice allocations, credit-application records, tenant Drive connections, and invoice-PDF metadata as MongoDB collections.
- Remove all remnants of the retired database design.
- Preserve Google sign-in for user authentication. Add a separate Google OAuth client and authorization flow for Drive.
- Require Drive authorization during onboarding and explain why Invoice Studio needs it.
- Let tenant users change the connected Drive account later. Warn that only PDFs stored after the change go to the new Drive; existing files stay in the previous Drive.
- Add an onboarding follow-up reminder to confirm the connected Google account and recovery access. Never ask for or store a Google password.
- Store invoice PDFs in the customer's Drive. Keep non-PDF application files in MongoDB unless a later decision changes this.
- Add a recipient-first Payments workspace. Let a user select one recipient, one or more invoices, and one total amount received.
- Allocate each receipt oldest selected invoice first. Save any excess as recipient credit. Apply stored credit only through an explicit action.
- Redesign all applicable screens in Figma section `09 · Redesign — platform updates`, including payments, auth, invoice editor, settings, and A4 layouts. Keep Google sign-in in auth screens.
- Keep shipment data backward-compatible while displaying BE Number and date, Shipment Description, Duty, Assessable Value, Packages, Weight, HWAB No. and date, and MWAB No. and date.
- Document local `.env` and Netlify environment-variable setup without committing secrets.
- Commit and push the approved, tested work.

## Non-goals and constraints

- Do not plan or run a migration from the retired database design; it contains no data.
- Do not remove Google sign-in.
- Do not replace existing per-invoice payment details with a lossy payment total.
- Do not combine sign-in and Drive OAuth clients, scopes, tokens, or callback handling.
- Do not put Google secrets or customer tokens in browser-visible variables.
- Never collect or store a customer's Google password. Use Google's OAuth consent and reauthorization flows.
- Do not deploy production changes or access customer Drive accounts during implementation tests.
- Preserve tenant isolation, invoice history, legal/privacy behavior, and current MongoDB data.

## Approaches

1. **Staged in-place migration — selected.** Keep current MongoDB/Mongoose architecture, remove stale database plans and references, integrate Drive authorization, then move PDF storage. This matches the stated architecture and limits migration risk.
2. **Big-bang replacement.** Rewrite database, OAuth, and PDF handling together. Rejected because there is no source data to migrate and simultaneous storage/auth changes increase outage and data-loss risk.
3. **Documentation-only update.** Rejected because shipment UI, onboarding, Drive storage, and Figma redesign would remain incomplete.

## Architecture and phases

### Phase 1 — MongoDB collection architecture

Keep MongoDB Atlas and Mongoose as runtime persistence. Define and document collections for users, tenants, recipients, invoice particulars, password reset records, signup verification records, grievance reports, privacy jobs, invoices, invoice metadata, audit records, payment receipts, payment allocations, credit applications, Drive connections, and Drive PDF metadata. Reuse existing collections where they already serve these purposes; do not duplicate data models without need. Add only the collections needed to support recipient credit and historical Drive-file ownership.

Remove retired-database remnants from source, package manifests and lockfile, environment validation and examples, CI, scripts, tests, setup docs, and superseded redesign documents. Preserve existing MongoDB records and behavior.

### Phase 2 — Google Drive integration

Keep the current Google sign-in flow unchanged. Create a distinct Drive OAuth configuration, callback, scopes, and token lifecycle. During onboarding, explain that Drive stores invoice PDFs and require the user to authorize it before completing setup.

Store Drive account and folder metadata per tenant. Store refresh tokens server-side, encrypted at rest with a dedicated environment key. Never expose tokens to client code or logs. Handle revoked or expired authorization with a clear reconnect path. Create or reuse an Invoice Studio folder in the customer's Drive and verify authorization before onboarding completion. A tenant can replace its connected Drive later; explain before confirmation that new PDFs use the new Drive while existing PDFs remain in the previous Drive. Keep existing file references valid and do not silently move historical PDFs. Use the original connection to serve historical files; if that account's access is revoked, ask the user to reauthorize it.

Show an onboarding follow-up checklist item asking the user to confirm which Google account they connected and that they can recover access to it. The checklist must not request credentials, passwords, or recovery codes.

### Phase 3 — PDF storage migration

Write newly generated invoice PDFs to the authorized customer's Drive. Keep Drive file IDs and metadata in MongoDB; do not introduce another storage provider. If Drive is unavailable or authorization is revoked after onboarding, allow invoice creation, retry PDF storage, and show a clear error; block PDF download until storage succeeds. Migrate existing MongoDB/GridFS invoice PDFs when available, preserving invoice-to-file links and reporting failures. Verify download, regeneration, tenant isolation, and cleanup behavior before retiring old PDF blobs. Retain Drive PDFs with their invoices; delete them only when existing invoice retention rules permit permanent deletion. Logo and signature storage remain unchanged.

### Payments workspace

Add `/payments` with recipient selector, selectable invoice list, received amount, payment date, mode, reference, note, allocation preview, available credit, explicit apply-credit action, and receipt history. Filter invoice choices to the selected recipient's finalized, non-cancelled, non-deleted invoices. Keep existing ADMIN-only payment writes; STAFF may view payment data.

Store one `PaymentReceipt` per received payment and `PaymentAllocation` records per invoice allocation. A receipt stores tenant, recipient, total, unallocated credit, paid date, mode, reference, note, idempotency request ID, and creator. A transaction locks or conditionally updates selected invoices, allocates oldest invoice date first (invoice number and ID break ties), recalculates paid and balance values, and stores excess as recipient credit. Applying credit is a separate explicit, idempotent transaction recorded in `PaymentCreditApplication`, which stores the request ID and its allocation results. Archived recipients retain receipts and credit; credit remains available if the recipient is reactivated. No recipient-merge workflow is included. Tenant erasure follows existing privacy-erasure rules.

Preserve historical embedded invoice payment records. Add an idempotent MongoDB migration that converts each embedded payment into a receipt and allocation, validates totals, and reports exceptions. Keep a compatibility read path until migration validation succeeds; never double-count legacy and migrated records. If validation finds an exception, keep payment history readable and block new payment writes only for affected invoices until repaired. Allow unrelated invoices to continue.

### UI redesign and shipment details

Use all applicable frames in Figma section `09 · Redesign — platform updates` as the visual source. Review and correct the overlapping shipment card. Keep Google sign-in visible in sign-in and sign-up designs. Implement the new Payments workspace and its desktop/mobile states, update invoice editor, settings, A4 layouts, and navigation, and preserve existing product behavior outside approved changes. Keep existing shipment stored names such as `beSbNo`, `hawbNo`, and `mawbNo` unless a data migration proves necessary. Add tests for labels, dates, persistence, payment allocation, and PDF output.

### Setup guidance

Document distinct Google sign-in and Drive OAuth credentials, redirect URIs, required scopes, local `.env` names, and Netlify server-side variables. Include setup steps and troubleshooting, but no real secret values. Validate required Drive configuration without breaking current sign-in when Drive OAuth is not configured locally.

## Open implementation calls

- The builder may choose exact MongoDB collection names where current model names already exist.
- The builder may choose the Drive PDF folder naming convention and safe retry/idempotency details.
- The builder must verify existing PDF byte locations before defining migration coverage; do not assume every invoice has a stored PDF.
- Any customer-facing Drive consent wording must be reviewed for accuracy and must not promise access beyond implemented OAuth scopes.

## Approval boundary

This design must be approved before implementation. After approval, create a task-by-task plan, then implement phases in order and verify each phase before commit and push.
