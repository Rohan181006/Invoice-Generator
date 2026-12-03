/**
 * Central legal configuration and launch placeholders for Invoice Studio.
 *
 * Replace every `[[...]]` placeholder with confirmed business and legal details
 * before running a production launch build. `npm run build` fails automatically
 * if any `[[...]]` placeholder remains in published legal content.
 */

export const LEGAL_PLACEHOLDERS = {
  COMPANY_LEGAL_NAME: "[[COMPANY_LEGAL_NAME]]",
  REGISTERED_ADDRESS: "[[REGISTERED_ADDRESS]]",
  CIN_OR_REG_NO: "[[CIN_OR_REG_NO]]",
  SUPPORT_EMAIL: "[[SUPPORT_EMAIL]]",
  GRIEVANCE_OFFICER_NAME_AND_EMAIL: "[[GRIEVANCE_OFFICER_NAME_AND_EMAIL]]",
  GRIEVANCE_EMAIL: "[[GRIEVANCE_EMAIL]]",
  SECURITY_EMAIL: "[[SECURITY_EMAIL]]",
  HOSTING_REGION: "[[HOSTING_REGION]]",
  HOST: "[[HOST]]",
  REGION: "[[REGION]]",
  EMAIL_PROVIDER: "[[EMAIL_PROVIDER]]",
  ERROR_MONITORING: "[[IF_ANY]]",
  ANALYTICS_PROVIDER: "[[IF_ANY]]",
  BACKUPS_STATUS: "[[IF_TRUE]]",
  GOVERNING_COURT_CITY: "[[GOVERNING_COURT_CITY]]",
  EFFECTIVE_DATE: "[[EFFECTIVE_DATE]]",
  PLAN_AND_PRICING_OR_FREE: "[[PLAN_AND_PRICING_OR_FREE]]",
  CONFIRM_WITH_LAWYER: "[[CONFIRM_WITH_LAWYER]]",
  LAWYER_TO_CHOOSE: "[[LAWYER_TO_CHOOSE]]",
  ACCOUNT_CLOSURE_RETENTION_DAYS: "[[N]]",
  LOG_RETENTION_DAYS: "[[N]]",
  DATA_REQUEST_RESPONSE_DAYS: "[[N]]",
  DPA_ASSIST_DAYS: "[[N]]",
  DPA_RETURN_DAYS: "[[N]]",
  BREACH_NOTICE_HOURS: "[[N]]",
  SUBPROCESSOR_SUBSCRIBE_OPTION: "[[OPTIONAL]]",
} as const;

export type LegalPlaceholderKey = keyof typeof LEGAL_PLACEHOLDERS;

export type LegalDocumentSlug =
  | "terms"
  | "privacy"
  | "dpa"
  | "subprocessors"
  | "cookies"
  | "security";

export type ConsentDocumentSlug = "terms" | "privacy" | "dpa";

export type LegalDocumentMeta = {
  slug: LegalDocumentSlug;
  title: string;
  shortTitle: string;
  description: string;
  currentVersion: string;
  lastUpdated: string;
  changeSummary: string;
  requiresConsent: boolean;
};

export const LEGAL_DOCUMENTS: Record<LegalDocumentSlug, LegalDocumentMeta> = {
  terms: {
    slug: "terms",
    title: "Terms and Conditions",
    shortTitle: "Terms",
    description:
      "Terms governing access to and use of Invoice Studio for Indian businesses, acceptable use, billing, liability, and governing law.",
    currentVersion: "1.0",
    lastUpdated: LEGAL_PLACEHOLDERS.EFFECTIVE_DATE,
    changeSummary: "Initial Terms and Conditions covering multi-tenant workspace accounts, GST invoicing tools, and Indian governing law.",
    requiresConsent: true,
  },
  privacy: {
    slug: "privacy",
    title: "Privacy Policy",
    shortTitle: "Privacy",
    description:
      "How Invoice Studio collects, uses, stores, secures, retains, and enables rights over personal data under Indian data protection law.",
    currentVersion: "1.0",
    lastUpdated: LEGAL_PLACEHOLDERS.EFFECTIVE_DATE,
    changeSummary: "Initial Privacy Policy covering account, business, recipient, and technical data, Google sign-in, and Data Principal rights.",
    requiresConsent: true,
  },
  dpa: {
    slug: "dpa",
    title: "Data Processing Agreement",
    shortTitle: "DPA",
    description:
      "Tenant-facing Data Processing Agreement defining roles, instructions, security measures, sub-processors, breach notice, and data return/deletion.",
    currentVersion: "1.0",
    lastUpdated: LEGAL_PLACEHOLDERS.EFFECTIVE_DATE,
    changeSummary: "Initial Data Processing Agreement between Tenant (Data Fiduciary) and Invoice Studio (Data Processor).",
    requiresConsent: true,
  },
  subprocessors: {
    slug: "subprocessors",
    title: "Sub-processors",
    shortTitle: "Sub-processors",
    description:
      "Infrastructure, database, authentication, email, and optional monitoring providers used by Invoice Studio.",
    currentVersion: "1.0",
    lastUpdated: LEGAL_PLACEHOLDERS.EFFECTIVE_DATE,
    changeSummary: "Initial sub-processor register.",
    requiresConsent: false,
  },
  cookies: {
    slug: "cookies",
    title: "Cookie Notice",
    shortTitle: "Cookies",
    description:
      "Details of essential and optional cookies used by Invoice Studio, their purpose, and duration.",
    currentVersion: "1.0",
    lastUpdated: LEGAL_PLACEHOLDERS.EFFECTIVE_DATE,
    changeSummary: "Initial Cookie Notice detailing session, CSRF, theme, reset, and optional consent cookies.",
    requiresConsent: false,
  },
  security: {
    slug: "security",
    title: "Security Overview",
    shortTitle: "Security",
    description:
      "Plain-language overview of technical and organizational security controls implemented in Invoice Studio and how to report vulnerabilities.",
    currentVersion: "1.0",
    lastUpdated: LEGAL_PLACEHOLDERS.EFFECTIVE_DATE,
    changeSummary: "Initial plain-language security overview.",
    requiresConsent: false,
  },
};

