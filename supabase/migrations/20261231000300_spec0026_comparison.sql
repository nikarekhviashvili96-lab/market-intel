-- SPEC-0026 REQ-2614; ADR-0119; the owner's order of 2026-12-30 (Compare reads a company that is not on his list, and keeps it for
-- comparisons only) — which companies are on his list, and which are not.
--
-- Only adds: one column with a default, so that every company and every wish that is there stays on the list; one table of marks; and one
-- more column at the end of the view company_list. No row is touched, no right or policy that is there changes. The mark is not
-- wanted by the job: it reads both kinds the same way, and the day's limit holds for both together (ingest/companies/job.py).
--
-- Undo: a later migration that gives company_list its columns of 20261231000200 again; the column and the table may stay.

alter table companies.additions add column for_comparison boolean not null default false;
grant insert (for_comparison) on companies.additions to authenticated;  -- held by the policy insert_owner of the table

-- One press on "Add to my list": a company that was read for a comparison only is on the list from then on. Once a company, for good.
create table companies.list_marks (
  company_id uuid primary key references companies.companies (id),
  created_at timestamptz not null default now(),
  created_by uuid not null
);
alter table companies.list_marks enable row level security;
create trigger append_only before update or delete on companies.list_marks
  for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.list_marks
  for each statement execute function core.refuse_change();
create policy read_owner on companies.list_marks for select to authenticated
  using ((select core.app_role()) = 'owner');
create policy insert_owner on companies.list_marks for insert to authenticated
  with check ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));
revoke all on companies.list_marks from public, anon, authenticated, service_role, ai_reader, ingest_writer;
grant select on companies.list_marks to authenticated;
grant insert (company_id, created_by) on companies.list_marks to authenticated;

-- `for_comparison`: the wish that brought the company was for a comparison, and since then it was neither marked nor asked for on the
-- list. One given by hand in GitHub has no wish and is on the list.
create or replace view companies.company_list with (security_invoker = true) as
select c.id, c.added_at, c.country, c.cik, c.lei, c.registry_number, d.name, d.ticker, d.year_end_month, d.kind,
       d.financial_kind, d.accounting_rules, d.industry_code, d.as_of,
       (select max(o.filed) from companies.documents o where o.company_id = c.id) as latest_filed,
       d.business_country, d.registered_country,
       (exists (select 1 from companies.additions a where a.id = c.addition_id and a.for_comparison)
        and not exists (select 1 from companies.list_marks m where m.company_id = c.id)
        and not exists (select 1 from companies.readings r join companies.additions a on a.id = r.addition_id
                        where r.company_id = c.id and not a.for_comparison)) as for_comparison
from companies.companies c
join lateral (
  select * from companies.company_details x where x.company_id = c.id order by x.as_of desc, x.id desc limit 1
) d on true;
