# Phase 3 — Platform administration and SaaS billing

## Operation
1. Use the existing operator bootstrap and authenticator MFA (see admin-setup.md). No SMTP needed for the admin login.
2. In /admin/plans create a plan with exact INR monthly/yearly prices, site/user limits, optional trial days (0 disables), and feature selections. No default prices are seeded.
3. /admin/companies lists companies with name/status filters; open a company to see users and roles, update name or status with reason, start an eligible trial, or record a payment. The owner can also submit a manual payment at /workspace/subscription.
4. A payment records an external UPI, bank transfer, cash receipt or cheque reference, date, amount, plan version and optional note. Independently confirm cleared funds outside SiteLedger; no payment gateway, no online charge and no automatic bank verification. Proof file upload and reconciliation/refunds are not included.
5. Review the pending record in /admin/payments with a required verification/rejection note. Approval alone creates a paid period and activates a pending company. Rejection leaves the subscription unchanged. Suspended companies cannot be approved until restored. Admin may review a payment they recorded manually, because a separate approver policy was not requested.
6. /admin/subscriptions tracks current, scheduled, expired and historical periods; owners see their current plan and their recent payment/period histories. Company status (pending/active/suspended) is separate from date-based expiry. No automatic lockout, payment collection, trial email or reminder.
7. Trial is admin-triggered, opt-in via plan trial days, once per company before its first subscription/payment awaiting approval. Renewals and plan changes start at the later of approval time or latest period end, preserving previously granted days; monthly/yearly cycles use IST calendar dates with month-end clamp. There is no prorated plan switch or refund in this iteration.
8. Public password-only registration is unchanged. Admin invitations and password recovery remain paused without email (see email-policy.md). Never mark an unverified identity verified.

## Data model and invariants
- subscription_plans: normalized unique name, current version, exact integer paise (up to 14 digits), active/archived, metadata and limits. Edit and archive increment version; old records retain the complete plan snapshot. Archived plans are unavailable for new payments/trials.
- subscription_payments: organization, plan snapshot, cycle, paid amount, globally unique pending/approved method+reference, external paid date, submitter and immutable review history. One pending payment per company (partial unique index). Rejected reference can be resubmitted for a new review, never overwriting the old record.
- subscription_periods: organization, immutable time range, plan snapshot and trial/paid kind; single trial per company; one paid period per approved payment (unique partial indexes). No delete or edit action. Date state computed at read time. Company billingRevision is a transaction serialization field, not a billing balance.
- Approval, company activation, period creation and audit are atomic; concurrent same-payment approval cannot double-activate. Review handles previously submitted plan terms even after plan edit/archive. Company status changes are audited.
- Server-side owner checks and admin MFA session checks on every action. New writes cannot rely on client-supplied price, role or tenant. Admin read scope is company metadata, owner/member list, subscription and payment records, not construction ledger data.
- Plan limits/features are snapshotted terms, **not feature enforcement yet**. Enforce them in future site/user/business modules after limits policy is decided. Expiry enforcement is separately pending client confirmation.
- Existing database names and data unchanged. Explicit index initialization creates new collections/indexes after connection. No seed or migration deleting production data.
- Subscription data is separate from construction Khatabook, RA billing, or payroll.

## QA
npm run typecheck; npm run lint; npm test; npm run build; npm run smoke.
Use the existing disposable replica-set GitHub workflow for actual DB integration: auth regression, invalid input, admin/owner authorization, trial uniqueness, pending uniqueness, concurrent approval, snapshot price, suspension, rejection/retry, renewal, archive, and relation checks. Never run integration against a populated dev/production database.


## Local smoke walkthrough (development only)

After pulling the latest `development` branch, stop the dev server and run `npm run db:check`. If no platform admin exists, run `npm run admin:setup` locally (see [administrator setup](admin-setup.md)); keep secrets private. Start `npm run dev` and open `/admin/login`. Use a separate browser profile or private window for the company owner login so admin and owner sessions do not replace each other.

- Create a clearly labelled demo plan in `/admin/plans`, e.g. monthly ₹999, yearly ₹9,999, trial 7 days, site limit 5, user limit 10 and selected features. No plans or prices are automatically seeded.
- Register a new demo company with a separate email at `/register`, then sign in normally at `/login`. No SMTP is needed.
- Confirm that the company appears under `/admin/companies`. Open its record and start the trial. Confirm the dates on the owner subscription screen.
- In the owner session, select the demo plan and monthly period, use the exact demo price and a unique synthetic reference such as `DEV-QA-001` (choose a new reference for each run); submit the entry as **test data only**. Do not send real money. In admin, verify the record is pending and approve it with a note explicitly identifying the simulated QA payment. Confirm the paid period starts after trial end. Check that a repeat approval cannot create another period.
- Repeat with a rejected demo payment, and verify suspension blocks workspace access while restoration restores it. Run `npm run db:integrity` against the configured development application database (read-only).
- Check the English/Gujarati switch and new screens at desktop and phone widths. This is local visual and interaction acceptance, separate from the automated isolated MongoDB suite.

Keep demo records in the development database only; do not run this walkthrough in production or mistake simulated payments for actual money received.
