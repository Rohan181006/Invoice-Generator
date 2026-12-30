# SDD ledger — plan: docs/superpowers/plans/2026-12-30-auth-pdf-test-quality.md

Workspace setup: plan helper requires WSL, but WSL disk is unavailable. Created this plan-scoped ledger manually; no tracked source files changed by setup.

Pre-flight: Task 1 produces async `checkRateLimit()` consumed by Task 3. Task 1 converts existing callers including signup; Task 3 changes signup bucket names and limits after that interface is available. Task 4 and Task 5 both edit PDF E2E files; Task 4 fixture setup precedes Task 5 assertions.

Task 1: complete — `npx vitest run tests/integration/rate-limit.test.ts tests/integration/auth-and-security.test.ts tests/integration/legal-consent-and-privacy.test.ts` passed (20/20); full `npm test` passed (39 files, 211 tests).

Task 2: complete — `npx vitest run tests/request-security.test.ts tests/integration/auth-and-security.test.ts` passed (12/12). Netlify and production IP trust now require a valid platform IP.

Task 3: complete — focused signup and limiter tests passed (16/16); IP and normalized-email buckets both return 429 with integer `Retry-After`.

Task 4: code changed to seeded-user setup. Playwright execution blocked because Chromium binary is absent; repeated run fails before test setup.

Task 5: PDF text helper and assertions added. `npx vitest run tests/pdf-text.test.ts` passed (4/4); Playwright PDF tests blocked by missing Chromium. Full focused run passed (24/24); `npm run typecheck` passed.

Ruling: WSL-based plan helpers cannot run because Docker's WSL disk is missing — maintain the plan-scoped ledger manually and run direct Windows commands — task helper completion record is unavailable, but test commands and results remain recorded here — cost if wrong: a later executor could lack task script artifacts.

Task 6: Windows build passed; lint passed; typecheck passed; unit passed (32 files, 142 tests); integration passed (9 files, 79 tests). Cross-browser E2E failed before test bodies because Chromium, Firefox, and WebKit binaries are missing. PDF visual and accessibility suites also fail at browser launch. No approved Linux environment is available.

Final review: self-review (no subagent tool). No Critical or Important findings found. Review scope covered limiter atomicity/failure handling, trusted IP selection, signup flow, PDF matcher boundaries, planned assertions, and preservation of unrelated working-tree changes. E2E runtime behavior and live Netlify ingress remain unverified.

Follow-up verification: Reused D: browser cache and MongoDB binary; directed MongoDB temp files and Playwright artifacts to `D:\opencode-deploy-cache\auth-pdf-verification`. Focused auth/limiter integration passed (22/22). PDF visual suite passed (4/4) after aligning seeded issuer and recipient state codes with the intra-state fixture. Accessibility suite passed (3/3). Lint and typecheck passed after fixture correction.

Independent review: Medium residual risk — `lib/auth/request-security.ts` maps production non-Netlify traffic to shared `"unknown"` bucket, which could let one source exhaust shared IP quota. Supported deployment is Netlify; live header delivery and direct-origin protections remain unverified. No alternative trusted proxy source is configured for non-Netlify production.

Cross-browser run: initial 64/66 passed. Root causes: E2E server ran production rate limiting without Netlify's trusted-header contract, collapsing all clients into `"unknown"`; WebKit row-add test filled before React rendered the new row. E2E harness now simulates Netlify's trusted header with one distinct test IP per browser project, and waits for the next row. Targeted WebKit rerun passed (2/2). Final full run passed 66/66 across Chromium, Firefox, and WebKit in 19.4 minutes. Artifacts: `D:\opencode-deploy-cache\auth-pdf-verification\test-results\e2e-final`.

Linux CI preparation: `.github/workflows/ci.yml` already runs unit/integration, cross-browser E2E, visual, and accessibility jobs on Ubuntu. Linux CI remains unrun because local Linux/Docker is unavailable and triggering remote CI requires PR activity. No push/PR was made. Live Netlify ingress delivery and direct-origin spoof resistance remain unverified; no deployment was performed.
