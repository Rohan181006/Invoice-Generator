# Privacy Policy

Version 1.1 · Effective Date: 28 December 2026 · Last Updated: 28 December 2026

This Privacy Policy explains how **{{COMPANY_LEGAL_NAME}}** ("we", "us", "our"), located at {{REGISTERED_ADDRESS}} (`{{CIN_OR_REG_NO}}`), handles personal data in **Invoice Studio** under applicable Indian law, including the Digital Personal Data Protection Act, 2023 ("DPDP Act") and the Information Technology Act, 2000 as in force.

---

## 1. Who We Are and Our Role

- **Account & Workspace Administration Data:** For your user account, login, security logs, and billing relationship with us, {{COMPANY_LEGAL_NAME}} acts as the **Data Fiduciary** (controller).
- **Tenant Customer & Invoice Data:** When a business Tenant enters customer/recipient details, shipment particulars, or invoice records, the Tenant is the **Data Fiduciary**, and {{COMPANY_LEGAL_NAME}} processes that data strictly on the Tenant's behalf as a **Data Processor** under our [Data Processing Agreement](/dpa).

## 2. Personal Data We Collect

| Category | Specific Data Items | Purpose | Legal Basis / Notice | Retention |
| --- | --- | --- | --- | --- |
| Account data | Name, email address, hashed password, Google profile (name, email, avatar URL, email-verified flag), role, login & session state, IP address and user agent on consent/security actions | Authentication, workspace access control, fraud & brute-force prevention, consent proof | Consent at sign-up / Google login and legitimate service delivery as required by applicable law | Active account lifetime; deleted or anonymized within {{ACCOUNT_CLOSURE_RETENTION_DAYS}} days after closure |
| Business data of the Tenant | Company name, registered address, state code, GSTIN, PAN, bank account details (account no., bank, branch, IFSC), logo, signature image, jurisdiction, default terms/notes | Rendering invoices, PDF generation, and GST tax state calculation | Performance of service requested by Tenant | Active Tenant lifetime; exported or deleted per DPA within {{DPA_RETURN_DAYS}} days after closure |
| Customer (recipient) data entered by Tenant | Recipient names, short forms, addresses, GSTIN, email, phone, shipment/customs data (BE/SB no., HAWB/MAWB no., duty, weights), particulars, amounts, payments, cached PDFs | Generating invoices, monthly Tax Bills, and PDF/Excel exports for the Tenant | Processed on Tenant's instructions; Tenant holds Data Fiduciary basis | Controlled by Tenant; statutory tax records may require retention under CGST Act |
| Technical data | Security audit logs, error logs, session/CSRF/preference cookies, optional analytics (only if enabled & consented) | Session security, tenant isolation auditing, troubleshooting | Essential security & service integrity; optional analytics strictly by explicit opt-in consent | Audit/error logs {{LOG_RETENTION_DAYS}} days; password reset OTPs/tokens expire within 15 minutes (cleaned by retention job) |

## 3. How We Collect Data

- **Directly from you:** When you sign up, complete company onboarding, create or update recipients and invoices, upload logos/signatures, or submit a privacy concern.
- **From Google (when you choose "Continue with Google"):** Using the OAuth 2.0 Authorization Code flow with PKCE (`openid email profile` scopes only), we receive your verified email, display name, Google account subject ID, and optional avatar URL. We reject unverified Google email profiles.
- **Automatically:** Necessary security logs (IP address, user agent, timestamps, audit actions) and essential cookies/theme preferences needed to run the app.
- **From Google Drive (only when an ADMIN connects Drive):** We request the restricted `drive.file` scope, store an encrypted refresh token, and upload finalized invoice PDF files to the connected account's Invoice Studio folder. Google Drive receives the PDF content and file metadata, including filename and app-managed invoice/version identifiers.

## 4. Why We Use Personal Data

We use personal data strictly to:

1. Provide, maintain, and secure multi-tenant invoicing, PDF rendering (via Playwright), optional user-requested Google Drive PDF uploads, and email OTP / notification delivery (via Nodemailer).
2. Enforce tenant isolation, role-based access control (`OWNER` / `ADMIN` / `STAFF`), and rate limiting.
3. Comply with applicable Indian statutory obligations and respond to lawful requests.
4. Improve product reliability using strictly aggregate, non-identifying diagnostics.

We do **not** sell personal data, and we do **not** use Tenant or customer data for behavioral advertising or to train AI models.

## 5. Sharing and Sub-processors

We share data only with vetted infrastructure providers necessary to run Invoice Studio (hosting, MongoDB Atlas database & GridFS storage, Google for optional sign-in, SMTP email delivery, and any enabled monitoring/analytics). See our live list at [Sub-processors](/subprocessors).

## 6. Cross-Border Data Transfers

Primary database and GridFS storage are located in **{{REGION}}**, and the application is hosted in **{{HOSTING_REGION}}**. Certain sub-processors (such as Google OAuth identity services) operate global infrastructure. Where personal data is processed or transferred outside India, we do so only as permitted under applicable Indian law and subject to contractual safeguards.

## 7. Data Retention Summary

