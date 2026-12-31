-- SPEC-0026 REQ-2613; ADR-0119; the owner's order of 2026-12-30 (D-761 point 3: peers from all companies that report to the SEC) — what is
-- known of the other companies, the peers proposed by code with their reasons, and what the owner says of each.
--
-- Only adds: three tables, two indexes and two views in the schema `companies`. No existing table, role, right, policy or function is touched;
-- companies.peers, his sets of before, stays and still counts (web/lib/companies/peer-set.ts). Rights and row rules are those of
-- the sister tables (20261229170000_spec0026_companies.sql): the owner alone reads; `ingest_writer` (the job) reads and adds to the first two and
-- has no right on the third, so it can neither see nor make a choice of his; a viewer and an account without a role read 0 rows; `anon` and
-- `ai_reader` have no right at all; nobody changes or deletes a row. Peers are named by the SEC's number, because most of them are not on the site.
--
-- Undo: a later migration that drops the two views, then the three tables. Nothing else refers to them; the page then shows the peers it showed
-- before, and the next run would make the first two again. His choices would be lost.

-- One row whenever something of a company of the SEC's list changed: the revenue of its year, or the industry of its record.
create table companies.filers (
  id bigint generated always as identity primary key,
  as_of timestamptz not null default now(),
  cik text not null check (cik ~ '^[1-9][0-9]{0,9}$'),  -- the SEC's number, as in companies.listings
  name text not null check (btrim(name) <> '' and length(name) <= 300),
  revenue numeric check (revenue > 0 and revenue < 'infinity'),  -- US dollars of one year; empty: not known. It only ranks: no page shows it as a company's figure
  revenue_end date,
  industry_code text check (industry_code ~ '^[0-9]{3,4}$'),
  industry text check (btrim(industry) <> '' and length(industry) <= 200),  -- the SEC's words for the code
  code_read_on date,  -- the day its record was asked for the industry; empty: not asked yet
  -- of a company on the site only: its annual report that was looked through for the competitors it names, and [version of the rules, [["the SEC's number", "the quote"], …]]
  report text check (report ~ '^https://www\.sec\.gov/Archives/edgar/data/[0-9A-Za-z/_.-]{1,200}$'),
  names text check (jsonb_typeof(names::jsonb) = 'array' and length(names) <= 100000),
  check ((report is null) = (names is null)),
  check ((revenue is null) = (revenue_end is null)),
  check (code_read_on is not null or (industry_code is null and industry is null))
);
create index filers_newest on companies.filers (cik, as_of desc, id desc);

-- The peers proposed for a company, the best first. The rows added by ONE statement are one set: they share `created_at`.
create table companies.peer_proposals (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  created_at timestamptz not null default statement_timestamp(),
  place smallint not null check (place between 1 and 12),
  peer_cik text not null check (peer_cik ~ '^[1-9][0-9]{0,9}$'),
  ticker text not null check (ticker ~ '^[A-Z0-9][A-Z0-9.-]{0,14}$'),
  name text not null check (btrim(name) <> '' and length(name) <= 300),
  evidence text not null check (evidence in ('named', 'same code', 'related code', 'same code, other size', 'broad code', 'size')),
  weak boolean not null,
  reason text not null check (btrim(reason) <> '' and length(reason) <= 500),
  quote text check (btrim(quote) <> '' and length(quote) <= 600),  -- the company's own words, word for word
  link text check (link ~ '^https://www\.sec\.gov/Archives/edgar/data/[0-9A-Za-z/_.-]{1,200}$'),  -- the report the quote stands in
  unique (company_id, created_at, place),
  unique (company_id, created_at, peer_cik),
  check (weak = (evidence in ('same code, other size', 'broad code', 'size'))),
  check ((evidence = 'named') = (quote is not null) and (quote is null) = (link is null))
);

-- What the owner says of one peer of a company; his newest word for each counts, and it wins over every proposal, a later one too.
create table companies.peer_choices (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  created_at timestamptz not null default statement_timestamp(),
  created_by uuid not null,
  peer_cik text not null check (peer_cik ~ '^[1-9][0-9]{0,9}$'),
  choice text not null check (choice in ('confirmed', 'added', 'removed'))
);
create index peer_choices_newest on companies.peer_choices (company_id, peer_cik, created_at desc, id desc);

create view companies.peer_proposals_current with (security_invoker = true) as
select p.* from companies.peer_proposals p
where p.created_at = (select max(n.created_at) from companies.peer_proposals n where n.company_id = p.company_id);

create view companies.peer_choices_current with (security_invoker = true) as
select distinct on (c.company_id, c.peer_cik) c.* from companies.peer_choices c
order by c.company_id, c.peer_cik, c.created_at desc, c.id desc;

-- ---------------------------------------------------------------- append-only, row-level security and the owner's reading

alter table companies.filers enable row level security;
alter table companies.peer_proposals enable row level security;
alter table companies.peer_choices enable row level security;
create trigger append_only before update or delete on companies.filers for each row execute function core.refuse_change();
create trigger append_only before update or delete on companies.peer_proposals for each row execute function core.refuse_change();
create trigger append_only before update or delete on companies.peer_choices for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.filers for each statement execute function core.refuse_change();
create trigger no_truncate before truncate on companies.peer_proposals for each statement execute function core.refuse_change();
create trigger no_truncate before truncate on companies.peer_choices for each statement execute function core.refuse_change();
create policy read_owner on companies.filers for select to authenticated using ((select core.app_role()) = 'owner');
create policy read_owner on companies.peer_proposals for select to authenticated using ((select core.app_role()) = 'owner');
create policy read_owner on companies.peer_choices for select to authenticated using ((select core.app_role()) = 'owner');
create policy insert_owner on companies.peer_choices for insert to authenticated
  with check ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));

-- ---------------------------------------------------------------- rights: first everything off, then the named ones only

revoke all on companies.filers, companies.peer_proposals, companies.peer_choices, companies.peer_proposals_current, companies.peer_choices_current
  from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on sequence companies.filers_id_seq, companies.peer_proposals_id_seq, companies.peer_choices_id_seq
  from public, anon, authenticated, service_role, ai_reader, ingest_writer;

grant select on companies.filers, companies.peer_proposals, companies.peer_choices, companies.peer_proposals_current, companies.peer_choices_current
  to authenticated;  -- the row rules let only the owner through
grant insert (company_id, created_by, peer_cik, choice) on companies.peer_choices to authenticated;

-- The job: no right on the choices or on a view, and none on `id`, `as_of` or `created_at`: a row dated by hand could stand before a newer one.
grant select on companies.filers, companies.peer_proposals to ingest_writer;
grant insert (cik, name, revenue, revenue_end, industry_code, industry, code_read_on, report, names) on companies.filers to ingest_writer;
grant insert (company_id, place, peer_cik, ticker, name, evidence, weak, reason, quote, link) on companies.peer_proposals to ingest_writer;
create policy read_job on companies.filers for select to ingest_writer using (true);
create policy read_job on companies.peer_proposals for select to ingest_writer using (true);
create policy insert_job on companies.filers for insert to ingest_writer with check (true);
create policy insert_job on companies.peer_proposals for insert to ingest_writer with check (true);
