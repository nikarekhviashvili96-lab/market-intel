-- SPEC-0015 / ADR-0105 — recorded sales and the raw close beside the adjusted close (PLAN-0003 T2, T3).
-- Adds: portfolio.sales (the owner's own, like portfolio.lots), markets.price_basis (raw close, split ratio and
-- dividend per date; append-only like markets.observations) with its view, and a nullable `kind` on core.job_runs.
-- It moves and changes no existing row: portfolio.lots and markets.observations are not altered (REQ-1502).
-- Undo: supabase/down/20261222000100_spec0015_sales_and_price_basis.down.sql (merged as a later migration).

-- ---------------------------------------------------------------- sales (ADR-0105 decision 1)

create table portfolio.sales (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references portfolio.portfolios (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol text not null references core.series (id),
  quantity numeric not null check (quantity > 0),
  sale_price numeric not null check (sale_price > 0),
  sale_date date not null check (sale_date >= date '1970-01-01'),
  created_at timestamptz not null default now()
);
create index sales_portfolio_symbol on portfolio.sales (portfolio_id, symbol);

alter table portfolio.sales enable row level security;

-- ADR-0102 decision 1, unchanged: only the signed-in owner, and only their own rows. No other role gets a grant.
revoke all on portfolio.sales from public, anon, authenticated;
grant select, insert, update, delete on portfolio.sales to authenticated;

-- a sale belongs to one of the owner's own portfolios, is never dated in the future and is never of an index
create policy sales_owner on portfolio.sales for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (
    core.app_role() = 'owner'
    and user_id = auth.uid()
    and sale_date <= current_date
    and not core.is_index(sales.symbol)
    and exists (select 1 from portfolio.portfolios p where p.id = sales.portfolio_id and p.user_id = auth.uid())
  );

-- ---------------------------------------------------------------- raw close, split ratio, dividend (decision 3)

-- One row per series, date and vintage, as markets.observations: a correction by the source is a new row.
-- raw_close is the price quoted on that day, in the units of the adjusted close; split_ratio is 1 on a day without a
-- split (2 for a 2:1 split on its ex-date); dividend is 0 on a day without one.
create table markets.price_basis (
  series_id text not null references core.series (id),
  observation_date date not null,
  raw_close numeric not null check (raw_close > 0),
  split_ratio numeric not null default 1 check (split_ratio > 0),
  dividend numeric not null default 0 check (dividend >= 0),
  as_of timestamptz not null,
  source_id text not null references core.sources (id),
  -- the run record is written at the end of the same transaction (ADR-0101), so the check waits for the commit
  run_id uuid not null references core.job_runs (run_id) deferrable initially deferred,
  primary key (series_id, observation_date, as_of)
);
-- the split rows are the few the holding check and the site read
create index price_basis_splits on markets.price_basis (series_id, observation_date) where split_ratio <> 1;

alter table markets.price_basis enable row level security;

create trigger price_basis_append_only before update or delete on markets.price_basis
  for each row execute function core.refuse_change();
create trigger price_basis_no_truncate before truncate on markets.price_basis
  for each statement execute function core.refuse_change();

create view markets.price_basis_latest with (security_invoker = true) as
select distinct on (b.series_id, b.observation_date)
  b.series_id, b.observation_date, b.raw_close, b.split_ratio, b.dividend, b.as_of, b.source_id
from markets.price_basis b
order by b.series_id, b.observation_date, b.as_of desc;

revoke all on markets.price_basis, markets.price_basis_latest from public, anon, authenticated;
grant select on markets.price_basis, markets.price_basis_latest to authenticated, ai_reader, ingest_writer;
grant insert on markets.price_basis to ingest_writer;

-- The same readers as the adjusted close of the same series (the text of observations_read_app), so the two can
-- never be shared differently: the owner reads all; a viewer only a shareable source's rows of a ticker that is not
-- owner-only; an account without a role and anon read nothing.
create policy price_basis_read_app on markets.price_basis for select to authenticated
  using (
    core.app_role() = 'owner'
    or (
      core.app_role() = 'viewer'
      and exists (select 1 from core.sources s where s.id = price_basis.source_id and s.shareable)
      and not core.is_owner_only(price_basis.series_id)
    )
  );
create policy price_basis_read_ai on markets.price_basis for select to ai_reader using (true);
create policy price_basis_read_ingest on markets.price_basis for select to ingest_writer using (true);
create policy price_basis_insert_ingest on markets.price_basis for insert to ingest_writer with check (true);

-- ---------------------------------------------------------------- the weekly full check's mark (decision 4)

-- Nullable, no default: existing run records are untouched and stay null. The job writes it for a run that is not an
-- ordinary one (the weekly full check). Adding a column changes no row, so the append-only triggers do not fire.
alter table core.job_runs add column kind text;
