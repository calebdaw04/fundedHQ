-- FundedHQ — initial schema (Milestone 2)
--
-- Conventions
--   * UUID primary keys (gen_random_uuid), except audit_logs (identity bigint).
--   * Money is stored as bigint cents (*_cents). Never floats.
--   * Every user-owned row has user_id → auth.users(id) ON DELETE CASCADE, so
--     deleting the auth user deletes their data (account deletion).
--   * Row-level security is enabled on every table. Users reach only their own
--     rows; reference data (firms, plans, published rule versions) is read-only.
--   * No brokerage, prop firm or platform passwords are ever stored.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('user', 'admin');
create type public.account_type as enum ('evaluation', 'sim_funded', 'live_funded');
create type public.drawdown_method as enum ('static', 'eod_trailing', 'intraday_trailing');
create type public.threshold_basis as enum ('balance', 'equity');
create type public.data_source as enum ('manual', 'csv_import', 'integration');
create type public.expense_category as enum (
  'evaluation_fee', 'activation_fee', 'reset_fee', 'monthly_account_fee',
  'platform_subscription', 'market_data', 'trade_copier', 'education', 'other'
);
create type public.rule_verification as enum ('verified', 'unverified', 'user_confirmed');
create type public.rule_status as enum ('draft', 'published', 'archived');
create type public.plan_tier as enum ('free', 'pro', 'elite');
create type public.subscription_status as enum (
  'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused'
);
create type public.import_status as enum ('pending', 'completed', 'failed');
create type public.connection_status as enum ('pending', 'active', 'error', 'revoked');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user, created by trigger)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  role public.user_role not null default 'user',
  -- Onboarding answers: { firms: text[], accountCount: text, platforms: text[], goals: text[] }
  onboarding jsonb not null default '{}'::jsonb,
  onboarding_completed_at timestamptz,
  -- Risk warning levels as a share of the loss allowance remaining (bps).
  caution_at_or_below_bps integer not null default 5000,
  high_risk_below_bps integer not null default 2500,
  timezone text not null default 'America/Chicago' check (char_length(timezone) <= 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_warning_levels check (
    high_risk_below_bps > 0 and high_risk_below_bps <= caution_at_or_below_bps and caution_at_or_below_bps <= 10000
  )
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- Reference data: firms, plans, rule versions
-- ---------------------------------------------------------------------------
create table public.prop_firms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  website_url text check (website_url is null or website_url like 'https://%'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger prop_firms_updated_at before update on public.prop_firms
  for each row execute function public.set_updated_at();

create table public.firm_plans (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.prop_firms (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  account_type public.account_type not null,
  account_size_cents bigint check (account_size_cents > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (firm_id, name, account_type, account_size_cents)
);
create index firm_plans_firm_idx on public.firm_plans (firm_id);
create trigger firm_plans_updated_at before update on public.firm_plans
  for each row execute function public.set_updated_at();

-- Versioned rules. Unknown values stay null; templates are never invented.
create table public.rule_versions (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.prop_firms (id) on delete restrict,
  plan_id uuid references public.firm_plans (id) on delete restrict,
  account_type public.account_type not null,
  version integer not null check (version > 0),
  effective_date date not null,
  purchased_from date,
  purchased_to date,
  drawdown jsonb not null default '{}'::jsonb,
  payout jsonb not null default '{}'::jsonb,
  consistency jsonb,
  profit_target_cents bigint check (profit_target_cents >= 0),
  min_trading_days_to_pass integer check (min_trading_days_to_pass >= 0),
  news_trading_restriction text,
  position_limit text,
  source_url text check (source_url is null or source_url like 'https://%'),
  last_verified_on date,
  verification public.rule_verification not null default 'unverified',
  status public.rule_status not null default 'draft',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (firm_id, plan_id, account_type, version),
  constraint rule_versions_purchase_window check (purchased_to is null or purchased_from is null or purchased_to >= purchased_from),
  constraint rule_versions_verified_needs_source check (verification <> 'verified' or (source_url is not null and last_verified_on is not null))
);
create index rule_versions_lookup_idx on public.rule_versions (firm_id, account_type, status, effective_date desc);
create trigger rule_versions_updated_at before update on public.rule_versions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Trading accounts
-- ---------------------------------------------------------------------------
create table public.trading_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 80),
  identifier text check (char_length(identifier) <= 80),
  firm_id uuid references public.prop_firms (id) on delete set null,
  firm_name text not null check (char_length(firm_name) between 1 and 80),
  plan_name text check (char_length(plan_name) <= 120),
  account_type public.account_type not null,
  platform text check (char_length(platform) <= 60),
  purchase_date date,
  activation_date date,
  account_size_cents bigint not null check (account_size_cents > 0),
  starting_balance_cents bigint not null,
  highest_recorded_balance_cents bigint,
  highest_recorded_equity_cents bigint,
  current_equity_cents bigint,
  -- Drawdown rules
  drawdown_method public.drawdown_method not null,
  max_drawdown_cents bigint not null check (max_drawdown_cents > 0),
  trailing_stops_at_cents bigint,
  daily_loss_limit_cents bigint check (daily_loss_limit_cents > 0),
  threshold_basis public.threshold_basis not null default 'balance',
  withdrawal_resets_high_water boolean not null default false,
  daily_loss_hard_breach boolean not null default false,
  -- Evaluation rules
  profit_target_cents bigint check (profit_target_cents >= 0),
  min_trading_days_to_pass integer check (min_trading_days_to_pass >= 0),
  -- Payout rules (validated by the app's PayoutRuleSet schema). Null = none on record.
  payout_rules jsonb,
  rule_version_id uuid references public.rule_versions (id) on delete set null,
  -- Lifecycle
  marked_breached_at timestamptz,
  archived_at timestamptz,
  notes text check (char_length(notes) <= 2000),
  data_source public.data_source not null default 'manual',
  last_data_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trading_accounts_hard_breach_needs_limit check (not daily_loss_hard_breach or daily_loss_limit_cents is not null)
);
create index trading_accounts_user_idx on public.trading_accounts (user_id, archived_at);
-- Duplicate detection for imports and bulk creation.
create unique index trading_accounts_identifier_uniq
  on public.trading_accounts (user_id, lower(firm_name), lower(identifier))
  where identifier is not null and identifier <> '';
create trigger trading_accounts_updated_at before update on public.trading_accounts
  for each row execute function public.set_updated_at();

create table public.account_rule_overrides (
  account_id uuid primary key references public.trading_accounts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  drawdown jsonb not null default '{}'::jsonb,
  payout jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger account_rule_overrides_updated_at before update on public.account_rule_overrides
  for each row execute function public.set_updated_at();

create table public.account_balance_snapshots (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  captured_at timestamptz not null default now(),
  balance_cents bigint not null,
  equity_cents bigint,
  source public.data_source not null default 'manual'
);
create index account_balance_snapshots_account_idx on public.account_balance_snapshots (account_id, captured_at desc);

-- ---------------------------------------------------------------------------
-- Imports, trades and daily P&L
-- ---------------------------------------------------------------------------
create table public.trade_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid references public.trading_accounts (id) on delete set null,
  file_name text check (char_length(file_name) <= 255),
  platform text check (char_length(platform) <= 60),
  row_count integer not null default 0 check (row_count >= 0),
  status public.import_status not null default 'pending',
  errors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index trade_imports_user_idx on public.trade_imports (user_id, created_at desc);

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  import_id uuid references public.trade_imports (id) on delete set null,
  external_id text check (char_length(external_id) <= 120),
  symbol text not null check (char_length(symbol) <= 30),
  side text check (side in ('long', 'short')),
  quantity integer check (quantity > 0),
  entry_time timestamptz,
  exit_time timestamptz,
  entry_price numeric(20, 6),
  exit_price numeric(20, 6),
  pnl_cents bigint not null,
  fees_cents bigint not null default 0 check (fees_cents >= 0),
  trade_date date not null,
  created_at timestamptz not null default now(),
  unique (account_id, external_id)
);
create index trades_account_date_idx on public.trades (account_id, trade_date);

-- One row per account, date and source. The app merges sources per date
-- (integration > csv_import > manual) so imports never double-count manual entries.
create table public.daily_pnl (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  trade_date date not null,
  net_pnl_cents bigint not null,
  trades integer check (trades >= 0),
  winning_trades integer check (winning_trades >= 0),
  intraday_high_balance_cents bigint,
  intraday_high_equity_cents bigint,
  source public.data_source not null default 'manual',
  import_id uuid references public.trade_imports (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, trade_date, source),
  constraint daily_pnl_wins_le_trades check (winning_trades is null or trades is null or winning_trades <= trades)
);
create index daily_pnl_user_date_idx on public.daily_pnl (user_id, trade_date);
create trigger daily_pnl_updated_at before update on public.daily_pnl
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Payouts and expenses
-- ---------------------------------------------------------------------------
create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  payout_date date not null,
  gross_amount_cents bigint not null check (gross_amount_cents > 0),
  -- Cash actually received after split and fees. Null = not recorded (app applies the split).
  net_received_cents bigint check (net_received_cents >= 0),
  deducted_from_balance boolean not null default true,
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payouts_account_idx on public.payouts (account_id, payout_date);
create index payouts_user_idx on public.payouts (user_id, payout_date);
create trigger payouts_updated_at before update on public.payouts
  for each row execute function public.set_updated_at();

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Kept when the account is deleted so business profitability stays accurate.
  account_id uuid references public.trading_accounts (id) on delete set null,
  category public.expense_category not null,
  description text check (char_length(description) <= 200),
  amount_cents bigint not null check (amount_cents > 0),
  incurred_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index expenses_user_idx on public.expenses (user_id, incurred_on);
create index expenses_account_idx on public.expenses (account_id);
create trigger expenses_updated_at before update on public.expenses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Billing, notifications, integrations, audit
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  plan public.plan_tier not null default 'free',
  status public.subscription_status,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid references public.trading_accounts (id) on delete cascade,
  type text not null check (char_length(type) <= 60),
  title text not null check (char_length(title) <= 160),
  body text check (char_length(body) <= 2000),
  -- Deduplication: one notification per user and key (e.g. "dd-caution:<account>:<date>").
  dedupe_key text not null check (char_length(dedupe_key) <= 200),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default false,
  -- Per-type switches, e.g. { "drawdown_caution": true, "payout_eligible": true }
  types jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger notification_preferences_updated_at before update on public.notification_preferences
  for each row execute function public.set_updated_at();

-- Future platform connections. Holds status only — never passwords. OAuth tokens,
-- when added, must live in an encrypted store (e.g. Supabase Vault), not here.
create table public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('tradovate', 'ninjatrader', 'rithmic', 'projectx', 'mock')),
  status public.connection_status not null default 'pending',
  external_account_ids text[] not null default '{}',
  last_synced_at timestamptz,
  last_error text check (char_length(last_error) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);
create trigger integration_connections_updated_at before update on public.integration_connections
  for each row execute function public.set_updated_at();

create table public.audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  action text not null check (char_length(action) <= 80),
  entity_type text check (char_length(entity_type) <= 60),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_user_idx on public.audit_logs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- New user → profile, preferences, free subscription
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  insert into public.notification_preferences (user_id) values (new.id) on conflict (user_id) do nothing;
  insert into public.subscriptions (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.prop_firms enable row level security;
alter table public.firm_plans enable row level security;
alter table public.rule_versions enable row level security;
alter table public.trading_accounts enable row level security;
alter table public.account_rule_overrides enable row level security;
alter table public.account_balance_snapshots enable row level security;
alter table public.trade_imports enable row level security;
alter table public.trades enable row level security;
alter table public.daily_pnl enable row level security;
alter table public.payouts enable row level security;
alter table public.expenses enable row level security;
alter table public.subscriptions enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.integration_connections enable row level security;
alter table public.audit_logs enable row level security;

-- True when the account exists and belongs to the current user.
create or replace function public.owns_account(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trading_accounts a where a.id = p_account_id and a.user_id = (select auth.uid())
  );
$$;

-- Profiles: read and update your own; role can't be changed (column grants below).
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Reference data: readable by everyone, writable by admins.
create policy prop_firms_read on public.prop_firms for select to anon, authenticated using (true);
create policy prop_firms_admin on public.prop_firms for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy firm_plans_read on public.firm_plans for select to anon, authenticated using (true);
create policy firm_plans_admin on public.firm_plans for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy rule_versions_read on public.rule_versions for select to anon, authenticated
  using (status = 'published' or public.is_admin());
create policy rule_versions_admin on public.rule_versions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Accounts: full access to your own.
create policy trading_accounts_own on public.trading_accounts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Child rows: yours, and attached to an account you own.
create policy account_rule_overrides_own on public.account_rule_overrides for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_account(account_id));
create policy account_balance_snapshots_own on public.account_balance_snapshots for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_account(account_id));
create policy trade_imports_own on public.trade_imports for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (account_id is null or public.owns_account(account_id)));
create policy trades_own on public.trades for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_account(account_id));
create policy daily_pnl_own on public.daily_pnl for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_account(account_id));
create policy payouts_own on public.payouts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_account(account_id));
create policy expenses_own on public.expenses for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (account_id is null or public.owns_account(account_id)));

