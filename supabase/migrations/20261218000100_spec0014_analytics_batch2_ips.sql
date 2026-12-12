-- D-065 (Analytics Batch 2, SPEC-0014 REQ-1408): IPS-lite — the owner's limits per portfolio: a maximum volatility and
-- a maximum drawdown (portfolio.ips) and a range per asset class (portfolio.ips_ranges). Owner-only like
-- portfolio.targets: nobody else reads or writes a row, and the owner sets limits on their own portfolios only.

create table portfolio.ips (
  portfolio_id uuid primary key references portfolio.portfolios (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- percentages: 15 = 15 % a year; a drawdown limit is the largest fall allowed (25 = −25 %); null = no limit
  max_volatility_pct numeric check (max_volatility_pct > 0 and max_volatility_pct <= 100),
  max_drawdown_pct numeric check (max_drawdown_pct > 0 and max_drawdown_pct <= 100),
  updated_at timestamptz not null default now()
);

create table portfolio.ips_ranges (
  portfolio_id uuid not null references portfolio.portfolios (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  asset_class text not null references markets.benchmark_etfs (asset_class),
  min_pct numeric not null check (min_pct >= 0 and min_pct <= 100),
  max_pct numeric not null check (max_pct >= 0 and max_pct <= 100),
  check (min_pct <= max_pct),
  primary key (portfolio_id, asset_class)
);

alter table portfolio.ips enable row level security;
alter table portfolio.ips_ranges enable row level security;
revoke all on portfolio.ips, portfolio.ips_ranges from public, anon, authenticated;
grant select, insert, update, delete on portfolio.ips, portfolio.ips_ranges to authenticated;

create policy ips_owner on portfolio.ips for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (
    core.app_role() = 'owner'
    and user_id = auth.uid()
    and exists (select 1 from portfolio.portfolios p where p.id = ips.portfolio_id and p.user_id = auth.uid())
  );

create policy ips_ranges_owner on portfolio.ips_ranges for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (
    core.app_role() = 'owner'
    and user_id = auth.uid()
    and exists (select 1 from portfolio.portfolios p where p.id = ips_ranges.portfolio_id and p.user_id = auth.uid())
  );
