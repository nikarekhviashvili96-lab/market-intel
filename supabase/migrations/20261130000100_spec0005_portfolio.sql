-- SPEC-0005 — the Portfolio section: Watchlist and Portfolios (REQ-501). The owner's own records live in the new
-- schema `portfolio` (ADR-0101: one schema per domain); only the owner reads or changes them. A ticker added there is
-- registered in core.series as an owner-only row (hidden from viewers); its quote fields go to markets.quotes.

-- ---------------------------------------------------------------- owner-only registry rows

alter table core.series add column owner_only boolean not null default false;

drop policy series_read_app on core.series;
create policy series_read_app on core.series for select to authenticated
  using (core.app_role() = 'owner' or (core.app_role() = 'viewer' and not owner_only));

-- A viewer never reads an owner-only ticker's prices, even if its source is made shareable one day. The flag is read
-- by a definer function: inside a policy a plain sub-query would run under the viewer's own RLS, which hides exactly
-- the owner-only rows, and so would never find one.
create function core.is_owner_only(p_series text) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select s.owner_only from core.series s where s.id = p_series), false) $$;
revoke all on function core.is_owner_only(text) from public, anon;
grant execute on function core.is_owner_only(text) to authenticated;

drop policy observations_read_app on markets.observations;
create policy observations_read_app on markets.observations for select to authenticated
  using (
    core.app_role() = 'owner'
    or (
      core.app_role() = 'viewer'
      and exists (select 1 from core.sources s where s.id = observations.source_id and s.shareable)
      and not core.is_owner_only(observations.series_id)
    )
  );

-- ---------------------------------------------------------------- the owner's records

create schema if not exists portfolio;

create table portfolio.watchlist (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol text not null references core.series (id),
  added_at timestamptz not null default now(),
  primary key (user_id, symbol)
);

create table portfolio.portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table portfolio.lots (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references portfolio.portfolios (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol text not null references core.series (id),
  quantity numeric not null check (quantity > 0),
  buy_price numeric not null check (buy_price > 0),
  buy_date date not null check (buy_date >= date '1970-01-01'),
  created_at timestamptz not null default now()
);
create index lots_portfolio on portfolio.lots (portfolio_id);

alter table portfolio.watchlist enable row level security;
alter table portfolio.portfolios enable row level security;
alter table portfolio.lots enable row level security;

revoke all on schema portfolio from public;
revoke all on all tables in schema portfolio from public, anon, authenticated;
grant usage on schema portfolio to authenticated, ingest_writer;
grant select, insert, update, delete on portfolio.watchlist, portfolio.portfolios, portfolio.lots to authenticated;

create policy watchlist_owner on portfolio.watchlist for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (core.app_role() = 'owner' and user_id = auth.uid());

create policy portfolios_owner on portfolio.portfolios for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (core.app_role() = 'owner' and user_id = auth.uid());

-- a lot belongs to one of the owner's own portfolios and is never dated in the future
create policy lots_owner on portfolio.lots for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (
    core.app_role() = 'owner'
    and user_id = auth.uid()
    and buy_date <= current_date
    and exists (select 1 from portfolio.portfolios p where p.id = lots.portfolio_id and p.user_id = auth.uid())
  );

-- The daily job's only view into the owner's records: which tickers are tracked — never quantities or prices paid.
-- It reads the tables as their owner (not security_invoker), so only ingest_writer is granted it.
create view portfolio.tracked_symbols with (security_invoker = false) as
select symbol from portfolio.watchlist
union
select symbol from portfolio.lots;

revoke all on portfolio.tracked_symbols from public, anon, authenticated;
grant select on portfolio.tracked_symbols to ingest_writer;

-- ---------------------------------------------------------------- registering a ticker

-- The site checks a ticker with Yahoo first (REQ-502); this only records it: a new owner-only Yahoo row, or nothing
-- when the ticker is already a price series. A ticker that names a non-price series is refused.
create function portfolio.track_symbol(p_symbol text, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  existing text;
  clean_name text := left(btrim(coalesce(p_name, '')), 200);
begin
  if core.app_role() is distinct from 'owner' then
    raise exception 'only the owner can add tickers' using errcode = '42501';
  end if;
  if p_symbol is null or p_symbol !~ '^[A-Z0-9][A-Z0-9.-]{0,14}$' then
    raise exception 'not a ticker' using errcode = '22023';
  end if;
  select s.source_id into existing from core.series s where s.id = p_symbol;
  if existing is null then
    insert into core.series (
      id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
      stale_after_business_days, credit_line, source_url, owner_only
    ) values (
      p_symbol, 'yahoo', coalesce(nullif(clean_name, ''), p_symbol), p_symbol,
      'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
      'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/' || p_symbol || '/', true
    );
  elsif existing not in ('yahoo', 'fmp') then
    raise exception 'ticker % is the id of an economic series', p_symbol using errcode = '23505';
  end if;
end
$$;

revoke all on function portfolio.track_symbol(text, text) from public, anon;
grant execute on function portfolio.track_symbol(text, text) to authenticated;

-- ---------------------------------------------------------------- quote fields

-- What the adjusted history cannot give (SPEC-0005 REQ-506): name, currency, type, market cap, 52-week low and high,
-- as Yahoo quoted them. Append-only like the observations; the site reads the newest row per ticker.
create table markets.quotes (
  series_id text not null references core.series (id),
  as_of timestamptz not null,
  source_id text not null references core.sources (id),
  name text,
  currency text,
  quote_type text,
  market_cap numeric check (market_cap > 0),
  low_52w numeric check (low_52w > 0),
  high_52w numeric check (high_52w > 0),
  primary key (series_id, as_of)
);

alter table markets.quotes enable row level security;

create trigger quotes_append_only before update or delete on markets.quotes
  for each row execute function core.refuse_change();
create trigger quotes_no_truncate before truncate on markets.quotes
  for each statement execute function core.refuse_change();

create view markets.quotes_latest with (security_invoker = true) as
select distinct on (q.series_id)
  q.series_id, q.as_of, q.name, q.currency, q.quote_type, q.market_cap, q.low_52w, q.high_52w
from markets.quotes q
order by q.series_id, q.as_of desc;

revoke all on markets.quotes, markets.quotes_latest from public, anon, authenticated;
grant select on markets.quotes, markets.quotes_latest to authenticated, ai_reader, ingest_writer;
grant insert on markets.quotes to ingest_writer;

create policy quotes_read_owner on markets.quotes for select to authenticated using (core.app_role() = 'owner');
create policy quotes_read_ai on markets.quotes for select to ai_reader using (true);
create policy quotes_read_ingest on markets.quotes for select to ingest_writer using (true);
create policy quotes_insert_ingest on markets.quotes for insert to ingest_writer with check (true);
