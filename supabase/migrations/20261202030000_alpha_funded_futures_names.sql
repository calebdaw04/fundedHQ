-- Alpha Funded: use the futures program names from its futures site ("Flex", "Daily")
-- instead of "One Step", and add the Futures Flex 50K position limit and $2,500
-- maximum withdrawal. Only matters if 20261202010000 was run before this change;
-- otherwise it changes nothing. Safe to run more than once.
update public.firm_plans
set name = regexp_replace(name, '^One Step (Flex|Daily) ', 'Futures \1 ')
where firm_id = (select id from public.prop_firms where name = 'Alpha Funded')
  and name ~ '^One Step (Flex|Daily) ';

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