| Record Type | Retention Period | Notes |
| --- | --- | --- |
| Account credentials & profile | While active + {{ACCOUNT_CLOSURE_RETENTION_DAYS}} days after closure | Deleted or anonymized via background deletion job after grace period |
| Tenant invoices, recipients & GridFS files | While Tenant active + {{DPA_RETURN_DAYS}} days post-termination | Under Indian GST law (e.g., CGST Act), businesses have statutory record-keeping duties. Deletion of certain statutory tax records or audit entries may be restricted as required by applicable law; **Tenants remain responsible for keeping their own tax archive copies**. |
| Password reset requests & tokens | 15 minutes active validity | Purged automatically by MongoDB TTL index and scheduled retention job |
| Security & audit logs | {{LOG_RETENTION_DAYS}} days | Masked so plain passwords, OTP codes, and full bank account numbers are never stored in logs |
| Privacy export bundles (GridFS) | 24 hours | Automatically expired and purged after download window closes |

## 8. Security Measures Implemented

We implement technical and organizational controls suited to the product architecture (without making absolute security promises or unverified certification claims):

- HTTPS/TLS encryption in transit and security response headers (CSP, `X-Frame-Options`, `X-Content-Type-Options`, HSTS in production).
- `bcrypt` password hashing and cryptographic hashes for verification codes and reset tokens.
- HttpOnly, `SameSite=Lax` signed session tokens with `sessionVersion` revocation on password reset.
- Strict Mongoose tenant-scoping plugins and role checks across API routes and GridFS file downloads.
- IP/account rate limiting on authentication and password-reset endpoints.
- Database backups status: {{BACKUPS_STATUS}}.

More details appear on our [Security Overview](/security).

## 9. Your Rights as a Data Principal

Under the DPDP Act (as in force), you have the right to:

- **Access & Portability:** View and export your account data (and Tenant owners can export workspace JSON/CSV data) directly in [Privacy & Data Settings](/settings/privacy).
- **Correction & Updating:** Update profile, company, and recipient records in-app.
- **Erasure & Account Deletion:** Request personal account deletion or Tenant workspace deletion in [Privacy & Data Settings](/settings/privacy), subject to identity verification and statutory retention rules.
- **Withdraw Consent:** Manage or withdraw optional cookie consent anytime from [Privacy & Data Settings](/settings/privacy). Note that withdrawing essential Terms/Privacy consent requires closing the account.
- **Grievance Redressal:** Contact our Grievance Officer in-app or by email.
- **Nomination:** Nominate an individual to exercise your rights in the event of death or incapacity as required by applicable law, by contacting {{GRIEVANCE_OFFICER_NAME_AND_EMAIL}}.

We respond to verified requests within **{{DATA_REQUEST_RESPONSE_DAYS}} days** (or shorter where required by applicable law).

## 10. Children

Invoice Studio is a B2B invoicing service and is not intended for individuals under **18 years of age**. We do not knowingly collect personal data from minors.

## 11. Cookies

We rely primarily on essential cookies for authentication, CSRF protection, password resets, cookie preference state, and dark-mode UI state. See the full cookie inventory on our [Cookie Notice](/cookies).

## 12. Google Account and Google Drive Data Use

If you sign in with Google, we collect only your Google subject ID, verified email address, name, and optional profile image URL. We use this information solely to authenticate you, link verified existing accounts cleanly, or create your Invoice Studio account.

Google Drive is separate from Google sign-in and uses a separate OAuth client. A Tenant ADMIN may connect one Google Drive account to save finalized invoice PDFs. The app requests `drive.file`, which allows access to files the app creates or the user explicitly opens with the app. The app does not read or list unrelated Drive files.

The app stores the Drive refresh token encrypted at rest and uses it only for requested uploads and retries. Uploaded invoice PDFs may contain recipient names, addresses, tax identifiers, invoice amounts, payment details, and other content in the PDF. Google processes those files under Google's terms and privacy disclosures.

Disconnecting removes the app's stored credential and stops future uploads. The app attempts to revoke the credential with Google, but revocation may fail if Google is unavailable. Disconnect does not delete PDFs already uploaded to Google Drive; the Tenant manages those files directly in Google Drive. Drive upload failure does not prevent local PDF generation or delivery.

## 13. Data Breach Notification

In the event of a personal data breach affecting your account or Tenant data, we will investigate promptly and notify affected users, Tenants, and competent authorities (such as the Data Protection Board of India) as required by applicable law.

## 14. Grievance Officer and Contact Details

For privacy questions, Data Principal rights requests, or grievances:

- **Grievance Officer:** {{GRIEVANCE_OFFICER_NAME_AND_EMAIL}}
- **Support Email:** {{SUPPORT_EMAIL}}
- **Address:** {{REGISTERED_ADDRESS}}

## 15. Changes to This Policy

Material updates will be published with a new version number and notified via email or in-app re-consent prompt.

## Version History

| Version | Date | Summary |
| --- | --- | --- |
| 1.0 | {{EFFECTIVE_DATE}} | Initial Privacy Policy. |
| 1.1 | 28 December 2026 | Added optional Google Drive authorization, invoice PDF uploads, Google processing, and disconnect behavior. |
