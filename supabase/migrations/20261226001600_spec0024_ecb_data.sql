-- SPEC-0024 section 4.1 (REQ-2402), PLAN-0015 T4 - euro-area unemployment from the ECB Data Portal: one source row and
-- one series row. Inserts only; the existing 'ecb' row (the Radar's feed and the euro reference rates) is not touched:
-- the run status is kept per source, so a shared row would hide or fake the Radar's "last update failed" line.
-- Merge only together with its reader (ingest/ecb.py, ingest/__main__.py), in the same pull request.
-- Address, unit and terms: docs/domain/fred.md "The two figures from outside FRED" (checked 2026-12-25).

insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('ecbdata', 'European Central Bank - Data Portal statistics',
   'https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html', false,
   'SPEC-0024 section 4.1 (owner''s approval, 2026-12-25): owner only; the ECB''s usage policy allows free reuse of its statistics when the source is quoted and they are not changed, third-party data needs the originator''s permission (docs/domain/fred.md, "The two figures from outside FRED")', date '2026-12-25');

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('ECBUNEMPEA', 'ecbdata', 'Unemployment Rate, Age 15 to 74, Total, for the Euro Area (Changing Composition)', 'Euro Area Unemployment Rate',
   'Monthly rate, seasonally adjusted; the euro area as it was at each date.', 'Percent', '%', 'Monthly', 'none', 90,
   'Source: European Central Bank, ECB Data Portal',
   'https://data-api.ecb.europa.eu/service/data/LFSI/M.U2.S.UNEHRT.TOTAL0.15_74.T?format=csvdata');
