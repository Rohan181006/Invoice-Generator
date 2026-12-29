# Google Drive Release Readiness

**Date:** 2026-12-29

**Candidate:** `deploy/google-drive-production` at `9273b32d089acd4706bcba16f6b2acdc23049ae0`

**Production and rollback target:** `54f64a9cfce800d40b3b7cdba9055f3e3289d756`

## Release scope

Candidate contains six Google Drive integration commits after production baseline. It adds tenant-scoped OAuth, encrypted refresh-token storage, optional invoice PDF uploads, retry and disconnect controls, and related legal and operational documentation.

The branch contains six Google Drive integration commits plus this readiness report. It excludes recipient-payment changes, Mongoose migration work, and unrelated dirty worktree changes. Existing unrelated modifications remain untouched and are not part of the release commit.

## Runtime compatibility

Netlify is configured with Node.js 24.x, as confirmed by the operator. Repository inspection found no `.nvmrc`, `.node-version`, `NODE_VERSION`, or `AWS_LAMBDA_JS_RUNTIME` override. `netlify.toml` only configures secrets-scan omissions. `package.json` sets a minimum Node version (`>=20.9.0`), not a conflicting pin.

GitHub Actions workflows use Node.js 22 for CI only. They do not configure Netlify build or function runtime. Google API dependencies require Node.js 22 or newer; Netlify Node.js 24 satisfies that requirement.

## Verification

- Full cross-browser E2E: 81/81 passed after test-only stabilization changes in the working tree.
- Core E2E suite: 45/45 passed in a fresh run.
- Visual tests: 4/4 passed.
- Accessibility tests: 3/3 passed.
- Unit and integration tests: 192/192 passed.
- Lint, typecheck, and production build passed.
- Node.js 24 verification: production build and 192/192 tests passed.
- Production health endpoint returned `{"ok":true,"db":"connected"}`.
- Public Netlify deployment metadata identifies production commit `54f64a9cfce800d40b3b7cdba9055f3e3289d756`.
- Candidate production dependency audit matches `origin/main`: 8 advisories (2 critical, 5 high, 1 moderate), with no new advisory introduced by this candidate. Mongoose/MongoDB migration remains deferred and unchanged.

The full E2E, visual, accessibility, and core E2E counts above include uncommitted test-harness changes. Those changes are excluded from the release commit. Unit/integration, lint, typecheck, and build were rerun in the candidate worktree. A Node.js 24 build and test run also passed.

## Deployment and rollback

Only committed Google Drive release changes and this readiness report are eligible for deployment; unrelated dirty worktree changes must remain uncommitted.

Deploy by fast-forwarding production branch from `54f64a9cfce800d40b3b7cdba9055f3e3289d756` to the reviewed release commit. Do not change production environment variables or OAuth credentials. If deployment health checks fail, restore production to `54f64a9cfce800d40b3b7cdba9055f3e3289d756`.

Live Google OAuth consent and Drive upload against production remain unverified. The feature is optional; production credentials and environment variables are unchanged by this release.
