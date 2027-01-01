# Platform administrator setup (development)

**Current policy (1 January 2027):** ordinary registration/sign-in does not require email. Dedicated operator bootstrap and MFA still apply to Super Admin. Email invitation issuance and acceptance are paused by default. See email-policy.md.


Use a dedicated development database on a MongoDB replica set without SMTP unless email auth is explicitly enabled. Configure APP_URL, MONGODB_URI and MONGODB_DB_NAME in the private local environment. No credentials are supplied in this repository.

## Recommended: guided setup on your development computer

1. Ensure `.env.local` has the existing MongoDB URI and `MONGODB_DB_NAME=siteledger_dev`. Stop the running development server and run `npm run db:check`.
2. Run `npm run admin:setup` in a private Windows CMD/PowerShell or other interactive terminal. This command is for the first platform administrator only; it refuses a production/test database, an existing platform admin, or reusing an existing company user's email.
3. Enter a separate admin email and a unique password of 16–128 characters. Password fields do not echo. No email or SMTP connection is required.
4. In a trusted authenticator app choose manual key entry (time-based, 6 digits, 30 seconds, SHA-1). Enter the private setup key shown only during local enrollment. Enter the current code in the setup command. Never paste the seed, password or code into chat or logs.
5. Type `CREATE` to confirm. If no MFA encryption key exists, the command safely saves a random 32-byte key in `.env.local` without changing MongoDB or unrelated settings. A configured key is reused, never replaced. Password and TOTP seed are not saved to the environment file. A successful insert creates the dedicated admin and an audit event in one replica-set transaction.
6. Keep `.env.local` and a secure backup of the MFA encryption key private; never commit it. Clear the visible local enrollment key from the terminal. Start `npm run dev` and visit http://localhost:3000/admin/login with the new admin email, password and a current authenticator code.

If setup reports an existing admin, stop and use the existing admin login. It does not reset or promote accounts. Keep the existing encryption key. Fix any conflicting shell or `.env.development.local` settings first. If a previous process crashed and left `.env.admin-setup.lock`, delete only that stale lock after verifying that setup is not running. If the final database transaction fails after the key was saved, keep the key and retry; the command checks for an existing administrator before writing. The guided command is not an administrator recovery workflow.

## Advanced bootstrap (operator only)

1. Generate a random 32-byte key with a trusted local secret generator (for example, `openssl rand -base64 32`) and store as ADMIN_MFA_ENCRYPTION_KEY. Keep this runtime key in a secret manager; losing it prevents verification of existing administrator authenticator secrets.
2. Generate a random 20-byte Base32 authenticator seed locally, for example using Python's `base64.b32encode(secrets.token_bytes(20)).decode()`. Store it only in the operator's private configuration as ADMIN_BOOTSTRAP_TOTP_SECRET. Register the same seed manually in a trusted authenticator using time-based SHA-1, 6 digits, 30-second period.
3. Set ADMIN_BOOTSTRAP_EMAIL to a dedicated administrator email and ADMIN_BOOTSTRAP_PASSWORD to a unique strong password of at least 16 characters.
4. Run `npm run admin:bootstrap`. This creates a new platform administrator only; it refuses to promote or overwrite existing accounts.
5. Remove bootstrap email/password/seed variables after creation. Keep the encryption key configured securely. Do not paste credentials, seeds or keys into GitHub or logs.
6. Visit /admin/login and enter the dedicated password and current authenticator code. Normal /login does not grant platform access. The platform session expires after eight hours. TOTP replay protection prevents reuse of a previously accepted time step.

## Company onboarding

/admin/companies lists companies and permits issuing or revoking owner invitations. A recipient with a new account chooses their own password; an existing account must sign in as the verified invited email. Acceptance creates a pending company, owner membership and an audit event together. One owned company per user is enforced. The platform administrator is not granted access to construction or financial records.

Phase 3 adds company management, plans, trial activation, manual payment review, and paid subscription periods. See [Phase 3 operations](phase-3.md). The expiry policy is still undecided. Administrator recovery and key rotation need an explicit operator procedure before production; normal password reset intentionally cannot reset administrators.

## Verification

Run the isolated database QA workflow and check the current commit results. The Phase 2 integration suite covers MFA and owner onboarding with simulated mail; Phase 3 extends real database checks. Do not deploy or regard automated tests as production sign-off.
