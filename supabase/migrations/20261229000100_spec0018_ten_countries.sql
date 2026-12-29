-- PLAN-0014 (deviation of 2026-12-29), D-741 and D-743: "What is happening" also for the euro area, the United Kingdom and
-- Japan. The owner's yes of 2026-12-28: "the migration may widen the list of countries in markets.country_analyses by
-- exactly these three. It replaces that one check with a wider one and changes nothing else, no row is touched."
-- Every value that was allowed stays allowed; nothing else of the table, its rows, rules, grants or triggers changes.
alter table markets.country_analyses
  drop constraint country_analyses_country_check,
  add constraint country_analyses_country_check
    check (country in ('kz', 'uz', 'kg', 'am', 'az', 'ge', 'us', 'ea', 'gb', 'jp'));
