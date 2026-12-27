# MongoDB Atlas collections

MongoDB Atlas is the application database. Mongoose models use default pluralized collection names unless a model explicitly sets a collection option. Tenant-owned queries must include `tenantId`; globally scoped identity and verification records must use their user/email ownership checks.

## Existing collections

| Model | Default collection | Purpose and ownership |
| --- | --- | --- |
| `User` | `users` | Sign-in identity, password hash, role, tenant reference, onboarding status, and session revocation state. Email is globally unique. |
| `Tenant` | `tenants` | Workspace company profile, bank details, invoice-number settings, and onboarding state. |
| `Recipient` | `recipients` | Tenant-owned customer records and archive state. |
| `WorkspaceParticular` | `workspaceparticulars` | Tenant-owned shared invoice-particular catalogue. |
| `RecipientParticular` | `recipientparticulars` | Existing recipient-specific catalogue; preserve until current behavior or migration removes it. |
| `Invoice` | `invoices` | Tenant-owned invoice metadata, GST/shipment rows, invoice particulars, snapshots, payment status, and legacy embedded payment history. |
| `Counter` | `counters` | Tenant invoice sequence by financial year; unique compound key on `tenantId` and `financialYear`. |
| `AuditLog` | `auditlogs` | Tenant-scoped user and system events. |
| `PasswordResetRequest` | `passwordresetrequests` | User email reset request state, expiry, and rate-limit metadata. |
| `PasswordResetToken` | `passwordresettokens` | User-owned reset token state with expiry. |
| `SignupVerification` | `signupverifications` | Email signup verification state with automatic purge time. |
| `GrievanceReport` | `grievancereports` | User- and tenant-associated privacy grievance records. |
| `PrivacyJob` | `privacyjobs` | Tenant/user export, deletion, and retention job state. |

Existing GridFS buckets:

- `tenant_files`: company logos and signatures.
- `invoice_pdfs`: current cached invoice PDFs, with tenant, invoice, and version metadata.
- `privacy_exports`: temporary user privacy export files.

## New collections

| Model | Collection | Required data and indexes |
| --- | --- | --- |
| `PaymentReceipt` | `paymentreceipts` | One recipient payment receipt: tenant, recipient, total paise, unallocated credit paise, paid date, mode, reference, note, request ID, creator, and legacy source key where migrated. Unique tenant/request ID and tenant/legacy source key. |
| `PaymentAllocation` | `paymentallocations` | Receipt, invoice, tenant, recipient, allocated paise, and creation time. Index tenant/recipient/invoice; unique receipt/invoice pair. |
| `PaymentCreditApplication` | `paymentcreditapplications` | Idempotency request ID and result allocations for explicit recipient-credit application. Unique tenant/request ID. |
| `DriveConnection` | `driveconnections` | Tenant, Google account email, Drive folder ID, encrypted refresh-token fields, active/inactive state, connected-by user, and timestamps. Index tenant/active and tenant/account email. Keep old connection records while PDF records reference them. |
| `InvoicePdfFile` | `invoicepdffiles` | Tenant, invoice, render version, Drive connection, Drive file ID, filename, upload state, retry metadata, and timestamps. Unique tenant/invoice/version; index tenant/invoice and connection/file ID. |

Do not store Google account passwords, OAuth access tokens, or raw refresh tokens. Encrypt refresh tokens before writing them. Never expose them through API responses or logs.

## Payment and invoice consistency

Store payment amounts as integer paise. Convert to rupees at API and UI boundaries. Allocate a receipt across selected eligible invoices oldest invoice date first, then invoice number and ID. Keep receipt excess as recipient credit. Apply credit only through an explicit, idempotent credit application.

Migrate each legacy embedded invoice payment into one receipt and one allocation. Preserve source payment identifiers. Keep a per-invoice migration state so reads never count both sources. If validation fails, retain readable legacy history and block writes only for affected invoices.

Invoice payment summaries and print models derive allocated totals from receipts and allocations after migration. Privacy exports include the same receipt and allocation history while preserving current masking rules.

## Tenant and retention rules

- Add tenant ownership to every tenant-scoped payment, Drive connection, and PDF record.
- Validate tenant, recipient, invoice, connection, and file ownership in the same server-side service before reads or writes.
- Archived recipients keep receipt and credit history. Credit remains available if the recipient is reactivated.
- Keep historical PDFs associated with the Drive connection that owns each file. Switching the active Drive affects new PDFs only.
- Delete Drive PDFs only when existing invoice retention rules permanently delete their invoice.
- Keep legacy GridFS PDF blobs until Drive upload and download verification succeeds.
- Tenant erasure follows existing privacy-erasure rules and must include the new tenant-owned collections.

