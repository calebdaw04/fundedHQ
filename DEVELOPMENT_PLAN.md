# FundedHQ — Development plan

_Last updated: 2026-12-01 (Milestone 6)_

FundedHQ is a prop firm account management platform for futures day traders. This plan tracks the six build milestones, what is done, how it was checked, and what is known to be incomplete.

## Status at a glance

| Milestone | Scope | Status |
|---|---|---|
| 1 | Project setup, design system, landing page, navigation, interactive demo | **Done** — built and checked locally by the owner |
| 2 | Supabase schema, authentication, onboarding, persistent accounts | **Code done** — `npm run check` and `npm run build` pass locally (2026-12-01); needs a Supabase project to try end to end |
| 3 | Drawdown engine, payout calculator, consistency tracker, unit tests, firm rules | **Done** — engine, Firm Rules page, admin rule editor and templates; `npm run check` (171 tests) and `npm run build` pass locally (2026-12-01) |
| 4 | Trading calendar, expenses, analytics, CSV imports | **Done** — `npm run check` (160 tests) and `npm run build` pass locally (2026-12-01); import against Supabase to be tried |
| 5 | Stripe billing, entitlements, notifications | **Done** — `npm run check` (186 tests) and `npm run build` pass locally (2026-12-01); account-limit migration applied in Supabase; Stripe test mode and Resend still to be tried with real keys |
| 6 | Admin dashboard, security review, end-to-end tests, deployment prep | **Done** — `npm run check` (187 tests) and `npm run build` pass locally (2026-12-01); CI green (lint, types, unit, build, database, 82 browser tests on desktop and mobile). Not deployed |

## How the first sessions were verified

The first build environment had **no access to the npm registry**, so packages could not be installed. What that meant:

| Check | Result |
|---|---|
| Engine unit tests (94) | **Passed**, run with Node's test runner through a small Vitest-compatible stand-in |
| Engine type check (`strict`, `noUncheckedIndexedAccess`) | **Passed** with TypeScript |
| Whole project type check | **Passed** against hand-written stand-in types for React, Next.js and UI libraries (not the real `@types`) |
| Syntax check of all 57 source files | **Passed** |
| Demo data through the engine on several dates | **Passed**, no runtime errors |
| `npm install`, `next build`, ESLint, Vitest, Playwright | **Not run yet.** Run `npm install && npm run check && npm run build && npm run test:e2e` locally first |

Package versions in `package.json` were chosen without registry access. If `npm install` reports a missing version, run `npx npm-check-updates -u` and reinstall.

## Milestone 1 — Project setup, design system, landing page, demo ✅

Done:
- Next.js App Router project (TypeScript strict, Tailwind CSS v4, shadcn-style primitives, Lucide, Framer Motion, Recharts).
- Design tokens from the brief in `src/app/globals.css`; Geist fonts.
- Landing page: navigation, hero with an interactive dashboard preview (fictional data, labelled), problem, features, supported firms (manual tracking vs. integrations, no partnership claims), how it works, demo callout, pricing, FAQ, final CTA, footer with risk disclaimer.
- Privacy policy, terms and risk disclaimer pages (draft templates, flagged for legal review).
- SEO: metadata, Open Graph image, sitemap, robots.txt, semantic HTML, skip link.
- Demo workspace at `/demo` (no auth, in-memory only, resettable):
  - Overview: account counts, today/week/month/range P&L, realized payouts, fees, lifetime net cash, estimated eligible payouts, accounts near limits, portfolio and daily P&L charts, distribution by firm, upcoming payout dates, health, recent activity, firm and date filters.
  - My Accounts: add (bulk up to 50 identical accounts), update by daily P&L or current balance, record payouts, duplicate, mark failed, archive, delete.
  - Payout Center: per-account checklist, required balance, buffer, min/max, days left, consistency, post-withdrawal balance and cushion, earliest estimated date, scenario calculator, "Unable to verify eligibility" when rules are missing.
  - Risk Monitor: threshold, cushion, daily loss left, highest balance, status; custom warning levels; position risk calculator for NQ, MNQ, ES, MES, YM, MYM, RTY, M2K, GC, MGC, CL, MCL.
  - Consistency Tracker: largest day, net profit, %, threshold, extra profit needed, daily distribution, hypothetical day.
  - Sidebar sections not yet built (calendar, expenses, analytics, firm rules, notifications, settings, billing) open a page that says so and names the milestone.
