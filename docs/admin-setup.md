# Platform administrator setup (development)

**Current policy (1 January 2027):** ordinary registration/sign-in does not require email. Dedicated operator bootstrap and MFA still apply to Super Admin. Email invitation issuance and acceptance are paused by default. See email-policy.md.


Use a dedicated development database on a MongoDB replica set and a test SMTP server. Configure APP_URL, MONGODB_URI, MONGODB_DB_NAME, SMTP_URL and MAIL_FROM in the private local environment. No credentials are supplied in this repository.

## Bootstrap (operator only)

1. Generate a random 32-byte key with a trusted local secret generator (for example, `openssl rand -base64 32`) and store as ADMIN_MFA_ENCRYPTION_KEY. Keep this runtime key in a secret manager; losing it prevents verification of existing administrator authenticator secrets.
2. Generate a random 20-byte Base32 authenticator seed locally, for example using Python's `base64.b32encode(secrets.token_bytes(20)).decode()`. Store it only in the operator's private configuration as ADMIN_BOOTSTRAP_TOTP_SECRET. Register the same seed manually in a trusted authenticator using time-based SHA-1, 6 digits, 30-second period.
3. Set ADMIN_BOOTSTRAP_EMAIL to a dedicated administrator email and ADMIN_BOOTSTRAP_PASSWORD to a unique strong password of at least 16 characters.
4. Run `npm run admin:bootstrap`. This creates a new platform administrator only; it refuses to promote or overwrite existing accounts.
5. Remove bootstrap email/password/seed variables after creation. Keep the encryption key configured securely. Do not paste credentials, seeds or keys into GitHub or logs.
6. Visit /admin/login and enter the dedicated password and current authenticator code. Normal /login does not grant platform access. The platform session expires after eight hours. TOTP replay protection prevents reuse of a previously accepted time step.

## Company onboarding

/admin/companies lists companies and permits issuing or revoking owner invitations. A recipient with a new account chooses their own password; an existing account must sign in as the verified invited email. Acceptance creates a pending company, owner membership and an audit event together. One owned company per user is enforced. The platform administrator is not granted access to construction or financial records.

Plans, subscription approval and activation are not implemented. The expiry policy is still undecided. Administrator recovery and key rotation need an explicit operator procedure before production; normal password reset intentionally cannot reset administrators.

## Verification

Typecheck, ESLint, 20 unit tests across 5 files, production build and HTTP smoke tests passed. MFA unit tests verify a known TOTP test vector, expiry window and encrypted-secret authentication. The temporary MongoDB process could not start in this execution environment, and actual development database/SMTP credentials have not been configured. End-to-end MFA, onboarding, email verification, reset, invitation, concurrency and cross-tenant tests remain required. Do not deploy or regard this increment as production sign-off.
