# FundedHQ — Deployment guide

> **Nothing here has been done yet.** Deploying publicly, switching on live payments and connecting real financial accounts each need the owner’s explicit go-ahead. This guide is the plan for when that happens.

FundedHQ is a standard Next.js app. These steps use **Vercel** (the scheduled alert job is already configured for it in `vercel.json`) and a **separate production Supabase project**.

## 0. Before you start

- [ ] `main` is green in GitHub Actions (lint, types, unit tests, build, database tests, browser tests).
- [ ] `npm audit` shows no high-severity issues.
- [ ] The open items in [`SECURITY.md`](./SECURITY.md) you want fixed before launch are done (at least: legal review of the privacy policy, terms and risk disclaimer; custom email domain).
- [ ] You have a domain (e.g. `fundedhq.com`).

## 1. Production database (Supabase)

Use a **new** project for production, not the one you test with.

1. Create the project (choose a region near your users; enable **point-in-time recovery** on a paid plan for backups).
2. In **SQL Editor**, run each file in `supabase/migrations/` **in order of their names**, then `supabase/seed.sql`. (Or with the Supabase CLI: `supabase link` then `supabase db push`.)
3. **Authentication → URL Configuration**: Site URL `https://yourdomain.com`; Redirect URLs `https://yourdomain.com/auth/callback`.
4. **Authentication → Providers → Email**: confirm email on. **Authentication → SMTP**: connect Resend (or another provider) on your own domain — Supabase’s built-in sender is for testing only.
5. Optional: enable Google sign-in and MFA. Add the production address to Google's authorized JavaScript origins and to Supabase → Authentication → URL Configuration. Publish the Google app (Audience → Publish app) so sign-in is not limited to test users.
6. Make yourself admin (once): `update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@yourdomain.com');`

## 2. Hosting (Vercel)

1. **Add New → Project**, import `calebdaw04/fundedHQ`. Framework: Next.js (detected). Build command and output: defaults.
2. Add the environment variables below for **Production** (and **Preview** with test values if you use preview deployments).
3. Deploy, then add your domain under **Settings → Domains**. Vercel provides HTTPS.
4. Check `https://yourdomain.com/api/health` returns `{"status":"ok"}`.

### Environment variables

| Name | Where it comes from | Visible in the browser? |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.com` | yes |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Connect | yes (safe) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → API Keys → publishable | yes (safe; RLS protects data) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → API Keys → secret | **no — server only** |
| `STRIPE_SECRET_KEY` | Stripe → Developers → API keys | **no** |
| `STRIPE_WEBHOOK_SECRET` | Stripe → Webhooks → your endpoint | **no** |
| `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_ELITE_MONTHLY` | Stripe → Product catalogue | no |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe → API keys | yes (not currently used) |
| `RESEND_API_KEY` | Resend → API keys | **no** |
| `EMAIL_FROM` | e.g. `FundedHQ <alerts@yourdomain.com>` (verified domain) | no |
| `CRON_SECRET` | any long random string (`openssl rand -hex 32`) | **no** |
| `PLAID_CLIENT_ID`, `PLAID_SECRET` | from the Plaid dashboard (Keys). Never paste them in chat | **no** |
| `PLAID_ENV`, `PLAID_ALLOW_PRODUCTION` | leave unset for Plaid's test banks. Real banks: `PLAID_ENV=production` and `PLAID_ALLOW_PRODUCTION=true`, only after Plaid approves production and the business exists | **no** |
| `TRADOVATE_CLIENT_ID`, `TRADOVATE_CLIENT_SECRET` | from Tradovate, once FundedHQ is approved (see section 4b) | **no** |
| `TRADOVATE_REDIRECT_URI` | `https://<your-domain>/api/integrations/tradovate/callback`, registered with Tradovate | **no** |
| `INTEGRATION_ENCRYPTION_KEY` | `openssl rand -base64 32`; encrypts stored Tradovate tokens. Never change it without reconnecting everyone | **no** |
| `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` | `true` only if Google is set up | yes |
| `STRIPE_ALLOW_LIVE` | **leave unset** until live payments are authorised | no |

Never put a server-only value in a `NEXT_PUBLIC_` variable.

## 3. Payments (Stripe)

