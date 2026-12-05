-- Read-only bank connection (Plaid, Transactions only). Off until FundedHQ has Plaid
-- credentials (PLAID_CLIENT_ID / PLAID_SECRET) and INTEGRATION_ENCRYPTION_KEY.
-- Safe to run more than once.
--
-- Security:
-- - The trader signs in to their bank inside Plaid's own window. FundedHQ never sees a
--   bank username or password.
-- - Only the Transactions product is requested: FundedHQ can read what was charged and
--   deposited. It cannot move money, see account numbers or place payments.
-- - The Plaid access token is encrypted by the server (AES-256-GCM, INTEGRATION_ENCRYPTION_KEY)
--   before it reaches the database, and the table has no grants for signed-in users or
--   visitors: only the server's service role can read it.

-- Rows read from the bank are tagged so they can be told apart from emails and manual entries.
alter table public.expenses drop constraint if exists expenses_source_check;
alter table public.expenses add constraint expenses_source_check check (source in ('manual', 'email', 'bank'));
alter table public.received_payouts drop constraint if exists received_payouts_source_check;
alter table public.received_payouts add constraint received_payouts_source_check check (source in ('manual', 'email', 'bank'));

-- One row per bank the trader connected (a Plaid "item").
create table if not exists public.plaid_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plaid_item_id text not null unique check (char_length(plaid_item_id) <= 100),
  institution_name text check (institution_name is null or char_length(institution_name) <= 120),
  access_token_ciphertext text not null check (char_length(access_token_ciphertext) <= 4000),
  -- Plaid's position in this bank's transaction history, so each sync reads only what's new.
  sync_cursor text check (sync_cursor is null or char_length(sync_cursor) <= 2000),
  status text not null default 'active' check (status in ('active', 'error', 'revoked')),
  last_synced_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists plaid_items_user_idx on public.plaid_items (user_id);
drop trigger if exists plaid_items_updated_at on public.plaid_items;
create trigger plaid_items_updated_at before update on public.plaid_items
  for each row execute function public.set_updated_at();
alter table public.plaid_items enable row level security;
revoke all on public.plaid_items from anon, authenticated;
-- A signed-in trader can see which banks are connected, never the stored token or cursor.
drop policy if exists plaid_items_select_own on public.plaid_items;
create policy plaid_items_select_own on public.plaid_items for select to authenticated
  using (user_id = (select auth.uid()));
grant select (id, user_id, institution_name, status, last_synced_at, last_error, created_at) on public.plaid_items to authenticated;
grant select, insert, update, delete on public.plaid_items to service_role;

-- What happened to each bank transaction that looked like a prop firm or trading tool.
-- Transactions that have nothing to do with trading are never stored.
create table if not exists public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id uuid not null references public.plaid_items (id) on delete cascade,
  plaid_transaction_id text not null unique check (char_length(plaid_transaction_id) <= 100),
  posted_on date not null,
  -- Positive = money out of the account (a charge), negative = money in (a deposit).
  amount_cents bigint not null check (amount_cents <> 0),
  description text check (description is null or char_length(description) <= 200),
  firm_name text check (firm_name is null or char_length(firm_name) <= 80),
  vendor text check (vendor is null or char_length(vendor) <= 80),
  kind text not null check (kind in ('fee', 'payout')),
  category public.expense_category,
  -- added: counted in Expenses. needs_review: waiting for a category or firm.
  -- duplicate: an email or manual entry already recorded it. ignored: the trader said it isn’t one.
  status text not null check (status in ('added', 'needs_review', 'duplicate', 'ignored')),
  expense_id uuid references public.expenses (id) on delete set null,
  received_payout_id uuid references public.received_payouts (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists bank_transactions_user_idx on public.bank_transactions (user_id, posted_on desc);
alter table public.bank_transactions enable row level security;
drop policy if exists bank_transactions_select_own on public.bank_transactions;
create policy bank_transactions_select_own on public.bank_transactions for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.bank_transactions to authenticated;
revoke insert, update, delete on public.bank_transactions from anon, authenticated;
revoke all on public.bank_transactions from anon;
grant select, insert, update, delete on public.bank_transactions to service_role;
