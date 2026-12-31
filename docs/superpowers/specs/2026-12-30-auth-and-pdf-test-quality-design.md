# Authentication and PDF Test Quality Design

## Intent

Restore signup throttling to five requests per IP per hour and add a normalized five-per-email limit without weakening production authentication for E2E convenience. Make rate limits shared and atomic across Netlify serverless instances. Improve E2E isolation and PDF text assertions without changing invoice behavior.

## Goals

- Store fixed-window rate-limit counters in MongoDB using atomic updates and a TTL index.
- Preserve existing limits and behavior for all current rate-limit call sites.
- Trust only Netlify's platform-provided client IP in deployed Netlify requests. Ignore untrusted forwarding headers there.
- Test concurrency, expiry, limits, status codes, and `Retry-After`.
- Move ordinary E2E workflows to pre-seeded accounts. Keep dedicated signup tests exercising production limits.
- Preserve the repeating PDF header assertion while normalizing extraction artifacts without erasing meaningful word boundaries.
- Add PDF checks for invoice identity, monetary amounts, tax details, totals, and pagination where the invoice schema exposes those values.
- Preserve existing user changes and all Google Drive, tenant-isolation, authentication, and invoice behavior.

## Non-goals and constraints

- Do not change production credentials, push, deploy, or add a test-only authentication bypass.
- Keep the deferred Mongoose migration separate.
- Do not add invoice quantity fields. Current `IInvoiceParticular` has no quantity property; PDF tests will verify supported shipment package/weight fields if applicable.
- Do not weaken assertions, skip tests, add arbitrary sleeps, or change unrelated E2E expectations.
- Verify Windows locally and Linux through an existing approved CI path when available. Do not trigger deployment or push without approval.
- Actual Netlify edge behavior cannot be proven by local tests. Source will use the trusted Netlify client-IP contract, while live-ingress confirmation remains blocked until an approved deployment.

## Approaches

1. **MongoDB atomic counters (selected):** Reuse the configured database, use one document per bucket and atomic update pipelines, and add TTL cleanup. This works across warm instances and restarts without new credentials.
2. **Netlify-native function rate limits:** Platform rules can throttle functions, but Next route-handler coverage and per-email buckets are not established in this app. This cannot replace application-level controls without adapter-specific evidence.
3. **External Redis service:** Provides shared atomic counters but requires a new service and production credentials. This conflicts with the current no-credential-change constraint.

## Design

The shared limiter becomes asynchronous. Every existing caller awaits the same persistent check so no current process-local security limit remains. A MongoDB bucket has a stable key, count, and reset timestamp. An atomic operation increments or starts the fixed window; a request is denied once the stored count exceeds its configured limit. TTL indexing removes expired documents asynchronously, while request logic treats expired buckets as new immediately.

Signup checks the IP bucket at five requests per hour, then checks `trim().toLowerCase()` email at five requests per hour after schema validation. Both denials return HTTP 429 and integer `Retry-After` seconds. Existing request validation, same-origin checks, verification, account creation, and deployment allowlisting remain unchanged.

On Netlify, client IP resolution accepts only `x-nf-client-connection-ip`, validates its syntax, and does not fall back to `x-forwarded-for` or `x-real-ip`. Local non-Netlify development can use an explicitly test-controlled address. Tests must prove forged forwarding headers cannot override the Netlify header or become trusted fallbacks.

Existing E2E tests that need authenticated tenants continue using the isolated E2E seed service. Dedicated signup tests use fresh emails and isolated test IPs against the real signup route and persistent test database. No production route or limit receives an E2E exception.

PDF text normalization will preserve ordinary word separators and handle only known extraction artifacts between glyphs. PDF tests will check extracted invoice number and recipient, line descriptions, supported package/weight fields, taxable/non-taxable amounts, GST amounts/rates, grand total, amount in words, and page/header/signature placement. Fixtures must calculate expected values independently from the generated PDF.

## Verification

Run targeted unit and integration tests first, then build, lint, typecheck, full unit/integration, cross-browser E2E, PDF visual regression, and accessibility suites. Record platform-specific results separately. A successful local or CI result does not establish live Netlify header behavior; that requires an approved deployment and ingress check.
