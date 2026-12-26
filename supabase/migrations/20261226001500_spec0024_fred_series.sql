-- SPEC-0024 section 4.1, PLAN-0015 T1 - the euro area, the United Kingdom and Japan: 15 FRED series as registry rows.
-- Inserts into core.series only: no source, table, column, role, grant or policy changes, and no existing row changes.
-- All 15 stand on 'fred-third-party', which is not shareable: the owner sees them, a viewer does not (row-level security
-- filters observations by the source's sharing flag, ADR-0101). The three exchange rates of the H.10 release carry a
-- public-domain tag, but no recorded decision of the owner covers them, so they are owner-only too.
-- Titles, units and frequency are those of each series' own FRED page, read on 2026-12-26: docs/domain/fred.md
-- "SPEC-0024 series against FRED's pages" (tests/test_spec0024_fred_rows.py holds them). FRED's frequency for ECBDFR is
-- "Daily, 7-Day"; the registry keeps 'Daily', as for DFF. Copyright notes: the same file, "SPEC-0024 series". Stale
-- rules: PLAN-0015 section 3 (estimates from each publisher's rhythm).

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('CP0000EZCCM086NEST', 'fred-third-party', 'Harmonized Index of Consumer Prices: Total for Euro Area (EA11-1999, EA12-2001, EA13-2007, EA15-2008, EA16-2009, EA17-2011, EA18-2014, EA19-2015, EA20-2023)', 'Euro Area HICP, changing composition',
   'Monthly index, not seasonally adjusted, 2025=100; the euro area as it was at each date.', 'Index 2025=100', '', 'Monthly', 'none', 60,
   'Source: Eurostat; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/CP0000EZCCM086NEST'),
  ('00XEFDEZCCM086NEST', 'fred-third-party', 'Harmonized Index of Consumer Prices: Overall Index Excluding Energy, Food, Alcohol, and Tobacco for Euro Area (EA11-1999, EA12-2001, EA13-2007, EA15-2008, EA16-2009, EA17-2011, EA18-2014, EA19-2015, EA20-2023)', 'Euro Area core HICP',
   'Monthly index excluding energy, food, alcohol and tobacco, not seasonally adjusted, 2025=100; the euro area as it was at each date.', 'Index 2025=100', '', 'Monthly', 'none', 60,
   'Source: Eurostat; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/00XEFDEZCCM086NEST'),
  ('ECBDFR', 'fred-third-party', 'ECB Deposit Facility Rate for Euro Area', 'ECB deposit facility rate',
   'The rate the European Central Bank pays banks on overnight deposits; daily (7-day), not seasonally adjusted.', 'Percent', '%', 'Daily', 'none', 2,
   'Source: European Central Bank; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/ECBDFR'),
  ('CLVMNACSCAB1GQEA', 'fred-third-party', 'Real Gross Domestic Product for Euro Area (EA11-1999, EA12-2001, EA13-2007, EA15-2008, EA16-2009, EA17-2011, EA18-2014, EA19-2015, EA20-2023)', 'Euro Area Real GDP',
   'Quarterly level, seasonally adjusted, chained 2010 euros.', 'Millions of Chained 2010 Euros', '', 'Quarterly', 'none', 190,
   'Source: Eurostat; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/CLVMNACSCAB1GQEA'),
  ('DEXUSEU', 'fred-third-party', 'U.S. Dollars to Euro Spot Exchange Rate', 'USD per EUR',
   'Daily rate, not seasonally adjusted, from the Federal Reserve''s H.10 release, which is published weekly.', 'U.S. Dollars to One Euro', '', 'Daily', 'none', 8,
   'Source: Board of Governors of the Federal Reserve System (US); retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/DEXUSEU'),
  ('IUDSOIA', 'fred-third-party', 'Daily Sterling Overnight Index Average (SONIA) Rate', 'SONIA',
   'The overnight interest rate of the sterling money market; daily, not seasonally adjusted. It is not Bank Rate.', 'Percent', '%', 'Daily', 'none', 3,
   'Source: Bank of England; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/IUDSOIA'),
  ('LRHUTTTTGBM156S', 'fred-third-party', 'Infra-Annual Labor Statistics: Monthly Unemployment Rate Total: 15 Years or over for United Kingdom', 'UK Unemployment Rate',
   'Monthly rate, seasonally adjusted.', 'Percent', '%', 'Monthly', 'none', 130,
   'Source: Organisation for Economic Co-operation and Development; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/LRHUTTTTGBM156S'),
  ('NGDPRSAXDCGBQ', 'fred-third-party', 'Real Gross Domestic Product (GDP) for United Kingdom', 'UK Real GDP',
   'Quarterly level, seasonally adjusted, in domestic currency.', 'Millions of Domestic Currency', '', 'Quarterly', 'none', 190,
   'Source: International Monetary Fund; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/NGDPRSAXDCGBQ'),
  ('DEXUSUK', 'fred-third-party', 'U.S. Dollars to U.K. Pound Sterling Spot Exchange Rate', 'USD per GBP',
   'Daily rate, not seasonally adjusted, from the Federal Reserve''s H.10 release, which is published weekly.', 'U.S. Dollars to One U.K. Pound Sterling', '', 'Daily', 'none', 8,
   'Source: Board of Governors of the Federal Reserve System (US); retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/DEXUSUK'),
  ('IRLTLT01GBM156N', 'fred-third-party', 'Interest Rates: Long-Term Government Bond Yields: 10-Year: Main (Including Benchmark) for United Kingdom', 'UK 10-Year Yield',
   'Monthly yield, not seasonally adjusted.', 'Percent', '%', 'Monthly', 'none', 60,
   'Source: Organisation for Economic Co-operation and Development; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/IRLTLT01GBM156N'),
  ('IRSTCI01JPM156N', 'fred-third-party', 'Interest Rates: Immediate Rates (< 24 Hours): Call Money/Interbank Rate: Total for Japan', 'Japan call money rate',
   'Monthly rate, not seasonally adjusted. It is a market rate, not the Bank of Japan''s target.', 'Percent', '%', 'Monthly', 'none', 60,
   'Source: Organisation for Economic Co-operation and Development; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/IRSTCI01JPM156N'),
  ('LRHUTTTTJPM156S', 'fred-third-party', 'Infra-Annual Labor Statistics: Monthly Unemployment Rate Total: 15 Years or over for Japan', 'Japan Unemployment Rate',
   'Monthly rate, seasonally adjusted.', 'Percent', '%', 'Monthly', 'none', 90,
   'Source: Organisation for Economic Co-operation and Development; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/LRHUTTTTJPM156S'),
  ('JPNRGDPEXP', 'fred-third-party', 'Real Gross Domestic Product for Japan', 'Japan Real GDP',
   'Quarterly level, seasonally adjusted, chained 2015 yen.', 'Billions of Chained 2015 Yen', '', 'Quarterly', 'none', 190,
   'Source: Cabinet Office of Japan; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/JPNRGDPEXP'),
  ('DEXJPUS', 'fred-third-party', 'Japanese Yen to U.S. Dollar Spot Exchange Rate', 'JPY per USD',
   'Daily rate, not seasonally adjusted, from the Federal Reserve''s H.10 release, which is published weekly.', 'Japanese Yen to One U.S. Dollar', '', 'Daily', 'none', 8,
   'Source: Board of Governors of the Federal Reserve System (US); retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/DEXJPUS'),
  ('IRLTLT01JPM156N', 'fred-third-party', 'Interest Rates: Long-Term Government Bond Yields: 10-Year: Main (Including Benchmark) for Japan', 'Japan 10-Year Yield',
   'Monthly yield, not seasonally adjusted.', 'Percent', '%', 'Monthly', 'none', 60,
   'Source: Organisation for Economic Co-operation and Development; retrieved from FRED, Federal Reserve Bank of St. Louis',
   'https://fred.stlouisfed.org/series/IRLTLT01JPM156N');
