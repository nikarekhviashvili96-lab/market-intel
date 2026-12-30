-- SPEC-0027 REQ-2703, REQ-2706, REQ-2707; ADR-0120; ADR-0119 (PLAN-0018 T4) — the inputs of the valuation as the filings
-- give them: ONE document for a company, written by the Companies job after it stored the company. The document is
-- `rules.Stored` as plain JSON (ingest/valuation_inputs/document.py): figures, notes, sources and failed checks. It is
-- NOT a result: no value per share, no scenario, no suggestion, no price and no rate of a day stand in it (REQ-2703).
-- The site's server reads the newest one, the stored close and the stored ten-year yield, and the calculation beside
-- the site makes the valuation from them each time.
--
-- Only adds: one table, one index, one view, in the schema `companies`. No existing table, role, right, policy or
-- function is touched. Rights and row rules are those of its sister tables (20261229170000_spec0026_companies.sql):
-- the owner alone reads; `ingest_writer` (the job) reads and adds; a viewer and an account without a role read 0 rows;
-- `anon` and `ai_reader` have no right at all; nobody, the owner of the table included, changes or deletes a row. A
-- document that changed is a new row, and the view ending in _current shows the newest. What the database gives a row
-- itself (its number and its time) the job may not give.
--
-- Undo: a later migration that drops the view companies.valuation_inputs_current and then the table
-- companies.valuation_inputs. Nothing else holds a reference to them, no other table loses a row, and the next run of
-- the job would write the documents again from the stored filings.

create table companies.valuation_inputs (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  made_at timestamptz not null default now(),
  shape_version integer not null check (shape_version >= 1),  -- of the document; the reader refuses any other than its own
  mapping_version integer not null check (mapping_version >= 1),  -- the mapping the figures behind it were read under
  -- SHA-256 of the document: the job adds a row only when the newest one of the company has another
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  document jsonb not null,
  check (jsonb_typeof(document) = 'object'),
  check (document -> 'shape' is not distinct from to_jsonb(shape_version)),  -- a document without its shape is refused too
  check (length(document::text) <= 500000)
);
create index valuation_inputs_company on companies.valuation_inputs (company_id, made_at desc, id desc);

create view companies.valuation_inputs_current with (security_invoker = true) as
select distinct on (v.company_id) v.* from companies.valuation_inputs v
order by v.company_id, v.made_at desc, v.id desc;

-- ---------------------------------------------------------------- append-only, row-level security and the owner's reading

alter table companies.valuation_inputs enable row level security;
create trigger append_only before update or delete on companies.valuation_inputs
  for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.valuation_inputs
  for each statement execute function core.refuse_change();
create policy read_owner on companies.valuation_inputs for select to authenticated
  using ((select core.app_role()) = 'owner');

-- ---------------------------------------------------------------- rights: first everything off, then the named ones only

revoke all on companies.valuation_inputs from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on companies.valuation_inputs_current from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on sequence companies.valuation_inputs_id_seq from public, anon, authenticated, service_role, ai_reader, ingest_writer;

grant select on companies.valuation_inputs to authenticated;  -- the row rule lets only the owner through
grant select on companies.valuation_inputs_current to authenticated;

-- The job. The id is an identity column, so an insert needs no right on a sequence; it has no right on the view, and
-- none on `id` or `made_at`: a row dated by hand could stand before a newer one.
grant select on companies.valuation_inputs to ingest_writer;
grant insert (company_id, shape_version, mapping_version, fingerprint, document) on companies.valuation_inputs to ingest_writer;
create policy read_job on companies.valuation_inputs for select to ingest_writer using (true);
create policy insert_job on companies.valuation_inputs for insert to ingest_writer with check (true);
