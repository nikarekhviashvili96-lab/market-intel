-- SPEC-0026 REQ-2601, REQ-2603, REQ-2616, REQ-2620, REQ-2622, REQ-2623; ADR-0119; ADR-0101 (PLAN-0017 T3) — Companies: the
-- figures of companies, whatever the way in, what the job calculates from them, and the owner's choices. Only adds: a new
-- schema; no existing table, role, policy or function is touched.
--
-- Who may what: `ingest_writer` (the job) adds rows and reads them; the owner reads everything and adds only his own
-- choices; a viewer and an account without a role read 0 rows; `anon` and `ai_reader` have no right at all. Nobody, the
-- owner of the tables included, changes or deletes a row: what changed is a new row, and the views ending in _current
-- show the newest. It makes no role; it stops when `ingest_writer` is stronger than a plain role.

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'ingest_writer' and (rolsuper or rolbypassrls)) then
    raise exception 'role ingest_writer must not be superuser or bypass row-level security (ADR-0119)';
  end if;
end
$$;

create schema companies;

-- ---------------------------------------------------------------- companies

-- The owner asks for a company by its ticker (REQ-2602); the job answers in companies.readings.
create table companies.additions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid not null,  -- the owner's account, held by the insert policy below
  ticker text not null check (ticker ~ '^[A-Z0-9][A-Z0-9.-]{0,14}$')
);

-- What never changes of a company: the numbers its sources know it by; any may be empty.
create table companies.companies (
  id uuid primary key default gen_random_uuid(),
  added_at timestamptz not null default now(),
  addition_id uuid references companies.additions (id),  -- empty: a run started by hand in GitHub
  country text not null check (country ~ '^[A-Z]{2}$'),
  cik text unique check (cik ~ '^[1-9][0-9]{0,9}$'),  -- the SEC's number, without leading zeros
  lei text unique check (lei ~ '^[A-Z0-9]{20}$'),
  registry_number text check (btrim(registry_number) <> ''),
  unique (country, registry_number)
);

-- What may change of it: a new row each time.
create table companies.company_details (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  as_of timestamptz not null default now(),
  name text not null check (btrim(name) <> '' and length(name) <= 300),
  ticker text check (ticker ~ '^[A-Z0-9][A-Z0-9.-]{0,14}$'),
  year_end_month smallint not null check (year_end_month between 1 and 12),
  kind text not null check (kind in ('ordinary', 'financial')),  -- KINDS of ingest/companies/registry.py
  financial_kind text check (financial_kind in ('bank', 'insurer', 'other')),
  accounting_rules text not null check (accounting_rules in ('us_gaap', 'ifrs', 'other')),
  industry_code text check (btrim(industry_code) <> ''),  -- the source's own code
  check ((kind = 'financial') = (financial_kind is not null))
);
create index company_details_newest on companies.company_details (company_id, as_of desc, id desc);

-- How one run of the job ended for one company or ticker (REQ-2602, REQ-2625). An addition without a row here still waits.
create table companies.readings (
  id bigint generated always as identity primary key,
  addition_id uuid references companies.additions (id),
  company_id uuid references companies.companies (id),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  outcome text not null check (outcome in (
    'stored', 'unknown ticker', 'already on the site', 'day limit reached', 'could not be refreshed', 'failed')),
  detail text check (btrim(detail) <> '' and length(detail) <= 1000),
  check (num_nonnulls(addition_id, company_id) >= 1),
  check (outcome <> 'stored' or company_id is not null),
  check (outcome not in ('could not be refreshed', 'failed') or detail is not null),
  check (ended_at >= started_at)
);
create index readings_addition on companies.readings (addition_id);
create index readings_company on companies.readings (company_id, ended_at desc);

-- ---------------------------------------------------------------- the registries, filled by the job from its versioned files

create table companies.lines (
  id text not null check (id ~ '^[a-z][a-z0-9_]*$'),
  version integer not null check (version >= 1),
  name text not null check (btrim(name) <> ''),
  meaning text not null check (btrim(meaning) <> ''),
  unit text not null check (unit in ('money', 'shares', 'rate')),
  statement text not null check (btrim(statement) <> ''),
  period text not null check (period in ('flow', 'date')),  -- over a period, or standing at a day
  one_off text check (one_off in ('charge', 'gain', 'tax')),
  primary key (id, version),
  unique (id, version, unit, period)
);

