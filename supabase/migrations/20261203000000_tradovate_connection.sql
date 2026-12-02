-- Tradovate connection (read-only sync). Off until FundedHQ has Tradovate OAuth
-- credentials (TRADOVATE_CLIENT_ID / _SECRET); see DEPLOYMENT.md.
--
-- Security:
-- - No passwords anywhere. Traders sign in on Tradovate's own page (OAuth).
-- - Access tokens are encrypted by the server (AES-256-GCM, INTEGRATION_ENCRYPTION_KEY)
--   before they reach the database, and the secrets table has no grants for signed-in
--   users or visitors at all: only the server's service role can read it.
-- - Tokens are only used to read accounts and balances; FundedHQ never places orders.

create table if not exists public.integration_secrets (
  connection_id uuid primary key references public.integration_connections (id) on delete cascade,
  access_token_ciphertext text not null check (char_length(access_token_ciphertext) <= 20000),
  expires_at timestamptz not null,
  api_hosts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
drop trigger if exists integration_secrets_updated_at on public.integration_secrets;
create trigger integration_secrets_updated_at before update on public.integration_secrets
  for each row execute function public.set_updated_at();
alter table public.integration_secrets enable row level security;
revoke all on public.integration_secrets from anon, authenticated;

-- Each Tradovate account the trader allowed, and which FundedHQ account it feeds.
create table if not exists public.integration_account_links (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.integration_connections (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider_account_id text not null check (char_length(provider_account_id) <= 64),
  provider_account_name text not null check (char_length(provider_account_name) <= 128),
  environment text not null check (environment in ('demo', 'live')),
  trading_account_id uuid references public.trading_accounts (id) on delete set null,
  last_balance_cents bigint,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, provider_account_id, environment)
);
create unique index if not exists integration_account_links_one_per_account
  on public.integration_account_links (trading_account_id) where trading_account_id is not null;
create index if not exists integration_account_links_user_idx on public.integration_account_links (user_id);
drop trigger if exists integration_account_links_updated_at on public.integration_account_links;
create trigger integration_account_links_updated_at before update on public.integration_account_links
  for each row execute function public.set_updated_at();
alter table public.integration_account_links enable row level security;
drop policy if exists integration_account_links_select_own on public.integration_account_links;
create policy integration_account_links_select_own on public.integration_account_links for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.integration_account_links to authenticated;
revoke insert, update, delete on public.integration_account_links from anon, authenticated;
revoke all on public.integration_account_links from anon;
grant select on public.integration_connections to authenticated;

-- The server (service role) reads and writes both tables.
grant select, insert, update, delete on public.integration_secrets, public.integration_account_links to service_role;
