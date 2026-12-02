# FundedHQ

**Manage every account. Master every rule.**

FundedHQ is a prop firm account management platform for futures day traders: every evaluation and funded account in one place, with drawdown monitoring, payout eligibility estimates, consistency tracking and real trading-business profitability.

> Status: All six milestones are built: landing page and demo; sign-in and saved accounts; the calculation engine, Firm Rules and rule templates; calendar, expenses, analytics and CSV import; plans, Stripe billing (test mode) and notifications; the admin dashboard, security review, automated checks on GitHub and a deployment checklist. Nothing is deployed publicly yet. See [DEVELOPMENT_PLAN.md](./DEVELOPMENT_PLAN.md).

## Tech stack

Next.js (App Router) · TypeScript (strict) · Tailwind CSS v4 · shadcn-style UI on Radix · Lucide · Framer Motion · Recharts · Supabase (Postgres + Auth) · Stripe · Resend · Zod · Vitest · Playwright · Vercel-compatible.

## Getting started

Requirements: Node.js 20.9 or newer, npm.

```bash
npm install
cp .env.example .env.local   # optional for Milestone 1; required from Milestone 2
npm run dev                  # http://localhost:3000
```

- `/` — landing page
- `/demo` — interactive demo with fictional accounts (no sign-up, nothing saved)

### First run checklist

This code was written in an environment without npm registry access, so it has not yet been installed or built with real dependencies. On your first run:

```bash
npm install
npm run check        # ESLint + TypeScript + Vitest
npm run build
npx playwright install && npm run test:e2e
```

If `npm install` can't find a package version, run `npx npm-check-updates -u && npm install`. Please report anything that fails.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run lint` | ESLint (Next.js core web vitals + TypeScript rules) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit tests (calculation engine) |
| `npm run test:e2e` | Playwright end-to-end tests (desktop and mobile) |
| `npm run check` | Lint, type check and unit tests |

## Project structure

```
src/
  app/                  Routes: landing, legal pages, /demo workspace, SEO files
  components/
    ui/                 Buttons, cards, inputs, dialog, badges, meters
    marketing/          Landing page sections, header, footer
    app/                Workspace sidebar, KPIs, charts, status badges
    workspace/          Screens shared by /demo and /app (overview, accounts, calendar, expenses, analytics, import…)
  lib/
    engine/             Pure calculation engine (no React, integer cents) + tests
    analytics/          Calendar, day statistics, cashflow and CSV export (pure) + tests
    import/             CSV parsing, column mapping, validation and import preview + tests
    data/               Database row mappers and server-side data loading
    demo/               Fictional demo data, in-memory store, portfolio metrics
    workspace/          Workspace context: the demo store and the signed-in app share one interface
    site.ts             Firms, plans, FAQ copy
e2e/                    Playwright specs
supabase/migrations/    Database migrations (Milestone 2)
```

## The calculation engine

All money is integer cents (`Cents`); percentages are basis points (`10_000` = 100%). Nothing in the engine uses floating-point dollars.

- **Drawdown** — static, end-of-day trailing, intraday trailing; trailing stop levels; balance or equity basis; daily loss limit; withdrawals; configurable warning levels. Results are flagged as estimates when intraday or equity data is missing.
- **Payouts** — a rule value of `null` means *unknown* and produces “Unable to verify eligibility”; `"none"` means the firm confirmed there is no such rule. Every result includes the disclaimer that the firm decides approval.
- **Consistency** — largest qualifying profitable day ÷ net profit, with exact boundaries and correct handling of zero or negative net profit.
- **Position risk** — CME tick specifications for NQ, MNQ, ES, MES, YM, MYM, RTY, M2K, GC, MGC, CL, MCL. Stop orders never guarantee a maximum loss.
- **Rule versions** — accounts resolve to the rule version for their firm, plan, type and purchase date, and historical accounts keep their version unless migrated.

## Calendar, expenses, analytics and CSV import

