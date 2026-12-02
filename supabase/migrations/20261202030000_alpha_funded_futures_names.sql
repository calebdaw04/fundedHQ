-- Alpha Funded: use the futures program names from its futures site ("Flex", "Daily")
-- instead of "One Step", and add the Futures Flex 50K position limit and $2,500
-- maximum withdrawal. Handles databases that already have the old "One Step" plans,
-- the new "Futures" plans, or both. Safe to run more than once.

-- 1. Where both an old "One Step" plan and its new "Futures" plan exist, move accounts
--    to the new template, then remove the old one.
with af as (select id from public.prop_firms where name = 'Alpha Funded'),
pairs as (
  select o.id as old_plan, n.id as new_plan
  from public.firm_plans o
  join public.firm_plans n
    on n.firm_id = o.firm_id
   and n.account_type = o.account_type
   and n.account_size_cents = o.account_size_cents
   and n.name = regexp_replace(o.name, '^One Step (Flex|Daily) ', 'Futures \1 ')
  where o.firm_id = (select id from af) and o.name ~ '^One Step (Flex|Daily) '
)
update public.trading_accounts t
set rule_version_id = nv.id
from pairs p
join public.rule_versions ov on ov.plan_id = p.old_plan
join public.rule_versions nv on nv.plan_id = p.new_plan and nv.version = ov.version
where t.rule_version_id = ov.id;

with af as (select id from public.prop_firms where name = 'Alpha Funded')
delete from public.rule_versions v
using public.firm_plans o
where v.plan_id = o.id
  and o.firm_id = (select id from af)
  and o.name ~ '^One Step (Flex|Daily) '
  and exists (
    select 1 from public.firm_plans n
    where n.firm_id = o.firm_id and n.account_type = o.account_type and n.account_size_cents = o.account_size_cents
      and n.name = regexp_replace(o.name, '^One Step (Flex|Daily) ', 'Futures \1 '));

delete from public.firm_plans o
where o.firm_id = (select id from public.prop_firms where name = 'Alpha Funded')
  and o.name ~ '^One Step (Flex|Daily) '
  and not exists (select 1 from public.rule_versions v where v.plan_id = o.id)
  and exists (
    select 1 from public.firm_plans n
    where n.firm_id = o.firm_id and n.account_type = o.account_type and n.account_size_cents = o.account_size_cents
      and n.name = regexp_replace(o.name, '^One Step (Flex|Daily) ', 'Futures \1 '));

-- 2. Rename any old plans that have no new counterpart.
update public.firm_plans o
set name = regexp_replace(o.name, '^One Step (Flex|Daily) ', 'Futures \1 ')
where o.firm_id = (select id from public.prop_firms where name = 'Alpha Funded')
  and o.name ~ '^One Step (Flex|Daily) '
  and not exists (
    select 1 from public.firm_plans n
    where n.firm_id = o.firm_id and n.account_type = o.account_type and n.account_size_cents = o.account_size_cents
      and n.name = regexp_replace(o.name, '^One Step (Flex|Daily) ', 'Futures \1 '));

-- 3. Futures Flex 50K limits from Alpha Funded's futures site.
update public.rule_versions
set position_limit = '4 minis / 40 micros'
where plan_id in (
    select id from public.firm_plans
    where firm_id = (select id from public.prop_firms where name = 'Alpha Funded') and name = 'Futures Flex 50K')
  and position_limit is null;

update public.rule_versions
set payout = jsonb_set(payout, '{maxPayout}', '250000'::jsonb)
where account_type = 'sim_funded'
  and plan_id in (
    select id from public.firm_plans
    where firm_id = (select id from public.prop_firms where name = 'Alpha Funded') and name = 'Futures Flex 50K')
  and payout ? 'maxPayout'
  and payout->'maxPayout' = 'null'::jsonb;

-- Futures Daily 50K evaluation position limit, from Alpha Funded's futures site.
update public.rule_versions
set position_limit = '4 minis / 40 micros'
where account_type = 'evaluation'
  and plan_id in (
    select id from public.firm_plans
    where firm_id = (select id from public.prop_firms where name = 'Alpha Funded') and name = 'Futures Daily 50K')
  and position_limit is null;
