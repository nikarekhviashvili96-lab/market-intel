-- SPEC-0023, the owner's order of 2026-12-28 ("Magnificent 7" in place of the watchlist's movers; its point 5 is the yes to
-- this migration): a registry row for each of the seven companies, so that the daily job stores their closes whether or not
-- they stand in a watchlist. Inserts only: no table, column, role, grant or policy changes, and nothing in `portfolio`.
-- Each row is what portfolio.track_symbol writes for a US share, `owner_only` included: Yahoo's prices are for the owner
-- alone. A ticker the owner added before keeps its row as it is. Which tickers the job always fetches is said in the job
-- (ingest/__main__.py, ALWAYS_FETCHED).
-- Undo: take the seven out of ALWAYS_FETCHED; the unused rows are then fetched only while a watchlist or portfolio holds them.

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url, owner_only, quote_currency, currency, exchange, instrument_type
)
select
  c.id, 'yahoo', c.title, c.id, 'Daily closing price adjusted for dividends and splits.', 'USD, adjusted close', '', 'Daily',
  'none', 2, 'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/' || c.id || '/', true, 'USD', 'USD', 'NasdaqGS',
  'EQUITY'
from (values
  ('AAPL', 'Apple Inc.'),
  ('MSFT', 'Microsoft Corporation'),
  ('GOOGL', 'Alphabet Inc.'),
  ('AMZN', 'Amazon.com, Inc.'),
  ('META', 'Meta Platforms, Inc.'),
  ('NVDA', 'NVIDIA Corporation'),
  ('TSLA', 'Tesla, Inc.')
) as c (id, title)
on conflict (id) do nothing;
