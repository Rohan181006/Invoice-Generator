/**
 * Central legal configuration and launch placeholders for Invoice Studio.
 *
 * Replace every `[[...]]` placeholder with confirmed business and legal details
 * before running a production launch build. `npm run build` fails automatically
 * if any `[[...]]` placeholder remains in published legal content.
 */

export const LEGAL_PLACEHOLDERS = {
  COMPANY_LEGAL_NAME: "Rohan Vujjini",

  REGISTERED_ADDRESS:
    "Hyderabad, Telangana, India (correspondence location; not a registered office)",

  CIN_OR_REG_NO:
    "Not applicable – individual, not an incorporated company",

  SUPPORT_EMAIL: "vujjinirohan@gmail.com",

  GRIEVANCE_OFFICER_NAME_AND_EMAIL:
    "Rohan Vujjini (vujjinirohan@gmail.com)",

  GRIEVANCE_EMAIL: "vujjinirohan@gmail.com",
  SECURITY_EMAIL: "vujjinirohan@gmail.com",

  
HOSTING_REGION:
  "Mumbai, India (Vercel bom1, AWS ap-south-1)",

HOST: "Vercel Inc.",

REGION:
  "AWS Mumbai, India (ap-south-1) – MongoDB Atlas",

EMAIL_PROVIDER:
  "Resend (production email integration to be verified)",

ERROR_MONITORING:
  "Not yet verified",

ANALYTICS_PROVIDER:
  "Not yet verified",

BACKUPS_STATUS:
  "MongoDB Atlas automated backups are inactive. The production cluster uses a 3-node replica set, which provides node redundancy but is not a substitute for backups.",


  GOVERNING_COURT_CITY: "Hyderabad",

  EFFECTIVE_DATE: "5 December 2026",
  DRIVE_DISCLOSURE_DATE: "28 December 2026",

  PLAN_AND_PRICING_OR_FREE:
    "Currently offered free of charge; no paid subscription is currently available",

  CONFIRM_WITH_LAWYER:
    "subject to liabilities that cannot be excluded under applicable law",

  LAWYER_TO_CHOOSE:
    "the competent courts having jurisdiction",

  ACCOUNT_CLOSURE_RETENTION_DAYS: "1",
  LOG_RETENTION_DAYS: "365",
  DATA_REQUEST_RESPONSE_DAYS: "30",
  DPA_ASSIST_DAYS: "30",
  DPA_RETURN_DAYS: "1",
  BREACH_NOTICE_HOURS: "72",

  SUBPROCESSOR_SUBSCRIBE_OPTION:
    "Contact vujjinirohan@gmail.com to request sub-processor change notifications",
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
    currentVersion: "1.1",
    lastUpdated: LEGAL_PLACEHOLDERS.DRIVE_DISCLOSURE_DATE,
    changeSummary: "Added optional Google Drive authorization, invoice PDF uploads, Google processing, and disconnect behavior.",
    requiresConsent: true,
  },
  dpa: {
    slug: "dpa",
    title: "Data Processing Agreement",
    shortTitle: "DPA",
    description:
      "Tenant-facing Data Processing Agreement defining roles, instructions, security measures, sub-processors, breach notice, and data return/deletion.",
    currentVersion: "1.1",
    lastUpdated: LEGAL_PLACEHOLDERS.DRIVE_DISCLOSURE_DATE,
    changeSummary: "Added optional Google Drive PDF processing and Tenant instructions.",
    requiresConsent: true,
  },
  subprocessors: {
    slug: "subprocessors",
    title: "Sub-processors",
    shortTitle: "Sub-processors",
    description:
      "Infrastructure, database, authentication, email, and optional monitoring providers used by Invoice Studio.",
    currentVersion: "1.1",
    lastUpdated: LEGAL_PLACEHOLDERS.DRIVE_DISCLOSURE_DATE,
    changeSummary: "Added optional Google Drive PDF storage as a separate service from Google sign-in.",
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

/**
 * Operational schedule defaults used by background jobs until exact lawyer-approved
 * retention numbers replace [[N]] in legal.config.ts.
 */
export const LEGAL_OPERATIONAL_DEFAULTS = {
  // Account/workspace deletion is scheduled to complete within 1 day of request.
  accountDeletionGraceDays: 1,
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
    name: "Google LLC (Google Drive, optional)",
    provider: "Google LLC",
    purpose: "Stores finalized invoice PDFs uploaded at a Tenant ADMIN's request through a separate OAuth client using the `drive.file` scope.",
    dataInvolved: "Invoice PDF content and file metadata, including filename and app-managed invoice/version identifiers.",
    location: "Global Google Drive infrastructure; account storage region is controlled by Google and the Tenant's account settings",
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
