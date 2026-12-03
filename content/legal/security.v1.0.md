# Security Overview

Version 1.0 · Effective Date: {{EFFECTIVE_DATE}} · Last Updated: {{EFFECTIVE_DATE}}

This page describes the real security controls built into Invoice Studio in plain language. We make no unverified certification claims (such as ISO 27001 or SOC 2) unless separately obtained and published.

---

## Authentication and Session Protection

- **Password Storage:** User passwords are hashed with `bcrypt` before storage; plaintext passwords are never saved or logged.
- **Verification & Reset Codes:** Forgot-password 6-digit codes and reset tokens are stored only as cryptographic hashes with short expiry windows and attempt limits.
- **Google Sign-In:** Implemented with Auth.js OAuth 2.0 Authorization Code flow, PKCE, and state validation, accepting only Google accounts where `email_verified === true`.
- **Session Revocation:** Session cookies use `HttpOnly`, `SameSite=Lax`, and HTTPS `Secure` attributes. Changing or resetting a password increments the user's `sessionVersion`, invalidating older sessions.

## Multi-Tenant Isolation and Access Control

- **Tenant Scoping:** Database queries across invoices, recipients, particulars, sequence counters, consent records, and audit logs filter strictly by the authenticated session's `tenantId`.
- **Role Permissions:** Workspace operations enforce `OWNER`, `ADMIN`, and `STAFF` checks on server API routes.
- **GridFS File Access:** Uploaded logos, signatures, and cached PDFs verify ownership (`metadata.tenantId`) before streaming bytes, and PDF generation uses short-lived signed single-invoice render tokens.

## Application and Network Defenses

- **Origin & CSRF Checks:** State-changing API handlers check same-origin headers alongside Auth.js CSRF protection.
- **Rate Limiting:** Login, signup, and password-reset endpoints enforce request rate limits by IP and account.
- **Browser Headers:** Responses include `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, and production `Strict-Transport-Security`.
- **Bank Account Masking:** Outside the invoice document itself, stored bank account numbers are masked in non-invoice UI and excluded from logs.
- **Backups:** {{BACKUPS_STATUS}}.

## Reporting a Security Vulnerability

If you discover a security vulnerability in Invoice Studio, please report it responsibly to **{{SECURITY_EMAIL}}** with clear reproduction steps. We do not authorize testing against other Tenants' data or automated denial-of-service traffic.
