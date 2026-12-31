# Phase 2 quality gate — 31 December 2026

## Completed checks and fixes

- Registration now writes the user, company, owner membership and hashed verification token in the same transaction. Email delivery happens after commit; a failed email may require the resend flow.
- Shared server input validation for English/Gujarati names, email, password limits, reset matching, invitation tokens and IDs. Mongoose schemas also validate names, emails, role permission allowlists and uniqueness within the permission list, token digests, scrypt hash representation and status/ID types. Update operations for roles and tokens/invitations enable validators.
- Explicit Mongoose references for implemented entities. Existing unique/compound/TTL indexes are preserved. The read-only relationship checker inspects actual MongoDB document links and same-tenant roles; assigned-site references will be validated once Sites exist.
- TypeScript, ESLint, 49 automated tests (7 files), Next.js production build and HTTP smoke tests passed. Schema tests validate documents and index definitions without a database; they do not prove actual index enforcement.
- Actual Chromium browser QA against the production build with no DB/SMTP credentials: invalid email/password blocked by native input validation; deliberately bypassed native validation and confirmed server rejects malformed registration and login; valid registration without SMTP and valid login without DB failed closed with clear status; password visibility; malformed verification token; mismatched reset; unauthorized admin/workspace redirects; Gujarati registration; no horizontal overflow on login/register/admin login/preview at 1440×900 and 390×844.
- The live integration test suite was loaded and reached the required test-database preflight; without a private test URI it failed closed before writes. It is not a passing integration result. The Atlas shard hostnames did not resolve from this environment. A downloaded MongoDB 7.0.14 local replica-set process failed on startup with `open: Operation not permitted` (exit 100). No actual database writes or relationship results were obtained in this environment.

## Acceptance gate prior to adding business/financial modules

Use a fresh dedicated test database as described in database-setup.md. Run the database ping, real integration suite and relationship audit; confirm actual inserts and zero relationship errors and test live SMTP delivery separately. Confirm real authenticated desktop/mobile flows with client test accounts. Do not move to subscription implementation until these gates pass or the client explicitly changes the sequence. Main and deployment remain untouched.
