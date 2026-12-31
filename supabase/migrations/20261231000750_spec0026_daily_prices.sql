-- SPEC-0026; the owner's order of 2026-12-31 (D-771 point 5, "the list with daily prices") — every company on the site has a stored close
-- of each trading day, not only the seven of the page Today and what a watchlist or a portfolio holds.
--
-- Only adds: one function the daily job calls before it reads the registry (ingest/__main__.py, company_symbols). It gives each company of
-- companies.companies the registry row portfolio.track_symbol writes for a US share, `owner_only` included and the exchange left empty (the
-- filings do not say it as Yahoo does), and says which tickers are to be fetched. It takes nothing from outside, writes nothing in `portfolio`, and changes no row that is there: a ticker the owner added
-- before keeps its row, and one that is the id of an economic series, or is not quoted in dollars, is not fetched for a company; the ids kept for
-- exchange rates (core.register_fx) are never taken.
-- Only a company with an SEC number: its newest ticker is that of a US exchange, in dollars.
--
-- Undo: a later migration that drops the function; the job then says so in one line and fetches as before. The rows may stay: a ticker
-- nobody tracks is not fetched.

create function companies.track_prices() returns setof text
language plpgsql security definer set search_path = ''
as $$
begin
  insert into core.series (
    id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
    stale_after_business_days, credit_line, source_url, owner_only, quote_currency, currency, instrument_type
  )
  select distinct on (d.ticker)
    d.ticker, 'yahoo', left(btrim(d.name), 200), d.ticker, 'Daily closing price adjusted for dividends and splits.', 'USD, adjusted close', '',
    'Daily', 'none', 2, 'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/' || d.ticker || '/', true, 'USD', 'USD', 'EQUITY'
  from companies.companies c
  join lateral (
    select x.name, x.ticker, x.as_of from companies.company_details x where x.company_id = c.id order by x.as_of desc, x.id desc limit 1
  ) d on true
  where c.cik is not null and d.ticker !~ '^(NBGGEL|ECBEUR)[A-Z]{3}$' and d.ticker is not null
  order by d.ticker, d.as_of desc
  on conflict (id) do nothing;

  return query
  select distinct s.id
  from companies.companies c
  join lateral (
    select x.ticker from companies.company_details x where x.company_id = c.id order by x.as_of desc, x.id desc limit 1
  ) d on true
  join core.series s on s.id = d.ticker
  where c.cik is not null and d.ticker !~ '^(NBGGEL|ECBEUR)[A-Z]{3}$' and s.source_id in ('yahoo', 'fmp') and s.currency = 'USD';
end
$$;
revoke all on function companies.track_prices() from public, anon, authenticated, service_role, ai_reader, ingest_writer;
grant execute on function companies.track_prices() to ingest_writer;
