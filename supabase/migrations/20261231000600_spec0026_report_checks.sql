-- SPEC-0026 REQ-2602, REQ-2625; ADR-0119; the owner's order of 2026-12-31 (D-758 A6: once a day the job asks the SEC whether a company on
-- his list has a new report, and reads only those) — when each company was last checked, and what the check found.
--
-- Only adds: one table, one index, five columns at the end of the view company_list, and the job's right to read which companies are on the
-- list. No row is touched, and no table, right or policy that is there changes. Rights and row rules are those of the sister tables
-- (20261229170000_spec0026_companies.sql): the owner alone reads; `ingest_writer` (the job) reads and adds; a viewer and an account without a
-- role read 0 rows; `anon` and `ai_reader` have no right at all; nobody changes or deletes a row.
--
-- A row stands here only for a check that was answered. One that failed leaves none, so the day of the last check stays what it was.
--
-- Undo: a later migration that gives company_list its columns of 20261231000300 again, then drops the table. Nothing else refers to it.

create table companies.report_checks (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  checked_at timestamptz not null default now(),
  -- NOTHING_NEW, NEW_READ, NOT_THERE of ingest/companies/daily.py; tests/test_companies_daily.py holds the two lists together
  outcome text not null check (outcome in ('nothing new', 'new report read', 'figures not there yet')),
  -- the newest annual or quarterly report in the SEC's record of the company, read here or not: its number, form and day
  newest_id text not null check (newest_id ~ '^[0-9]{10}-[0-9]{2}-[0-9]{6}$'),
  newest_form text not null check (btrim(newest_form) <> '' and length(newest_form) <= 100),
  newest_filed date not null,
  -- the newest report that is out while the SEC's figures do not hold it yet; it is asked for again at every check
  waiting_id text check (waiting_id ~ '^[0-9]{10}-[0-9]{2}-[0-9]{6}$'),
  waiting_form text check (btrim(waiting_form) <> '' and length(waiting_form) <= 100),
  waiting_filed date,
  read_ids text[] not null default '{}' check (array_position(read_ids, null) is null),  -- the new reports this check's reading rests on
  check (num_nonnulls(waiting_id, waiting_form, waiting_filed) in (0, 3)),
  check (outcome <> 'nothing new' or waiting_id is null),
  check (outcome <> 'figures not there yet' or waiting_id is not null),
  check ((outcome = 'new report read') = (cardinality(read_ids) > 0))
);
create index report_checks_newest on companies.report_checks (company_id, checked_at desc, id desc);

alter table companies.report_checks enable row level security;
create trigger append_only before update or delete on companies.report_checks
  for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.report_checks
  for each statement execute function core.refuse_change();
create policy read_owner on companies.report_checks for select to authenticated
  using ((select core.app_role()) = 'owner');

revoke all on companies.report_checks from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on sequence companies.report_checks_id_seq from public, anon, authenticated, service_role, ai_reader, ingest_writer;
grant select on companies.report_checks to authenticated;  -- the row rules let only the owner through
grant select on companies.report_checks to ingest_writer;
-- the row's number and its time are the database's own
grant insert (company_id, outcome, newest_id, newest_form, newest_filed, waiting_id, waiting_form, waiting_filed, read_ids)
  on companies.report_checks to ingest_writer;
create policy read_job on companies.report_checks for select to ingest_writer using (true);
create policy insert_job on companies.report_checks for insert to ingest_writer with check (true);

-- The daily check leaves out what was read for a comparison only, so the job must know which those are: two columns to read, none to write.
grant select (for_comparison) on companies.additions to ingest_writer;
grant select (company_id) on companies.list_marks to ingest_writer;
create policy read_job on companies.list_marks for select to ingest_writer using (true);

-- `newest_form`, `newest_filed`: the newest report known, stored or only seen by the last check. `waiting_…`: out, and not in the figures.
create or replace view companies.company_list with (security_invoker = true) as
select c.id, c.added_at, c.country, c.cik, c.lei, c.registry_number, d.name, d.ticker, d.year_end_month, d.kind,
       d.financial_kind, d.accounting_rules, d.industry_code, d.as_of,
       (select max(o.filed) from companies.documents o where o.company_id = c.id) as latest_filed,
       d.business_country, d.registered_country,
       (exists (select 1 from companies.additions a where a.id = c.addition_id and a.for_comparison)
        and not exists (select 1 from companies.list_marks m where m.company_id = c.id)
        and not exists (select 1 from companies.readings r join companies.additions a on a.id = r.addition_id
                        where r.company_id = c.id and not a.for_comparison)) as for_comparison,
       k.checked_at as last_checked, n.form as newest_form, n.filed as newest_filed,
       case when w.stored then null else k.waiting_form end as waiting_form,
       case when w.stored then null else k.waiting_filed end as waiting_filed
from companies.companies c
join lateral (
  select * from companies.company_details x where x.company_id = c.id order by x.as_of desc, x.id desc limit 1
) d on true
left join lateral (
  select * from companies.report_checks x where x.company_id = c.id order by x.checked_at desc, x.id desc limit 1
) k on true
left join lateral (
  select b.form, b.filed from (
    select o.form, o.filed, o.source_id as number from companies.documents o where o.company_id = c.id
    union all
    select k.newest_form, k.newest_filed, k.newest_id where k.id is not null
  ) b order by b.filed desc, b.number desc limit 1
) n on true
left join lateral (
  -- a reading by hand since then may have stored it
  select exists (select 1 from companies.documents o where o.company_id = c.id and o.source_id = k.waiting_id) as stored
) w on true;