- **Expenses are the single record of costs.** An account’s *fees paid* is the sum of the fee expenses (evaluation, activation, reset, monthly account fees) linked to it, so the Overview, Expenses page and per-account figures always agree and nothing is counted twice. Deleting an account keeps its expenses, unlinked.
- **Cashflow** uses real money only: cash received from payouts (the recorded net amount, or the amount worked out from the account’s profit split, flagged as an estimate; payouts with neither are left out and called out), against fees and expenses. Return on costs = net cash ÷ costs. No tax-deductibility claims.
- **CSV import** reads any comma, semicolon or tab-separated export. You match the columns (one row per day, or one row per trade summed into days), pick the date order if the file is ambiguous, and review a preview before anything is saved. Every bad row is listed by line number; you fix the file or explicitly skip those rows. Trades with a repeated ID are skipped. Imported days are stored with source `csv_import`; for a date that also has a manual entry the import is shown and the manual entry kept, so nothing is double-counted; re-importing skips days already imported unless you choose to replace them. Dates are taken as written in the file, with no time-zone conversion. FundedHQ doesn’t assume any platform’s export layout.

## Firm rules and templates

- **Firm Rules** (`/app/rules`) lists, for each firm, published rule templates by plan and account type (current version and history), the sourced profit splits and firm notes, the account types the firm offers, and how each of your accounts relates to the templates.
- **Templates are versioned.** A version applies from its effective date and, optionally, to accounts bought in a date range. Published versions can’t be edited, only archived or replaced by a new version, so an account set up from a version keeps exactly those rules. When a newer version is published, the account’s Edit screen offers to apply it; nothing changes automatically.
- **Nothing is invented.** In a template every value is either known or *not on record*; “none” (e.g. no daily loss limit) is stored separately from unknown. Unknown values are left blank in the account form for the trader to fill in. Publishing requires the firm’s official https source page and the date it was checked; a version can only be marked *verified* with both (also enforced by a database constraint).
- **Rule editor** (`/app/admin/rules`) is for admins only (others get a 404, and row-level security blocks writes). To make yourself an admin, run this once in the Supabase SQL Editor, with your email:
  ```sql
  update public.profiles set role = 'admin'
  where id = (select id from auth.users where email = 'you@example.com');
  ```
  Users can’t change their own role from the app (the column isn’t writable by them).
- The demo shows templates for a **fictional** firm (“Demo Futures Co. (fictional)”) so no real firm’s rules are implied.

Firm rules are never hardcoded or invented. Templates record their official source and last verification date and stay *unverified* until checked.

## Environment variables

