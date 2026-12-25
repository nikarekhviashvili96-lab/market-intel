-- SPEC-0018 step B2, PLAN-0012 T2 - the policy rate read from the five central banks' own pages: 5 sources and 5 series.
-- Inserts only: no table, column, role, grant or policy changes. Each page is a source of its own, not the bank's step-B
-- source: sharing is decided per source (Kazakhstan's exchange rate is shared, its base rate is not), and the newest
-- successful run of the source is the page's last accepted read. All five are owner only (the owner, 2026-12-22):
-- ADR-0101's row-level security keeps their values from a viewer. The stale rule 3 is not what the site judges these five
-- by (PLAN-0012 T5). Addresses and terms: docs/domain/economy-central-asia-caucasus-sources.md.

insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('nbkpolicy', 'National Bank of Kazakhstan, base rate page', 'https://www.nationalbank.kz/en/page/data-usage-terms', false,
   'Owner only by the owner''s decision of 2026-12-22; the terms speak of statistical information, not of this rate (docs/domain/economy-central-asia-caucasus-sources.md)', date '2026-12-22'),
  ('cbupolicy', 'Central Bank of Uzbekistan, policy rate page', 'https://cbu.uz/en/', false,
   'Terms not found: owner only (docs/domain/economy-central-asia-caucasus-sources.md)', date '2026-12-22'),
  ('nbkrpolicy', 'National Bank of the Kyrgyz Republic, policy rate page', 'https://www.nbkr.kg/', false,
   'Terms not found: owner only (docs/domain/economy-central-asia-caucasus-sources.md)', date '2026-12-22'),
  ('cbapolicy', 'Central Bank of Armenia, policy rate page', 'https://www.cba.am/en/', false,
   'Terms not found: owner only (docs/domain/economy-central-asia-caucasus-sources.md)', date '2026-12-22'),
  ('cbarpolicy', 'Central Bank of Azerbaijan, refinancing rate page', 'https://www.cbar.az/', false,
   'Terms not found: owner only (docs/domain/economy-central-asia-caucasus-sources.md)', date '2026-12-22');

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('NBKPOLICYRATE', 'nbkpolicy', 'Base Rate of the National Bank of Kazakhstan', 'Kazakhstan Policy rate',
   'The base rate as the bank''s home page shows it, dated by the day this value was first read there.',
   'Percent', '%', 'Per decision', 'none', 3,
   'Source: National Bank of Kazakhstan, base rate page', 'https://nationalbank.kz/en'),
  ('CBUPOLICYRATE', 'cbupolicy', 'Policy Rate of the Central Bank of Uzbekistan', 'Uzbekistan Policy rate',
   'The policy rate as the bank''s home page shows it, dated by the day it is in force from.',
   'Percent', '%', 'Per decision', 'none', 3,
   'Source: Central Bank of Uzbekistan, policy rate page', 'https://cbu.uz/en/'),
  ('NBKRPOLICYRATE', 'nbkrpolicy', 'Policy Rate of the National Bank of the Kyrgyz Republic', 'Kyrgyzstan Policy rate',
   'The policy rate in the newest row of the bank''s own table, dated by that row.',
   'Percent', '%', 'Per decision', 'none', 3,
   'Source: National Bank of the Kyrgyz Republic, policy rate page', 'https://www.nbkr.kg/index1.jsp?item=123&lang=ENG'),
  ('CBAPOLICYRATE', 'cbapolicy', 'Policy Rate of the Central Bank of Armenia', 'Armenia Policy rate',
   'The policy rate as the bank''s home page shows it, dated by the day this value was first read there.',
   'Percent', '%', 'Per decision', 'none', 3,
   'Source: Central Bank of Armenia, policy rate page', 'https://www.cba.am/en/'),
  ('CBARPOLICYRATE', 'cbarpolicy', 'Refinancing Rate of the Central Bank of Azerbaijan', 'Azerbaijan Policy rate',
   'The refinancing rate as the bank''s home page shows it, dated by the day it is in force from.',
   'Percent', '%', 'Per decision', 'none', 3,
   'Source: Central Bank of Azerbaijan, refinancing rate page', 'https://www.cbar.az/home?language=en');
