# SiteLedger database setup

Each environment has a distinct database and database user. Use siteledger_dev in development, siteledger_test for isolated automated integration tests, and siteledger_prod only for the production deployment. The application and admin bootstrap explicitly pass the configured database name to Mongoose; missing or unexpected names fail closed. Schema collections remain shared within each environment and company data is tenant-scoped by organization ID, not by a separate database per company.

## Atlas development access

1. In Network Access, add only the actual public outbound IP of the developer machine or application server (a single IP or /32 CIDR). If the current IP is already active, no duplicate entry is needed. Do not add 0.0.0.0/0. Use a temporary access entry for temporary testing.
2. In Database Access, use a dedicated database user with the built-in readWrite role scoped to siteledger_dev. Do not grant atlasAdmin or write access to all databases. Use separate users for testing and production.
3. Copy .env.example to the ignored .env.local. Set MONGODB_URI to the private connection string, MONGODB_DB_NAME=siteledger_dev. The standard Atlas connection string may keep authSource=admin; authentication source is separate from the application database. Do not add Markdown escaping backslashes to hostnames. Rotate any previously exposed password.
4. Run npm run db:check from the project root. This authenticates and pings the selected database without writing records or printing the URI. A successful ping does not prove write permissions, schema index creation or transaction behavior.
5. Configure the remaining SMTP and admin bootstrap parameters as described in admin-setup.md. The application writes collections as needed; no manual collection creation is required.

Live connection and transaction integration testing is still required. The agent execution environment cannot resolve the provided Atlas hostnames; its public egress IP is not verified. IP allowlisting cannot resolve an execution-environment DNS/network restriction.

## Relationship audit and integration gate

- `npm run db:integrity` checks the selected database with read-only aggregations. It reports counts of missing references, incorrect owner membership, missing staff roles, platform-admin company membership, and cross-tenant role assignments. Zero findings on an empty database is not proof of correctness.
- `npm run test:integration` runs actual server actions against real MongoDB with simulated Next.js cookie/redirect/cache and captured mail. Configure SITELEDGER_TEST_MONGODB_URI privately in .env.local using a separate test-only database user with readWrite access to siteledger_test. The suite explicitly selects siteledger_test, requires a replica set (or sharded deployment), and refuses a database with existing collections. It does not drop or clear existing databases. Run on an exclusive disposable test environment; synthetic test records remain for inspection. A new empty test environment is required for each run.
- The suite covers public registration/verification/login, duplicates, actual transaction rollback, cross-tenant role/organization rejection, staff invite/acceptance, reset/session revocation, admin MFA and owner onboarding, and deliberate cross-tenant fixture corruption detection. Mail delivery itself is not tested. Only run with an isolated test cluster/user, not a production connection string.
- Mongoose references describe relationships and aid population; they are not database-enforced foreign keys. Server actions enforce same-tenant and existence checks and use transactions. Future Sites and financial collections require their own checks.

## Database QA without SMTP

SMTP delivery is deliberately deferred. The integration suite captures verification/reset/invitation tokens only in the test process. The production application still requires real email verification and credentials; no bypass or demo login has been added.

On development pushes, the Database QA GitHub Actions workflow is configured to start a disposable single-member MongoDB 8.0 replica set with port bound to the CI runner loopback. It runs the real connection check, actual server-action integration suite and read-only relationship audit, followed by a build and smoke test. It requires no Atlas credentials or SMTP secrets and never deploys. See the Actions tab for the run result; adding the workflow does not establish that the run succeeded. A passing disposable CI run also does not prove Atlas connectivity.

For manual testing without Actions, use the separate test user and SITELEDGER_TEST_MONGODB_URI as above. The expected final fixture is 5 users, 3 companies, 4 memberships and 2 custom roles, with zero integrity violations. No credentials or email tokens are printed.

As of 1 January 2027, the client has paused email authentication by default. Leave EMAIL_AUTH_ENABLED=false (or unset); SMTP_URL and MAIL_FROM may be empty. The integration suite explicitly exercises the optional email path with a captured transport, then the default password-only path with no SMTP settings. The password-only flow does not create verification tokens or mark accounts verified.
