-- SPEC-0028 REQ-2801, REQ-2846, REQ-2856 to REQ-2861 and section 4j; ADR-0121 point 11 (PLAN-0019 T9a); the owner's order D-788 of 2027-01-01 —
-- kept valuations as a dated library: the whole result of a valuation as it was on its day, its names beside it, and the owner's way to delete one.
--
-- THE RESULT'S ROW IS CHANGED BY NOBODY, the owner and the owner of the table included. A name is a row of its own, only added; the newest is the
-- name shown. One function deletes one kept valuation of the caller's own, with its names; a plain delete is refused, for the owner of
-- the table too (who could still switch the trigger off). Nothing is ever deleted by itself, and no number of kept valuations is a limit.
--
-- Only adds: two tables, their indexes and triggers, three views and two functions, in the schema `companies`. No existing table, role, right,
-- policy or function is touched. The owner alone reads and adds, and only rows of his own account; a viewer and an account without a role read 0
-- rows; `anon`, `ai_reader`, `ingest_writer` (the job) and `service_role` have no right at all.
--
-- Undo: a later migration that drops the function companies.delete_kept_valuation, the views companies.kept_valuations_by_company,
-- companies.kept_valuations_space and companies.kept_valuations_list, the tables companies.kept_valuation_names and companies.kept_valuations, and then the function
-- companies.refuse_other_delete. Nothing else refers to them. The kept valuations would be lost.

