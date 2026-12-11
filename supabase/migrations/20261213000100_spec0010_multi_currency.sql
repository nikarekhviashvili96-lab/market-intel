-- SPEC-0010 — any market, any currency (v2.1): each ticker's Yahoo quote currency, major currency, exchange and type;
-- the official exchange-rate series a currency brings (NBG, or the ECB where NBG publishes none); indices in the
-- Watchlist only; three new asset classes with their USD-listed benchmark ETFs. Facts: docs/domain/georgia-sources.md.

-- ---------------------------------------------------------------- the ticker's currency (REQ-1011, REQ-1012)

alter table core.series
  add column quote_currency text check (length(quote_currency) <= 8),  -- as Yahoo quotes it: "GBp", "EUR"
  add column currency text check (currency ~ '^[A-Z]{3}$'),             -- the stored prices' major currency: "GBP"
  add column exchange text check (length(exchange) <= 40),
  add column instrument_type text check (instrument_type in ('EQUITY', 'ETF', 'MUTUALFUND', 'INDEX'));

-- every price series so far was checked as a US-dollar stock, ETF or fund (SPEC-0005 REQ-502)
update core.series s set
  quote_currency = 'USD',
  currency = 'USD',
  instrument_type = coalesce(
    (select q.quote_type from markets.quotes_latest q
      where q.series_id = s.id and q.quote_type in ('EQUITY', 'ETF', 'MUTUALFUND')),
    'ETF')
where s.source_id in ('yahoo', 'fmp');

alter table markets.quotes
  add column exchange text check (length(exchange) <= 20),
  add column country text check (length(country) <= 60);

create or replace view markets.quotes_latest with (security_invoker = true) as
select distinct on (q.series_id)
  q.series_id, q.as_of, q.name, q.currency, q.quote_type, q.market_cap, q.low_52w, q.high_52w, q.category,
  q.exchange, q.country
from markets.quotes q
order by q.series_id, q.as_of desc;

-- ---------------------------------------------------------------- official rates (REQ-1013)

insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values (
  'ecb',
  'European Central Bank',
  'https://www.ecb.europa.eu/home/disclaimer/html/index.en.html',
  false,
  'Agent''s default of 2026-12-11 pending a re-read of the ECB''s reuse terms: only the FX fallback for a currency NBG does not publish (docs/domain/georgia-sources.md)',
  date '2026-12-11'
);

-- The currencies a price may be in, and whose official rate converts it: NBG's 42 (2026-12-11), else the ECB's.
create table markets.fx_currencies (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  source_id text not null references core.sources (id) check (source_id in ('nbg', 'ecb'))
);
insert into markets.fx_currencies (code, source_id)
select c, 'nbg' from unnest(string_to_array(
  'AED AMD AUD AZN BRL BYN CAD CHF CNY CZK DKK EGP EUR GBP HKD HUF ILS INR IRR ISK JPY KGS KRW KWD KZT MDL NOK NZD '
  'PLN QAR RON RSD RUB SEK SGD TJS TMT TRY UAH USD UZS ZAR', ' ')) c
union all
select c, 'ecb' from unnest(string_to_array('BGN IDR MXN MYR PHP THB', ' ')) c;

alter table markets.fx_currencies enable row level security;
revoke all on markets.fx_currencies from public, anon, authenticated;
grant select on markets.fx_currencies to authenticated, ingest_writer;
create policy fx_currencies_read on markets.fx_currencies for select to authenticated
  using (core.app_role() in ('owner', 'viewer'));