-- Subscriptions: read your own. Written only by the server (Stripe webhooks, service role).
create policy subscriptions_select_own on public.subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

-- Notifications: read, mark read and delete your own. Created by the server.
create policy notifications_select_own on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete_own on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

create policy notification_preferences_own on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy notification_preferences_update_own on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy integration_connections_select_own on public.integration_connections for select to authenticated
  using (user_id = (select auth.uid()));

-- Audit log: users can append entries about themselves; only admins can read.
create policy audit_logs_insert_own on public.audit_logs for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy audit_logs_admin_read on public.audit_logs for select to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Table privileges. Granted explicitly so the schema works whether or not the
-- Supabase project grants Data API access to new tables automatically.
-- Row-level security above still decides which rows each user can touch.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
-- Signed-out visitors can only read the public firm catalogue.
revoke all on all tables in schema public from anon;
grant select on public.prop_firms, public.firm_plans, public.rule_versions to anon;

-- ---------------------------------------------------------------------------
-- Column privileges: stop users changing fields they shouldn't
-- ---------------------------------------------------------------------------
revoke update on public.profiles from anon, authenticated;
grant update (display_name, onboarding, onboarding_completed_at, caution_at_or_below_bps, high_risk_below_bps, timezone)
  on public.profiles to authenticated;

revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

revoke insert, update, delete on public.subscriptions from anon, authenticated;
revoke insert, update, delete on public.integration_connections from anon, authenticated;
revoke update, delete on public.audit_logs from anon, authenticated;

-- Rows can't be moved to another user: every update policy's WITH CHECK requires
-- user_id = auth.uid() (and, for child rows, an account the user owns).
