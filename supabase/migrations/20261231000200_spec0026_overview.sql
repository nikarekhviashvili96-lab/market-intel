-- SPEC-0026 REQ-2625; ADR-0119; the owner's orders of 2026-12-30 (the list as an overview; sector, country and filters) — what the
-- list of companies shows of each, in one read.
--
-- Only adds: two columns that may be empty, with the job's right to fill them, the same two at the end of the view company_list, and
-- one new view. No row is touched; every other table, right, policy and function stays as it is. The view runs with the caller's own
-- rights, so the row rules of the tables behind it decide: the owner alone sees rows.
--
-- `business_country` is the country of the business address in the source's own record, `registered_country` the one of its
-- incorporation (ingest/companies/sec.py `country_of`). Empty: not read yet, or the record names none that is known for certain.
-- companies.country stays what it is: the register that gave the number.
--
-- Undo: a later migration that drops the view list_measures; the two columns may stay empty.

alter table companies.company_details
  add column business_country text check (business_country ~ '^[A-Z]{2}$'),
  add column registered_country text check (registered_country ~ '^[A-Z]{2}$');
grant insert (business_country, registered_country) on companies.company_details to ingest_writer;

create or replace view companies.company_list with (security_invoker = true) as
select c.id, c.added_at, c.country, c.cik, c.lei, c.registry_number, d.name, d.ticker, d.year_end_month, d.kind,
       d.financial_kind, d.accounting_rules, d.industry_code, d.as_of,
       (select max(o.filed) from companies.documents o where o.company_id = c.id) as latest_filed,
       d.business_country, d.registered_country
from companies.companies c
join lateral (
  select * from companies.company_details x where x.company_id = c.id order by x.as_of desc, x.id desc limit 1
) d on true;

-- One row a company: the four measures of the list for every fiscal year that stands. The names are held to the site's own list
-- (LIST_MEASURES of web/lib/companies/overview.ts) by web/tests/companies-overview.test.tsx.
create view companies.list_measures with (security_invoker = true) as
select m.company_id,
       jsonb_agg(jsonb_build_object('id', m.measure_id, 'year', m.fiscal_year, 'end', m.period_end, 'value', m.value, 'reason', m.reason,
                                    'detail', m.detail, 'failed', m.failed_checks) order by m.measure_id, m.fiscal_year) as results
from companies.measures_current m
where m.segment is null and m.basis = 'fiscal year' and m.fiscal_year is not null
  and m.measure_id in ('revenue_shown', 'revenue_growth', 'operating_margin', 'return_on_operating_assets')
group by m.company_id;

revoke all on companies.list_measures from public, anon, authenticated, service_role, ai_reader, ingest_writer;
grant select on companies.list_measures to authenticated;  -- the row rules let only the owner through