Until live payments are explicitly authorised, production uses **Stripe test mode** (no real charges):

1. Test-mode products and prices for Pro and Elite (see README), test secret key.
2. **Developers → Webhooks → Add endpoint**: `https://yourdomain.com/api/stripe/webhook`, events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`. Copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
3. Activate the customer portal.

**Going live (only with written sign-off):** complete Stripe account activation (business details, bank account), recreate the products and webhook in live mode, swap in the live keys and price IDs, set `STRIPE_ALLOW_LIVE=true`, redeploy, and make one real low-value purchase and refund to confirm.

## 4. Scheduled alerts

`vercel.json` runs `/api/cron/notifications` on weekdays at 12:30 UTC (7:30 am Chicago in winter). Vercel sends `Authorization: Bearer $CRON_SECRET` automatically when `CRON_SECRET` is set. Check **Vercel → Settings → Cron Jobs** after deploying.

## 4b. Tradovate connection (read-only sync)

Off until all four Tradovate variables above are set; until then Settings shows "Coming soon" and traders use CSV import.

1. Get OAuth credentials: apply to the NinjaTrader Ecosystem / Tradovate partner program (the draft application is in the "Tradovate partner application" doc). Prop firm accounts can't use personal API keys.
2. Register the redirect URI exactly as `TRADOVATE_REDIRECT_URI`.
3. Set the variables in Vercel and redeploy. In Settings → Connected platforms, click **Connect Tradovate**, approve on Tradovate's page, then link each Tradovate account to a FundedHQ account.
4. Syncing: every 2 minutes while FundedHQ is open, **Sync now**, and `/api/cron/integrations` (weekdays 21:30 UTC, after the 4 pm Chicago close). On Vercel Pro you can run that cron every 5 minutes (`*/5 13-22 * * 1-5`).
5. What's synced: today's result (cash now − cash at the start of the trading day, including fees), the balance and equity. Days before the connection, or days when nothing synced, still come from CSV import. Synced days win over manual and CSV entries for the same day.

## 4c. Forwarded firm emails (optional)

Traders forward prop firm receipts and payout emails to a private address; FundedHQ reads the firm, amount and type and adds them to Expenses (fees) or to "payouts received" (cash). Email bodies are never stored.

1. Run `supabase/migrations/20261204000000_email_forwarding.sql`.
2. In Resend, open **Emails → Receiving** and note your receiving domain (`<id>.resend.app`, or add your own subdomain such as `in.yourdomain.com`).
3. In Resend, **Webhooks → Add webhook**: URL `https://<your site>/api/inbound/email`, event `email.received`. Copy its signing secret.
4. Set `INBOUND_EMAIL_DOMAIN`, `RESEND_INBOUND_WEBHOOK_SECRET` and `RESEND_API_KEY` in Vercel and redeploy.
5. Settings → Forward firm emails → Create my forwarding address, then follow the Gmail steps shown there.

Emails the reader isn't sure about (no single amount, unknown firm, refunds, failed payments) are listed as "Needs review" and nothing is added.

## 5. After deploying — smoke test

- [ ] Landing page, demo and legal pages load; no console errors.
- [ ] Sign up with a new email, confirm it, finish onboarding, add an account, log a day.
- [ ] Free plan: a third account is refused; Payout Center shows the upgrade prompt.
- [ ] Billing (test mode): buy Pro with `4242 4242 4242 4242`; the plan changes; cancel in the portal.
- [ ] Turn on email alerts; trigger one (e.g. log a large loss on a test account); the email arrives.
- [ ] Settings → Export downloads JSON; Delete account works (and cancels the subscription).
- [ ] `/app/admin` works for you and returns 404 for a non-admin test user.
- [ ] Security headers present (`curl -I https://yourdomain.com` shows `content-security-policy`).

## 6. Running it

- **Monitoring:** add an uptime check on `/api/health`; add error tracking (see SECURITY.md).
- **Backups:** Supabase point-in-time recovery; test a restore once.
- **Database changes:** add a new numbered file to `supabase/migrations/`, run it in the test project, then production. Never edit a migration that has already run.
- **Secrets:** rotate if exposed and when people leave.
- **Firm rules:** keep templates current from the firms’ official pages; publish new versions rather than editing.
