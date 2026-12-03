# Cookie Notice

Version 1.0 · Effective Date: {{EFFECTIVE_DATE}} · Last Updated: {{EFFECTIVE_DATE}}

Invoice Studio uses cookies and browser storage strictly needed for secure sign-in, CSRF defense, password resets, theme appearance, and storing your cookie preference.

---

## Cookie Inventory

| Cookie / Storage Key | Purpose | Duration | Category |
| --- | --- | --- | --- |
| `authjs.session-token` (`__Secure-authjs.session-token` on HTTPS) | Keeps you signed in across requests (HttpOnly signed JWT) | 7 days | Essential |
| `authjs.csrf-token` (`__Host-authjs.csrf-token` on HTTPS) | Prevents Cross-Site Request Forgery on sign-in and sign-out | Browser session | Essential |
| `authjs.callback-url`, `authjs.pkce.code_verifier`, `authjs.state` | Protects Google OAuth Authorization Code + PKCE sign-in flow | 15 minutes | Essential |
| `pw_reset_token` | Short-lived HttpOnly token verifying completion of the 6-digit password reset code | 15 minutes | Essential |
| `theme` (`localStorage`) | Remembers your chosen light or dark interface mode | Persistent until cleared | Essential (Preference) |
| `invoice_cookie_consent` | Records your cookie banner acknowledgement and optional analytics preference | 180 days | Essential |

## Essential vs. Optional Cookies

- **Essential cookies** are required for security and core login functions and remain active so the application can operate safely.
- **Optional analytics cookies** are **disabled by default**. If product analytics (`{{ANALYTICS_PROVIDER}}`) is enabled for this deployment, analytics scripts load **only after** you click "Accept" or opt in under "Manage".

## Managing or Withdrawing Consent

Signed-in users can change cookie preferences anytime under **Withdraw consent / manage cookies** in [Privacy & Data Settings](/settings/privacy), or via the cookie preferences trigger in the footer. You may also clear cookies through your browser settings.

For questions, contact {{SUPPORT_EMAIL}}.