-- One registry row per rate series; shared (not owner-only). Called by track_symbol for a new currency.
create function core.register_fx(p_currency text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  src text;
begin
  if p_currency = 'USD' then
    return;
  end if;
  select f.source_id into src from markets.fx_currencies f where f.code = p_currency;
  if src is null then
    raise exception 'no official rate for %', p_currency using errcode = '22023';
  end if;
  if src = 'nbg' then
    insert into core.series (
      id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
      stale_after_business_days, credit_line, source_url
    ) values (
      'NBGGEL' || p_currency, 'nbg', 'Official Exchange Rate of the Georgian Lari, GEL per ' || p_currency,
      'GEL per ' || p_currency,
      'The official rate the National Bank of Georgia sets, dated by the day it applies to.',
      'Georgian lari per ' || p_currency, '', 'Daily', 'none', 3, 'Source: National Bank of Georgia',
      'https://nbg.gov.ge/en/monetary-policy/currency'
    ) on conflict (id) do nothing;
  else
    insert into core.series (
      id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
      stale_after_business_days, credit_line, source_url
    ) values
      ('ECBEUR' || p_currency, 'ecb', 'ECB Euro Reference Rate, ' || p_currency || ' per Euro', p_currency || ' per EUR',
       'The euro foreign exchange reference rate the ECB publishes for each business day.', p_currency || ' per euro',
       '', 'Daily', 'none', 3, 'Source: European Central Bank',
       'https://data.ecb.europa.eu/data/datasets/EXR'),
      ('ECBEURUSD', 'ecb', 'ECB Euro Reference Rate, USD per Euro', 'USD per EUR',
       'The euro foreign exchange reference rate the ECB publishes for each business day.', 'US dollars per euro',
       '', 'Daily', 'none', 3, 'Source: European Central Bank',
       'https://data.ecb.europa.eu/data/datasets/EXR')
    on conflict (id) do nothing;
  end if;
end
$$;
revoke all on function core.register_fx(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- registering a ticker (replaces SPEC-0005's)

drop function portfolio.watch_symbol(uuid, text, text);
drop function portfolio.track_symbol(text, text);

-- The site checks a ticker with Yahoo first; this records it with its currency, exchange and type, and registers the
-- rate series its currency needs. An index symbol may start with "^" (^FTSE).
create function portfolio.track_symbol(
  p_symbol text, p_name text, p_quote_currency text default 'USD', p_exchange text default null,
  p_type text default 'EQUITY'
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  existing text;
  clean_name text := left(btrim(coalesce(p_name, '')), 200);
  quoted text := coalesce(nullif(btrim(p_quote_currency), ''), 'USD');
  major text;
begin
  if core.app_role() is distinct from 'owner' then
    raise exception 'only the owner can add tickers' using errcode = '42501';
  end if;
  if p_symbol is null or p_symbol !~ '^\^?[A-Z0-9][A-Z0-9.-]{0,14}$' then
    raise exception 'not a ticker' using errcode = '22023';
  end if;
  if p_type not in ('EQUITY', 'ETF', 'MUTUALFUND', 'INDEX') then
    raise exception 'not a supported instrument type' using errcode = '22023';
  end if;
  major := case quoted when 'GBp' then 'GBP' when 'GBX' then 'GBP' when 'ZAc' then 'ZAR' when 'ZAC' then 'ZAR'
                       when 'ILA' then 'ILS' else upper(quoted) end;
  if major !~ '^[A-Z]{3}$' then
    raise exception 'not a currency' using errcode = '22023';
  end if;
  select s.source_id into existing from core.series s where s.id = p_symbol;
  if existing is null then
    perform core.register_fx(major);
    insert into core.series (
      id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
      stale_after_business_days, credit_line, source_url, owner_only, quote_currency, currency, exchange,
      instrument_type
    ) values (
      p_symbol, 'yahoo', coalesce(nullif(clean_name, ''), p_symbol), p_symbol,
      case when p_type = 'INDEX' then 'Daily closing level of the index.'
           else 'Daily closing price adjusted for dividends and splits.' end,
      case when p_type = 'INDEX' then 'Index points, ' || major
           else major || ', adjusted close' end,
      '', 'Daily', 'none', 2,
      'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/' || p_symbol || '/', true, quoted, major,
      left(btrim(p_exchange), 40), p_type
    );
  elsif existing not in ('yahoo', 'fmp') then
    raise exception 'ticker % is the id of an economic series', p_symbol using errcode = '23505';
  end if;
end
$$;
revoke all on function portfolio.track_symbol(text, text, text, text, text) from public, anon;
grant execute on function portfolio.track_symbol(text, text, text, text, text) to authenticated;

create function portfolio.watch_symbol(
  p_list uuid, p_symbol text, p_name text, p_quote_currency text default 'USD', p_exchange text default null,
  p_type text default 'EQUITY'
) returns boolean
language plpgsql set search_path = ''
as $$
declare
  added int;
begin
  perform portfolio.track_symbol(p_symbol, p_name, p_quote_currency, p_exchange, p_type);
  insert into portfolio.watchlist (watchlist_id, symbol) values (p_list, p_symbol) on conflict do nothing;
  get diagnostics added = row_count;
  return added = 1;
end
$$;
revoke all on function portfolio.watch_symbol(uuid, text, text, text, text, text) from public, anon;
grant execute on function portfolio.watch_symbol(uuid, text, text, text, text, text) to authenticated;

-- An index is for watching: never a lot in a portfolio (REQ-1011).
create function core.is_index(p_series text) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select s.instrument_type = 'INDEX' from core.series s where s.id = p_series), false) $$;
revoke all on function core.is_index(text) from public, anon;
grant execute on function core.is_index(text) to authenticated;

drop policy lots_owner on portfolio.lots;
create policy lots_owner on portfolio.lots for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (
    core.app_role() = 'owner'
    and user_id = auth.uid()
    and buy_date <= current_date
    and not core.is_index(lots.symbol)
    and exists (select 1 from portfolio.portfolios p where p.id = lots.portfolio_id and p.user_id = auth.uid())
  );

-- ---------------------------------------------------------------- asset classes and benchmarks (REQ-1016)

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url, quote_currency, currency, instrument_type
) values
  ('EWU', 'yahoo', 'iShares MSCI United Kingdom ETF', 'EWU',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/EWU/', 'USD', 'USD', 'ETF'),
  ('EFA', 'yahoo', 'iShares MSCI EAFE ETF', 'EFA',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/EFA/', 'USD', 'USD', 'ETF'),
  ('EWJ', 'yahoo', 'iShares MSCI Japan ETF', 'EWJ',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/EWJ/', 'USD', 'USD', 'ETF')
on conflict (id) do nothing;

alter table markets.benchmark_etfs drop constraint benchmark_etfs_asset_class_check;
alter table markets.benchmark_etfs add constraint benchmark_etfs_asset_class_check check (asset_class in (
  'us_equity', 'us_ig_bonds', 'us_high_yield', 'europe_equity', 'uk_equity', 'dev_ex_us_equity', 'japan_equity',
  'em_equity', 'em_bonds', 'gold_commodities', 'cash'
));
-- the three ETFs join portfolio.tracked_symbols through this table, so the next backfill fetches their 10 years
insert into markets.benchmark_etfs (asset_class, symbol) values
  ('uk_equity', 'EWU'), ('dev_ex_us_equity', 'EFA'), ('japan_equity', 'EWJ');
