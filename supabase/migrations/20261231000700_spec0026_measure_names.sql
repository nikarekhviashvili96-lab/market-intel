-- SPEC-0026, D-762; ADR-0119; the owner's order of 2026-12-31 ("long names get a shorter everyday name, the exact one stands in the
-- formula panel") — the everyday name of each measure and the one sentence on what it tells.
--
-- Only adds: one table, one index and one view in the schema `companies`. No existing table, column, check, role, right, policy or
-- function is touched. companies.measure_definitions holds the `expression` already (20261229170000); it is append-only, so a column
-- added to it would stay empty for every stored definition, and a new version of a definition would make every figure be calculated
-- again for a word. So the words for the reader stand beside the definitions: no part of them, one row each time they change, and
-- the view shows the newest of each measure. The job writes them at its start (ingest/companies/job.py `everyday`).
-- Rights and row rules are those of the sister tables: the owner alone reads; `ingest_writer` (the job) reads and adds; a viewer and
-- an account without a role read 0 rows; `anon` and `ai_reader` have no right at all; nobody changes or deletes a row.
--
-- Undo: a later migration that drops the view, then the table. The site then shows the exact names.

create table companies.measure_names (
  id bigint generated always as identity primary key,
  measure_id text not null check (measure_id ~ '^[a-z][a-z0-9_]*$'),
  short text not null check (btrim(short) <> '' and length(short) <= 60),
  tells text not null check (btrim(tells) <> '' and length(tells) <= 300),
  given_at timestamptz not null default now()
);
create index measure_names_newest on companies.measure_names (measure_id, given_at desc, id desc);

create view companies.measure_names_current with (security_invoker = true) as
select distinct on (n.measure_id) n.*
from companies.measure_names n
order by n.measure_id, n.given_at desc, n.id desc;

alter table companies.measure_names enable row level security;
create trigger append_only before update or delete on companies.measure_names
  for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.measure_names
  for each statement execute function core.refuse_change();
create policy read_owner on companies.measure_names for select to authenticated
  using ((select core.app_role()) = 'owner');

revoke all on companies.measure_names from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on companies.measure_names_current from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on sequence companies.measure_names_id_seq from public, anon, authenticated, service_role, ai_reader, ingest_writer;
grant select on companies.measure_names to authenticated;
grant select on companies.measure_names_current to authenticated;  -- the row rules let only the owner through
grant select on companies.measure_names to ingest_writer;
grant insert (measure_id, short, tells) on companies.measure_names to ingest_writer;  -- the row's number and its time are the database's own
create policy read_job on companies.measure_names for select to ingest_writer using (true);
create policy insert_job on companies.measure_names for insert to ingest_writer with check (true);
