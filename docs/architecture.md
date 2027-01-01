# SiteLedger architecture and delivery gates

**Client decision (1 January 2027):** email verification/SMTP is off by default. Email is only a login identifier; email password reset and invitations are deferred. See email-policy.md.


## Confirmed decisions
Multi-company paid SaaS; one company per owner; public and platform-admin registration; dynamically configurable roles and site scopes; admin-controlled trial; manual subscription payment with approval; expiry policy undecided; manual construction payment records only; responsive web plus PWA, online only; English and Gujarati. Use Next.js App Router, TypeScript, Mongoose and MongoDB replica-set transactions instead of the SRS's PostgreSQL design.

## Foundation
- Public, auth and protected workspace routes. Server actions for mutations; protected pages resolve current DB session, active membership and tenant role on server. Never trust a submitted organization ID.
- One user per normalized email, one company per owner enforced by unique indexes. Pending company can only carry out onboarding in this phase, not business payments. Staff can be invited to other companies and switch among active memberships; one owned organization per user remains enforced.
- Opaque random 256-bit session tokens; only SHA-256 digests at rest; HttpOnly, SameSite=Lax cookies, Secure in production. Passwords salted scrypt. Verification tokens expire in one hour and are consumed transactionally. Rate limits per normalized account and global fixed windows are preliminary and need IP-aware edge limits before launch.
- Role permissions are selected from a centrally defined catalog. Role definition writes are restricted to the owner and audited atomically. Role editing, member assignment/deactivation, invitation issuance/revocation/acceptance and workspace switching are implemented in code. Owner-only role changes cannot be delegated. Role permissions are resolved on every request; staff with team.view may read their current team. Site Master and owner-managed site-scoped assignments are implemented in Phase 4 for existing members. Dedicated platform-admin password + TOTP sign-in, separate eight-hour MFA sessions and recipient-controlled owner onboarding invitations are implemented. These are not company-data privileges; live integration testing remains required.
- MongoDB replica set is required. Keep secrets out of source and logs. Separate test, staging, and production databases.
- Server-rendered sensitive routes are dynamic; no offline cache of private data. Manifest is only the first PWA step. Add icons of required sizes, installation checks and network-failure UX before release.

## Next delivery increments
1. Complete authentication verification and hardening: password reset, session rotation/revocation, invitations, organization switching, admin-owner onboarding and admin MFA implemented; abuse controls and integration tests against an isolated replica set remain.
2. Platform admin and subscription plans, manual payment proof review, atomic activation, immutable plan snapshots, configurable expiry policy. Expiry behavior must be confirmed before enforcing it.
3. Company profile, client and site masters, assigned-site permissions, current subscription site/user capacity implemented in Phase 4. Phase 5 adds worker, standard/custom trade and optional subcontractor masters, site-scoped access and exact rate/opening-balance paise. Account and BOQ masters remain pending. Financial permissions and tenant/site scoping in every repository and API.
4. Khatabook transaction header + ledger postings with deterministic Decimal128/Decimal.js arithmetic. Opening/current balance reconciliation; self transfers excluded from income/outflow KPIs; idempotency, audited reversal subject to approval.
5. Phase 6 implements Hajari P/H/A + OT, one mark per worker/day with authorized actual-site override, historical rate snapshots, bulk marking and daily/monthly reports. Period payroll opening balances, linked Upad/Paghar Cash Out in one transaction, WhatsApp slips remain future.
6. Measurement sheet and RA bills: dimension precision, unit enforcement, immutable snapshots, separate taxable vs gross cumulative totals, configurable GST, TDS and retention, client receipt Cash In, accurate PDF and Excel exports. Actual workbook and CA validation needed.
7. Dashboard, reports, exports, receipt storage, full EN/GU translation, responsive QA, PWA, security and deployment readiness.

## Unresolved business logic
Subscription expiry access; multi-site split per worker/day (current SRS single mark with site override); overdraft policy; finalized billing corrections and reversals; cumulative vs period billing; statutory tax treatment; retention releases. No implementation should silently choose financially material rules.

## Tests / launch gates
Unit tests cover credential hashing/validation, token representation and core permissions. Integration and end-to-end tests with real ephemeral test MongoDB and test email provider still required; do not treat unit coverage as proof of isolation, financial accuracy or production readiness.
