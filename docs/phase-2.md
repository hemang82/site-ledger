# Phase 2 — Authentication, multi-tenancy and access management

**Current policy (1 January 2027):** client approved password-only registration/sign-in by default. The previously implemented email-based workflows below are paused and only available with explicit EMAIL_AUTH_ENABLED=true. See email-policy.md.


## Implemented increment
- Responsive auth layout, workspace sidebar, mobile bottom navigation and a public, isolated read-only overview preview at /preview.
- Password-reset request and one-use, 30-minute reset token digest. Update password and delete sessions together in MongoDB transaction; authentication version prevents old credentials racing a reset from creating usable sessions.
- Owner-only invitation issuance, replacement and revocation, 48-hour expiry; accept into the invited organization only. A new identity can be created only via possession of the invite token; existing identities must sign in as the invited verified email. Acceptance is transactional.
- Tenant selection is a server-validated cookie preference; workspace switching rechecks active membership and company status. Owner/team mutations additionally validate the submitted organization matches the current workspace.
- Custom roles create/edit, allowlisted permissions, staff role assignment and activation/deactivation; prevent changing owner membership. Owner-only management permissions are not delegable. Staff with team.view can view their tenant's team.
- Design preview uses labeled sample data with no authorization bypass or business mutation.

- Dedicated platform-admin sign-in requires password and TOTP; admin sessions expire after eight hours and a TOTP step cannot be reused. Normal sign-in and email password recovery do not grant admin access.
- Platform administrators may issue, replace or revoke a company-owner invitation for an email. The recipient chooses their own password (or signs in with a verified existing account); the pending company and owner membership are created transactionally upon acceptance. Admin onboarding events use a separate audit stream.
- Public email verification requires the original signup password as well as the one-time email token.

- Shared server input checks, Mongoose document validators and explicit refs; registration verification token creation is atomic with owner/company creation. Read-only DB relationship audit and dedicated real MongoDB integration suite are available. See [Phase 2 QA](phase-2-qa.md).

## Outstanding before sign-off
MongoDB replica-set and SMTP credentials are not configured; full registration, reset, invitation, concurrent session/role changes and cross-tenant integration tests must be run against an isolated database. Live admin MFA and owner onboarding flows must also be tested. Network/IP abuse controls, admin account recovery/key rotation procedures, explicit site assignment, fully localized permission names and subscription entitlement remain pending. Expiry policy remains undecided. No business posting endpoints were added.

Existing memberships with assigned-only scope stay restricted. New invitations use all-site scope as explicitly indicated in the form; fine-grained site allocation is planned for the Sites module. All owner delegation is intentionally owner-only until the customer approves a delegated administration policy.

Do not deploy until integration, security, visual/accessibility and client UAT gates pass.
