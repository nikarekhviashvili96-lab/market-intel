-- PLAN-0001 T4 — schemas `core` and `markets`, the series registry, roles and row-level security (ADR-0101).
-- Access table (ADR-0101 "Row-level security"); no role gets an UPDATE or DELETE grant on any table, so such writes
-- are refused with "permission denied"; observations and job runs are also append-only by trigger, for every role.

drop table if exists public.pooler_probe;  -- T3's throw-away table

create schema if not exists core;
create schema if not exists markets;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ai_reader') then
    create role ai_reader nologin;  -- no login until an AI feature exists (ADR-0101, phase 5)
  end if;
end
$$;

-- ---------------------------------------------------------------- tables

create table core.sources (
  id text primary key,
  name text not null,
  terms_url text not null,
  shareable boolean not null default false,
  sharing_basis text not null,
  sharing_decided date not null
);

create table core.series (
  id text primary key,
  source_id text not null references core.sources (id),
  title text not null,
  short_title text not null,
  definition text not null,
  units text not null,
  unit_symbol text not null,
  frequency text not null,
  transformation text not null,
  stale_after_business_days integer not null check (stale_after_business_days > 0),
  credit_line text not null,
  source_url text not null
);

create table core.job_runs (
  run_id uuid primary key default gen_random_uuid(),
  source_id text not null references core.sources (id),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  result text not null check (result in ('success', 'failed')),
  rows_added integer not null default 0 check (rows_added >= 0),
  error_text text,
  check (ended_at >= started_at)
);

create table core.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'viewer'))
);
create unique index user_roles_one_owner on core.user_roles (role) where role = 'owner';

create table markets.observations (
  series_id text not null references core.series (id),
  observation_date date not null,
  value numeric not null,
  as_of timestamptz not null,
  source_id text not null references core.sources (id),
  -- the run record is written at the end of the same transaction (ADR-0101), so the check waits for the commit
  run_id uuid not null references core.job_runs (run_id) deferrable initially deferred,
  primary key (series_id, observation_date, as_of)
);

alter table core.sources enable row level security;
alter table core.series enable row level security;
alter table core.job_runs enable row level security;
alter table core.user_roles enable row level security;
alter table markets.observations enable row level security;

-- ---------------------------------------------------------------- helper functions

create function core.app_role() returns text
language sql stable security definer set search_path = ''
as $$ select r.role from core.user_roles r where r.user_id = auth.uid() $$;

create function core.ai_run_allowed() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(core.app_role() = 'owner', false) $$;

-- ---------------------------------------------------------------- views

create view markets.observations_latest with (security_invoker = true) as
select distinct on (o.series_id, o.observation_date)
  o.series_id, o.observation_date, o.value, o.as_of, o.source_id
from markets.observations o
order by o.series_id, o.observation_date, o.as_of desc;

-- The run status is metadata every account with a role may read (REQ-006): result and time of each source's last
-- run, nothing else. It reads core.job_runs as its owner (not security_invoker), so it filters by role itself.
create view core.run_status with (security_invoker = false) as
select distinct on (j.source_id)
  j.source_id, j.result, j.started_at, j.ended_at
from core.job_runs j
where core.app_role() is not null or current_user = 'ai_reader'
order by j.source_id, j.ended_at desc;

-- ---------------------------------------------------------------- append-only

create function core.refuse_change() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception '%.% is append-only: % refused (ADR-0101)', tg_table_schema, tg_table_name, tg_op;
end
$$;

create trigger observations_append_only before update or delete on markets.observations
  for each row execute function core.refuse_change();
create trigger observations_no_truncate before truncate on markets.observations
  for each statement execute function core.refuse_change();
create trigger job_runs_append_only before update or delete on core.job_runs
  for each row execute function core.refuse_change();
create trigger job_runs_no_truncate before truncate on core.job_runs
  for each statement execute function core.refuse_change();

-- ---------------------------------------------------------------- app roles: viewers, at most 5

create function core.enforce_viewer_limit() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.role = 'viewer' and (
    select count(*) from core.user_roles r where r.role = 'viewer' and r.user_id <> new.user_id
  ) >= 5 then
    raise exception 'at most 5 viewers (SPEC-0001 REQ-005)';
  end if;
  return new;
end
$$;