create table companies.kept_valuations (
  id uuid not null default gen_random_uuid() constraint kept_valuations_pkey primary key,  -- random: it stands in the page's address and says nothing
  company_id uuid not null constraint kept_valuations_company_id_fkey references companies.companies (id),
  created_by uuid not null,  -- the owner's account, held by the insert policy below
  created_at timestamptz not null default clock_timestamp(),
  -- the day of the press, in the time zone in which the site prints its dates
  kept_on date not null generated always as ((created_at at time zone 'Asia/Tbilisi')::date) stored,
  -- SHA-256 by the site's code of the company, everything the engine was given, the price with its day, and the day of the press
  fingerprint text not null constraint kept_valuations_fingerprint_check check (fingerprint ~ '^[0-9a-f]{64}$'),
  currency text not null constraint kept_valuations_currency_check check (currency ~ '^[A-Z]{3}$'),  -- of the price and of the three values
  price numeric constraint kept_valuations_price_check check (price > 0 and price < 'infinity'),  -- empty: no close was stored
  price_day date,
  -- the newest report the valuation read: the source's own number for it and the day it was filed, as companies.documents holds them. Fields of
  -- their own, so that "a new report has come since" is answered without opening the long values (the owner's order D-798)
  report_source_id text not null constraint kept_valuations_report_source_id_check check (btrim(report_source_id) <> '' and length(report_source_id) <= 200),
  report_filed date not null,
  -- the DCF's three values a share and Base's difference from the price in percent, each rounded as the engine printed it; the exact ones stand in
  -- `result`. They may be below zero. Bear or Bull is empty when that case had no value; without a Base there is no valuation to keep
  bear numeric constraint kept_valuations_bear_check check (bear > '-infinity' and bear < 'infinity'),
  base numeric not null constraint kept_valuations_base_check check (base > '-infinity' and base < 'infinity'),
  bull numeric constraint kept_valuations_bull_check check (bull > '-infinity' and bull < 'infinity'),
  difference numeric constraint kept_valuations_difference_check check (difference > '-infinity' and difference < 'infinity'),
  methods text[] not null constraint kept_valuations_methods_check check (
    cardinality(methods) between 1 and 4 and methods <@ array['dcf', 'economic_profit', 'implied', 'peers']),
  depth text not null constraint kept_valuations_depth_check check (depth = 'calculation'),  -- "Deep analysis" is not approved (ADR-0121 point 15)
  form_version integer not null constraint kept_valuations_form_version_check check (form_version >= 1),  -- of the fields of the values below
  engine_version text not null constraint kept_valuations_engine_version_check check (btrim(engine_version) <> '' and length(engine_version) <= 100),
  rules_version integer not null constraint kept_valuations_rules_version_check check (rules_version >= 1),  -- of ingest/valuation_inputs/settings.json
  site_version text constraint kept_valuations_site_version_check check (site_version ~ '^[0-9a-f]{7,40}$'),  -- the site's code; empty: not known
  -- `json` and not `jsonb`: the text stays as it was sent, with the order of its fields; `jsonb` would sort them and a list on the page with them
  request json not null constraint kept_valuations_request_check check (json_typeof(request) = 'object'),  -- everything the engine was given
  result json not null constraint kept_valuations_result_check check (json_typeof(result) = 'object'),  -- the engine's whole answer
  -- what the page adds from the database: the company's name and ticker, the peers with their figures, the report, the sources and days of the rates
  beside json not null constraint kept_valuations_beside_check check (json_typeof(beside) = 'object'),
  -- of a "Renew": the kept valuation it was made from, and what changed since. No foreign key: the earlier one may be deleted, and this row stays as it is
  renewed_from uuid constraint kept_valuations_renewed_from_check check (renewed_from <> id),
  comparison json constraint kept_valuations_comparison_check check (json_typeof(comparison) = 'object'),
  constraint kept_valuations_price_and_day_check check ((price is null) = (price_day is null)),
  constraint kept_valuations_price_and_difference_check check (price is not null or difference is null),
  -- a limit for ONE row, far above what a whole valuation needs, so that a few rows cannot fill the database. The number of rows has none
  constraint kept_valuations_size_check check (octet_length(request::text) + octet_length(result::text) + octet_length(beside::text)
    + coalesce(octet_length(comparison::text), 0) <= 5000000),
  constraint kept_valuations_renewed_and_comparison_check check ((renewed_from is null) = (comparison is null)),
  constraint kept_valuations_same_key unique (created_by, fingerprint)  -- the same valuation is kept once
);
create index kept_valuations_newest on companies.kept_valuations (created_at desc);
create index kept_valuations_company on companies.kept_valuations (company_id, created_at desc);

create table companies.kept_valuation_names (
  id bigint generated always as identity constraint kept_valuation_names_pkey primary key,
  valuation_id uuid not null constraint kept_valuation_names_valuation_id_fkey references companies.kept_valuations (id),
  created_by uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  name text not null constraint kept_valuation_names_name_check check (name = btrim(name) and name <> '' and length(name) <= 60 and name !~ '[[:cntrl:]]')
);
create index kept_valuation_names_newest on companies.kept_valuation_names (valuation_id, id desc);

-- ---------------------------------------------------------------- never changed; deleted by one function alone

-- Refuses a delete that does not come from companies.delete_kept_valuation, which says for the length of its work which one it deletes.
create function companies.refuse_other_delete() returns trigger
language plpgsql set search_path = ''
as $$
declare
  which uuid;
begin
  if tg_table_name = 'kept_valuations' then
    which := old.id;
  else
    which := old.valuation_id;
  end if;
  if pg_catalog.current_setting('companies.deletes_kept_valuation', true) is distinct from which::text then
    raise exception '%.%: a kept valuation is deleted by companies.delete_kept_valuation alone', tg_table_schema, tg_table_name;
  end if;
  return old;
end
$$;

-- The owner deletes ONE kept valuation of his own, with its names, and nothing else. True: it is gone. False: he has none of this id, whether
-- there is another's or not. It runs with the rights of the tables' owner, because nobody else has the right to delete; so it asks for the role
-- and the account itself. The row is locked first: a name given at the same moment is either deleted with it or refused.
create function companies.delete_kept_valuation(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  his uuid := auth.uid();
begin
  if his is null or core.app_role() is distinct from 'owner' then
    raise exception 'only the owner deletes a kept valuation' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from companies.kept_valuations k where k.id = p_id and k.created_by = his for update;
  if not found then
    return false;
  end if;
  perform pg_catalog.set_config('companies.deletes_kept_valuation', p_id::text, true);
  delete from companies.kept_valuation_names n where n.valuation_id = p_id;
  delete from companies.kept_valuations k where k.id = p_id and k.created_by = his;
  perform pg_catalog.set_config('companies.deletes_kept_valuation', '', true);
  return true;
end
$$;

create trigger no_update before update on companies.kept_valuations for each row execute function core.refuse_change();
create trigger no_other_delete before delete on companies.kept_valuations for each row execute function companies.refuse_other_delete();
create trigger no_truncate before truncate on companies.kept_valuations for each statement execute function core.refuse_change();
create trigger no_update before update on companies.kept_valuation_names for each row execute function core.refuse_change();
create trigger no_other_delete before delete on companies.kept_valuation_names for each row execute function companies.refuse_other_delete();
create trigger no_truncate before truncate on companies.kept_valuation_names for each statement execute function core.refuse_change();

-- ---------------------------------------------------------------- what the library reads

-- One line for each kept valuation: its newest name, and the bytes the database needs for the row, its long values as they are stored (compressed).
create view companies.kept_valuations_list with (security_invoker = true) as
select k.id, k.company_id, k.created_at, k.kept_on, k.currency, k.price, k.price_day, k.report_source_id, k.report_filed, k.bear, k.base, k.bull,
  k.difference, k.methods, k.depth, k.form_version, k.renewed_from, n.name,
  pg_column_size(row(k.id, k.company_id, k.created_by, k.created_at, k.kept_on, k.fingerprint, k.currency, k.price, k.price_day, k.report_source_id,
    k.report_filed, k.bear, k.base, k.bull, k.difference, k.methods, k.depth, k.form_version, k.engine_version, k.rules_version, k.site_version, k.renewed_from))
  + pg_column_size(k.request) + pg_column_size(k.result) + pg_column_size(k.beside) + coalesce(pg_column_size(k.comparison), 0) as bytes
from companies.kept_valuations k
left join lateral (select x.name from companies.kept_valuation_names x where x.valuation_id = k.id order by x.id desc limit 1) n on true;

-- One line for each company that has any: its newest kept valuation, the one kept last. For the door, the card and the mark in the list (D-798).
create view companies.kept_valuations_by_company with (security_invoker = true) as
select distinct on (k.company_id) k.company_id, k.id, k.created_at, k.kept_on, k.currency, k.price, k.price_day, k.report_source_id, k.report_filed,
  k.bear, k.base, k.bull, k.difference
from companies.kept_valuations k
order by k.company_id, k.created_at desc, k.id desc;

-- One line for the owner, none for anybody else: how many are kept, their bytes together, and the bytes of the whole database.
create view companies.kept_valuations_space with (security_invoker = true) as
select count(*) as kept, coalesce(sum(l.bytes), 0)::bigint as bytes, pg_database_size(current_database()) as database_bytes
from companies.kept_valuations_list l
having (select core.app_role()) = 'owner';

-- ---------------------------------------------------------------- row-level security: the owner alone, and his own rows alone

alter table companies.kept_valuations enable row level security;
create policy read_owner on companies.kept_valuations for select to authenticated
  using ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));
