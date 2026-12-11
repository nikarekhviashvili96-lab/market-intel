-- Watchlist add flow (owner, 2026-12-11): what ties a ticker's logo to the company — its website (a company) and its
-- fund family (a fund's issuer), as Yahoo's profile gives them with the daily quote. The site resolves the logo from
-- them (web/lib/logos.ts; source and terms: docs/domain/logos.md). Plain text, never a picture.

alter table markets.quotes
  add column website text check (length(website) <= 200 and website ~* '^https?://'),
  add column fund_family text check (length(fund_family) <= 100);

create or replace view markets.quotes_latest with (security_invoker = true) as
select distinct on (q.series_id)
  q.series_id, q.as_of, q.name, q.currency, q.quote_type, q.market_cap, q.low_52w, q.high_52w, q.category,
  q.exchange, q.country, q.website, q.fund_family
from markets.quotes q
order by q.series_id, q.as_of desc;