-- One definition per measure and version (REQ-2616); the page's label, unit and definition come from here.
create table companies.measure_definitions (
  id text not null check (id ~ '^[a-z][a-z0-9_]*$'),
  version integer not null check (version >= 1),
  label text not null check (btrim(label) <> ''),
  words text not null check (btrim(words) <> ''),
  expression text not null check (btrim(expression) <> ''),
  unit text not null check (unit in ('money', 'percent', 'times')),
  fits text[] not null check (cardinality(fits) >= 1 and array_position(fits, null) is null and fits <@ array['ordinary', 'financial']),
  places text[] not null check (cardinality(places) >= 1 and array_position(places, null) is null),
  better text not null check (better in ('high', 'low', 'none')),
  source text not null check (btrim(source) <> ''),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{12,64}$'),  -- of the definition with those it is made of
  primary key (id, version),
  unique (id, version, unit)
);

-- ---------------------------------------------------------------- documents and figures

-- One filing or one uploaded file. `source_id` is the source's own number for it, so reading it twice adds nothing.
create table companies.documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies.companies (id),
  way text not null check (way in ('sec', 'xbrl_org', 'saras', 'pdf')),
  source_id text not null check (btrim(source_id) <> '' and length(source_id) <= 200),
  link text check (link ~ '^https://[^[:space:][:cntrl:]]+$' and length(link) <= 2000),
  form text not null check (btrim(form) <> '' and length(form) <= 100),  -- the source's own word: 10-K, 10-Q/A, annual report
  kind text not null check (kind in ('annual', 'quarterly')),
  is_amendment boolean not null default false,
  amends_id uuid,  -- where the source names the document it amends
  period_start date,
  period_end date not null,
  filed date not null,  -- filed or published
  accounting_rules text not null check (accounting_rules in ('us_gaap', 'ifrs', 'other')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),  -- SHA-256 of the bytes read
  read_at timestamptz not null default now(),
  file_name text check (btrim(file_name) <> '' and length(file_name) <= 300),
  uploaded_at timestamptz,
  unique (company_id, way, source_id),
  unique (id, company_id),
  unique (id, company_id, way),
  foreign key (amends_id, company_id) references companies.documents (id, company_id),
  check (amends_id is null or (is_amendment and amends_id <> id)),
  check (period_start <= period_end),
  check (filed >= period_end),
  -- a source has a link; an uploaded file has its name and day, and its own fingerprint is its number
  check (way = 'pdf' or link is not null),
  check (way <> 'sec' or link like 'https://www.sec.gov/%'),
  check ((way = 'pdf') = (uploaded_at is not null) and (way = 'pdf') = (file_name is not null)),
  check (way <> 'pdf' or source_id = fingerprint)
);

-- One number as reported. The keys to the document and to the line hold it to a source, a filing date, a form and a unit.
-- When the mapping (for an uploaded file: the extraction) is corrected, all figures of a document are stored again under
-- the next `mapping_version`; the older rows stay.
create table companies.figures (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  document_id uuid not null,
  way text not null,
  mapping_version integer not null check (mapping_version >= 1),
  line_id text not null,
  line_version integer not null,
  segment text check (btrim(segment) <> '' and length(segment) <= 300),
  period_start date,  -- empty for what stands at a day
  period_end date not null,
  period text not null generated always as (case when period_start is null then 'date' else 'flow' end) stored,
  value numeric not null check (value not in ('NaN', 'Infinity', '-Infinity')),
  unit text not null,
  currency text check (currency ~ '^[A-Z]{3}$'),
  kind text not null check (kind in ('structured', 'stated')),  -- from structured data, or stated by the company in the text
  place text not null check (btrim(place) <> '' and length(place) <= 1000),  -- the source's own name for it: a tag, a printed label
  page integer check (page >= 1),
  quote text check (btrim(quote) <> '' and length(quote) <= 500),
  note text check (btrim(note) <> ''),  -- what must be said beside it
  as_of timestamptz not null default now(),
  unique nulls not distinct (document_id, mapping_version, line_id, segment, period_start, period_end),
  unique (id, company_id),
  foreign key (document_id, company_id, way) references companies.documents (id, company_id, way),
  foreign key (line_id, line_version, unit, period) references companies.lines (id, version, unit, period),
  check (period_start <= period_end),
  check ((unit = 'money') = (currency is not null)),
  check (way <> 'pdf' or (kind = 'stated' and page is not null)),
  check (way = 'pdf' or kind = 'structured' or quote is not null)
);
create index figures_company_line on companies.figures (company_id, line_id);

