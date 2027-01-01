# Phase 4 — Company, client and site masters

## User flow
- Owner: /workspace/company — legal/firm name, proprietor, registered address, city, district, PIN, GST state, PAN, GSTIN, UDYAM number/category, signatory name, default GST and billing bank.
- /workspace/clients — create, search, filter, edit, archive and restore client identities and contacts. Client names are unique per company, including archived records; another company can use the same name. GST/PAN optional; state required. Client contact phone is an optional 10-digit Indian mobile.
- /workspace/sites — create, search/filter, edit, archive/restore. Site name/location, linked active client (optional for personal/internal sites), calendar start date, optional contract value, active/on hold/completed, default GST applicability. Archive does not delete a site or its relationships. An archived linked client can remain on an existing site; new association requires an active client.
- /workspace/team — owner can set existing staff to all sites or select assigned sites (maximum 5,000 explicit assignments). Assigned staff only see/update/archive their assigned site records with the relevant permissions. No selections = no site access. The Clients master is organization-wide and requires all-site client-view permission. Scoped staff can see the names (not tax/contact data) of clients linked to their visible sites. Changing client links requires company-wide client-view permission. No new email invitations are enabled by default.
- Mobile: main tabs and complete menu, responsive compact cards/forms, EN/GU translations and scoped master counts on dashboard.

## Database and integrity
- company_profiles: unique organizationId, owner-only writes, revision-based concurrency protection. Firm name is the legal billing header, separate from the display name managed in platform administration.
- clients: organizationId, immutable creator, updater, unique (organizationId,nameKey), archive and revision.
- sites: same tenant keys plus optional Client ref, IST calendar dates stored as YYYY-MM-DD, exact integer INR paise (up to 14 digits), archive and revision. Existing records are never hard-deleted.
- Each master mutation and tenant audit commit together; company document serializes mutations and plan quota checks. Server resolves session, tenant and permissions and re-checks membership/role in transaction. No sensitive profile/financial values in audit details.
- The read-only integrity checker checks profile/client/site organization and user references, same-company client links and **every** assigned site ID. Mongoose refs alone are not foreign-key constraints.
- New/restored non-archived sites during a current trial/paid subscription require its `sites` feature and capacity. All non-archived sites, including completed and on-hold, count. New membership acceptance or reactivation checks the current user's quota, including owner. Existing access is not silently revoked when plan limits shrink. No-current-period access remains unchanged because expiry policy is not finalized. Other feature flags are enforced as future modules are implemented.

## Private bank details
The rest of the company profile works without any extra configuration. Only setting/replacing a full billing account number requires a dedicated `COMPANY_DATA_ENCRYPTION_KEY`. Generate a separate 32-byte key locally, e.g. in Windows CMD:

```cmd
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Put the generated value in `.env.local` under `COMPANY_DATA_ENCRYPTION_KEY`, restart Next.js, and keep a secure backup. Never share the value or commit it. Do not reuse the administrator MFA key. AES-256-GCM with tenant-bound authenticated data protects the account number. The owner screen shows only last four digits; the server-side decrypt helper is provided for future authorized billing document generation. Tax IDs and other business fields are accessible only to authorized tenant roles. Key rotation/recovery and full release data governance are separate production tasks.

The GSTIN checksum, state/PAN consistency, PAN/PIN, UDYAM format and IFSC/account syntax are checked locally. No live government or bank verification, signature/stamp upload, tax computation, RA bill/PDF, construction payment or material inventory is part of Phase 4.

## QA
Run typecheck, lint, unit tests, production build and HTTP smoke. The existing disposable MongoDB replica-set workflow tests actual profile, client and site writes, encrypted bank storage, tenant isolation, invalid/stale/duplicate records, relationship integrity, archive/restore, capacity, concurrent site creation, member reactivation and scoped staff. User's development database is not used by CI. Local desktop/phone interaction and visual testing remains a separate acceptance step.
