-- Forwarded firm emails: each user gets a private address; prop firm receipts and
-- payout emails sent to it are read by the server and turned into expenses and
-- received payouts. Email bodies are never stored, only what was read from them.
-- Safe to run more than once.

-- Fees can belong to a firm without being linked to one account (e.g. a receipt
-- that doesn't name the account). `source` says where a row came from.
alter table public.expenses add column if not exists firm_name text check (firm_name is null or char_length(firm_name) between 1 and 80);
alter table public.expenses add column if not exists source text not null default 'manual' check (source in ('manual', 'email'));

-- Cash received from a firm (payout emails, or entered by hand), separate from the
-- payouts recorded on an account's balance so they never change drawdown maths.
create table if not exists public.received_payouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  firm_name text not null check (char_length(firm_name) between 1 and 80),
  received_on date not null,
  amount_cents bigint not null check (amount_cents > 0),
  source text not null default 'manual' check (source in ('manual', 'email')),
  note text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists received_payouts_user_idx on public.received_payouts (user_id, received_on);

-- One private forwarding address per user: <token>@<inbound domain>.
create table if not exists public.inbound_addresses (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token text not null unique check (token ~ '^[a-z0-9]{20,40}$'),
  created_at timestamptz not null default now()
);

-- What happened to each forwarded email. No body is kept.
create table if not exists public.inbound_emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider_email_id text not null check (char_length(provider_email_id) <= 100),
  received_at timestamptz not null,
  sender_domain text check (sender_domain is null or char_length(sender_domain) <= 100),
  subject text check (subject is null or char_length(subject) <= 300),
  firm_name text check (firm_name is null or char_length(firm_name) <= 80),
  kind text not null check (kind in ('fee', 'payout', 'unknown', 'gmail_confirmation')),
  category public.expense_category,
  amount_cents bigint check (amount_cents is null or amount_cents > 0),
  status text not null check (status in ('added', 'needs_review', 'duplicate', 'ignored')),
  -- Why it needs review, or the Gmail forwarding confirmation code.
  note text check (note is null or char_length(note) <= 200),
  expense_id uuid references public.expenses (id) on delete set null,
  received_payout_id uuid references public.received_payouts (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, provider_email_id)
);
create index if not exists inbound_emails_user_idx on public.inbound_emails (user_id, received_at desc);

alter table public.received_payouts enable row level security;
alter table public.inbound_addresses enable row level security;
alter table public.inbound_emails enable row level security;

-- Received payouts: the owner can read, add, change and delete their own.
drop policy if exists received_payouts_own on public.received_payouts;
create policy received_payouts_own on public.received_payouts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.received_payouts to authenticated;

-- Addresses: read your own; only the server creates them.
drop policy if exists inbound_addresses_select_own on public.inbound_addresses;
create policy inbound_addresses_select_own on public.inbound_addresses for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.inbound_addresses to authenticated;
revoke insert, update, delete on public.inbound_addresses from authenticated;

-- Email log: read and delete your own; only the server writes it.
drop policy if exists inbound_emails_select_own on public.inbound_emails;
create policy inbound_emails_select_own on public.inbound_emails for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists inbound_emails_delete_own on public.inbound_emails;
create policy inbound_emails_delete_own on public.inbound_emails for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, delete on public.inbound_emails to authenticated;
revoke insert, update on public.inbound_emails from authenticated;

revoke all on public.received_payouts, public.inbound_addresses, public.inbound_emails from anon;
grant select, insert, update, delete on public.received_payouts, public.inbound_addresses, public.inbound_emails to service_role;
