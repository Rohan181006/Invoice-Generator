# Google-only sign-in migration

Google sign-in identifies a person using the verified Google subject. Drive OAuth remains a separate tenant-level connection with its existing credentials, callback and worker.

## Staged rollout

1. Configure `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` for the existing sign-in client. Keep its Auth.js callback registered. Leave all `GOOGLE_DRIVE_*` settings unchanged.
2. Set `APPROVED_OWNER_EMAILS` to the comma-separated addresses authorized to start new companies. An empty list denies new owners. Existing tenants are unaffected. In PRIVATE mode, `ALLOWED_EMAILS` must also permit the users.
3. Deploy the staged version with `AUTH_GOOGLE_ONLY=false` only after approval. Public password registration is already disabled. Existing password users sign in, open the Google linking screen (or Company settings), re-enter their password, and select the intended Google account. Linking preserves the user ID and invalidates prior sessions.
4. Have each administrator and employee sign out and verify a fresh Google sign-in. Review historical Google bindings, particularly those created before authenticated linking existed. Resolve disputed identities through verified account recovery before proceeding. Check every company has an accessible owner.
5. Run the read-only audit against the intended database from an authorized environment with `MONGODB_URI` supplied securely. For example, `npx tsx scripts/audit-google-migration.ts`. It reports identifiers and counts, never password hashes or tokens. Keep its output private. It does not prove that a historical binding belongs to the intended person.
6. Once all active users have verified access, obtain approval to set `AUTH_GOOGLE_ONLY=true`. This removes the credentials provider, rejects old non-Google sessions, and disables password recovery endpoints. Users must sign in again. Verify login, logout, account switching and tenant isolation with test accounts.

## Employee access

Company administrators can approve and revoke STAFF access in Company settings. Approval applies only to their tenant. New approvals require Gmail or a verified Google Workspace address whose hosted domain matches the address. A third-party address without a matching hosted domain cannot bootstrap access by email. Existing password users can link their chosen Google account using authenticated linking during the transition. Existing users cannot be moved between tenants through approval.

## Rollback

Before retirement, retain a tested administrator Google login and the previous release SHA. If the switch causes access problems, an authorized operator can restore `AUTH_GOOGLE_ONLY=false` and redeploy configuration, subject to approval. Existing password hashes are preserved during this migration. Accounts created with Google have no password, and credentials removed by older releases cannot be recovered by this switch. Use the previous release only after reviewing its account-linking behavior and any accounts created since rollout. No data deletion is required.
