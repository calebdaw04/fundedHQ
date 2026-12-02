-- Row-level security tests. Run with scripts/test-db.sh (needs a local Postgres).
\set ON_ERROR_STOP 1
-- Helpers -------------------------------------------------------------------
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false);
  execute 'set role ' || case when uid is null then 'anon' else 'authenticated' end;
end $$;
create or replace function pg_temp.must_fail(label text, stmt text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'PASS  %  (blocked: %)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL  % — statement was allowed: %', label, stmt;
end $$;
-- Like must_fail, but the error must mention `expected` (so the right check is what blocked it).
create or replace function pg_temp.must_fail_with(label text, expected text, stmt text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if position(expected in sqlerrm) = 0 then
      raise exception 'FAIL  % — blocked for the wrong reason: %', label, sqlerrm;
    end if;
    raise notice 'PASS  %  (blocked: %)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL  % — statement was allowed: %', label, stmt;
end $$;
create or replace function pg_temp.must_equal(label text, got bigint, want bigint) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FAIL  % — got %, want %', label, got, want; end if;
  raise notice 'PASS  %  (%)', label, got;
end $$;

-- Two users ------------------------------------------------------------------
insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.com'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@example.com');
select pg_temp.must_equal('signup creates profile, preferences, free subscription',
  (select count(*) from public.profiles) + (select count(*) from public.notification_preferences) + (select count(*) from public.subscriptions where plan = 'free'), 6);

-- A creates an account and data ------------------------------------------------
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into public.trading_accounts (id, user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents)
values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A eval', 'Topstep', 'evaluation', 5000000, 5000000, 'eod_trailing', 200000);
insert into public.daily_pnl (account_id, user_id, trade_date, net_pnl_cents, source) values
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-11-30', 25000, 'manual'),
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-11-30', 24000, 'csv_import');
select pg_temp.must_equal('manual and imported rows for the same date coexist (merged by the app)', (select count(*) from public.daily_pnl), 2);
select pg_temp.must_fail('duplicate day for the same source',
  $q$insert into public.daily_pnl (account_id, user_id, trade_date, net_pnl_cents, source) values ('11111111-1111-1111-1111-111111111111','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','2026-11-30',1,'manual')$q$);
select pg_temp.must_fail('A creating an account owned by B',
  $q$insert into public.trading_accounts (user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','x','Topstep','evaluation',1,1,'static',1)$q$);
select pg_temp.must_fail('moving an account to another user',
  $q$update public.trading_accounts set user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' where id = '11111111-1111-1111-1111-111111111111'$q$);
select pg_temp.must_fail('hard daily-loss breach without a daily limit',
  $q$insert into public.trading_accounts (user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents, daily_loss_hard_breach) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','x','Alpha Funded','evaluation',5000000,5000000,'static',250000,true)$q$);
select pg_temp.must_fail('negative account size',
  $q$insert into public.trading_accounts (user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','x','Topstep','evaluation',-5,1,'static',1)$q$);
-- A is on Pro from here, so the Free account limit doesn't mask the checks below.
reset role;
update public.subscriptions set plan = 'pro', status = 'active' where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into public.trading_accounts (user_id, nickname, identifier, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A dup 1', 'XFA-1', 'Topstep', 'sim_funded', 5000000, 5000000, 'eod_trailing', 200000);
select pg_temp.must_fail_with('duplicate identifier at the same firm (case-insensitive)', 'identifier_uniq',
  $q$insert into public.trading_accounts (user_id, nickname, identifier, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','A dup 2','xfa-1','topstep','sim_funded',5000000,5000000,'eod_trailing',200000)$q$);
insert into public.payouts (account_id, user_id, payout_date, gross_amount_cents) values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-11-30', 100000);
insert into public.expenses (id, user_id, account_id, category, amount_cents, incurred_on) values ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'evaluation_fee', 9900, '2026-11-01');

-- Profile, subscription, audit -------------------------------------------------
update public.profiles set display_name = 'Trader A' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select pg_temp.must_fail('making yourself an admin', $q$update public.profiles set role = 'admin' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'$q$);
select pg_temp.must_fail('upgrading your own plan', $q$update public.subscriptions set plan = 'elite' where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'$q$);
select pg_temp.must_fail('inserting your own subscription row', $q$insert into public.subscriptions (user_id, plan) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','pro')$q$);
insert into public.audit_logs (user_id, action) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'account.create');
select pg_temp.must_fail('writing an audit entry as someone else', $q$insert into public.audit_logs (user_id, action) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','x')$q$);
select pg_temp.must_equal('non-admins can''t read the audit log', (select count(*) from public.audit_logs), 0);
select pg_temp.must_fail('editing an audit entry', $q$update public.audit_logs set action = 'x'$q$);

-- B can't see or touch A's data -------------------------------------------------
select pg_temp.as_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
select pg_temp.must_equal('B sees none of A''s accounts', (select count(*) from public.trading_accounts), 0);
select pg_temp.must_equal('B sees none of A''s daily P&L', (select count(*) from public.daily_pnl), 0);
select pg_temp.must_equal('B sees none of A''s payouts', (select count(*) from public.payouts), 0);
select pg_temp.must_equal('B sees none of A''s expenses', (select count(*) from public.expenses), 0);
select pg_temp.must_equal('B sees only their own profile', (select count(*) from public.profiles), 1);
with u as (update public.trading_accounts set nickname = 'hacked' returning 1) select pg_temp.must_equal('B''s update touches nothing', (select count(*) from u), 0);
with d as (delete from public.trading_accounts returning 1) select pg_temp.must_equal('B''s delete removes nothing', (select count(*) from d), 0);
select pg_temp.must_fail('B adding a day to A''s account',
  $q$insert into public.daily_pnl (account_id, user_id, trade_date, net_pnl_cents) values ('11111111-1111-1111-1111-111111111111','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','2026-11-29',1)$q$);
select pg_temp.must_fail('B recording a payout on A''s account',
  $q$insert into public.payouts (account_id, user_id, payout_date, gross_amount_cents) values ('11111111-1111-1111-1111-111111111111','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','2026-11-29',100)$q$);
select pg_temp.must_fail('B linking an expense to A''s account',
  $q$insert into public.expenses (user_id, account_id, category, amount_cents, incurred_on) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','11111111-1111-1111-1111-111111111111','other',100,'2026-11-29')$q$);

-- Signed-out visitors ------------------------------------------------------------
select pg_temp.as_user(null);
select pg_temp.must_fail('signed-out visitors reading accounts', $q$select count(*) from public.trading_accounts$q$);
select pg_temp.must_fail('signed-out visitors reading expenses', $q$select count(*) from public.expenses$q$);
select pg_temp.must_equal('signed-out visitors can read the firm list', (select count(*) from public.prop_firms), 17);
select pg_temp.must_fail('signed-out visitors can''t add firms', $q$insert into public.prop_firms (name, slug) values ('Fake','fake')$q$);

-- Notifications: only read_at can change ------------------------------------------
reset role;
insert into public.notifications (user_id, type, title, dedupe_key) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'drawdown_caution', 'Caution', 'dd:1');
select pg_temp.must_fail('duplicate notification (dedupe key)', $q$insert into public.notifications (user_id, type, title, dedupe_key) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','drawdown_caution','Caution','dd:1')$q$);
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
update public.notifications set read_at = now();
select pg_temp.must_fail('editing a notification''s text', $q$update public.notifications set title = 'x'$q$);
select pg_temp.must_fail('a user creating their own notification', $q$insert into public.notifications (user_id, type, title, dedupe_key) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','x','Fake alert','fake:1')$q$);
select pg_temp.as_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
select pg_temp.must_equal('B sees none of A''s notifications', (select count(*) from public.notifications), 0);
update public.notification_preferences set email_enabled = true where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
select pg_temp.must_equal('B can''t turn on A''s emails', (select count(*) from public.notification_preferences where email_enabled), 0);

-- Rule versions: only published ones are visible -----------------------------------
reset role;
insert into public.rule_versions (firm_id, account_type, version, effective_date, status)
  select id, 'evaluation', 1, '2026-01-01', 'draft' from public.prop_firms where slug = 'topstep';
insert into public.rule_versions (firm_id, account_type, version, effective_date, status)
  select id, 'evaluation', 2, '2026-06-01', 'published' from public.prop_firms where slug = 'topstep';
select pg_temp.must_fail('marking a rule verified without a source',
  $q$insert into public.rule_versions (firm_id, account_type, version, effective_date, verification) select id, 'evaluation', 3, '2026-07-01', 'verified' from public.prop_firms where slug = 'topstep'$q$);
select pg_temp.as_user(null);
select pg_temp.must_equal('visitors see published rule versions only', (select count(*) from public.rule_versions where plan_id is null), 1);
select pg_temp.must_equal('visitors see the published firm rule templates', (select count(*) from public.rule_versions where plan_id is not null and status = 'published' and verification = 'verified' and source_url like 'https://%'), (select count(*) from public.rule_versions where plan_id is not null));

-- Rule templates: only admins write; users read published; accounts can pin a version --
select pg_temp.as_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
select pg_temp.must_equal('signed-in users see published rule versions only', (select count(*) from public.rule_versions where plan_id is null), 1);
select pg_temp.must_fail('a regular user adding a rule version',
  $q$insert into public.rule_versions (firm_id, account_type, version, effective_date) select id, 'evaluation', 9, '2026-07-01' from public.prop_firms where slug = 'topstep'$q$);
select pg_temp.must_fail('a regular user adding a plan',
  $q$insert into public.firm_plans (firm_id, name, account_type) select id, '50K', 'evaluation' from public.prop_firms where slug = 'topstep'$q$);
select pg_temp.must_fail('a regular user adding a firm', $q$insert into public.prop_firms (name, slug) values ('Fake', 'fake')$q$);
reset role;
update public.profiles set role = 'admin' where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
select pg_temp.as_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.firm_plans (id, firm_id, name, account_type, account_size_cents)
  select '22222222-2222-2222-2222-222222222222', id, '50K', 'evaluation', 5000000 from public.prop_firms where slug = 'topstep';
insert into public.rule_versions (id, firm_id, plan_id, account_type, version, effective_date, drawdown, source_url, last_verified_on, verification)
  select '33333333-3333-3333-3333-333333333333', id, '22222222-2222-2222-2222-222222222222', 'evaluation', 1, '2026-09-01',
         '{"method":"eod_trailing","maxDrawdown":200000}', 'https://example.com/rules', '2026-11-30', 'verified'
  from public.prop_firms where slug = 'topstep';
select pg_temp.must_equal('admins see drafts too', (select count(*) from public.rule_versions where plan_id is null or id = '33333333-3333-3333-3333-333333333333'), 3);
update public.rule_versions set status = 'published' where id = '33333333-3333-3333-3333-333333333333';
select pg_temp.must_fail('a source that isn''t https', $q$update public.rule_versions set source_url = 'http://example.com' where id = '33333333-3333-3333-3333-333333333333'$q$);
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
update public.trading_accounts set rule_version_id = '33333333-3333-3333-3333-333333333333' where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.must_equal('an account can pin a published version', (select count(*) from public.trading_accounts where rule_version_id is not null), 1);
select pg_temp.must_equal('a published version is visible to users', (select count(*) from public.rule_versions where id = '33333333-3333-3333-3333-333333333333'), 1);
select pg_temp.as_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
update public.rule_versions set status = 'archived' where id = '33333333-3333-3333-3333-333333333333';
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
select pg_temp.must_equal('archived versions are hidden from users', (select count(*) from public.rule_versions where id = '33333333-3333-3333-3333-333333333333'), 0);
select pg_temp.must_equal('accounts keep their pinned version after it is archived', (select count(*) from public.trading_accounts where rule_version_id = '33333333-3333-3333-3333-333333333333'), 1);
reset role;
update public.profiles set role = 'user' where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

-- Plan account limits (enforced by trigger) -------------------------------------------
reset role;
insert into auth.users (id, email) values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'c@example.com');
select pg_temp.as_user('cccccccc-cccc-cccc-cccc-cccccccccccc');
insert into public.trading_accounts (user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents)
  select 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'C ' || g, 'Topstep', 'evaluation', 5000000, 5000000, 'static', 200000 from generate_series(1, 2) g;
select pg_temp.must_fail_with('a third account on the Free plan', 'account_limit',
  $q$insert into public.trading_accounts (user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents) values ('cccccccc-cccc-cccc-cccc-cccccccccccc','C 3','Topstep','evaluation',5000000,5000000,'static',200000)$q$);
update public.trading_accounts set archived_at = now() where nickname = 'C 1';
insert into public.trading_accounts (user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents)
  values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'C 3', 'Topstep', 'evaluation', 5000000, 5000000, 'static', 200000);
select pg_temp.must_equal('archiving frees a slot', (select count(*) from public.trading_accounts where archived_at is null), 2);
select pg_temp.must_fail_with('unarchiving past the limit', 'account_limit', $q$update public.trading_accounts set archived_at = null where nickname = 'C 1'$q$);
select pg_temp.must_fail('changing your own plan to get more accounts', $q$update public.subscriptions set plan = 'elite', status = 'active'$q$);
reset role;
update public.subscriptions set plan = 'pro', status = 'active' where user_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
select pg_temp.as_user('cccccccc-cccc-cccc-cccc-cccccccccccc');
update public.trading_accounts set archived_at = null where nickname = 'C 1';
select pg_temp.must_equal('a paid plan raises the limit', (select count(*) from public.trading_accounts where archived_at is null), 3);
insert into public.trading_accounts (user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents)
  select 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'P ' || g, 'Topstep', 'evaluation', 5000000, 5000000, 'static', 200000 from generate_series(1, 7) g;
select pg_temp.must_equal('Pro allows 10 active accounts', (select count(*) from public.trading_accounts where archived_at is null), 10);
select pg_temp.must_fail_with('an 11th account on Pro', 'account_limit',
  $q$insert into public.trading_accounts (user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents) values ('cccccccc-cccc-cccc-cccc-cccccccccccc','P 8','Topstep','evaluation',5000000,5000000,'static',200000)$q$);
update public.trading_accounts set archived_at = now() where nickname like 'P %';
reset role;
update public.subscriptions set plan = 'pro', status = 'canceled' where user_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
select pg_temp.as_user('cccccccc-cccc-cccc-cccc-cccccccccccc');
select pg_temp.must_fail_with('a canceled plan falls back to the Free limit', 'account_limit',
  $q$insert into public.trading_accounts (user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents) values ('cccccccc-cccc-cccc-cccc-cccccccccccc','C 4','Topstep','evaluation',5000000,5000000,'static',200000)$q$);
select pg_temp.must_equal('existing accounts are kept after a downgrade', (select count(*) from public.trading_accounts where archived_at is null), 3);
select pg_temp.must_fail('calling the limit trigger function directly', $q$select public.enforce_account_limit()$q$);
reset role;
update public.profiles set role = 'admin' where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
select pg_temp.as_user('cccccccc-cccc-cccc-cccc-cccccccccccc');
insert into public.trading_accounts (user_id, nickname, firm_name, account_type, account_size_cents, starting_balance_cents, drawdown_method, max_drawdown_cents)
  values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'C 5', 'Topstep', 'evaluation', 5000000, 5000000, 'static', 200000);
select pg_temp.must_equal('admins have no account limit', (select count(*) from public.trading_accounts where archived_at is null), 4);
reset role;
delete from auth.users where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

-- Tradovate connection: tokens are sealed, links are read-only and private ---------
reset role;
insert into public.integration_connections (id, user_id, provider, status) values ('44444444-4444-4444-4444-444444444444', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'tradovate', 'active');
insert into public.integration_secrets (connection_id, access_token_ciphertext, expires_at) values ('44444444-4444-4444-4444-444444444444', 'v1.x.y.z', now() + interval '1 hour');
insert into public.integration_account_links (connection_id, user_id, provider_account_id, provider_account_name, environment) values ('44444444-4444-4444-4444-444444444444', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '123', 'APEX-1', 'demo');
select pg_temp.as_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
select pg_temp.must_equal('users see their own Tradovate account links', (select count(*) from public.integration_account_links), 1);
select pg_temp.must_fail_with('users can never read stored tokens', 'permission denied', $q$select * from public.integration_secrets$q$);
select pg_temp.must_fail_with('users can''t write links directly', 'permission denied', $q$update public.integration_account_links set provider_account_name = 'x'$q$);
select pg_temp.must_fail_with('users can''t create connections directly', 'permission denied', $q$insert into public.integration_connections (user_id, provider) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'mock')$q$);
reset role;
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
select pg_temp.must_equal('other users'' Tradovate links are hidden', (select count(*) from public.integration_account_links), 0);
select pg_temp.must_fail_with('visitors and other users can''t read tokens either', 'permission denied', $q$select * from public.integration_secrets$q$);
reset role;
select pg_temp.as_user(null);
select pg_temp.must_fail_with('visitors can''t read links', 'permission denied', $q$select * from public.integration_account_links$q$);
reset role;

-- Forwarded firm emails: addresses and the email log are written by the server only ----
reset role;
insert into public.inbound_addresses (user_id, token) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'abcdefghijklmnopqrstuvwx');
insert into public.inbound_emails (id, user_id, provider_email_id, received_at, kind, status) values ('55555555-5555-5555-5555-555555555555', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'em_1', now(), 'fee', 'added');
insert into public.received_payouts (user_id, firm_name, received_on, amount_cents, source) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Topstep', '2026-11-01', 50000, 'email');
select pg_temp.as_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
select pg_temp.must_equal('users see their own forwarding address, emails and received payouts',
  (select count(*) from public.inbound_addresses) + (select count(*) from public.inbound_emails) + (select count(*) from public.received_payouts), 3);
select pg_temp.must_fail_with('users can''t choose their own forwarding address', 'permission denied', $q$update public.inbound_addresses set token = 'zzzzzzzzzzzzzzzzzzzzzzzz'$q$);
select pg_temp.must_fail_with('users can''t write to the email log', 'permission denied', $q$insert into public.inbound_emails (user_id, provider_email_id, received_at, kind, status) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'em_2', now(), 'fee', 'added')$q$);
select pg_temp.must_fail('users can''t add received payouts for someone else',
  $q$insert into public.received_payouts (user_id, firm_name, received_on, amount_cents) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Topstep', '2026-11-01', 100)$q$);
delete from public.inbound_emails where id = '55555555-5555-5555-5555-555555555555';
select pg_temp.must_equal('users can clear their email log', (select count(*) from public.inbound_emails), 0);
reset role;
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
select pg_temp.must_equal('other users'' forwarding data is hidden',
  (select count(*) from public.inbound_addresses) + (select count(*) from public.received_payouts), 0);
reset role;
select pg_temp.as_user(null);
select pg_temp.must_fail_with('visitors can''t read forwarding addresses', 'permission denied', $q$select * from public.inbound_addresses$q$);
reset role;

-- Deleting an account keeps its expenses; deleting the user removes everything ------
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
delete from public.trading_accounts where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.must_equal('expense kept after its account is deleted', (select count(*) from public.expenses where account_id is null), 1);
select pg_temp.must_equal('daily P&L and payouts go with the account', (select count(*) from public.daily_pnl) + (select count(*) from public.payouts), 0);
reset role;
delete from auth.users where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select pg_temp.must_equal('deleting the user removes all their rows',
  (select count(*) from public.trading_accounts where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
  + (select count(*) from public.expenses where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
  + (select count(*) from public.profiles where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
  + (select count(*) from public.notifications where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 0);
select pg_temp.must_equal('audit entries are kept, detached from the deleted user', (select count(*) from public.audit_logs where user_id is null), 1);
select 'ALL RLS TESTS PASSED' as result;