create trigger user_roles_viewer_limit before insert or update on core.user_roles
  for each row execute function core.enforce_viewer_limit();

-- A new Supabase Auth account becomes a viewer while fewer than 5 exist; otherwise it gets no role and reads nothing
-- until the owner deletes it (SPEC-0001 AC-008). It never fails the sign-in itself.
create function core.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('core.user_roles'));
  if (select count(*) from core.user_roles r where r.role = 'viewer') < 5 then
    insert into core.user_roles (user_id, role) values (new.id, 'viewer');
  end if;
  return new;
end
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function core.handle_new_user();

-- ---------------------------------------------------------------- grants (least privilege)

revoke all on all tables in schema core from public, anon, authenticated;
revoke all on all tables in schema markets from public, anon, authenticated;
revoke all on function core.app_role() from public;
revoke all on function core.ai_run_allowed() from public;
revoke all on function core.refuse_change() from public;
revoke all on function core.enforce_viewer_limit() from public;
revoke all on function core.handle_new_user() from public, anon, authenticated;

grant usage on schema core to anon, authenticated, ai_reader, ingest_writer;
grant usage on schema markets to authenticated, ai_reader, ingest_writer;
grant execute on function core.app_role() to anon, authenticated, ai_reader;
grant execute on function core.ai_run_allowed() to anon, authenticated, ai_reader;

grant select on core.sources, core.series to authenticated, ai_reader, ingest_writer;
grant select on core.job_runs to authenticated, ai_reader;
grant insert on core.job_runs to ingest_writer;
grant select on core.run_status to authenticated, ai_reader;
grant select on core.user_roles to authenticated, ai_reader;
grant select on markets.observations, markets.observations_latest to authenticated, ai_reader, ingest_writer;
grant insert on markets.observations to ingest_writer;

-- ---------------------------------------------------------------- policies

create policy sources_read_app on core.sources for select to authenticated
  using (core.app_role() is not null);
create policy sources_read_ai on core.sources for select to ai_reader using (true);
create policy sources_read_ingest on core.sources for select to ingest_writer using (true);

create policy series_read_app on core.series for select to authenticated
  using (core.app_role() is not null);
create policy series_read_ai on core.series for select to ai_reader using (true);
create policy series_read_ingest on core.series for select to ingest_writer using (true);

create policy job_runs_read_owner on core.job_runs for select to authenticated
  using (core.app_role() = 'owner');
create policy job_runs_read_ai on core.job_runs for select to ai_reader using (true);
create policy job_runs_insert_ingest on core.job_runs for insert to ingest_writer with check (true);

create policy user_roles_read_own on core.user_roles for select to authenticated
  using (user_id = auth.uid());
create policy user_roles_read_ai on core.user_roles for select to ai_reader using (true);

create policy observations_read_app on markets.observations for select to authenticated
  using (
    core.app_role() = 'owner'
    or (
      core.app_role() = 'viewer'
      and exists (select 1 from core.sources s where s.id = observations.source_id and s.shareable)
    )
  );
create policy observations_read_ai on markets.observations for select to ai_reader using (true);
create policy observations_read_ingest on markets.observations for select to ingest_writer using (true);
create policy observations_insert_ingest on markets.observations for insert to ingest_writer with check (true);

-- ---------------------------------------------------------------- the registry's first entry

insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values (
  'fred',
  'FRED, Federal Reserve Bank of St. Louis',
  'https://fred.stlouisfed.org/docs/api/terms_of_use.html',
  true,
  'Owner''s explicit decision of 2026-11-15, based on the owner''s legal reading (17 U.S.C. §105 and the Federal Reserve Board''s terms), not on verified Treasury terms (docs/domain/fred.md)',
  date '2026-11-15'
);

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values (
  'DGS10',
  'fred',
  'Market Yield on U.S. Treasury Securities at 10-Year Constant Maturity, Quoted on an Investment Basis',
  'US 10-Year Treasury Yield',
  'Daily yield, not seasonally adjusted, from the Federal Reserve''s H.15 Selected Interest Rates release.',
  'Percent',
  '%',
  'Daily',
  'none',
  2,
  'Source: U.S. Treasury via Federal Reserve H.15; retrieved from FRED, Federal Reserve Bank of St. Louis',
  'https://fred.stlouisfed.org/series/DGS10'
);
