-- SPEC-0026, D-761 point 2; ADR-0119; the owner's order of 2026-12-31 ("periods never mix") — a company's quarters: every line and every
-- measure for each of its last quarters, a value or the reason why there is none.
--
-- Only adds: one table, one index and one view in the schema `companies`. No existing table, column, check, role, right, policy or
-- function is touched: the yearly results stay in companies.measures as they are, and a quarter never stands in that table.
-- Rights and row rules are those of the sister tables (20261229170000_spec0026_companies.sql): the owner alone reads;
-- `ingest_writer` (the job) reads and adds; a viewer and an account without a role read 0 rows; `anon` and `ai_reader` have no
-- right at all; nobody changes or deletes a row. A result that changed is a new row, and the view shows the newest of each.
--
-- `basis` says what a value is calculated over, by the measure's own definition (ingest/companies/registry.py over_a_quarter):
-- the quarter itself; the last twelve months to the quarter's end (a return, debt against profit: never a single quarter); or the
-- day the quarter ends. `period_start` and `period_end` are that period; `quarter_start` and `quarter_end` name the column.
-- `calculated` is not empty where no report gives the amount and it was made from year-to-date figures (the fourth quarter, the
-- cash flow of a quarter). `figure_ids` are the stored figures the value rests on (companies.figures.id).
--
-- Undo: a later migration that drops the view, then the table. Nothing else refers to them, and the next run of the job would
-- write the quarters again.

create table companies.quarters (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  kind text not null check (kind in ('line', 'measure')),
  item_id text not null check (item_id ~ '^[a-z][a-z0-9_]*$'),  -- a line or a measure of the registries
  item_version integer not null check (item_version >= 1),
  unit text not null check (unit in ('money', 'percent', 'times', 'shares', 'rate')),
  fiscal_year smallint not null check (fiscal_year between 1900 and 2200),
  quarter smallint not null check (quarter between 1 and 4),  -- within the company's own fiscal year
  quarter_start date not null,
  quarter_end date not null,
  -- registry.QUARTER, TWELVE_MONTHS, AT_END; tests/test_companies_quarters_job.py holds the two lists together
  basis text not null check (basis in ('quarter', 'last twelve months', 'at the quarter''s end')),
  period_start date,  -- empty for what stands at a day
  period_end date,
  value numeric check (value not in ('NaN', 'Infinity', '-Infinity')),
  currency text check (currency ~ '^[A-Z]{3}$'),
  calculated text check (btrim(calculated) <> ''),  -- how, where no report gives the amount itself
  -- REASONS of ingest/companies/measures.py
  reason text check (reason in (
    'not reported by the company', 'not published by the company', 'does not fit this kind of company', 'audit check failed',
    'not enough history', 'no stored price', 'segments not available in structured data',
    'no meaningful value, because it would divide by zero or by a loss')),
  detail text check (btrim(detail) <> ''),
  notes text[] not null default '{}' check (array_position(notes, null) is null),
  restated boolean not null default false,
  failed_checks text[] not null default '{}' check (array_position(failed_checks, null) is null),
  figure_ids bigint[] not null default '{}' check (array_position(figure_ids, null) is null),
  close_day date,
  close_price numeric check (close_price > 0 and close_price not in ('NaN', 'Infinity')),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  calculated_at timestamptz not null default now(),
  unique (company_id, kind, item_id, quarter_end, fingerprint),
  check ((value is null) = (reason is not null)),
  check (value is null or cardinality(figure_ids) > 0),  -- a value without a figure behind it is refused (REQ-2603)
  check (value is null or period_end is not null),
  check (calculated is null or value is not null),
  check (quarter_start <= quarter_end),
  check (period_start <= period_end),
  check (value is null or (unit = 'money') = (currency is not null)),
  check (num_nonnulls(close_day, close_price) in (0, 2))
);
create index quarters_newest on companies.quarters (company_id, kind, item_id, quarter_end, calculated_at desc, id desc);

create view companies.quarters_current with (security_invoker = true) as
select distinct on (q.company_id, q.kind, q.item_id, q.quarter_end) q.*
from companies.quarters q
order by q.company_id, q.kind, q.item_id, q.quarter_end, q.calculated_at desc, q.id desc;

alter table companies.quarters enable row level security;
create trigger append_only before update or delete on companies.quarters
  for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.quarters
  for each statement execute function core.refuse_change();
create policy read_owner on companies.quarters for select to authenticated
  using ((select core.app_role()) = 'owner');

revoke all on companies.quarters from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on companies.quarters_current from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on sequence companies.quarters_id_seq from public, anon, authenticated, service_role, ai_reader, ingest_writer;
grant select on companies.quarters to authenticated;
grant select on companies.quarters_current to authenticated;  -- the row rules let only the owner through
grant select on companies.quarters to ingest_writer;
-- the row's number and its time are the database's own
grant insert (company_id, kind, item_id, item_version, unit, fiscal_year, quarter, quarter_start, quarter_end, basis, period_start,
              period_end, value, currency, calculated, reason, detail, notes, restated, failed_checks, figure_ids, close_day,
              close_price, fingerprint) on companies.quarters to ingest_writer;
create policy read_job on companies.quarters for select to ingest_writer using (true);
create policy insert_job on companies.quarters for insert to ingest_writer with check (true);