-- An uploaded file: the owner confirmed the figures of one extraction, or the file (never its row) was deleted, and why.
-- Stage 1 builds no upload, so nobody may write here yet.
create table companies.document_events (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  document_id uuid not null,
  way text not null default 'pdf' check (way = 'pdf'),
  event text not null check (event in ('confirmed', 'file deleted')),
  mapping_version integer check (mapping_version >= 1),
  reason text check (reason in ('confirmed by the owner', '30 days without a confirmation')),
  created_at timestamptz not null default now(),
  created_by uuid,  -- the owner's account; empty for the job
  unique nulls not distinct (document_id, event, mapping_version),
  foreign key (document_id, company_id, way) references companies.documents (id, company_id, way),
  check ((event = 'confirmed') = (mapping_version is not null)),
  check ((event = 'confirmed') = (reason is null)),
  check (event <> 'confirmed' or created_by is not null)
);

-- ---------------------------------------------------------------- what the job works out

-- The audit checks (REQ-2604), on the figures of one document under one mapping.
create table companies.checks (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  document_id uuid not null,
  mapping_version integer not null check (mapping_version >= 1),
  rules_version integer not null check (rules_version >= 1),  -- of the checks themselves
  name text not null check (btrim(name) <> ''),
  period_start date,
  period_end date not null,
  status text not null check (status in ('passed', 'failed', 'not checked')),
  difference numeric check (difference not in ('NaN', 'Infinity', '-Infinity')),
  because text check (btrim(because) <> ''),  -- "not checked, because …"
  checked_at timestamptz not null default now(),
  unique nulls not distinct (document_id, mapping_version, rules_version, name, period_start, period_end),
  foreign key (document_id, company_id) references companies.documents (id, company_id),
  check (period_start <= period_end),
  check ((status = 'not checked') = (difference is null)),
  check ((status = 'not checked') = (because is not null))
);

-- One measure for one fiscal year or the last twelve months: a value, or the reason why there is none (REQ-2615).
create table companies.measures (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  measure_id text not null,
  measure_version integer not null,
  unit text not null,
  segment text check (btrim(segment) <> '' and length(segment) <= 300),
  basis text not null check (basis in ('fiscal year', 'last twelve months')),
  fiscal_year smallint check (fiscal_year between 1900 and 2200),  -- for the last twelve months: the year they start from
  period_start date,
  period_end date,
  value numeric check (value not in ('NaN', 'Infinity', '-Infinity')),
  currency text check (currency ~ '^[A-Z]{3}$'),
  -- REASONS of ingest/companies/measures.py; tests/test_companies_migration.py holds the two lists together
  reason text check (reason in (
    'not reported by the company', 'not published by the company', 'does not fit this kind of company', 'audit check failed',
    'not enough history', 'no stored price', 'segments not available in structured data',
    'no meaningful value, because it would divide by zero or by a loss')),
  detail text check (btrim(detail) <> ''),  -- which line, which period
  notes text[] not null default '{}' check (array_position(notes, null) is null),
  restated boolean not null default false,
  failed_checks text[] not null default '{}' check (array_position(failed_checks, null) is null),  -- not empty: "audit check failed"
  close_day date,  -- the stored closing price it uses
  close_price numeric check (close_price > 0 and close_price not in ('NaN', 'Infinity')),
  -- SHA-256 of all it was worked out from and all it says: the same result calculated twice is one row
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  calculated_at timestamptz not null default now(),
  unique nulls not distinct (company_id, measure_id, basis, fiscal_year, segment, fingerprint),
  unique (id, company_id),
  foreign key (measure_id, measure_version, unit) references companies.measure_definitions (id, version, unit),
  check ((value is null) = (reason is not null)),
  check (value is null or num_nonnulls(fiscal_year, period_start, period_end) = 3),
  check (period_start <= period_end),
  check (value is null or (unit = 'money') = (currency is not null)),
  check (num_nonnulls(close_day, close_price) in (0, 2))
);