export const REQUIRED_USER_CONSENT_DOCS: readonly ConsentDocumentSlug[] = ["terms", "privacy"];
export const REQUIRED_TENANT_CONSENT_DOCS: readonly ConsentDocumentSlug[] = ["dpa"];

/**
 * Operational schedule defaults used by background jobs until exact lawyer-approved
 * retention numbers replace [[N]] in legal.config.ts.
 */
export const LEGAL_OPERATIONAL_DEFAULTS = {
  accountDeletionGraceDays: 30,
  privacyExportTtlHours: 24,
  auditLogRetentionDays: 365,
  softDeletedRetentionDays: 30,
} as const;

export const OPTIONAL_ANALYTICS_ENABLED = process.env.NEXT_PUBLIC_ANALYTICS_ENABLED === "true";

export const SUBPROCESSORS_LIST = [
  {
    name: "Application hosting provider",
    provider: LEGAL_PLACEHOLDERS.HOST,
    purpose: "Hosts Next.js application runtime and executes API routes and PDF rendering.",
    dataInvolved: "Account, business, invoice, and technical request data in transit/runtime.",
    location: LEGAL_PLACEHOLDERS.HOSTING_REGION,
  },
  {
    name: "MongoDB Atlas (Database & GridFS)",
    provider: "MongoDB, Inc.",
    purpose: "Stores application records (users, tenants, recipients, invoices, audit & consent logs) and files (logos, signatures, cached PDFs, exports) in GridFS.",
    dataInvolved: "All tenant, account, recipient, invoice, file, and consent records.",
    location: LEGAL_PLACEHOLDERS.REGION,
  },
  {
    name: "Google LLC (Google OAuth / OIDC)",
    provider: "Google LLC",
    purpose: "Optional user authentication via OAuth 2.0 Authorization Code flow with PKCE.",
    dataInvolved: "Verified email address, display name, Google account ID, and profile avatar URL.",
    location: "Global Google identity infrastructure",
  },
  {
    name: "Transactional Email Delivery",
    provider: LEGAL_PLACEHOLDERS.EMAIL_PROVIDER,
    purpose: "Delivers verification codes, password reset emails, privacy export links, deletion confirmations, and grievance notices via SMTP.",
    dataInvolved: "Recipient email address, user/company name, and email content.",
    location: LEGAL_PLACEHOLDERS.REGION,
  },
  {
    name: "Error Monitoring",
    provider: LEGAL_PLACEHOLDERS.ERROR_MONITORING,
    purpose: "Captures application runtime errors if enabled.",
    dataInvolved: "Technical error traces and request metadata (excluding passwords, reset codes, and full bank account numbers).",
    location: LEGAL_PLACEHOLDERS.HOSTING_REGION,
  },
  {
    name: "Product Analytics",
    provider: LEGAL_PLACEHOLDERS.ANALYTICS_PROVIDER,
    purpose: "Optional usage analytics loaded only if enabled and consented by the user.",
    dataInvolved: "Page navigation events and consent preferences.",
    location: LEGAL_PLACEHOLDERS.HOSTING_REGION,
  },
] as const;

export const COOKIE_TABLE_ROWS = [
  {
    name: "authjs.session-token (or __Secure-authjs.session-token)",
    purpose: "Maintains signed-in authenticated session state (HttpOnly JWT).",
    duration: "7 days",
    category: "Essential",
  },
  {
    name: "authjs.csrf-token (or __Host-authjs.csrf-token)",
    purpose: "Protects Auth.js sign-in and sign-out requests against CSRF attacks.",
    duration: "Session",
    category: "Essential",
  },
  {
    name: "authjs.callback-url / pkce / state",
    purpose: "Secures Google OAuth PKCE and state redirects during login.",
    duration: "15 minutes",
    category: "Essential",
  },
  {
    name: "pw_reset_token",
    purpose: "Short-lived HttpOnly token verifying password reset OTP completion.",
    duration: "15 minutes",
    category: "Essential",
  },
  {
    name: "theme",
    purpose: "Stores the user's light or dark appearance preference in local storage/theme state.",
    duration: "Persistent",
    category: "Essential (Preference)",
  },
  {
    name: "invoice_cookie_consent",
    purpose: "Stores cookie banner acknowledgement and optional analytics consent choice.",
    duration: "180 days",
    category: "Essential",
  },
] as const;
