# Sub-processors

Version 1.0 · Effective Date: {{EFFECTIVE_DATE}} · Last Updated: {{EFFECTIVE_DATE}}

Invoice Studio uses the third-party infrastructure and service providers listed below to host the application, store databases and files, authenticate optional Google sign-ins, and send emails.

---

## Current Sub-processors

| Sub-processor / Category | Provider Entity | Purpose | Data Involved | Location |
| --- | --- | --- | --- | --- |
| Application hosting provider | {{HOST}} | Runs the Next.js server runtime, APIs, and Playwright PDF rendering | Account, Tenant, invoice, and request metadata in memory/transit | {{HOSTING_REGION}} |
| Database and GridFS file storage | MongoDB Atlas (MongoDB, Inc.) | Stores application documents and uploaded logos, signatures, cached PDFs, and privacy exports | Account, business profile, recipient, invoice, consent, and audit records | {{REGION}} |
| Identity provider (optional sign-in) | Google LLC | OAuth 2.0 PKCE authentication when user chooses "Continue with Google" | Verified email, name, Google subject ID, profile avatar URL | Global Google identity network |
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
