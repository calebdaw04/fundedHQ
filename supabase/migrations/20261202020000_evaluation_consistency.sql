-- An evaluation's consistency rule, chosen when the account is set up (e.g. Lucid
-- Flex 40%, or 50% with the add-on). Funded accounts keep theirs in payout_rules.
-- Shape: {"maxLargestDayBps":4000,"period":"all_time","qualifyingDayMinimum":0[,"basis":"profit_target"]},
-- the string "none" when the firm has no rule, or null when unknown.
alter table public.trading_accounts add column if not exists evaluation_consistency jsonb;

alter table public.trading_accounts drop constraint if exists trading_accounts_evaluation_consistency_shape;
alter table public.trading_accounts add constraint trading_accounts_evaluation_consistency_shape check (
  evaluation_consistency is null
  or evaluation_consistency = '"none"'::jsonb
  or (jsonb_typeof(evaluation_consistency) = 'object'
      and (evaluation_consistency->>'maxLargestDayBps')::numeric between 1 and 10000)
);
