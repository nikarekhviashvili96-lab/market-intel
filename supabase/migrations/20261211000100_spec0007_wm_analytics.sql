-- SPEC-0007 — WM Analytics: asset classes, the eight benchmark ETFs (10 years through the existing backfill path),
-- the owner's per-ticker class overrides and per-portfolio rebalancing targets.

-- ---------------------------------------------------------------- quote category (REQ-701)

-- Yahoo's fund category ("Intermediate Core Bond"): the site's default asset class for an ETF reads it.
alter table markets.quotes add column category text check (length(category) <= 80);

create or replace view markets.quotes_latest with (security_invoker = true) as
select distinct on (q.series_id)
  q.series_id, q.as_of, q.name, q.currency, q.quote_type, q.market_cap, q.low_52w, q.high_52w, q.category
from markets.quotes q
order by q.series_id, q.as_of desc;

-- ---------------------------------------------------------------- benchmark ETFs (REQ-702)

-- SPY and GLD are registered already (SPEC-0004); a ticker the owner registered first keeps its row.
insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('AGG', 'yahoo', 'iShares Core US Aggregate Bond ETF', 'AGG',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/AGG/'),
  ('HYG', 'yahoo', 'iShares iBoxx $ High Yield Corporate Bond ETF', 'HYG',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/HYG/'),
  ('IEUR', 'yahoo', 'iShares Core MSCI Europe ETF', 'IEUR',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/IEUR/'),
  ('IEMG', 'yahoo', 'iShares Core MSCI Emerging Markets ETF', 'IEMG',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/IEMG/'),
  ('EMB', 'yahoo', 'iShares J.P. Morgan USD Emerging Markets Bond ETF', 'EMB',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/EMB/'),
  ('BIL', 'yahoo', 'SPDR Bloomberg 1-3 Month T-Bill ETF', 'BIL',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/BIL/')
on conflict (id) do nothing;

create table markets.benchmark_etfs (
  asset_class text primary key check (asset_class in (
    'us_equity', 'us_ig_bonds', 'us_high_yield', 'europe_equity', 'em_equity', 'em_bonds', 'gold_commodities', 'cash'
  )),
  symbol text not null unique references core.series (id)
);
insert into markets.benchmark_etfs (asset_class, symbol) values
  ('us_equity', 'SPY'), ('us_ig_bonds', 'AGG'), ('us_high_yield', 'HYG'), ('europe_equity', 'IEUR'),
  ('em_equity', 'IEMG'), ('em_bonds', 'EMB'), ('gold_commodities', 'GLD'), ('cash', 'BIL');

alter table markets.benchmark_etfs enable row level security;
revoke all on markets.benchmark_etfs from public, anon, authenticated;
grant select on markets.benchmark_etfs to authenticated, ingest_writer;
create policy benchmark_etfs_read on markets.benchmark_etfs for select to authenticated
  using (core.app_role() in ('owner', 'viewer'));
create policy benchmark_etfs_read_ingest on markets.benchmark_etfs for select to ingest_writer using (true);

-- The job keeps 10 years of every tracked ticker (SPEC-0005 REQ-503): the benchmark ETFs are tracked too. Still names
-- only; the view reads as its owner, granted to ingest_writer alone (unchanged).
create or replace view portfolio.tracked_symbols with (security_invoker = false) as
select symbol from portfolio.watchlist
union
select symbol from portfolio.lots
union
select symbol from markets.benchmark_etfs;

-- ---------------------------------------------------------------- the owner's overrides and targets (REQ-701, REQ-706)

create table portfolio.asset_classes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol text not null references core.series (id),
  asset_class text not null references markets.benchmark_etfs (asset_class),
  updated_at timestamptz not null default now(),
  primary key (user_id, symbol)
);

create table portfolio.targets (
  portfolio_id uuid not null references portfolio.portfolios (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  asset_class text not null references markets.benchmark_etfs (asset_class),
  target_pct numeric not null check (target_pct >= 0 and target_pct <= 100),
  primary key (portfolio_id, asset_class)
);

alter table portfolio.asset_classes enable row level security;
alter table portfolio.targets enable row level security;
revoke all on portfolio.asset_classes, portfolio.targets from public, anon, authenticated;
grant select, insert, update, delete on portfolio.asset_classes, portfolio.targets to authenticated;

create policy asset_classes_owner on portfolio.asset_classes for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (core.app_role() = 'owner' and user_id = auth.uid());

create policy targets_owner on portfolio.targets for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (
    core.app_role() = 'owner'
    and user_id = auth.uid()
    and exists (select 1 from portfolio.portfolios p where p.id = targets.portfolio_id and p.user_id = auth.uid())
  );
