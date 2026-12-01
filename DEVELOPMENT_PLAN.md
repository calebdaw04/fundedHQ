# FundedHQ — Development plan

_Last updated: 2026-11-30_

FundedHQ is a prop firm account management platform for futures day traders. This plan tracks the six build milestones, what is done, how it was checked, and what is known to be incomplete.

## Status at a glance

| Milestone | Scope | Status |
|---|---|---|
| 1 | Project setup, design system, landing page, navigation, interactive demo | **Done — needs a first local build** |
| 2 | Supabase schema, authentication, onboarding, persistent accounts | Not started |
| 3 | Drawdown engine, payout calculator, consistency tracker, unit tests | **Engine and tests done** (pulled forward); rules admin UI pending |
| 4 | Trading calendar, expenses, analytics, CSV imports | Not started |
| 5 | Stripe billing, entitlements, notifications | Not started |
| 6 | Admin dashboard, security review, end-to-end tests, deployment prep | Not started (e2e specs for M1 written) |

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
- Login and sign-up pages say plainly that accounts are not open yet and point to the demo.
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

Still to do in Milestone 3: rule-version admin screens and the Firm Rules page (needs the database from Milestone 2).

## Milestone 2 — Supabase, auth, onboarding, persistence (next)

Plan:
1. Migrations in `supabase/migrations/` for: profiles, prop_firms, firm_plans, rule_versions, trading_accounts, account_rule_overrides, account_balance_snapshots, daily_pnl, trade_imports, trades, payouts, expenses, subscriptions, notifications, notification_preferences, integration_connections, audit_logs. UUID keys, foreign keys, indexes, unique constraints (e.g. one `daily_pnl` row per account, date and source), timestamps, `bigint` cents for money, row-level security on every user table.
2. `@supabase/ssr` clients (browser, server, middleware); service-role key only in server code.
3. Email/password sign-up with verification, password reset, Google OAuth behind `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED`, protected `/app` routes, account deletion.
4. Onboarding: firms traded, account count, platforms, goals, first account.
5. Move the demo screens onto real data behind auth, reusing the engine and components.

## Milestone 4 — Calendar, expenses, analytics, CSV import

- Calendar with daily P&L, win/loss/break-even days, trade counts, payout/activation/renewal dates, filters, day detail.
- CSV import with validation, preview, duplicate detection and clear errors; manual and imported days stored by source and merged without double-counting.
- Expenses by category; gross payouts vs. cash received; net cash profit; return on fees; by month, firm and account; CSV export. No tax-deductibility claims.

## Milestone 5 — Billing and notifications

- Stripe Checkout, billing portal, upgrade/downgrade/cancel, verified and idempotent webhooks, server-side entitlements (Free 2 accounts, Pro 20, Elite unlimited with fair use), failed-payment handling. Test mode only until authorised.
- In-app and Resend email notifications with preferences and deduplication; stale-data alerts; "not real-time" labelling for manual accounts.

## Milestone 6 — Admin, security, release prep

- Admin dashboard with server-enforced authorization: users, subscription metrics, account counts, rule management and verification history, errors, integration health, feedback.
- Rate limiting, audit logging, error boundaries, accessibility pass, full Playwright suite, deployment checklist. No public deploy or live payments without explicit approval.

## Integrations (future)

Provider adapter interface (authentication, account discovery, balance, equity, trade history, daily P&L, sync status) with a mock provider and CSV import first. Live connections (Tradovate, NinjaTrader, Rithmic, ProjectX) only after official API access, user authorization and platform terms are confirmed. No scraping and no collection of brokerage passwords.