create policy insert_owner on companies.kept_valuations for insert to authenticated
  with check ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));

alter table companies.kept_valuation_names enable row level security;
create policy read_owner on companies.kept_valuation_names for select to authenticated
  using ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));
-- he names only what he can read himself: a kept valuation of his own
create policy insert_owner on companies.kept_valuation_names for insert to authenticated
  with check ((select core.app_role()) = 'owner' and created_by = (select auth.uid())
    and exists (select 1 from companies.kept_valuations k where k.id = valuation_id and k.created_by = (select auth.uid())));

-- ---------------------------------------------------------------- rights: first everything off, then the named ones only

revoke all on companies.kept_valuations, companies.kept_valuation_names, companies.kept_valuations_list, companies.kept_valuations_space,
  companies.kept_valuations_by_company
  from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on sequence companies.kept_valuation_names_id_seq from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on function companies.refuse_other_delete() from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on function companies.delete_kept_valuation(uuid) from public, anon, authenticated, service_role, ai_reader, ingest_writer;

-- the row rules let only the owner through, to his own rows
grant select on companies.kept_valuations, companies.kept_valuation_names, companies.kept_valuations_list, companies.kept_valuations_space,
  companies.kept_valuations_by_company to authenticated;
-- none on `id`, `created_at` or `kept_on`: the database names and dates a row
grant insert (company_id, created_by, fingerprint, currency, price, price_day, report_source_id, report_filed, bear, base, bull, difference, methods, depth,
              form_version, engine_version, rules_version, site_version, request, result, beside, renewed_from, comparison)
  on companies.kept_valuations to authenticated;
grant insert (valuation_id, created_by, name) on companies.kept_valuation_names to authenticated;
grant execute on function companies.delete_kept_valuation(uuid) to authenticated;
