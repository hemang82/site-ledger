# Phase 2 — Authentication, multi-tenancy and access management

## Implemented increment
- Responsive auth layout, workspace sidebar, mobile bottom navigation and a public, isolated read-only overview preview at /preview.
- Password-reset request and one-use, 30-minute reset token digest. Update password and delete sessions together in MongoDB transaction; authentication version prevents old credentials racing a reset from creating usable sessions.
- Owner-only invitation issuance, replacement and revocation, 48-hour expiry; accept into the invited organization only. A new identity can be created only via possession of the invite token; existing identities must sign in as the invited verified email. Acceptance is transactional.
- Tenant selection is a server-validated cookie preference; workspace switching rechecks active membership and company status. Owner/team mutations additionally validate the submitted organization matches the current workspace.
- Custom roles create/edit, allowlisted permissions, staff role assignment and activation/deactivation; prevent changing owner membership. Owner-only management permissions are not delegable. Staff with team.view can view their tenant's team.
- Design preview uses labeled sample data with no authorization bypass or business mutation.

## Outstanding before sign-off
MongoDB replica-set and SMTP credentials are not configured; full registration, reset, invitation, concurrent session/role changes and cross-tenant integration tests must be run against an isolated database. Admin-created organization onboarding, MFA, network/IP abuse controls, explicit site assignment, fully localized permission names and subscription entitlement remain pending. Expiry policy remains undecided. No business posting endpoints were added.

Existing memberships with assigned-only scope stay restricted. New invitations use all-site scope as explicitly indicated in the form; fine-grained site allocation is planned for the Sites module. All owner delegation is intentionally owner-only until the customer approves a delegated administration policy.

Do not deploy until integration, security, visual/accessibility and client UAT gates pass.
