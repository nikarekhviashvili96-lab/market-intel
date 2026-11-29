-- SPEC-0004 — ETF prices from Yahoo Finance (FMP as fallback), News from Finnhub, and the Regulatory Radar from
-- regulators' feeds. Sources, endpoints and terms: docs/domain/news-and-radar-sources.md (checked 2026-11-29).
-- Every new source is owner-only (shareable = false) until the owner invites viewers and decides otherwise (D-026).

insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('yahoo', 'Yahoo Finance', 'https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html', false,
   'Owner-only: prices for the owner''s personal use (owner, 2026-11-29, D-033; SPEC-0004)', date '2026-11-29'),
  ('finnhub', 'Finnhub', 'https://finnhub.io/terms-of-service', false,
   'Owner-only: free-tier market news for personal use; only title, link, source, category and date are stored (SPEC-0004)',
   date '2026-11-29'),
  ('bis', 'Bank for International Settlements', 'https://www.bis.org/about/terms-conditions', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0004)',
   date '2026-11-29'),
  ('fsb', 'Financial Stability Board', 'https://www.fsb.org/terms_conditions/', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0004)',
   date '2026-11-29'),
  ('ecb', 'European Central Bank', 'https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0004)',
   date '2026-11-29'),
  ('eba', 'European Banking Authority', 'https://www.eba.europa.eu/find-out-about-us/legal-notice', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0004)',
   date '2026-11-29'),
  ('fed', 'Board of Governors of the Federal Reserve System', 'https://www.federalreserve.gov/disclaimer.htm', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0004)',
   date '2026-11-29'),
  ('boe', 'Bank of England', 'https://www.bankofengland.co.uk/legal', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0004)',
   date '2026-11-29');

-- The six ETFs now come from Yahoo Finance (D-033, replacing D-032's SPY only). SPY's registry row moves to Yahoo; its
-- stored rows keep the source they came from (FMP before today, and FMP again on a day Yahoo fails). The other five
-- were removed by 20261129000300 and come back as Yahoo rows. Short titles name what each fund tracks.
update core.series set source_id = 'yahoo', credit_line = 'Source: Yahoo Finance',
  source_url = 'https://finance.yahoo.com/quote/SPY/'
where id = 'SPY';

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('QQQ', 'yahoo', 'Invesco QQQ Trust (Nasdaq-100)', 'QQQ',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/QQQ/'),
  ('IWM', 'yahoo', 'iShares Russell 2000 ETF', 'IWM',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/IWM/'),
  ('GLD', 'yahoo', 'SPDR Gold Shares', 'GLD',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/GLD/'),
  ('TLT', 'yahoo', 'iShares 20+ Year Treasury Bond ETF', 'TLT',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/TLT/'),
  ('BNO', 'yahoo', 'United States Brent Oil Fund', 'BNO',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Yahoo Finance', 'https://finance.yahoo.com/quote/BNO/');

update core.series set short_title = 'S&P 500 (SPY)' where id = 'SPY';
update core.series set short_title = 'Nasdaq-100 (QQQ)' where id = 'QQQ';
update core.series set short_title = 'Russell 2000 (IWM)' where id = 'IWM';
update core.series set short_title = 'Gold (GLD)' where id = 'GLD';
update core.series set short_title = '20+ Year Treasuries (TLT)' where id = 'TLT';
update core.series set short_title = 'Brent Oil (BNO)' where id = 'BNO';

-- News and Radar items: five facts each (title, link, source, category, date) plus where and when they were stored.
create table markets.feed_items (
  link text primary key check (link ~ '^https?://'),
  source_id text not null references core.sources (id),
  kind text not null check (kind in ('news', 'radar')),
  title text not null check (length(title) between 1 and 500),
  publisher text not null,
  category text not null,
  published_at timestamptz not null,
  as_of timestamptz not null,
  run_id uuid not null references core.job_runs (run_id) deferrable initially deferred
);
create index feed_items_kind_published on markets.feed_items (kind, published_at desc);

alter table markets.feed_items enable row level security;

create trigger feed_items_append_only before update or delete on markets.feed_items
  for each row execute function core.refuse_change();
create trigger feed_items_no_truncate before truncate on markets.feed_items
  for each statement execute function core.refuse_change();

revoke all on markets.feed_items from public, anon, authenticated;
grant select on markets.feed_items to authenticated, ai_reader, ingest_writer;
grant insert on markets.feed_items to ingest_writer;

create policy feed_items_read_app on markets.feed_items for select to authenticated
  using (
    core.app_role() = 'owner'
    or (
      core.app_role() = 'viewer'
      and exists (select 1 from core.sources s where s.id = feed_items.source_id and s.shareable)
    )
  );
create policy feed_items_read_ai on markets.feed_items for select to ai_reader using (true);
create policy feed_items_read_ingest on markets.feed_items for select to ingest_writer using (true);
create policy feed_items_insert_ingest on markets.feed_items for insert to ingest_writer with check (true);