- Breached accounts: an account is treated as breached when its recorded balance reaches the max drawdown floor, or when the trader marks it breached. Breached accounts are removed from the overview, payout, risk and consistency views and hidden in My Accounts behind "Show breached". Their payouts and fees still count in Trading cashflow, since that cash was real. Hitting the daily loss limit does not breach an account unless the account's rules mark the daily limit as a hard breach (`dailyLossHardBreach`).
- Firm notes (`FIRM_NOTES` in `src/lib/site.ts`): **Alpha Funded — reaching the daily loss limit is a hard breach** (e.g. $1,500 on a $50K Instant Flex account: a $1,500 loss blows the account, a $1,480 loss does not). Checked against Alpha Funded's help center on 2026-12-01 (Instant Flex, Instant Zero and One Step Flex futures pages); the Live program has no daily loss limit. Alpha Funded does not state whether the limit is measured intraday, so FundedHQ checks logged end-of-day P&L and says so. New Alpha Funded accounts get the hard-breach setting on by default. Alpha Futures is a separate firm whose Daily Loss Guard is a soft breach (account locked until the next trading day), so it is not pre-set.
- Profit splits: `src/lib/engine/split.ts` supports flat splits, splits by payout number (e.g. Alpha Futures Standard 70/70/80/80/90) and first-amount allowances (e.g. 100% of the first $10,000, then 90%). `src/lib/firm-splits.ts` lists each firm's published splits by plan with source, source type (official or third-party) and check date (2026-12-01). New accounts default to their firm's split and can pick another plan or a custom %. The Payout Center shows each account's split and the amount the trader receives, plus a split-by-firm table. Third-party figures (Apex, MFFU, Take Profit Trader, FundedNext Futures, Alpha Futures Advanced/Zero) need confirming against the firms' own pages.
- Account types per firm (`FIRM_ACCOUNT_TYPES` in `src/lib/site.ts`): My Funded Futures offers evaluation and funded accounts only, so Add accounts hides "Live funded" for it (per the owner). Other firms allow all three types.
- Firm pickers (overview filter, add-account form) offer a shared list in `src/lib/site.ts` (`FIRM_OPTIONS`), plus "Other…".
- Playwright specs for the landing page and demo (`e2e/`).

Known limitations:
- Not yet built or run with real dependencies (see above).
- Demo rule values are illustrative and labelled as such; they are not any firm's rules.
- Charts and pages have not been visually reviewed in a browser with the real build.

## Milestone 3 (engine part, pulled forward) ✅

`src/lib/engine/` — pure TypeScript, no framework imports, integer cents throughout:
- `drawdown.ts`: static, end-of-day trailing and intraday trailing; trailing stop levels; balance or equity basis; daily loss limit; withdrawals (optionally resetting the high-water mark); configurable warning levels (healthy > 50%, caution 25–50%, high risk < 25%, potential breach at threshold); estimates flagged when intraday or equity data is missing.
- `payout.ts`: eligibility from rules and data only; `null` rule = unknown → "Unable to verify"; `"none"` = confirmed no rule; trading/winning days (with reset after payout), consistency, frequency, max payout count, min/max amount, safety buffer, post-withdrawal cushion, earliest estimated date; withdrawal scenarios. Every result carries the estimate disclaimer.
- `consistency.ts`: largest qualifying day ÷ net profit, exact integer boundary, zero/negative net profit, extra profit needed, period since last payout, hypothetical day.
- `risk.ts`: CME contract tick specs and position risk (stop, slippage, commissions, share of cushion), with the stop-loss caveat.
- `rules.ts`: versioned rule resolution by firm, plan, type and purchase date; pinned versions for historical accounts; per-account overrides.
- 94 tests covering boundaries, missing data, historical rule versions, withdrawals, negative balances and conflicting data.

### Milestone 3, second part — firm rules ✅ (2026-12-01; checked and built locally by the owner, rule editor used against Supabase)

Done:
- **Firm Rules page** (`/demo/rules`, `/app/rules`): firms list; per firm the published templates by plan and type with every rule (unknown values shown as “Not on record”), effective date and purchase window, source link, check date and verification badge; earlier versions; the sourced profit splits (`FIRM_SPLITS`) and notes (`FIRM_NOTES`); account types offered; and the trader’s accounts at that firm (template version, values changed from it, newer version available).
- **Admin rule editor** (`/app/admin/rules`, admins only): create and edit drafts (firm, plan name and size, account type, effective date, purchase window, drawdown, evaluation or payout rules, news and position limits, source, check date, verification); publish (requires source page and check date); archive; “new version from this”; add a firm. Server Actions in `src/app/app/rules-actions.ts` check the admin role; RLS enforces it again. Every change is audited.
- **Templates in Add/Edit Account**: choose a published template for the firm and type; it fills the rules and links the account (`trading_accounts.rule_version_id`); unknown values stay blank, and the drawdown method and threshold basis must be chosen when the template doesn’t record them. Editing shows values changed from the template and offers newer versions explicitly.
- Stored format keeps “none” apart from unknown (`storedDrawdown` / `readStoredDrawdown`), and invalid stored values are dropped rather than trusted.
- Tests: 11 unit tests (`src/lib/rules/__tests__`), 11 new database tests (admin-only writes, users see published versions only, pinning, archived versions hidden but kept by pinned accounts, https sources), Playwright specs in `e2e/milestone3.spec.ts`.
- Found and fixed while testing: the signed-out-visitor database test had been failing since table access was tightened in Milestone 2 (visitors now get “permission denied”, which is stricter), and `scripts/test-db.sh` hid the error. The test now expects the stricter behaviour and the script exits non-zero and prints any error.

