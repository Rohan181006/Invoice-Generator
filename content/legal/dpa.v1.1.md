# Data Processing Agreement (DPA)

Version 1.1 · Effective Date: 28 December 2026 · Last Updated: 28 December 2026

This Data Processing Agreement ("DPA") forms part of the [Terms and Conditions](/terms) between the business workspace creator/customer (**"Tenant"**, **"Data Fiduciary"**) and **{{COMPANY_LEGAL_NAME}}** (**"Processor"**, **"we"**, **"us"**), registered at {{REGISTERED_ADDRESS}}.

This DPA applies to personal data that the Tenant enters into Invoice Studio (such as customer/recipient contacts, billing contacts, and staff user profiles) and is incorporated into the onboarding acceptance flow.

---

## 1. Scope, Subject Matter, and Duration

- **Subject Matter & Purpose:** Hosting, storing, computing GST tax totals, generating PDF invoices and Excel Tax Bill registers, delivering transactional account emails, and optionally uploading finalized invoice PDFs to a Google Drive account connected by a Tenant ADMIN.
- **Duration:** This DPA remains in force for as long as the Tenant maintains an active workspace in Invoice Studio and until deletion or return of Tenant personal data upon termination.

## 2. Roles and Tenant Responsibilities

- The Tenant is the **Data Fiduciary** (controller) of all customer, recipient, and employee/staff data uploaded or entered into the Tenant's workspace.
- We act strictly as a **Data Processor** with respect to that Tenant data.
- The Tenant warrants that it has obtained a valid lawful basis (such as consent or legitimate statutory/contractual purpose under Indian law) and provided required privacy notices to its customers and staff before entering their details into Invoice Studio.
- A Tenant ADMIN's optional Drive connection and PDF upload actions are documented instructions to process and disclose those invoice PDFs to Google LLC. The Tenant remains responsible for the PDF contents and for maintaining any required customer notices.

## 3. Processor Obligations

We agree to:

1. **Documented Instructions:** Process Tenant personal data only on documented instructions from the Tenant (represented through use of the Service features and these Terms), unless required otherwise by applicable Indian law.
2. **Confidentiality:** Ensure that personnel with authorized access to underlying infrastructure or support tools are bound by written confidentiality obligations.
3. **Security Measures:** Maintain the technical and organizational security controls listed in **Annex B**.
4. **Assistance with Data Principal Requests:** Provide self-service export and deletion tools and reasonably assist the Tenant within **{{DPA_ASSIST_DAYS}} days** when a Data Principal submits an access, correction, or erasure request that the Tenant cannot fulfill directly in-app.
5. **Sub-processing:** Not engage sub-processors without maintaining an updated list at [Sub-processors](/subprocessors) (**Annex C**) and providing prior notice of material additions so the Tenant may object by closing its workspace before the change takes effect.
6. **Deletion or Return at Termination:** Provide in-app JSON/CSV export tools prior to closure and delete Tenant records, GridFS uploads, and cached PDFs within **{{DPA_RETURN_DAYS}} days** after verified workspace deletion, except where retention is mandated by applicable law.
7. **Audit Information:** Make available written security documentation and reasonable responses to compliance questionnaires no more than **once per calendar year** upon at least 30 days' written notice, subject to confidentiality and non-interference with multi-tenant operations.

## 4. Personal Data Breach Notification

If we confirm a personal data breach affecting Tenant personal data, we will notify the Tenant's primary account email without undue delay and within **{{BREACH_NOTICE_HOURS}} hours** of confirmation, together with known details of scope, mitigation steps taken, and recommended Tenant actions as required by applicable law.

## 5. Cross-Border Transfers

Tenant data is stored in **{{REGION}}** (MongoDB Atlas and GridFS) and processed via application hosting in **{{HOSTING_REGION}}**. Any transfer outside India is carried out only as permitted by applicable Indian law.

## 6. Liability and Order of Precedence

Each party's aggregate liability under this DPA is subject to the exclusions and liability cap set out in the [Terms and Conditions](/terms). In the event of conflict between this DPA and the Terms regarding personal data processing, this DPA prevails.

---

## Annex A: Processing Details

| Element | Description |
| --- | --- |
| Nature & purpose of processing | Multi-tenant SaaS hosting, invoice creation, GST arithmetic, PDF generation via Playwright, GridFS file storage, Excel exports, and transactional emails |
| Categories of Data Principals | Tenant's customers/recipients (contacts, business representatives), Tenant's OWNER, ADMIN, and STAFF users |
| Categories of Personal Data | Names, business/billing addresses, GSTIN/PAN, emails, phone numbers, shipment & customs identifiers, invoice/payment records, branding images |
| Sensitive Personal Data | Bank account numbers & IFSC entered by Tenant for invoice display (masked in non-invoice UI/logs); no payment card, biometric, or health data is intentionally collected |
| Duration | Active Tenant term plus {{DPA_RETURN_DAYS}}-day post-termination deletion window |
| Optional Google Drive processing | Finalized invoice PDFs and related file metadata are sent to the Tenant-selected Google account only after a Tenant ADMIN connects Drive. |

## Annex B: Technical and Organizational Security Measures

- **Tenant Isolation:** Every database query for invoices, recipients, particulars, counters, files, and audit logs is scoped by authenticated `tenantId` using Mongoose scoping helpers and tenant plugin guards.
- **Access Control:** Role-based access enforcement (`OWNER`, `ADMIN`, `STAFF`) on server routes; signed JWT sessions checked against per-user `sessionVersion` on reset.
- **Credential & Secret Hygiene:** `bcrypt` password hashing, cryptographic hashes for OTP codes and reset tokens, no plain secrets or full bank account numbers written to audit or server logs.
- **Network & Browser Defenses:** Same-origin mutation checks, Auth.js CSRF protection, strict Content-Security-Policy and security headers, and isolated headless Chromium sandboxing for internal `/pdf-render` tokens.

## Annex C: Authorized Sub-processors

Our authorized sub-processors are listed in full on the [Sub-processors](/subprocessors) page.

Google LLC processes uploaded PDFs as a separate optional sub-processor when a Tenant ADMIN connects Google Drive. Disconnecting removes Invoice Studio's stored credential and stops future uploads. Files already in the Tenant's Google Drive remain under the Tenant's control and are not deleted by Invoice Studio.

## Version History

| Version | Date | Summary |
| --- | --- | --- |
| 1.0 | {{EFFECTIVE_DATE}} | Initial Data Processing Agreement. |
| 1.1 | 28 December 2026 | Added optional Google Drive PDF processing and Tenant instructions. |
