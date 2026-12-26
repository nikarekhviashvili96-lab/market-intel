-- SPEC-0018 step B, PLAN-0010 T2 (its deviation of 2026-12-25: "until the rate is added by a later migration"; D-144) -
-- the dram's rate: 1 source and 1 series, the rows PLAN-0010 section 4 names ('cba', 'CBAAMDUSD') and that the migration
-- 20261225000400 left out. Inserts only: no table, column, role, grant or policy changes. Owner only, as the plan has it
-- (the owner, 2026-12-22): ADR-0101's row-level security keeps its values from a viewer. The bank's terms of use were
-- read on 2026-12-26: they claim copyright on the site's content and give no leave to republish it, and they do not
-- forbid reading it. The rate is read from the bank's home page, not from its rates service (PLAN-0010, deviations of
-- 2026-12-26). Addresses and terms: docs/domain/economy-central-asia-caucasus-sources.md.

insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('cba', 'Central Bank of Armenia', 'https://www.cba.am/en/terms-of-use/', false,
   'SPEC-0018 section 3 (owner, 2026-12-22): owner only; the terms of use, read on 2026-12-26, claim copyright and give no leave to republish (docs/domain/economy-central-asia-caucasus-sources.md)', date '2026-12-22');

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('CBAAMDUSD', 'cba', 'Official Exchange Rate of the Armenian Dram, AMD per US Dollar', 'AMD per USD',
   'The rate of the Central Bank of Armenia as its home page shows it, dated by the day the page says it was updated.',
   'Armenian dram per US dollar', '', 'Daily', 'none', 3,
   'Source: Central Bank of Armenia', 'https://www.cba.am/en/');
