# SiteLedger

India-focused construction management SaaS — Next.js App Router, TypeScript, MongoDB/Mongoose and Tailwind CSS.

## Development status
Foundation only. Public landing, English/Gujarati language switching, email/password registration and verification, opaque database-backed sessions, owner/member/role schemas, owner-only custom role creation and organization-scoped authorization primitives are implemented. No financial modules or subscription activation are implemented. PWA manifest is preliminary, not a verified installable PWA.

## Run
Node.js 22+ and npm are required.
1. `npm ci`
2. Copy `.env.example` to `.env.local` and configure a dedicated MongoDB replica set (Atlas works), APP_URL and SMTP credentials. Never commit secrets.
3. `npm run dev` and open http://localhost:3000.
4. `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then `npm run smoke`.

Registration creates a pending organization, one owner membership and a verification token. Without SMTP registration fails closed. Verify via email and sign in. The workspace displays an explicit setup-pending state. Role definitions can be created; staff invitation, role assignment, editing and platform-admin onboarding are subsequent work. No real payment can be posted yet.

## Branch policy
All development occurs on `development`; keep `main` stable. No deployment in this phase.

See [architecture and delivery gates](docs/architecture.md).
