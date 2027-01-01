# Phase 5 — Worker and contractor masters

## Workflow
- Open Workspace → Workers. Create or assign a non-archived site first. Add a worker with name, optional Indian mobile, standard or custom trade, default site, optional subcontractor, daily rate, optional OT rate, signed opening balance, joining date and notes. English/Gujarati labels use the existing Midnight Sapphire responsive shell. Search by name/mobile, filter by default site, trade and active status, and paginate.
- Eight standard trades are available immediately, without a seed job. Workspace → Trades & skills supports additional company-specific trade names, edit and archive/restore. Standard options have stable system codes; custom trade IDs are real tenant-scoped references.
- Workspace → Contractors is an optional subcontractor **contact directory** (firm/name, contact person, Indian mobile, notes). This is separate from the company's legal contractor/billing profile from Phase 4. It does not manage contracts, subcontractor invoices or payroll obligations.
- Workers can be updated, deactivated and reactivated; their identities and historical links are never hard-deleted. Site archiving is blocked while active workers reference it; deactivate/reassign those workers before archiving. An inactive worker can be edited to a valid new site before reactivation. Archived contractor/trade links can be retained but new assignments require active records.
- Only an owner or authorized all-site worker manager can create/edit/archive directory entries or change a worker's contractor association. Assigned staff with worker permissions see only workers at their assigned default sites; they can use company trade labels, see names of contractors already linked to visible workers, and create a direct worker in an authorized site. Moving a worker requires access to both old and new sites. No contractor contact list is exposed to scoped staff.
- The existing worker-view permission includes worker contact, rates and opening balance at permitted sites; worker-create/update allow financial master-field editing. Assign these permissions deliberately, separate from future attendance-only and payroll-post permissions. Current trial/paid plans must include the workers feature for writes/reactivation, except deactivation/archive; read access remains for existing data. No worker-count cap is invented; subscription expiry policy remains unchanged.

## Data and financial foundation
- New MongoDB collections: `workers`, `worker_trades`, `contractors`. Each has immutable organization ID and creator, updater, revision, timestamps. Workers reference a same-company Site and optionally a custom WorkerTrade and Contractor. Company directory normalized names are unique including archived entries. Workers can share names or phone numbers (these are not legal identity identifiers); the create-request UUID has a unique per-tenant index to stop accidental duplicate submission of a request.
- Monetary amounts use exact integer INR paise, no binary floating point parsing. Daily wage positive, OT nonnegative, both up to ₹99,999,999.99. Default OT is nearest whole rupee of daily wage ÷ 8, half-up, per SRS. Explicit zero OT is allowed. Existing OT is retained on edit unless cleared or changed. Opening balance is signed (positive payable, negative advance, 0 none), up to ±₹9,999,999,999.99. This is an initial carry-forward value, not a current payroll balance or ledger posting.
- Changes use validated server actions and same-company transactional checks. Company mutation lock serializes worker assignment, site archive, role and member changes; revision checks prevent stale writes. Audits record action, IDs/revision, no worker phone, notes or wage values. The integrity checker detects all dangling and cross-company worker/site/trade/contractor links and active workers at archived sites.
- No wage generation, attendance rate snapshots, date range payroll, payments, transfers, contractor settlement or cash-out entries yet. The next implementation must persist historical rates when marking attendance, prevent changing initial opening balance once financial history exists except approved adjustment, preserve historical attendance site independent of current default site, and atomically link payments to Khatabook. Cross-site daily attendance rule remains undecided.

## QA
```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run smoke
```
CI uses its dedicated disposable MongoDB replica set for actual records, duplicate request prevention, decimal validation, stale records, plan flags, archive/restore, scoped staff, cross-company link denial, intentional test corruption/restore, relationship checking and production authenticated HTTP. The development Atlas database is not changed by CI. Physical mobile and browser form-interaction acceptance, load testing, full launch hardening, payroll and ledger remain future work.