-- The figures a measure rests on, and through them its documents and dates.
create table companies.measure_figures (
  measure_id bigint not null,
  figure_id bigint not null,
  company_id uuid not null,
  primary key (measure_id, figure_id),
  foreign key (measure_id, company_id) references companies.measures (id, company_id),
  foreign key (figure_id, company_id) references companies.figures (id, company_id)
);

-- A value without a figure behind it is refused when the transaction ends (REQ-2603).
create function companies.measure_has_its_figures() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.value is not null and not exists (select 1 from companies.measure_figures f where f.measure_id = new.id) then
    raise exception 'the measure % has a value and names no figure it rests on', new.measure_id using errcode = 'check_violation';
  end if;
  return null;
end
$$;
revoke all on function companies.measure_has_its_figures() from public, service_role;
create constraint trigger measures_have_their_figures after insert on companies.measures
  deferrable initially deferred for each row execute function companies.measure_has_its_figures();

-- ---------------------------------------------------------------- proposals and the owner's choices

-- One playbook or two of a company (REQ-2611). `created_by` empty: the system's proposal, with its reason; otherwise the
-- owner's choice, which wins. A playbook is named by its file in ingest/companies/playbooks/.
create table companies.industries (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  created_at timestamptz not null default statement_timestamp(),
  created_by uuid,
  playbook text not null check (playbook ~ '^[a-z][a-z0-9_-]{0,49}$'),
  second_playbook text check (second_playbook ~ '^[a-z][a-z0-9_-]{0,49}$'),
  reason text check (btrim(reason) <> '' and length(reason) <= 1000),
  check (second_playbook <> playbook),
  check (created_by is not null or reason is not null)
);
create index industries_company on companies.industries (company_id, created_at desc);

-- The peers of a company (REQ-2613), one row each. The rows added by ONE statement are one set: they share `created_at`.
create table companies.peers (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  created_at timestamptz not null default statement_timestamp(),
  created_by uuid,  -- empty: the system's proposal
  place smallint not null check (place between 1 and 6),
  peer_id uuid not null references companies.companies (id),
  reason text check (btrim(reason) <> '' and length(reason) <= 1000),
  unique (company_id, created_at, place),
  unique (company_id, created_at, peer_id),
  check (peer_id <> company_id)
);

-- ---------------------------------------------------------------- the newest of each

create view companies.company_list with (security_invoker = true) as
select c.id, c.added_at, c.country, c.cik, c.lei, c.registry_number, d.name, d.ticker, d.year_end_month, d.kind,
       d.financial_kind, d.accounting_rules, d.industry_code, d.as_of,
       (select max(o.filed) from companies.documents o where o.company_id = c.id) as latest_filed
from companies.companies c
join lateral (
  select * from companies.company_details x where x.company_id = c.id order by x.as_of desc, x.id desc limit 1
) d on true;

-- `confirmed` is empty for what needs no confirmation (everything but an uploaded file).
create view companies.figures_current with (security_invoker = true) as
select f.*,
       case when f.way = 'pdf' then exists (
         select 1 from companies.document_events e
         where e.document_id = f.document_id and e.event = 'confirmed' and e.mapping_version = f.mapping_version) end as confirmed
from companies.figures f
where not exists (
  select 1 from companies.figures n where n.document_id = f.document_id and n.mapping_version > f.mapping_version);

create view companies.checks_current with (security_invoker = true) as
select c.* from companies.checks c
where not exists (
  select 1 from companies.checks n
  where n.document_id = c.document_id and (n.mapping_version, n.rules_version) > (c.mapping_version, c.rules_version));

