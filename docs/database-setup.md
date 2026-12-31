# SiteLedger database setup

Each environment has a distinct database and database user. Use siteledger_dev in development, siteledger_test for isolated automated integration tests, and siteledger_prod only for the production deployment. The application and admin bootstrap explicitly pass the configured database name to Mongoose; missing or unexpected names fail closed. Schema collections remain shared within each environment and company data is tenant-scoped by organization ID, not by a separate database per company.

## Atlas development access

1. In Network Access, add only the actual public outbound IP of the developer machine or application server (a single IP or /32 CIDR). If the current IP is already active, no duplicate entry is needed. Do not add 0.0.0.0/0. Use a temporary access entry for temporary testing.
2. In Database Access, use a dedicated database user with the built-in readWrite role scoped to siteledger_dev. Do not grant atlasAdmin or write access to all databases. Use separate users for testing and production.
3. Copy .env.example to the ignored .env.local. Set MONGODB_URI to the private connection string, MONGODB_DB_NAME=siteledger_dev. The standard Atlas connection string may keep authSource=admin; authentication source is separate from the application database. Do not add Markdown escaping backslashes to hostnames. Rotate any previously exposed password.
4. Run npm run db:check from the project root. This authenticates and pings the selected database without writing records or printing the URI. A successful ping does not prove write permissions, schema index creation or transaction behavior.
5. Configure the remaining SMTP and admin bootstrap parameters as described in admin-setup.md. The application writes collections as needed; no manual collection creation is required.

Live connection and transaction integration testing is still required. The agent execution environment cannot resolve the provided Atlas hostnames; its public egress IP is not verified. IP allowlisting cannot resolve an execution-environment DNS/network restriction.