Known limitations:
- Templates support flat profit splits in the editor; tiered or first-amount splits from `FIRM_SPLITS` still come from the split picker in the account form.
- No templates are published yet: an admin needs to enter them from each firm’s official pages.

## Milestone 2 — Supabase, auth, onboarding, persistence ✅ (code)

Done:
- **Schema** (`supabase/migrations/20261201000000_initial_schema.sql`): the 17 tables from the spec with UUID keys, foreign keys, indexes, timestamps and `bigint` cents. Unique constraints include one `daily_pnl` row per account, date and source, and one account per firm and identifier per user. A trigger creates the profile, notification preferences and free subscription on sign-up. Row-level security is on for every table; column grants stop users editing their plan, subscription, integration connections or audit logs. `supabase/seed.sql` lists the nine firms.
- **Database tests**: `supabase/tests/rls_test.sql` (35 checks: cross-user reads and writes, protected columns, constraints), run against real Postgres with `scripts/test-db.sh`.
- **Auth** (`@supabase/ssr`): email and password sign-up with email verification, sign-in, password reset, Google behind `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED`, `/auth/callback` (PKCE code and email-link tokens), sign-out by POST. `src/proxy.ts` (Next 16's replacement for middleware) refreshes the session and guards `/app` and `/onboarding`; pages and Server Actions check the user again. Redirect targets are restricted to same-site paths.
- **Onboarding** (`/onboarding`): firms (list plus "another firm"), account count, platforms, goals; then either the dashboard or straight to the Add Account form for the first account.
- **Persistent accounts**: the demo screens became shared workspace views (`src/components/workspace/`) fed by either the in-memory demo store or `LiveWorkspaceProvider`, which saves through Server Actions (`src/app/app/actions.ts`): create (bulk up to 50), edit details and rules, log a day, set balance, record payout, duplicate, archive, mark breached, delete. Inputs are validated with Zod; every change is written to `audit_logs`. Evaluation fees are stored as expenses. Imported daily P&L outranks manual entries for the same date (integration > CSV > manual).
- **Payout rules editor** in the account form. Blank fields mean "unknown" (shown as *Unable to verify*), 0 means "confirmed none". Only the demo has an "illustrative values" button; real accounts start empty so no firm rules are invented.
- **Settings** (`/app/settings`): display name, risk warning levels (now used by the Risk Monitor and drawdown statuses), JSON export of all your data, and account deletion (type DELETE; uses the service-role key server-side, cascades every row).
- Unit tests for the database mappers, validation schemas and onboarding parsing.

How this session was checked (still no npm registry here):
| Check | Result |
|---|---|
| Migration + 35 RLS tests on PostgreSQL 16 | **Passed** |
| Unit tests (engine, payout form, mappers, validation) | **Passed** through a Vitest stand-in with zod 4 (two engine assertions use `expect.arrayContaining`, which the stand-in lacks; they passed in the owner's real run) |
| Type check against stand-in types; syntax check of all files | **Passed** |
| Demo screens rendered in headless Chrome | **Passed**, no runtime errors |
| `npm run check` (lint, types, Vitest) and `npm run build` | **Passed** on the owner's Mac after three small fixes (lint, a deep Supabase type, the Vitest `@` alias) |
| Playwright, sign-up against a real Supabase project | **Not run yet** |

Known limitations:
- Plan limits (free tier account caps) are not enforced yet; entitlements arrive with billing in Milestone 5.
- Fees can only be entered when an account is created; editing fees and general expenses comes with the Expenses page in Milestone 4.
- Supabase's built-in email sender is for testing only; custom SMTP is needed before real users.
- Not deployed anywhere, and no payments or brokerage connections are active.

## Milestone 4 — Calendar, expenses, analytics, CSV import ✅ (code)

Done:
- **Trading Calendar** (`/demo/calendar`, `/app/calendar`): Monday-first month grid of combined daily P&L, coloured winning and losing days, trade counts where recorded, weekly totals, month totals (P&L, win/loss/break-even days, trades). Events: payouts, purchases, activations, recorded fees and subscription charges, and estimated earliest payout eligibility (labelled as an estimate). Filters by firm, account and type, optionally including breached and archived accounts. Selecting a day shows each account’s P&L, its data source and the day’s events.
- **Expenses** (`/expenses`): add, edit and delete expenses by category, optionally linked to an account; gross payouts vs. cash received, fees and expenses, net cash profit, return on costs; breakdowns by category, month, firm and account; CSV export of the expense list and of the cashflow breakdown. States plainly that FundedHQ gives no tax advice.
- **Analytics** (`/analytics`): net P&L, day win rate, profit factor, average win/loss day, best/worst day, largest drawdown of combined P&L, longest streaks, trade counts and trade win rate (with how many days had trade counts), cumulative and daily charts, P&L by weekday, month, firm and account, a cash section, and a daily P&L CSV export. Ranges: 30/90 days, this year, all time.
- **Import CSV** (`/import`, also from My Accounts and each account’s menu): parse (quotes, BOM, comma/semicolon/tab), guess then confirm column mapping, detect or choose the date order, validate every row with line-numbered errors, skip repeated trade IDs, preview each day’s outcome (new / takes priority over a manual entry / already imported / replaces an earlier import / connected-platform data wins), optional skipping of bad rows, and confirm. Server Action `importCsvAction` re-validates everything with Zod, checks the account, refuses to overwrite earlier imports unless asked, records a `trade_imports` row (pending → completed/failed), replaces earlier imported trades for those dates, upserts `daily_pnl` with source `csv_import`, and audits the import. Limits: 3,000 trades, 1,000 days, 2 MB per file.
- **One record of costs**: expenses now carry an optional `accountId`; account fees paid is derived from fee expenses in both the demo and the app, and the Overview counts each cost once.
- Pure modules `src/lib/analytics/` and `src/lib/import/` with unit tests (calendar grid, statistics, cashflow, CSV escaping and formula-injection guard, parsing, dates, mapping, validation, preview), plus Playwright specs in `e2e/milestone4.spec.ts`.

How this session was checked (no npm registry here):
| Check | Result |
|---|---|
| Unit tests (all suites, including 27 new) | **Passed** through the Vitest stand-in (two older engine assertions use `expect.arrayContaining`, which the stand-in lacks; they pass in real Vitest) |
| Type check against stand-in types; syntax check of all files | **Passed** |
| Every demo screen rendered in headless Chrome, with scripted use of the calendar, adding/deleting an expense, and daily and trade-level imports (bad rows, skipping, re-import) | **Passed**, no runtime errors |
| `npm run check` (lint, types, 160 Vitest tests) and `npm run build` | **Passed** on the owner’s Mac |
| Playwright, an import against Supabase | **Not run yet** |

Known limitations:
- Trade entry/exit times are stored only when written unambiguously (e.g. `2026-11-02 14:31`); other layouts are left blank. Dates and P&L are unaffected.
- Subscription “renewals” appear on the dates they were recorded; FundedHQ doesn’t project future charges.
- Trade-level analytics (per-trade win rate, average trade) use the daily trade counts; a per-trade view of the `trades` table can come later.
- No database migration was needed: the Milestone 2 schema already had `expenses.account_id`, `trade_imports` and `trades`.

## Milestone 5 — Billing and notifications ✅ (2026-12-01; checked and built locally by the owner)

Done:
- **Plans and entitlements** (`src/lib/billing/plans.ts`), matching the published pricing: Free 2 accounts; Pro 10 accounts (lowered from 20 on 2026-12-01, migration `20261202000000_pro_account_limit_10.sql`) plus payouts, consistency, calendar, expenses, CSV and notifications; Elite fair use (500) plus analytics and bulk add. Admins get everything; the demo is fully unlocked. Paid features stay on while a subscription is active, trialing or past due (Stripe retrying).
- **Enforcement**: Server Actions check the plan (bulk add, account limit, expenses, CSV import, notification settings); a database trigger enforces the account limit on insert and unarchive, serialised per user, with admins exempt (`20261201020000_plan_account_limits.sql`). Pages show an upgrade prompt instead of the feature; the sidebar tags locked sections; My Accounts shows “n of N active accounts”.
- **Stripe, test mode only** (`src/lib/billing/stripe.server.ts`): live keys refused unless `STRIPE_ALLOW_LIVE=true`; live-mode webhook events ignored. Checkout for Pro/Elite (customer created on first use, stored with the service role), billing portal for changes and cancellation, `/api/stripe/webhook` verifying signatures and re-reading the subscription before saving. Billing page with plan, status, renewal/end date, usage and test-card instructions. Deleting an account cancels its subscription first.
- **Notifications**: nine alert types with stable de-duplication keys (`src/lib/notifications/rules.ts`); stored with the service role after page loads and saves (`after()`), and by `/api/cron/notifications` (secret-protected; `vercel.json` schedule); one digest email per batch via Resend when the user turns email on; bell with unread count, sidebar badge, Notifications page with mark read / mark all read / delete and per-type, in-app and email preferences. Time zone setting added to Settings.
- Tests: 15 unit tests (plans, alert rules, time zones), 12 new database tests (account limits by plan, downgrade, unarchive, admins exempt, the trigger can’t be called directly, users can’t create notifications or change another user’s preferences), Playwright specs in `e2e/milestone5.spec.ts`. The database helper `must_fail_with` checks that a statement was blocked for the expected reason.

How this session was checked (no npm registry here): database tests on PostgreSQL 16 (58 passing); all unit tests through the Vitest stand-in; type check against stand-in types (including hand-written Stripe and Resend types — the real ones are checked by your `npm run typecheck`); every screen rendered in headless Chrome with scripted use of notifications and billing. Not run here: real Stripe or Resend calls.

Known limitations:
- Alerts are generated when the user loads the app or on the schedule, not the instant a firm’s data changes (there are no platform integrations yet).
- The schedule in `vercel.json` only runs once deployed to Vercel (Milestone 6); locally, alerts come from page loads.
- One monthly price per paid plan; no annual prices, trials or coupons.

## Milestone 6 — Admin, security, release prep ✅ (2026-12-01; checked and built locally by the owner)

- **Admin dashboard** (`/app/admin`, admins only — others get a 404; data loaded server-side with the service role in `src/lib/admin/data.server.ts`): service status (Stripe mode, email, cron secret), totals (users, onboarding, paying users by plan, accounts, imports, alerts), a searchable user list showing counts and statuses only, recent CSV imports, and the audit log with an action filter. Links to the rule editor. "Admin" appears in the sidebar for admins only.
- **Security review** — see [SECURITY.md](./SECURITY.md). Fixed: added a Content Security Policy; sign-out rejects requests from other sites; audit log entity types are now derived from the action name; the cron secret is compared in constant time; signed-in pages redirect to sign-in instead of crashing when Supabase isn't configured; the error page no longer claims errors are recorded.
- **Health check**: `/api/health` answers `ok` without revealing configuration.
- **Continuous integration** (`.github/workflows/ci.yml`): lint, type check, unit tests, build and `npm audit` (report only); database tests against Postgres 16; Playwright on desktop and mobile (Pixel 7). New `e2e/milestone6.spec.ts` covers headers, health check, admin access, cross-site sign-out, redirect safety and the demo under the CSP.
- **Found and fixed by the browser tests**: on phones, the submit button at the bottom of tall pop-up forms (add accounts, add expense) could sit behind the dark backdrop and not respond to taps. The backdrop is now the scroll area, so the whole form scrolls and every button can be reached. Several pages (My Accounts, Expenses) were also wider than a phone screen, so the whole page slid sideways and taps landed on the wrong button: two-column layouts now shrink to fit, and hidden table labels stay inside their scroll box. A new test checks that no demo page scrolls sideways on a phone. All 82 browser tests (desktop and mobile) pass in CI.
- **Deployment checklist**: [DEPLOYMENT.md](./DEPLOYMENT.md) — Vercel, a separate production Supabase project, environment variables, Stripe test mode, cron, smoke test and operations.

Not done (listed in SECURITY.md): rate limiting, error monitoring (e.g. Sentry), re-entering the password before deleting an account, two-factor sign-in, custom email (SMTP) for sign-in emails, backups policy, key rotation, legal review and an outside penetration test. Feedback collection was not built. Nothing has been deployed publicly and Stripe is test mode only.

## Integrations (future)

Provider adapter interface (authentication, account discovery, balance, equity, trade history, daily P&L, sync status) with a mock provider and CSV import first. Live connections (Tradovate, NinjaTrader, Rithmic, ProjectX) only after official API access, user authorization and platform terms are confirmed. No scraping and no collection of brokerage passwords.

## After Milestone 6 — owner feedback (2026-12-01)

- "Eval" spelled out as "Evaluation" everywhere.
- Risk Monitor: warning levels explained with a worked example, and the saved levels from Settings are now used.
- Consistency Tracker: no more made-up 30% default. Each firm's published consistency rule for evaluations and funded accounts is in `src/lib/firm-consistency.ts` (Apex, Topstep, Tradeify, My Funded Futures, Take Profit Trader, Alpha Futures, FundedNext Futures, Lucid Trading, Alpha Funded), with a source link and the date it was checked. The tracker picks the plan from the account's plan name (or the trader chooses it), uses the limit for the current payout number where it changes per payout, and handles firms that measure against the profit target (Topstep, FundedNext). A rule saved on the account still wins.
- Published rule templates: 78 templates for the 9 firms (evaluation and funded, by size) from the firms' own pages, in migration `20261202010000_published_rule_templates.sql`, generated from `scripts/rule-templates/data.mjs`. Values a page doesn't state are left unknown. Tested in `rule-templates-seed.test.ts` and the database tests.
- To do: re-check `firm-consistency.ts` and `scripts/rule-templates/data.mjs` regularly (firms change rules often), and add plans not yet covered (e.g. Lucid Pro/Direct, FundedNext Legacy/Rapid, TPT 75K–150K, Alpha Futures funded stages) once the firms' own pages state the numbers.

## Real-time data — Tradovate (2026-12-02, built but switched off)

- **Tradovate CSV import**: Import recognises Tradovate's Performance report (Account Reports → Performance → download CSV) and fills in the columns automatically. Commissions are not in that file. Tested in `tradovate-performance.test.ts` and `e2e/tradovate-import.spec.ts`. Still to check against a real file from the owner.
- **Tradovate connection (OAuth, read-only)**: Settings → Connected platforms. Traders approve access on Tradovate's own page; no passwords are collected. Tokens are encrypted (AES-256-GCM, `INTEGRATION_ENCRYPTION_KEY`) in `integration_secrets`, which only the server can read (migration `20261203000000_tradovate_connection.sql`). Sync reads account list and cash balance snapshots, writes today's P&L (5 pm Chicago trading day) and equity to the linked account. Syncs every 2 minutes while the app is open and once a day by cron (`/api/cron/integrations`).
- **Switched off** until `TRADOVATE_CLIENT_ID`, `TRADOVATE_CLIENT_SECRET`, `TRADOVATE_REDIRECT_URI` and `INTEGRATION_ENCRYPTION_KEY` are set. Tradovate does not give API keys for prop/evaluation accounts, so the owner must apply as a third-party app through the NinjaTrader Ecosystem (application doc prepared). Not tested against Tradovate's real servers yet.

## Firm Rules search and more firms (2026-12-02)

- Firm Rules is now a search bar: type a firm, pick it, and its rule template cards appear (with source, check date and earlier versions). Firms with nothing on file say so instead of showing made-up rules. The firm list, consistency table, split table and account list were removed from that page; My Accounts now shows which rules version each account uses and warns when a newer one is published. The Payout Center no longer lists firm-wide splits.
- Eight more firms, read from their own pages on 2026-12-02: Bulenox (Master account only), DayTraders.com, Earn2Trade (TCP25 and Gauntlet Mini 50K only), Elite Trader Funding (1 Step), Funded Futures Family (evaluations), Phidias Propfirm, Top One Futures (Elite Challenge evaluation), TradeDay (Quick Pay and Fast Pass). 73 templates in the new migration `20261202040000_more_rule_templates.sql` (generated from `MORE_FIRMS` in `scripts/rule-templates/data.mjs`), plus consistency rules in `firm-consistency.ts`. Anything a page didn't state is left as "not on record".
- To do: add the pages that weren't reachable or didn't list every size (Bulenox Qualification, Earn2Trade TCP50/TCP100 and larger Gauntlet sizes, Elite Trader Funding EOD/Static plans, Funded Futures Family funded rules), and firms such as Funded Futures Network, Legends Trading and Aqua Futures once their own pages are checked.
- Expenses: a "Lifetime by prop firm" table shows, for every firm the trader has accounts with, evaluation fees, activation fees, resets and monthly fees, other linked costs, total spent, payouts received (cash after the split) and net, all time. Clicking a firm filters the expense list, which also has a firm filter. Calculated in `src/lib/analytics/firm-lifetime.ts`. Firms can't be read automatically (no firm offers an API for this), so it uses the fees and payouts recorded in FundedHQ.

## Automatic fees and payouts from forwarded firm emails (2026-12-02, switched off until set up)

- Prop firms don't offer an API for purchases or payouts, so each user gets a private forwarding address (Settings → Forward firm emails) and a Gmail filter for every firm's sender domain. Resend receiving posts `email.received` to `/api/inbound/email` (Svix signature checked); the server fetches the email, reads it with `src/lib/inbound/parse.ts` and adds a fee (expense with the firm) or a received payout. Unclear emails are listed as "Needs review"; duplicates and retries are skipped. Gmail's forwarding confirmation code is shown in Settings.
- Migration `20261204000000_email_forwarding.sql`: `expenses.firm_name` and `source`, `received_payouts`, `inbound_addresses`, `inbound_emails` (no bodies stored). Expenses can now be tagged with a firm without an account; Lifetime by prop firm and cashflow count firm-tagged fees and received payouts.
- To do: tune the reader with real receipts from each firm (formats differ), and consider Gmail connect later (needs Google's restricted-scope review).

## Domain, email and legal contact (2026-12-04)

- Live at `https://www.tryfundedhq.com` (apex redirects to www). Resend sending domain `tryfundedhq.com` verified; `EMAIL_FROM` is `FundedHQ <support@tryfundedhq.com>`. Google Workspace handles the `support@` inbox (alias of the owner's mailbox).
- Terms and Privacy now list `support@tryfundedhq.com` as the contact (`site.supportEmail`), the footer has a Contact link, and the dashboard sidebar shows "Contact support" with the address (desktop, collapsed and mobile). Checked with ESLint and `tsc` on the owner's machine copy; Vitest couldn't run there (macOS-only native modules) and these changes touch no tested logic.
- To do before live payments: add the LLC's legal name and the refund policy to the Terms once the LLC is formed.

## Skipping newsletters and adding past receipts (2026-12-04)

- Forwarded firm emails that are newsletters, promotions or rule notices ("Position Sizing 101", "Important: Prohibited Trading During News Event") are now skipped instead of listed as "Needs review": a promotional subject without receipt words, a mailing-list email (List-Unsubscribe / "unsubscribe") whose subject doesn't mention a purchase or payout, or an unclear email with no money in it. Settings hides them behind "Show N skipped newsletters". Real receipts still count even from mailing-list senders (`parse.ts`, tests in `inbound.test.ts`).
- Past receipts, two ways, both skipping anything already recorded (same firm, type, amount and date):
  1. **Forward as attachment** (quickest): in Gmail, search with the firm filter, select the page, ⋮ → Forward as attachment to the private address. The webhook fetches the raw email from Resend (`raw.download_url`, Resend/CloudFront hosts only, 30 MB cap), reads each attached email with `postal-mime` and records each one with its own date; the bundle shows as "Past emails" with a summary. Each attached email has its own log row (`<email id>:<n>`), so a retried webhook carries on without double counting. Webhook `maxDuration` raised to 60 s.
  2. **Upload a Gmail export** on Expenses ("Add your past receipts"): drop the Takeout `.mbox` (or `.eml` files). Emails are read in the browser (`src/lib/inbound/mime.ts`, `import-receipts.ts`) and never uploaded; a preview lists what will be added, already recorded, skipped and needing a look, with checkboxes and totals. `importReceiptsAction` validates (known firms only, no future dates, max 2,000) and re-checks duplicates on the server. Works in the demo too.
- `postal-mime` (already installed through `resend`) is now a direct dependency.
- Checked on the owner's machine copy: ESLint and `tsc` clean; all 238 unit tests pass (run with Node's test runner and a small Vitest stand-in, as Vitest's native binaries don't run in that sandbox).
- First real bundle got stuck on "Processing" (one query per attached email, likely past the time limit). Bundles are now recorded in a handful of batched queries; a claim still "Processing" after 3 minutes is taken over by Resend's retry, and Settings has "Taking too long? Try again" (`retryForwardedEmailAction`, only after 3 minutes so two runs never overlap).
- Payouts: most firms pay through a payout service (Topstep: Wise, Aeropay, Deel; Tradeify: Rise, Plane; FundedNext: Rise), not from their own domain, so the firm filter missed them. Settings now gives a second Gmail filter for those services plus firm names; the reader records a payment from a service when the email names one firm, and skips invites, withdrawals to the bank and payments not about a prop firm. Amounts written as "1,250.00 USD" are read. Orders for an account size ("Select Flex 50K") count as evaluation fees; reminders of upcoming renewals are skipped.
- Bundle forwarding works: first real batch read 50 emails (1 added, 16 to review, 33 skipped). Tuned from those 16: account and rule notices (breached, account ready, rule violation, position limits, canceled, "you could request a payout") are skipped; anything that's neither a purchase nor a payout is skipped rather than sent for review; a firm's order confirmation is an evaluation fee; prices are read without picking up account sizes, balances or limits; "TopstepTrader" is Topstep; "Payment Received: $X from <firm>" and "<firm> just paid you" count as payouts from any sender. Duplicates are now counted (with Message-ID), so two real same-day purchases both count but the same email sent twice doesn't. Settings has "Clear 'Needs review'".
- Trading tool receipts (TradingView, NinjaTrader, Tradovate, Rithmic, TradeSyncer) are recorded as costs with no prop firm (platform subscription, market data or copier), named at the start of the description; their domains are in the main Gmail filter. Payout filter now searches "Lucid" and "TopstepTrader" too.
- To do: confirm Gmail's "Forward as attachment" bundle arrives with `message/rfc822` attachments on Resend (first real test), and tune with real receipts.

## Forwarded emails: fees and payouts read from the real emails (2026-12-04)
- Topstep "Funded Status: UNLOCKED" / "Express Funded Account is Activated" / Lucid "Funded Account Activation Complete" are announcements, not charges (the "$150+" winning-day target had been read as an activation fee). Skipped.
- Topstep payouts were counted twice: "Your payout is being processed" (gross) and "Your payout has been approved" (net, what arrives). Only the approved one counts; payout emails with no amount are skipped.
- Fee amounts: "You have successfully been charged $X" (Topstep orders), "monthly payment of $X was successfully processed" (a fee, not a payout), and TradingView's "Total"/"Amount paid" work across line breaks.
- FundedNext and Lucid order emails show no price. They stay in Needs review with a price box ("Add" / "Add all N at this price"); `addReviewedFeesAction` adds each as a fee dated as the email, skipping emails already recorded.
- Tests: `src/lib/inbound/__tests__/real-emails.test.ts` (42 inbound/validation tests pass; typecheck and lint clean).
- Payment-service notifications ("wants to send you money", "just paid you", "You got paid by") made one payout several rows. Payouts now count once per firm and amount within two days (live email, bundles and the .mbox import); "wants to send you money", "Get ready to receive money" and "Incoming payment paused" are skipped. 45 inbound/validation tests pass; typecheck and lint clean.

## Read-only bank connection (Plaid) and more Topstep purchase emails (2026-12-05)
- **Why:** firm emails don't always show a price (FundedNext, Lucid, older Topstep) and Gmail threads hid purchases. The bank shows the exact amount charged and deposited, firm by firm.
- **Built (off until configured):** Settings → "Bank connection (read-only)". Plaid Link (Transactions product only: no payments, no account numbers; the bank login happens in Plaid's window). The access token is encrypted (AES-256-GCM, `INTEGRATION_ENCRYPTION_KEY`) in `plaid_items`, which signed-in users can only read by non-secret column. Daily cron `/api/cron/plaid` and "Sync now" read new transactions with `/transactions/sync` (cursor saved per page).
- **Classifier** (`src/lib/plaid/classify.ts`, pure, tested): only prop firm charges, trading tools (TradingView, NinjaTrader, Tradovate, Rithmic, TradeSyncer) and deposits naming a firm or arriving through a payout service are kept; everything else is never stored. Pending, non-USD and refund lines are ignored. A firm charge whose purpose isn't clear waits for the trader ("What were these charges for?", one choice per firm); a payout-service deposit that doesn't name the firm waits for a firm choice or "Not a payout".
- **No double counting:** a bank row that matches an email or manual entry (same firm/tool and amount within 4 days; payouts within $2) is marked duplicate and not added. Matches are one-to-one. Rows keep `source = 'bank'`; the per-firm "Lifetime by prop firm" table on Expenses already totals spent, payouts and net per firm and now shows "N from your bank".
- **Safety:** live banks need `PLAID_ENV=production` AND `PLAID_ALLOW_PRODUCTION=true` (only after Plaid production approval and the business exists); otherwise sandbox (fake banks). CSP allows only `cdn.plaid.com` and `*.plaid.com`. Disconnect calls `/item/remove` and deletes the stored token; rows already added stay.
- **Migration to run:** `supabase/migrations/20261206000000_plaid_bank_connection.sql`. **Env:** `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` (see DEPLOYMENT.md).
- **Topstep emails:** the parser now reads "Trading Combine Account Credentials" (carries the charge), older "charged 93.45" with no dollar sign, price-less "Trading Combine Started!" (held for a price) and the Stripe "Topstep, LLC receipt" (XFA activation fee). Gmail's Conversation view hid purchases: threads with several Combines imported only one; with it off all 28 "Order confirmed" purchases were imported.
- Tests: `src/lib/plaid/__tests__/classify.test.ts` and new Topstep layouts; 65 pass, typecheck and lint clean.
- To do: Plaid production approval; try in sandbox with a test bank; Plaid webhook (instant updates) once live.
- 2026-12-05: removed the "Forward firm emails" section from Settings (the bank connection replaces it). Expenses now points to "Connect your bank". The email receiving endpoint and parser stay in the code (unused by the UI) so nothing already imported is affected.
