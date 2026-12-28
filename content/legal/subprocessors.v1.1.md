# Sub-processors

Version 1.1 · Effective Date: 28 December 2026 · Last Updated: 28 December 2026

Invoice Studio uses the third-party infrastructure and service providers listed below to host the application, store databases and files, authenticate optional Google sign-ins, optionally store invoice PDFs in a Tenant's Google Drive, and send emails.

---

## Current Sub-processors

| Sub-processor / Category | Provider Entity | Purpose | Data Involved | Location |
| --- | --- | --- | --- | --- |
| Application hosting provider | {{HOST}} | Runs the Next.js server runtime, APIs, and Playwright PDF rendering | Account, Tenant, invoice, and request metadata in memory/transit | {{HOSTING_REGION}} |
| Database and GridFS file storage | MongoDB Atlas (MongoDB, Inc.) | Stores application documents and uploaded logos, signatures, cached PDFs, and privacy exports | Account, business profile, recipient, invoice, consent, and audit records | {{REGION}} |
| Identity provider (optional sign-in) | Google LLC | OAuth 2.0 PKCE authentication when user chooses "Continue with Google" | Verified email, name, Google subject ID, profile avatar URL | Global Google identity network |
| Cloud file storage (optional, ADMIN-connected) | Google LLC (Google Drive) | Stores finalized invoice PDF files at the Tenant ADMIN's request using the separate Drive OAuth client and `drive.file` scope | Invoice PDF content and file metadata, including filename and invoice/version identifiers | Global Google Drive infrastructure; account storage region is controlled by Google and the Tenant's account settings |
| Email delivery provider (SMTP) | {{EMAIL_PROVIDER}} | Sends OTP verification codes, password resets, privacy export links, and deletion confirmations | Recipient email address, name, transactional message body | {{REGION}} |
| Error monitoring | {{ERROR_MONITORING}} | Application runtime error diagnostics (only if configured) | Request metadata and stack traces (excluding secrets and full bank numbers) | {{HOSTING_REGION}} |
| Product analytics | {{ANALYTICS_PROVIDER}} | Aggregate product usage metrics (loaded only if enabled and consented) | Pseudonymous page/usage events and cookie consent choice | {{HOSTING_REGION}} |

## Notice of Sub-processor Changes

We will update this page and its version before authorizing a new sub-processor for Tenant data.

- **Subscribe to updates:** {{SUBPROCESSOR_SUBSCRIBE_OPTION}} (or contact {{SUPPORT_EMAIL}} to receive sub-processor change notices).

## Version History

| Version | Date | Summary |
| --- | --- | --- |
| 1.0 | {{EFFECTIVE_DATE}} | Initial published sub-processor register for Invoice Studio |
| 1.1 | 28 December 2026 | Added optional Google Drive PDF storage as a separate service from Google sign-in. |
