-- SPEC-0003 REQ-305 — six ETFs from Financial Modeling Prep as registry rows (no new table, role or policy).
-- FMP's licence is personal to the account holder and bars tools third parties can access (secondary sources,
-- docs/domain/georgia-sources.md "ETF prices"), so the source is owner-only: never shareable with viewers.

insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values (
  'fmp',
  'Financial Modeling Prep',
  'https://site.financialmodelingprep.com/terms-of-service',
  false,
  'Owner-only by licence: FMP data is personal to the account holder; displaying it to others needs FMP''s data display licence (owner, 2026-11-29; docs/domain/georgia-sources.md)',
  date '2026-11-29'
);

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('SPY', 'fmp', 'SPDR S&P 500 ETF Trust', 'SPY',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Financial Modeling Prep', 'https://site.financialmodelingprep.com/'),
  ('QQQ', 'fmp', 'Invesco QQQ Trust (Nasdaq-100)', 'QQQ',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Financial Modeling Prep', 'https://site.financialmodelingprep.com/'),
  ('IWM', 'fmp', 'iShares Russell 2000 ETF', 'IWM',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Financial Modeling Prep', 'https://site.financialmodelingprep.com/'),
  ('GLD', 'fmp', 'SPDR Gold Shares', 'GLD',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Financial Modeling Prep', 'https://site.financialmodelingprep.com/'),
  ('TLT', 'fmp', 'iShares 20+ Year Treasury Bond ETF', 'TLT',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Financial Modeling Prep', 'https://site.financialmodelingprep.com/'),
  ('BNO', 'fmp', 'United States Brent Oil Fund', 'BNO',
   'Daily closing price adjusted for dividends and splits.', 'US dollars, adjusted close', '', 'Daily', 'none', 2,
   'Source: Financial Modeling Prep', 'https://site.financialmodelingprep.com/');
