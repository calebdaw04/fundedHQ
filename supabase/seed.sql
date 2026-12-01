-- Reference firms. Rule versions are added later through the admin screens,
-- each with its official source and verification date. Nothing here invents rules.
insert into public.prop_firms (name, slug, website_url) values
  ('Alpha Funded', 'alpha-funded', 'https://alphafunded.com'),
  ('Alpha Futures', 'alpha-futures', 'https://alpha-futures.com'),
  ('Apex Trader Funding', 'apex-trader-funding', 'https://apextraderfunding.com'),
  ('FundedNext Futures', 'fundednext-futures', 'https://fundednext.com'),
  ('Lucid Trading', 'lucid-trading', 'https://lucidtrading.com'),
  ('My Funded Futures', 'my-funded-futures', 'https://myfundedfutures.com'),
  ('Take Profit Trader', 'take-profit-trader', 'https://takeprofittrader.com'),
  ('Topstep', 'topstep', 'https://topstep.com'),
  ('Tradeify', 'tradeify', 'https://tradeify.co')
on conflict (name) do nothing;
