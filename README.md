# SiteLedger

India-focused construction management SaaS — Next.js App Router, TypeScript, MongoDB/Mongoose and Tailwind CSS.

## Development status
Phase 2 implementation and verification in progress; Phase 3 platform administration foundation started. Public landing, English/Gujarati auth and workspace layouts, email verification, password reset with session revocation, workspace switching, owner-only role creation/editing, invitation and staff assignment/deactivation flows are implemented in code. No financial modules or subscription activation are implemented. PWA manifest is preliminary, not a verified installable PWA.

## Run
Node.js 22+ and npm are required.
1. `npm ci`
2. Copy `.env.example` to `.env.local` and configure a dedicated MongoDB replica set (Atlas works), explicit MONGODB_DB_NAME=siteledger_dev, APP_URL and SMTP credentials. Run `npm run db:check` to verify the selected database connection. See [Atlas database setup](docs/database-setup.md). Never commit secrets.
3. `npm run dev` and open http://localhost:3000. The public, read-only `/preview` route shows the workspace layout with explicitly labeled sample data; it never bypasses authentication.
4. `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then `npm run smoke`.
5. For live relationship verification run `npm run db:integrity`. Run `npm run test:integration` against a fresh isolated test database (see [database setup](docs/database-setup.md) and [QA status](docs/phase-2-qa.md)).

Registration creates a pending organization, one owner membership and a verification token. Without SMTP registration fails closed. Verify via email and sign in. The workspace displays an explicit setup-pending state. Role definitions can be created and edited, and owners can invite staff or update member access. Staff invitations grant all-site scope subject to role permissions; individual site assignment requires the Sites module. Dedicated platform-admin sign-in with authenticator MFA, company-owner email invitations, a real-data admin overview and onboarding audit events are implemented in code. Subscription entitlement and live database integration testing remain pending. See [admin setup](docs/admin-setup.md). No real payment can be posted yet.

## Branch policy
All development occurs on `development`; keep `main` stable. No deployment in this phase.

See [architecture and delivery gates](docs/architecture.md).
