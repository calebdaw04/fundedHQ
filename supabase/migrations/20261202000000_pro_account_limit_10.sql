-- Pro now allows 10 active accounts (was 20). Free and Elite are unchanged.
-- Accounts people already have are kept; they just can't add more until they're under the limit.

create or replace function public.plan_account_limit(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when s.plan = 'pro' and s.status in ('active', 'trialing', 'past_due') then 10
    when s.plan = 'elite' and s.status in ('active', 'trialing', 'past_due') then 500
    else 2
  end
  from public.subscriptions s
  where s.user_id = p_user
  union all
  select 2
  limit 1;
$$;

revoke all on function public.plan_account_limit(uuid) from public, anon;
