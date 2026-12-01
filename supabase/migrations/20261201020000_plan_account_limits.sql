-- Milestone 5: enforce each plan's account limit in the database as well as in the app.
-- Free: 2 active accounts · Pro: 20 · Elite: fair use (500) · Admins: no limit.
-- "Active" = not archived. Archiving frees a slot; unarchiving needs one.

create or replace function public.plan_account_limit(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when s.plan = 'pro' and s.status in ('active', 'trialing', 'past_due') then 20
    when s.plan = 'elite' and s.status in ('active', 'trialing', 'past_due') then 500
    else 2
  end
  from public.subscriptions s
  where s.user_id = p_user
  union all
  select 2
  limit 1;
$$;

create or replace function public.enforce_account_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_active integer;
  v_admin boolean;
begin
  -- Only new accounts, or archived accounts being brought back, take a slot.
  if tg_op = 'UPDATE' and not (old.archived_at is not null and new.archived_at is null) then
    return new;
  end if;
  if new.archived_at is not null then
    return new;
  end if;
  select exists (select 1 from public.profiles p where p.id = new.user_id and p.role = 'admin') into v_admin;
  if v_admin then
    return new;
  end if;
  -- Serialise per user so two simultaneous inserts can't both squeeze under the limit.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  v_limit := public.plan_account_limit(new.user_id);
  select count(*) into v_active from public.trading_accounts t
    where t.user_id = new.user_id and t.archived_at is null and t.id <> new.id;
  if v_active + 1 > v_limit then
    raise exception using errcode = 'P0001', message = 'account_limit',
      detail = format('Your plan allows %s active accounts.', v_limit);
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_account_limit() from public, anon, authenticated;
revoke all on function public.plan_account_limit(uuid) from public, anon;

create trigger trading_accounts_account_limit
  before insert or update of archived_at on public.trading_accounts
  for each row execute function public.enforce_account_limit();
