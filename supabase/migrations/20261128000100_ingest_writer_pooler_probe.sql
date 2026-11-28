-- PLAN-0001 T3 — live pooler proof (ADR-0101).
-- The `ingest_writer` login role is created by the owner in the Supabase SQL editor, with its password, before this
-- migration runs (PLAN-0001 deviations, 2026-11-15). This migration never creates it and never sets a password: it
-- stops with a clear error when the role is missing, and only grants least privilege.
-- `public.pooler_probe` is a throw-away table for the proof; a later migration (T4) drops it.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ingest_writer') then
    raise exception 'role ingest_writer is missing: the owner creates it in the SQL editor before this migration (PLAN-0001 T3)';
  end if;
  if exists (select 1 from pg_roles where rolname = 'ingest_writer' and (rolsuper or rolbypassrls)) then
    raise exception 'role ingest_writer must not be superuser or bypass row-level security (ADR-0101)';
  end if;
end
$$;

create table public.pooler_probe (
  id uuid primary key default gen_random_uuid(),
  note text not null,
  created_at timestamptz not null default now()
);

alter table public.pooler_probe enable row level security;

revoke all on table public.pooler_probe from public, anon, authenticated;

grant usage on schema public to ingest_writer;
grant select, insert on table public.pooler_probe to ingest_writer;

create policy pooler_probe_insert on public.pooler_probe
  for insert to ingest_writer with check (true);
create policy pooler_probe_select on public.pooler_probe
  for select to ingest_writer using (true);
