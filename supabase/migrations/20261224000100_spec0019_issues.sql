-- SPEC-0019 REQ-1902, ADR-0108: one storage for every kind of issue (regulatory, weekly) — the request a run works
-- from, the written result (good or refused), and the record of what was read for it. Written by the job's role; read by
-- the owner only. Append-only and kept for as long as the issue exists: a new issue for the same period is a new row.
-- The rules are per table, not per kind. Additive: no existing table, policy or grant is changed.

-- One start of a run. The id is the only thing the public workflow is given; the owner's choices stay here.
create table markets.issue_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('regulatory', 'weekly')),
  period_start date not null,
  period_end date not null,
  origin text not null check (origin in ('scheduled', 'generated')),
  focus text[] not null default '{}',
  -- a list of at most 5: address, optional title, optional pasted text (its shape is checked by the form and the job)
  links jsonb not null default '[]'
    check (case when jsonb_typeof(links) = 'array' then jsonb_array_length(links) <= 5 else false end),
  created_at timestamptz not null default now(),
  -- the owner's account, held by the insert policy below; empty when the job stored the row. Not a foreign key: a row
  -- here can be neither changed nor deleted, so a key would stop an account from ever being removed.
  created_by uuid,
  check (period_end >= period_start)
);

-- One written result, good or refused.
create table markets.issues (
  id bigint generated always as identity primary key,
  request_id uuid not null references markets.issue_requests (id),
  kind text not null check (kind in ('regulatory', 'weekly')),
  period_start date not null,
  period_end date not null,
  origin text not null check (origin in ('scheduled', 'generated')),
  created_at timestamptz not null default now(),
  status text not null check (status in ('ok', 'rejected')),
  reason text check ((status = 'rejected') = (reason is not null)),
  -- a run refused before the writer answered has no model and no body; a good issue has both
  model text check (length(model) between 1 and 100),
  title text not null check (length(title) between 1 and 200),
  body jsonb,
  shortlist jsonb not null default '[]',
  -- only for a kind with figures: the facts it was checked against
  facts jsonb,
  facts_hash text check (facts_hash ~ '^[0-9a-f]{64}$'),
  usage jsonb not null default '{}',
  check (period_end >= period_start),
  check (status = 'rejected' or (model is not null and body is not null)),
  check ((facts is null) = (facts_hash is null))
);
create index issues_ok_newest on markets.issues (kind, created_at desc) where status = 'ok';
create index issues_request on markets.issues (request_id);

-- One source of one issue's candidate. The text itself is not stored, only its length and fingerprint.
create table markets.issue_sources (
  issue_id bigint not null references markets.issues (id),
  position integer not null check (position >= 1),  -- the record's own number within its issue
  item_link text references markets.feed_items (link),  -- empty for an owner's link
  url text not null check (url <> ''),
  source text not null check (source in ('page', 'document', 'pasted')),
  was_read boolean not null,
  reason text check (was_read = (reason is null)),  -- why it was not read
  read_at timestamptz,
  length integer check (length >= 0),
  fingerprint text check (fingerprint ~ '^[0-9a-f]{64}$'),  -- SHA-256 of the text given to the writer
  used boolean not null default false,
  primary key (issue_id, position),
  check (not was_read or (read_at is not null and length is not null and fingerprint is not null)),
  check (was_read or not used)
);

alter table markets.issue_requests enable row level security;
alter table markets.issues enable row level security;
alter table markets.issue_sources enable row level security;

create trigger issue_requests_append_only before update or delete on markets.issue_requests
  for each row execute function core.refuse_change();
create trigger issue_requests_no_truncate before truncate on markets.issue_requests
  for each statement execute function core.refuse_change();
create trigger issues_append_only before update or delete on markets.issues
  for each row execute function core.refuse_change();
create trigger issues_no_truncate before truncate on markets.issues
  for each statement execute function core.refuse_change();
create trigger issue_sources_append_only before update or delete on markets.issue_sources
  for each row execute function core.refuse_change();
create trigger issue_sources_no_truncate before truncate on markets.issue_sources
  for each statement execute function core.refuse_change();

revoke all on markets.issue_requests, markets.issues, markets.issue_sources from public, anon, authenticated, ai_reader;
grant select on markets.issue_requests, markets.issues, markets.issue_sources to authenticated, ingest_writer;
grant insert on markets.issue_requests, markets.issues, markets.issue_sources to ingest_writer;
-- the first write by a role of the site in this schema: this one table, the owner's own rows (policy below)
grant insert on markets.issue_requests to authenticated;

create policy issue_requests_read_owner on markets.issue_requests for select to authenticated
  using (core.app_role() = 'owner');
create policy issue_requests_read_ingest on markets.issue_requests for select to ingest_writer using (true);
create policy issue_requests_insert_owner on markets.issue_requests for insert to authenticated
  with check (core.app_role() = 'owner' and origin = 'generated' and created_by = auth.uid());
-- a scheduled start, or a start by hand from GitHub: never a choice, a link, a pasted text or a person
create policy issue_requests_insert_ingest on markets.issue_requests for insert to ingest_writer
  with check (cardinality(focus) = 0 and links = '[]'::jsonb and created_by is null);

create policy issues_read_owner on markets.issues for select to authenticated
  using (core.app_role() = 'owner');
create policy issues_read_ingest on markets.issues for select to ingest_writer using (true);
create policy issues_insert_ingest on markets.issues for insert to ingest_writer with check (true);

create policy issue_sources_read_owner on markets.issue_sources for select to authenticated
  using (core.app_role() = 'owner');
create policy issue_sources_read_ingest on markets.issue_sources for select to ingest_writer using (true);
create policy issue_sources_insert_ingest on markets.issue_sources for insert to ingest_writer with check (true);