See [`.env.example`](./.env.example). Highlights:

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`) — browser-safe.
- `SUPABASE_SERVICE_ROLE_KEY` — **server only**; never prefix with `NEXT_PUBLIC_`.
- `STRIPE_*` — use **test mode** keys during development.
- `RESEND_API_KEY`, `EMAIL_FROM` — transactional email.

## Database and sign-in setup (Milestone 2)

The demo at `/demo` works without any of this. Signing up and saving accounts needs a Supabase project.

1. **Create a project** at [supabase.com](https://supabase.com) (free tier is fine), or run `supabase start` locally with the Supabase CLI.
2. **Create the tables.** In the Supabase dashboard open **SQL Editor**, paste the whole of `supabase/migrations/20261201000000_initial_schema.sql`, run it, then do the same with `supabase/seed.sql` (the firm list). With the CLI: `supabase link` then `supabase db push`.
3. **Add the keys.** Copy `.env.example` to `.env.local`. From the **Connect** button (or **Project Settings → API Keys**) copy the Project URL into `NEXT_PUBLIC_SUPABASE_URL`, the publishable key into `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and the secret key (or legacy `service_role` key) into `SUPABASE_SERVICE_ROLE_KEY` (server only — used for account deletion; never prefix it with `NEXT_PUBLIC_`). Restart `npm run dev`.
4. **Set the redirect URLs.** In **Authentication → URL Configuration** set *Site URL* to `http://localhost:3000` (your real domain later) and add `http://localhost:3000/auth/callback` to *Redirect URLs*.
5. **Email confirmation** is on by default (Authentication → Providers → Email). Supabase's built-in email sender is rate-limited and meant for testing; add custom SMTP (for example Resend) before real users sign up.
6. **Google sign-in (optional).** Enable Google under Authentication → Providers with a Google Cloud OAuth client whose redirect URI is the callback URL Supabase shows there, then set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true`.

Then sign up at `/signup`, confirm the email, answer the onboarding questions and add your first account.

**Database tests.** `scripts/test-db.sh` loads the migration into a throwaway Postgres and runs `supabase/tests/rls_test.sql`, which checks that users can only see and change their own rows and can't edit protected columns.

### How the app is protected

- `src/proxy.ts` refreshes the session and redirects signed-out visitors away from `/app` and `/onboarding`.
- Every page and Server Action checks the user again; Postgres row-level security limits every query to the user's own rows, and column grants stop users editing their plan, status flags or audit logs.
- The service-role key is only used in `src/lib/supabase/admin.ts`, which is marked `server-only`.

## Plans, billing and notifications (Milestone 5)

**Plans** follow the published pricing (`src/lib/site.ts`); what each includes is in `src/lib/billing/plans.ts`:

| | Free | Pro | Elite |
|---|---|---|---|
| Active accounts | 2 | 20 | fair use (500) |
| Overview, My Accounts, Risk Monitor, Firm Rules, Settings | ✓ | ✓ | ✓ |
| Payout Center, Consistency, Calendar, Expenses, CSV import/export, Notifications | | ✓ | ✓ |
| Analytics, adding several identical accounts at once | | | ✓ |

Admins get everything. Limits are checked in the Server Actions and the account limit again by a database trigger (`20261201020000_plan_account_limits.sql`). Archiving an account frees a slot. Downgrading keeps existing accounts; new ones can’t be added past the limit.

### Stripe (test mode only)

FundedHQ refuses a live key (`sk_live_…`) unless `STRIPE_ALLOW_LIVE=true` is also set, and ignores live-mode webhook events otherwise. Don’t set it without explicit authorisation.

1. In the Stripe dashboard, switch on **Test mode**.
2. **Product catalogue → Add product**: “FundedHQ Pro”, recurring $29.99/month; then “FundedHQ Elite”, $59.99/month. Copy each price ID (`price_…`) into `STRIPE_PRICE_PRO_MONTHLY` and `STRIPE_PRICE_ELITE_MONTHLY`.
3. **Developers → API keys**: copy the test secret key (`sk_test_…`) into `STRIPE_SECRET_KEY`.
4. **Settings → Billing → Customer portal**: activate the test-mode portal (lets users change plan, update the card or cancel).
5. Webhooks on your computer: install the Stripe CLI, run `stripe login`, then `stripe listen --forward-to localhost:3000/api/stripe/webhook`. Copy the `whsec_…` it prints into `STRIPE_WEBHOOK_SECRET` and restart `npm run dev`. (For a deployed site, add an endpoint for `/api/stripe/webhook` with the events `checkout.session.completed` and `customer.subscription.*`.)
6. On **Billing**, choose Pro and pay with the test card `4242 4242 4242 4242`, any future date, any CVC. The plan updates when the webhook arrives.

The webhook verifies Stripe’s signature, re-reads the subscription from Stripe (so retries and out-of-order events are safe), and writes it with the service-role key — users can’t edit their own subscription row. Deleting a FundedHQ account cancels its subscription first.

### Notifications and email

Alerts (`src/lib/notifications/rules.ts`): account breached, drawdown high risk / caution, today’s loss near the daily limit, payout may be available (estimate), consistency above the limit, evaluation target reached, no data for 3+ trading days, newer rule version published. Each has a stable key, so the same situation never alerts twice. They’re worked out after each page load and saved change (in the background, using the service-role key) and on a schedule by `/api/cron/notifications` (`vercel.json`: weekdays 12:30 UTC; needs `Authorization: Bearer $CRON_SECRET`). Users choose in-app and/or email, per type, on the Notifications page. “Today” uses the time zone in Settings.

Email uses **Resend**: create an API key at resend.com and set `RESEND_API_KEY`. For testing, `EMAIL_FROM="FundedHQ <onboarding@resend.dev>"` can only send to your own Resend account’s email; verify a domain before emailing anyone else. New alerts go out as one digest email.

## Deployment

Vercel-compatible. Follow [DEPLOYMENT.md](./DEPLOYMENT.md) step by step; security notes and open items are in [SECURITY.md](./SECURITY.md). Every push runs the checks in `.github/workflows/ci.yml`. Admins get an **Admin** page (`/app/admin`) with users, plans, imports and the audit log. Do not enable live Stripe keys or connect real trading accounts without explicit sign-off.

## Principles

- Estimates are always labelled as estimates; the prop firm decides outcomes.
- Simulated balances are never presented as the trader’s capital; cash payouts and fees are tracked separately.
- No fabricated testimonials, customer counts, partnerships, integrations or firm rules.
- No scraping, and no collection of brokerage or prop firm passwords.

## Disclaimer

FundedHQ is not a broker and does not provide investment, trading, tax or legal advice. Futures trading involves substantial risk of loss.
