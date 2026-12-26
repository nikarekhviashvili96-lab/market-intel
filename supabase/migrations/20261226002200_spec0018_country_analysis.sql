-- SPEC-0018 REQ-1813 and REQ-1814, ADR-0114 decisions 1 and 2 (PLAN-0014 T1): where a country's analysis "What is
-- happening" is stored. Two tables: the text, and — apart from it — the facts the writer was given, so that whoever may
-- one day read a text does not thereby read the facts. Written by the job's role only; read by the owner and the job.
-- Append-only: every good text is kept, a newer one is a new row. A viewer has no rule here: the viewer's rule is a
-- second migration that waits for the owner's word (ADR-0114 decision 5).
-- Additive: no existing table, policy, grant, source or series is changed.

-- One good text.
create table markets.country_analyses (
  id bigint generated always as identity primary key,
  country text not null check (country in ('kz', 'uz', 'kg', 'am', 'az', 'ge', 'us')),
  created_at timestamptz not null default now(),
  model text not null check (length(model) between 1 and 100),
  -- the sentences with their item and figure ids, and the linked items
  body jsonb not null,
  -- series, period and value of each figure the text names
  figures jsonb not null default '[]',
  -- the source of every figure and every news item GIVEN to the writer, named in the text or not (decision 4)
  sources text[] not null check (cardinality(sources) >= 1 and array_position(sources, null) is null)
);
create index country_analyses_newest on markets.country_analyses (country, created_at desc);

-- All that the writer was given for that text. It can hold owner-only figures and headlines.
create table markets.country_analysis_facts (
  analysis_id bigint primary key references markets.country_analyses (id),
  facts jsonb not null
);

alter table markets.country_analyses enable row level security;
alter table markets.country_analysis_facts enable row level security;

create trigger country_analyses_append_only before update or delete on markets.country_analyses
  for each row execute function core.refuse_change();
create trigger country_analyses_no_truncate before truncate on markets.country_analyses
  for each statement execute function core.refuse_change();
create trigger country_analysis_facts_append_only before update or delete on markets.country_analysis_facts
  for each row execute function core.refuse_change();
create trigger country_analysis_facts_no_truncate before truncate on markets.country_analysis_facts
  for each statement execute function core.refuse_change();

revoke all on markets.country_analyses, markets.country_analysis_facts from public, anon, authenticated, ai_reader;
grant select on markets.country_analyses, markets.country_analysis_facts to authenticated, ingest_writer;
grant insert on markets.country_analyses, markets.country_analysis_facts to ingest_writer;

create policy country_analyses_read_owner on markets.country_analyses for select to authenticated
  using (core.app_role() = 'owner');
create policy country_analyses_read_ingest on markets.country_analyses for select to ingest_writer using (true);
create policy country_analyses_insert_ingest on markets.country_analyses for insert to ingest_writer with check (true);

create policy country_analysis_facts_read_owner on markets.country_analysis_facts for select to authenticated
  using (core.app_role() = 'owner');
create policy country_analysis_facts_read_ingest on markets.country_analysis_facts for select to ingest_writer
  using (true);
create policy country_analysis_facts_insert_ingest on markets.country_analysis_facts for insert to ingest_writer
  with check (true);
