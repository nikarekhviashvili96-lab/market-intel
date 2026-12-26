-- SPEC-0023 REQ-2309 and section 9 Q2, PLAN-0008 T14 (the owner's yes: the plan's approval, 2026-12-25): two registry rows
-- for the home page's block "Policy rates and inflation" - the price index on which the Federal Reserve defines its 2 %
-- goal, and the Federal Reserve's target rate. Inserts only: no table, column, role, grant or policy changes. FRED is
-- the source already used; the daily job loads every row of its two FRED sources, history included.
-- Titles, units and tags: docs/domain/fred.md, "SPEC-0023 series" (read 2026-12-25). Both sit on `fred-third-party`, not
-- shared with viewers: the owner's sharing decision of 2026-11-15 names DGS10 only, and he has not decided on these two.
-- Undo: nothing needs undoing - unused, the two rows are two more stored series.

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('PCEPI', 'fred-third-party', 'Personal Consumption Expenditures: Chain-type Price Index', 'US PCE price index',
   'Monthly price index of personal consumption expenditures, seasonally adjusted, 2017=100.', 'Index 2017=100', '', 'Monthly', 'none', 70,
   'Source: U.S. Bureau of Economic Analysis; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/PCEPI'),
  ('DFEDTARU', 'fred-third-party', 'Federal Funds Target Range - Upper Limit', 'Fed target rate, upper limit',
   'Upper limit of the federal funds target range set by the Federal Open Market Committee, daily (7-day).', 'Percent', '%', 'Daily', 'none', 3,
   'Source: Board of Governors of the Federal Reserve System (US); retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/DFEDTARU');
