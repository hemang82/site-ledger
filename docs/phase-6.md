# Phase 6 — Daily Hajari

## User flow
- Workspace → Hajari: IST business date (today or past, valid calendar days), previous/next/today navigation, optional authorized site filter, 50 rows per page, P/H/A touch buttons, OT (0–16 hours, step 0.5), remarks, editable actual site, live wage preview and explicit Save changes.
- The saved summary shows present/half/absent counts and earned wage across the full authorized site filter, not only a page. Unmarked is distinct from absent. Blank rows are current active workers whose joinedOn is on/before selected date, with no mark anywhere for that day. Saved records appear by their **actual attendance site**, independent of worker transfers, current active status or site archiving. There is no hard-delete/unmark action in this phase; corrections are audited updates.
- Mark all unmarked present uses the entire authorized filter and writes P with 0 OT. Copy previous day only fills unmarked eligible current workers with a saved previous-day mark at their current default site; copies status/OT, not remarks, and uses current rates. Neither bulk action overwrites saved records. More than 500 eligible rows is rejected before writes; narrow the site filter or save individual pages. Bulk confirmation and dirty-sheet protection are included.
- A single record per worker per company per day, per SRS unique(date, worker_id). Optional override requires both source/default site and target site permissions on creation. Correction/transfer of a saved row requires update/view of the old and new actual site; an archived historical site can retain a correction but cannot be a new target. Split days across multiple sites are not implemented without client confirmation.

## Precision and history
- The attendance collection references company, worker, actual site, actor and immutable date. Unique company/date/worker index; site/date and worker/date indexes. Immutable worker name, worker revision, daily/OT rate snapshots captured when first saved. Current master revision must match preview for new manually saved marks; changing a master afterwards cannot rewrite historical rates. Backdated first-time marks use **current** master rates (not an inferred historical rate). Existing marks can be corrected without changing the original rates. No rate history before first attendance; verify any backdated rate with the client.
- Wage = round-half-up once to a paise of `(P=1, H=0.5, A=0) × dailyRate + OT hours × otRate`. Integer paise and integer half-hours, no binary rounded financial arithmetic. Absent has zero base wage; OT if explicitly entered is included as specified by SRS. Database validates calculated wage; totals use decimal aggregation/BigInt. Wage is earned amount only, not payroll net/paid balance.
- Row revisions avoid stale writes. A batch commits entirely or rolls back. The same company document lock serializes attendance, worker changes, site changes and membership/roles. All permission, active worker/eligible date, plan feature, and same-company reference checks occur on server. Audit events capture previous/new status, site, OT and revision (no personal remark text). New marks and historical correction preserve worker/site relationships. Worker opening balance and joining date are protected after historical attendance: balance cannot be silently changed and joining cannot move after first mark. Worker master rate edits are still allowed for future marks.

## Access and reports
- attendance.view + attendance.create/update as appropriate, independent of worker master grants. Site-scoped roles see actual-site historical records and authorized unmarked workers only. Attendance view includes earned wage/rate information but not worker phone/opening balance, bank accounts or payroll payments. Attendance-specific daily/monthly reports additionally require reports.view. Explicit CSV and print/PDF buttons require reports.export; CSV endpoint enforces the same checks and never caches private content. Browser print is the print-to-PDF path (no dedicated PDF generator in this phase).
- The current trial/paid snapshot must contain attendance for mutations. Existing marks remain readable with view permissions; no-current-period behavior is unchanged pending expiry decision.
- Daily report includes name, site, status, OT, snapshot rates, wage and remark. Monthly muster shows actual saved marks (blank ≠ absent), P/H/A counts, OT and total earned wages by worker, with calendar-correct 28–31 columns. Actual site filter is applied before aggregation. CSV escapes quotes and spreadsheet formula prefixes. Report cap: 15,000 marks / 1,000 workers; narrow date/site instead of silently truncating. Print-friendly landscape layout.
- Payroll period balances, Upad/Paghar payment, WhatsApp slip, finalized payroll locking/reversals, PDF generator, device interaction/print visual acceptance and load testing are still pending. Cross-site splitting and archived-day corrections after payroll posting require explicit business policy.

## QA
```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run smoke
```
The existing isolated replica-set CI runs actual auth, billing, master and Hajari server actions, unique requests/concurrency, permission boundaries, site overrides, snapshots, opening-balance locks, invalid/bulk inputs, rollback, integrity corruption detection and production SSR/CSV checks. Never uses the customer's Atlas database.
