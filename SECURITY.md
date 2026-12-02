# FundedHQ — Security review

_Reviewed 2026-12-01 (Milestone 6). Re-run this review before any public launch and after major changes._

This document describes how FundedHQ protects user data, what was checked, what was fixed, and what is still open. It is not a substitute for an independent security assessment before handling real users’ data at scale.

## How data is protected

| Area | Protection |
|---|---|
| **Who sees what** | Row-level security (RLS) on every table. Users can only read and change their own rows; reference data (firms, published rule versions) is read-only. 58 database tests (`supabase/tests/rls_test.sql`, run by `scripts/test-db.sh` and in CI) prove cross-user reads and writes are blocked and that each block happens for the expected reason. |
| **Columns users can’t change** | Column-level grants: users can’t change their role, plan, subscription, Stripe IDs, notification text or audit log. Signed-out visitors get “permission denied” on every private table. |
| **Server Actions** | Every action re-checks the signed-in user, validates input with Zod (types, ranges, lengths), and relies on RLS as the final guard. Next.js rejects Server Action calls whose `Origin` doesn’t match the site (built-in CSRF protection). |
| **Plan limits** | Checked in Server Actions and again by a database trigger (account limit), so a modified client can’t exceed them. |
| **Admin access** | `profiles.role = 'admin'` can only be set with database access (SQL Editor). Admin pages and actions check the role on the server; non-admins get a 404. Writes to firm rules are also restricted by RLS. |
| **Service-role key** | Only in server-only modules (`import "server-only"`): account deletion, Stripe webhook/checkout customer records, notification generation, the admin dashboard. Every service-role query is filtered to the user it acts for. Never sent to the browser. |
| **Passwords and tokens** | Handled by Supabase Auth; FundedHQ never sees or stores passwords. Brokerage credentials are never collected. Logs contain error messages and codes only — no passwords, tokens, card data or email addresses. |
| **Account enumeration** | Sign-in, sign-up and password reset give the same response whether or not an email has an account. |
| **Redirects** | `next` parameters are limited to same-site paths (`safeNextPath`); email links go through `/auth/callback`. Redirect bases come from `NEXT_PUBLIC_SITE_URL`, not request headers. |
| **Payments** | Stripe Checkout and the billing portal (card details never touch FundedHQ). Test mode only: live keys are refused unless `STRIPE_ALLOW_LIVE=true`. Webhooks verify Stripe’s signature on the raw body, ignore live-mode events unless allowed, and re-read the subscription from Stripe before saving. Deleting an account cancels its subscription first. |
| **Scheduled job** | `/api/cron/notifications` requires `Authorization: Bearer $CRON_SECRET`, compared in constant time. |
| **Browser** | Content-Security-Policy (no third-party scripts, connections only to this site and Supabase, no framing), HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, camera/mic/location disabled. |
| **Uploads and exports** | CSV imports are parsed in the browser, capped (2 MB, 3,000 rows, 1,000 days) and re-validated on the server. CSV exports neutralise spreadsheet formulas (`=`, `+`, `-`, `@`). The data export is `no-store`. |
| **Email** | Alert emails are HTML-escaped and only sent to the account’s own address, only when the user turned email on. |
| **Data rights** | Users can download all their data (Settings → Export) and delete their account, which removes every row they own; audit entries are kept with the user detached. |

### Tradovate connection

- Traders sign in on Tradovate's own page (OAuth with a one-time `state` checked in constant time); FundedHQ never asks for or stores passwords.
- Access tokens are encrypted with AES-256-GCM using `INTEGRATION_ENCRYPTION_KEY` before they're stored, in `integration_secrets`, which has no grants for signed-in users or visitors (only the server's service role). Tested in the database tests.
- Tokens are only used for reads (account list, balance snapshot) and renewal. FundedHQ never places or changes orders.
- API hostnames returned by Tradovate are accepted only if they're Tradovate/NinjaTrader domains, so a bad reply can't redirect tokens elsewhere. Requests time out after 10 seconds and don't follow redirects.
- Disconnecting deletes the token and account links immediately.

### Forwarded firm emails

- Each user has a random 24-character forwarding address; it can be replaced from Settings.
- The webhook accepts only requests signed with the Resend (Svix) signing secret, within five minutes, and fetches the email from Resend's API with the server key.
- Only the subject, sender domain and what was read (firm, kind, amount, category) are stored; the body is never stored or logged.
- Addresses and the email log are written by the server only (RLS); users can read and delete their own log and received payouts.
- A forged email sent to someone's address could add a fake fee or payout; amounts are visible and deletable, and the address should be kept private.

## What was checked in this review

- Every `"use server"` export: session check, input validation, RLS reliance. ✔ (`setArchivedAction` / `setBreachedAction` check via a shared helper; sign-in, sign-up and password reset are public by design.)
- Every service-role use: server-only, filtered to one user, or behind the admin check. ✔
- Client components importing server-only modules: none. ✔
- `dangerouslySetInnerHTML`, external scripts, iframes, third-party fetches: none. ✔
- Logging: no secrets or personal data. ✔
- Auth flows: open redirects, enumeration, sign-out. ✔ (sign-out fixed, below)
- Database: RLS on all tables, column grants, `security definer` functions with an empty `search_path`, trigger functions not callable directly. ✔
- Stripe: signature verification, live-mode guard, idempotent sync, subscription cancelled on deletion. ✔

## Fixed during this review

1. **Content-Security-Policy added** (`next.config.ts`).
2. **Sign-out** now rejects cross-site requests (another site could previously sign a user out with a hidden form).
3. **Audit log** entries were all labelled `trading_account`; they now carry the right type (expense, import, rule version, subscription, user).
4. **Cron secret** is compared in constant time.
5. **Error page** no longer claims errors are “noted” (there is no error reporting yet).
6. Found while testing Milestone 3: the signed-out-visitor database test had been failing silently; the test script now fails loudly, and each “blocked” test checks the reason.

## Open items and recommendations (before a public launch)

| Item | Why | Suggested fix |
|---|---|---|
| Rate limiting on Server Actions | Supabase limits auth requests, but app actions (imports, expenses) aren’t rate-limited. | Add per-user limits (e.g. Upstash Redis or Vercel Firewall rules) for imports and writes. |
| Error monitoring | Server errors only go to logs. | Add Sentry (or similar) with personal data scrubbing. |
| Re-authentication for account deletion | Deletion needs a signed-in session and typing DELETE, not the password. | Ask for the password (or a fresh sign-in) before deleting. |
| Multi-factor authentication | Not offered yet. | Enable Supabase MFA (TOTP) and offer it in Settings; require it for admins. |
| Email sending domain | Supabase’s built-in sender is for testing. | Custom SMTP (e.g. Resend) with SPF, DKIM and DMARC on your domain. |
| Dependency updates | — | Run `npm audit` and update dependencies regularly; CI runs `npm audit --audit-level=high` (informational). |
| Backups | — | Enable Supabase point-in-time recovery on the production project. |
| Key rotation | — | Rotate the Supabase service-role key, Stripe keys and `CRON_SECRET` if ever exposed, and on staff changes. |
| Legal pages | Privacy policy, terms and risk disclaimer are drafts. | Have them reviewed by a lawyer before launch. |
| Independent review | This review was done by the team building the app. | A third-party penetration test before handling significant real data or payments. |

## Reporting a problem

If you find a security issue, email the owner privately (not a public GitHub issue) with steps to reproduce. Rotate any exposed key immediately.
