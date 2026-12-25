-- SPEC-0025 REQ-2501, REQ-2507, REQ-2509, REQ-2516, REQ-2517; ADR-0116 §6, ADR-0117 §2 and §4 (PLAN-0016 T3) — Research:
-- the requests the owner saves and the reports a run stores. Both are read by the owner and by the run's own role; the
-- owner may delete his own; nobody changes a row. Additive: no existing table, policy or grant is changed.
--
-- The `research_writer` login role is created by the owner in the Supabase SQL editor, with its password, before this
-- migration runs. This migration never creates it and never sets a password: it stops when the role is missing.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'research_writer') then
    raise exception 'role research_writer is missing: the owner creates it in the SQL editor before this migration (PLAN-0016 T3)';
  end if;
  if exists (select 1 from pg_roles where rolname = 'research_writer' and (rolsuper or rolbypassrls)) then
    raise exception 'role research_writer must not be superuser or bypass row-level security (ADR-0116)';
  end if;
end
$$;

-- What the form asks. The id is the only thing the public workflow is given; the owner's words stay here.
create table markets.research_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid not null,  -- the owner's account, held by the insert policy below
  mode text not null check (mode in ('overview', 'comparison')),
  language text not null default 'en' check (language in ('en', 'ka')),
  country text not null check (length(btrim(country)) >= 2 and length(country) <= 100 and country !~ '[[:cntrl:]]'),
  -- one of the form's list, or the owner's own words; exactly one of the two
  topic text check (topic in (
    'resolution', 'supervision', 'deposit-insurance', 'emergency-liquidity', 'crypto', 'payments', 'aml')),
  own_topic text check (length(btrim(own_topic)) >= 1 and length(own_topic) <= 300 and own_topic !~ '[[:cntrl:]]'),
  standards text[] not null default '{}' check (
    array_position(standards, null) is null
    and standards <@ array['fsb-key-attributes', 'brrd', 'basel-core-principles', 'iadi-core-principles', 'good-practice']),
  check (num_nonnulls(topic, own_topic) = 1),
  -- an overview names no standard; a comparison one or two different ones
  check (case mode when 'overview' then cardinality(standards) = 0
                   else cardinality(standards) in (1, 2) and standards[1] is distinct from standards[2] end)
);
create index research_requests_newest on markets.research_requests (created_at desc);

-- One result of one request, good or refused. A request gets at most one; the owner starts a new request himself.
create table markets.research_reports (
  id bigint generated always as identity primary key,
  request_id uuid not null unique references markets.research_requests (id),
  created_at timestamptz not null default now(),
  status text not null check (status in ('ok', 'refused')),
  -- the codes of ingest/research/form/form.json "refusals"; tests/test_research_migration.py holds the two lists together
  reason text check (reason in (
    'no_answer', 'shape', 'plain_text', 'document_not_read', 'quote_not_read', 'too_many_failed', 'conclusion_length',
    'conclusion_basis', 'comparison_rows', 'georgian', 'review_answer', 'method_differs',
    'plan_limit',  -- "the plan's usage limit was reached" (REQ-2517)
    'check_fault')),
  model text check (length(model) between 1 and 100),
  body jsonb,
  -- address, title, time, label, language and the address that refused; never a document's text
  documents jsonb not null default '[]' check (jsonb_typeof(documents) = 'array'),
  searches jsonb not null default '[]' check (jsonb_typeof(searches) = 'array'),
  check ((status = 'refused') = (reason is not null)),
  check ((status = 'refused') = (body is null)),
  check (status = 'refused' or model is not null),
  -- a report keeps the methods it was made with (name, version, hash) and the reviewer's operations
  check (body is null or (coalesce(jsonb_typeof(body -> 'methods'), '') = 'array'
                          and coalesce(jsonb_typeof(body -> 'review'), '') = 'array'))
);

alter table markets.research_requests enable row level security;
alter table markets.research_reports enable row level security;

-- no change and no truncate for anybody; a delete is the owner's (policies below)
create trigger research_requests_no_update before update on markets.research_requests
  for each row execute function core.refuse_change();
create trigger research_requests_no_truncate before truncate on markets.research_requests
  for each statement execute function core.refuse_change();
create trigger research_reports_no_update before update on markets.research_reports
  for each row execute function core.refuse_change();
create trigger research_reports_no_truncate before truncate on markets.research_reports
  for each statement execute function core.refuse_change();

revoke all on markets.research_requests, markets.research_reports
  from public, anon, authenticated, ai_reader, ingest_writer, research_writer;
grant select, delete on markets.research_requests, markets.research_reports to authenticated;
grant insert on markets.research_requests to authenticated;
grant usage on schema markets to research_writer;
grant select on markets.research_requests, markets.research_reports to research_writer;
grant insert on markets.research_reports to research_writer;

create policy research_requests_read_owner on markets.research_requests for select to authenticated
  using (core.app_role() = 'owner');
create policy research_requests_insert_owner on markets.research_requests for insert to authenticated
  with check (core.app_role() = 'owner' and created_by = auth.uid());
create policy research_requests_delete_owner on markets.research_requests for delete to authenticated
  using (core.app_role() = 'owner' and created_by = auth.uid());
create policy research_requests_read_job on markets.research_requests for select to research_writer using (true);

create policy research_reports_read_owner on markets.research_reports for select to authenticated
  using (core.app_role() = 'owner');
create policy research_reports_delete_owner on markets.research_reports for delete to authenticated
  using (core.app_role() = 'owner' and exists (
    select 1 from markets.research_requests r where r.id = request_id and r.created_by = auth.uid()));
create policy research_reports_read_job on markets.research_reports for select to research_writer using (true);
create policy research_reports_insert_job on markets.research_reports for insert to research_writer with check (true);
