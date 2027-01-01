# SiteLedger

India-focused construction management SaaS — Next.js App Router, TypeScript, MongoDB/Mongoose and Tailwind CSS.

## Development status
Phase 4 company profile, clients, sites and assigned-site access implemented; release QA is required. Phase 3 subscription billing remains in place. Public landing, English/Gujarati auth and workspace layouts, password-only registration and login by default, workspace switching, owner-only role creation/editing and existing staff assignment/deactivation. Email verification, email reset and invitations are explicitly paused unless opted in. Plans, subscription activation, external manual payment review and renewal are implemented. Company profile, client and site masters support tenant-scoped records, archive/restore, current plan limits and assignment-based staff access. Construction financial modules remain pending. PWA manifest is preliminary, not a verified installable PWA.

## Run
Node.js 22+ and npm are required.
1. `npm ci`
2. Copy `.env.example` to `.env.local` and configure a dedicated MongoDB replica set (Atlas works), explicit MONGODB_DB_NAME=siteledger_dev and APP_URL. SMTP is not required; EMAIL_AUTH_ENABLED defaults to false. Run `npm run db:check` to verify the selected database connection. See [Atlas database setup](docs/database-setup.md). Never commit secrets.
3. `npm run dev` and open http://localhost:3000. The public, read-only `/preview` route shows the workspace layout with explicitly labeled sample data; it never bypasses authentication.
4. `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then `npm run smoke`.
5. For live relationship verification run `npm run db:integrity`. Run `npm run test:integration` against a fresh isolated test database (see [database setup](docs/database-setup.md) and [QA status](docs/phase-2-qa.md)).

Registration creates a pending organization and one owner membership atomically, then redirects to sign-in. An email address is a login identifier, not proof of mailbox ownership. Existing accounts with correct credentials can sign in without verification. Role definitions can be created and edited, and existing member access can be updated; email invitations and email password reset are paused. Individual site assignment requires the Sites module. Dedicated platform-admin sign-in retains authenticator MFA. Subscription periods and expiry tracking are implemented; expiry and feature-limit enforcement remain pending client decisions and later business modules. See [email policy](docs/email-policy.md). First-time development Super Admin setup: run `npm run admin:setup` in a private terminal, then use `/admin/login`. See [admin setup](docs/admin-setup.md). See [Phase 3 operations and QA](docs/phase-3.md) and [Phase 4 master setup](docs/phase-4.md). No payment gateway or automatic charge is enabled.

## Branch policy
All development occurs on `development`; keep `main` stable. No deployment in this phase.

See [architecture and delivery gates](docs/architecture.md).

- [Phase 5: workers, trades and contractors](docs/phase-5.md)

- [Phase 6: daily Hajari, snapshots and muster reports](docs/phase-6.md)
