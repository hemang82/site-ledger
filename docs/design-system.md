# SiteLedger — Midnight Sapphire

Approved brand theme: primary #1D4ED8, sidebar #0B1426, background #F4F6FA, surface #FFFFFF, text #17243B, accent #E8EEFF.

Use the CSS tokens in globals.css for future pages and components; do not introduce screen-specific brand colors. Browser/PWA metadata uses src/lib/theme.ts and the app icon matches the primary. The theme test detects drift. Semantic colors remain independent: green for success and receipts, red for errors and expenses, amber for pending/retention warnings. The current workspace highlights the active route on desktop and mobile using aria-current. No auth or tenant permissions were changed.

The /preview route remains an isolated, read-only view using sample information. Business dashboards are not implemented yet. Light theme is the current approved implementation; dark-mode variants are future scope.
