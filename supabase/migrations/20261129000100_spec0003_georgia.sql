-- SPEC-0003 — Economy (Georgia): the National Bank of Georgia and Geostat as registry rows (no new table, role or
-- policy). Sources, endpoints, layouts and terms: docs/domain/georgia-sources.md (checked 2026-11-29).
-- Geostat's terms allow reuse for any purpose with Geostat named as the source, so it is shareable. NBG publishes no
-- reuse terms that could be found, so it is not shareable with viewers until the owner decides (RLS filters by it).

insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values (
  'nbg',
  'National Bank of Georgia',
  'https://nbg.gov.ge/en/user-policy',
  false,
  'Agent''s default of 2026-11-29 pending the owner''s decision: no reuse terms found on nbg.gov.ge (docs/domain/georgia-sources.md)',
  date '2026-11-29'
), (
  'geostat',
  'National Statistics Office of Georgia (Geostat)',
  'https://www.geostat.ge/en/page/monacemta-gamoyenebis-pirobebi',
  true,
  'Geostat''s terms of use allow use for any purpose, commercial included, with Geostat indicated as the source (checked 2026-11-29, docs/domain/georgia-sources.md)',
  date '2026-11-29'
);

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('NBGPOLICYRATE', 'nbg', 'Monetary Policy Rate of the National Bank of Georgia', 'Georgia Policy Rate',
   'The rate set at each meeting of the NBG Monetary Policy Committee, dated by the decision.', 'Percent', '%',
   'Per decision', 'none', 45,
   'Source: National Bank of Georgia',
   'https://nbg.gov.ge/en/page/monetary-policy-rate'),
  ('NBGGELUSD', 'nbg', 'Official Exchange Rate of the Georgian Lari, GEL per US Dollar', 'GEL per USD',
   'The official rate the National Bank of Georgia sets, dated by the day it applies to.', 'Georgian lari per US dollar',
   '', 'Daily', 'none', 3,
   'Source: National Bank of Georgia',
   'https://nbg.gov.ge/en/monetary-policy/currency'),
  ('NBGGELEUR', 'nbg', 'Official Exchange Rate of the Georgian Lari, GEL per Euro', 'GEL per EUR',
   'The official rate the National Bank of Georgia sets, dated by the day it applies to.', 'Georgian lari per euro',
   '', 'Daily', 'none', 3,
   'Source: National Bank of Georgia',
   'https://nbg.gov.ge/en/monetary-policy/currency'),
  ('GEOSTATCPIYOY', 'geostat', 'Consumer Price Index of Georgia, Change to the Same Month of the Previous Year',
   'Georgia CPI, YoY', 'Annual inflation: the consumer price index against the same month a year earlier, in percent.',
   'Percent change from a year earlier', '%', 'Monthly', 'index minus 100 (previous year = 100)', 60,
   'Source: National Statistics Office of Georgia (Geostat)',
   'https://www.geostat.ge/en/modules/categories/26/consumer-price-index-inflation');
