# Legal Review Notes (For Counsel & Business Owner)

> **Important:** All legal documents under `content/legal/` are initial engineering drafts prepared for review. Replace every `[[...]]` placeholder in `legal.config.ts` and review every point below with qualified Indian legal counsel before launching to paying or live customers.

---

## 1. Open Decisions for Legal Counsel

1. **Liability Cap (`terms.v1.0.md` — `[[CONFIRM_WITH_LAWYER]]`):**
   - Currently drafted as fees paid in the preceding 12 months. Confirm whether an alternative fixed rupee floor is required if a free plan (`[[PLAN_AND_PRICING_OR_FREE]]`) is offered, and verify enforceability under the Indian Contract Act, 1872.
2. **Dispute Resolution Forum (`terms.v1.0.md` — `[[LAWYER_TO_CHOOSE]]` & `[[GOVERNING_COURT_CITY]]`):**
   - Choose between arbitration under the Arbitration and Conciliation Act, 1996 (seat, sole arbitrator, institutional vs. ad hoc) or exclusive jurisdiction of civil courts in a named Indian city.
3. **Statutory Tax Record Retention vs. Erasure (`privacy.v1.0.md` & `dpa.v1.0.md`):**
   - Under the CGST Act, 2017 (Section 36), registered taxpayers must generally retain books of accounts and invoices for **72 months** from the due date of furnishing the annual return. Meanwhile, the DPDP Act 2023 grants erasure rights when purpose is fulfilled unless retention is required by law. Counsel should confirm:
     - Exact deletion grace period (`[[ACCOUNT_CLOSURE_RETENTION_DAYS]]`, operational default: 30 days).
     - Exact post-termination DPA deletion/return window (`[[DPA_RETURN_DAYS]]`).
     - Whether Tenant workspace deletion should permanently purge invoices immediately (as implemented upon verified OWNER request) with explicit export warnings, or freeze finalized tax invoices if required.
4. **DPDP Act 2023 & Rules Effective Dates & Timeframes (`[[N]]`):**
   - Because DPDP Rules, Consent Manager standards, and breach reporting formats are governed by notifications under the DPDP Act, 2023, the drafts state `"as required by applicable law"` where rules continue to evolve. Counsel should confirm exact numeric SLAs for:
     - `DATA_REQUEST_RESPONSE_DAYS` (`[[N]]` days)
     - `DPA_ASSIST_DAYS` (`[[N]]` days)
     - `BREACH_NOTICE_HOURS` (`[[N]]` hours — note CERT-In 6-hour cybersecurity incident reporting rules if applicable alongside DPDP Board notifications)
     - `LOG_RETENTION_DAYS` (`[[N]]` days — note CERT-In 180-day log retention direction if applicable to covered entities).
5. **Cross-Border Data Transfers (`privacy.v1.0.md` & `dpa.v1.0.md`):**
   - Confirm exact MongoDB Atlas (`[[REGION]]`) and app hosting (`[[HOSTING_REGION]]`) locations, and verify that transfers to any non-Indian sub-processor (including Google OAuth or SMTP providers) comply with Section 16 of the DPDP Act, 2023 (negative/restricted country list).
6. **Age Restriction & Verifiable Consent (`terms.v1.0.md`, `privacy.v1.0.md`):**
   - Service is positioned strictly as B2B for adults 18+. Counsel should confirm whether any additional age confirmation attestation is needed beyond the eligibility clause.
7. **Notice Period for Material Sub-processor Changes (`dpa.v1.0.md` & `/subprocessors`):**
   - Confirm advance notice window (e.g., 15 or 30 days) and whether an email notification mechanism (`[[SUBPROCESSOR_SUBSCRIBE_OPTION]]`) is offered.

---

## 2. Business Owner Confirmation Checklist Before Launch

- [ ] Confirm accuracy of **"We do not sell personal data, and we do not use tenant or customer data for advertising or to train AI models."** across all current and planned integrations (`terms.v1.0.md`, `privacy.v1.0.md`).
- [ ] Fill all placeholders in `legal.config.ts`:
  - `COMPANY_LEGAL_NAME`, `REGISTERED_ADDRESS`, `CIN_OR_REG_NO`, `EFFECTIVE_DATE`, `GOVERNING_COURT_CITY`
  - `SUPPORT_EMAIL`, `GRIEVANCE_OFFICER_NAME_AND_EMAIL`, `GRIEVANCE_EMAIL`, `SECURITY_EMAIL`
  - `HOST`, `HOSTING_REGION`, `REGION`, `EMAIL_PROVIDER`, `ERROR_MONITORING`, `ANALYTICS_PROVIDER`
  - `BACKUPS_STATUS`, `PLAN_AND_PRICING_OR_FREE`, and all `[[N]]` day/hour values
- [ ] Configure `LEGAL_TERMS_VERSION`, `LEGAL_PRIVACY_VERSION`, `LEGAL_DPA_VERSION` (or update `LEGAL_DOCUMENTS` in `legal.config.ts`) whenever publishing a new `.vX.Y.md` document so existing users see the blocking re-acceptance modal.
- [ ] Schedule `npm run retention:run` (`scripts/run-retention.ts`) via cron/GitHub Actions/host scheduler in production.
- [ ] Run `npm run build` **without** `ALLOW_LEGAL_PLACEHOLDERS=1` — the build will succeed only once zero `[[...]]` placeholders remain.