create view companies.measures_current with (security_invoker = true) as
select distinct on (m.company_id, m.measure_id, m.basis, m.segment, case when m.basis = 'fiscal year' then m.fiscal_year end) m.*
from companies.measures m
order by m.company_id, m.measure_id, m.basis, m.segment, case when m.basis = 'fiscal year' then m.fiscal_year end,
         m.calculated_at desc, m.id desc;

create view companies.industries_current with (security_invoker = true) as
select distinct on (i.company_id) i.* from companies.industries i
order by i.company_id, (i.created_by is not null) desc, i.created_at desc, i.id desc;

create view companies.peers_current with (security_invoker = true) as
select p.* from companies.peers p
join (
  select distinct on (x.company_id) x.company_id, x.created_at, x.created_by from companies.peers x
  order by x.company_id, (x.created_by is not null) desc, x.created_at desc
) newest on newest.company_id = p.company_id and newest.created_at = p.created_at
  and newest.created_by is not distinct from p.created_by;  -- a proposal of the same moment is not part of the owner's set

-- ---------------------------------------------------------------- append-only, row-level security and the owner's reading, on every table

do $$
declare
  t record;
begin
  for t in select c.relname as name from pg_class c
           where c.relnamespace = 'companies'::regnamespace and c.relkind in ('r', 'p') loop
    execute format('alter table companies.%I enable row level security', t.name);
    execute format('create trigger append_only before update or delete on companies.%I'
                   ' for each row execute function core.refuse_change()', t.name);
    execute format('create trigger no_truncate before truncate on companies.%I'
                   ' for each statement execute function core.refuse_change()', t.name);
    execute format('create policy read_owner on companies.%I for select to authenticated'
                   ' using ((select core.app_role()) = ''owner'')', t.name);
  end loop;
end
$$;

-- ---------------------------------------------------------------- rights: first everything off, then the named ones only

revoke all on schema companies from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on all tables in schema companies from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on all sequences in schema companies from public, anon, authenticated, service_role, ai_reader, ingest_writer;
grant usage on schema companies to authenticated, ingest_writer;

grant select on all tables in schema companies to authenticated;  -- the views too; the row rules let only the owner through
-- the owner's three choices; the time of a row is the database's own, so no right on that column
grant insert (ticker, created_by) on companies.additions to authenticated;
grant insert (company_id, created_by, playbook, second_playbook) on companies.industries to authenticated;
grant insert (company_id, created_by, place, peer_id) on companies.peers to authenticated;

create policy insert_owner on companies.additions for insert to authenticated
  with check ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));
create policy insert_owner on companies.industries for insert to authenticated
  with check ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));
create policy insert_owner on companies.peers for insert to authenticated
  with check ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));

-- The job. The ids are identity columns, so an insert needs no right on a sequence. It reads what the owner asked for and
-- cannot write a choice in his name; it has no right on document_events. What the database gives a row itself (its number,
-- its time, who chose) the job may not give: a row dated by hand could stand before a newer one, or inside another set.
-- It gives three times only: the start and end of its run (readings) and the day an uploaded file came (documents).
grant select (id, created_at, ticker) on companies.additions to ingest_writer;
create policy read_job on companies.additions for select to ingest_writer using (true);

do $$
declare
  name text;
  given text;
begin
  foreach name in array array['companies', 'company_details', 'readings', 'lines', 'measure_definitions', 'documents', 'figures',
                              'checks', 'measures', 'measure_figures', 'industries', 'peers'] loop
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into strict given from pg_attribute a
    where a.attrelid = ('companies.' || quote_ident(name))::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
      and a.attname not in ('added_at', 'as_of', 'read_at', 'checked_at', 'calculated_at', 'created_at', 'created_by')
      and (a.attname <> 'id' or name in ('lines', 'measure_definitions'));  -- there the id is the word of the registry
    execute format('grant select on companies.%I to ingest_writer', name);
    execute format('grant insert (%s) on companies.%I to ingest_writer', given, name);
    execute format('create policy read_job on companies.%I for select to ingest_writer using (true)', name);
    execute format('create policy insert_job on companies.%I for insert to ingest_writer with check (%s)', name,
                   case when name in ('industries', 'peers') then 'created_by is null' else 'true' end);
  end loop;
end
$$;
