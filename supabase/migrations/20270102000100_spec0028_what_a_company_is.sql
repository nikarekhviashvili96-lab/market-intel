-- SPEC-0028 REQ-2801, REQ-2806, REQ-2807, REQ-2815 and section 4a; ADR-0121; PLAN-0019 T1; the owner's yes of 2027-01-02 (D-808) —
-- what a company is: its group, registered country, main country, sector, currency, accounting rules and kind, each with where it comes from.
--
-- `traits` holds one row for each value, only added. The job writes what the rule finds ("set", "proposed", "stands in", "not read"); the owner
-- confirms or corrects, in his own name. The view shows his newest row wherever he has spoken, whatever a later run adds. THE MAIN COUNTRY IS
-- NEVER "set": the table itself refuses it, so no run of the program can make it look confirmed.
--
-- `listing_records` holds what the SEC's record says of a company of its list that may not be on the site, so that the suggestions can name a
-- country and a kind. `search_companies` is search_listings with these beside each row; search_listings stays as it is.
--
-- Only adds: two tables, two indexes, two views and one function in the schema `companies`. No existing table, view, role, right, policy or
-- function is touched, and no row. Rights as the sister tables have them: the owner alone reads, and adds only his own word; `ingest_writer` (the
-- job) reads and adds, never in his name; a viewer and an account without a role read 0 rows; `anon`, `ai_reader` and `service_role` have no right;
-- nobody changes or deletes a row.
--
-- Undo: a later migration that drops the function, then the views, then the tables. Nothing else refers to them. His confirmations would be lost.

create table companies.traits (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  created_at timestamptz not null default statement_timestamp(),
  created_by uuid,  -- empty: what the rule found; else the owner's account, held by the insert policy below
  trait text not null check (trait in ('group', 'registered_country', 'main_country', 'sector', 'currency', 'accounting_rules', 'kind')),
  value text check (btrim(value) <> '' and length(value) <= 200),  -- empty: not read, and the source says why
  -- "stands in": no main country could be proposed, and another country of the company is shown in its place
  standing text not null default 'confirmed' check (standing in ('set', 'proposed', 'stands in', 'not read', 'confirmed')),
  source text check (btrim(source) <> '' and length(source) <= 1000),  -- where it comes from, in words for the owner; the job must say it
  check ((value is null) = (standing = 'not read')),
  check ((created_by is not null) = (standing = 'confirmed')),
  check (created_by is not null or source is not null),
  check (created_by is null or trait in ('registered_country', 'main_country', 'sector', 'kind')),  -- the rest is read from the reports
  check (trait <> 'main_country' or standing <> 'set'),
  check (trait = 'main_country' or standing <> 'stands in'),
  check (trait <> 'group' or value in ('us', 'other')),
  check (trait not in ('registered_country', 'main_country') or value ~ '^[A-Z]{2}$'),
  check (trait <> 'currency' or value ~ '^[A-Z]{3}$'),
  check (trait <> 'accounting_rules' or value in ('us_gaap', 'ifrs', 'other')),
  check (trait <> 'kind' or value in ('ordinary', 'payment_network', 'bank', 'insurer', 'other_financial'))  -- KINDS of ingest/companies/kinds.py
);
create index traits_newest on companies.traits (company_id, trait, created_at desc, id desc);

create table companies.listing_records (
  id bigint generated always as identity primary key,
  as_of timestamptz not null default now(),
  cik text not null check (cik ~ '^[1-9][0-9]{0,9}$'),  -- the SEC's number, as in companies.listings
  registered_country text check (registered_country ~ '^[A-Z]{2}$'),  -- empty: the record names none we know for certain
  business_country text check (business_country ~ '^[A-Z]{2}$'),
  kind text check (kind in ('ordinary', 'payment_network', 'bank', 'insurer', 'other_financial')),  -- by the industry code alone: a proposal
  annual_form text check (annual_form in ('10-K', '20-F', '40-F')),  -- of its newest annual report; empty: the record lists none
  structured boolean not null,  -- whether that report came with figures a program can read, as the record says
  check (annual_form is not null or not structured)
);
create index listing_records_newest on companies.listing_records (cik, as_of desc, id desc);

-- The value that stands: the owner's newest word, else the rule's newest.
create view companies.traits_current with (security_invoker = true) as
select distinct on (x.company_id, x.trait) x.* from companies.traits x
order by x.company_id, x.trait, (x.created_by is not null) desc, x.created_at desc, x.id desc;

create view companies.listing_records_current with (security_invoker = true) as
select distinct on (x.cik) x.* from companies.listing_records x order by x.cik, x.as_of desc, x.id desc;

-- The rows of search_listings in their order, with what the SEC's record says of each. It runs with the caller's own rights.
create function companies.search_companies(p_query text)
returns table (source text, ticker text, name text, exchange text, site_id uuid, site_ticker text, registered_country text, business_country text,
               kind text, annual_form text, structured boolean)
language sql stable set search_path = ''
as $$
  select s.source, s.ticker, s.name, s.exchange, s.site_id, s.site_ticker, r.registered_country, r.business_country, r.kind, r.annual_form, r.structured
  from companies.search_listings(p_query) with ordinality as s (source, ticker, name, exchange, site_id, site_ticker, place)
  left join companies.listings_current l on l.source = s.source and l.ticker = s.ticker
  left join companies.listing_records_current r on r.cik = l.cik
  order by s.place
$$;

-- ---------------------------------------------------------------- append-only, row-level security and the owner's reading

alter table companies.traits enable row level security;
create trigger append_only before update or delete on companies.traits
  for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.traits
  for each statement execute function core.refuse_change();
create policy read_owner on companies.traits for select to authenticated
  using ((select core.app_role()) = 'owner');
create policy insert_owner on companies.traits for insert to authenticated
  with check ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));

alter table companies.listing_records enable row level security;
create trigger append_only before update or delete on companies.listing_records
  for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.listing_records
  for each statement execute function core.refuse_change();
create policy read_owner on companies.listing_records for select to authenticated
  using ((select core.app_role()) = 'owner');

-- ---------------------------------------------------------------- rights: first everything off, then the named ones only

revoke all on companies.traits from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on companies.traits_current from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on sequence companies.traits_id_seq from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on companies.listing_records from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on companies.listing_records_current from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on sequence companies.listing_records_id_seq from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on function companies.search_companies(text) from public, anon, authenticated, service_role, ai_reader, ingest_writer;

grant select on companies.traits to authenticated;  -- the row rule lets only the owner through
grant select on companies.traits_current to authenticated;
grant select on companies.listing_records to authenticated;
grant select on companies.listing_records_current to authenticated;
grant execute on function companies.search_companies(text) to authenticated;
grant insert (company_id, created_by, trait, value) on companies.traits to authenticated;  -- `standing` is not his to write: its default says "confirmed"

-- The job: no right on the views or the function, none on a number or a time, and none on the name of who confirmed.
grant select on companies.traits to ingest_writer;
grant insert (company_id, trait, value, standing, source) on companies.traits to ingest_writer;
create policy read_job on companies.traits for select to ingest_writer using (true);
create policy insert_job on companies.traits for insert to ingest_writer with check (created_by is null);
grant select on companies.listing_records to ingest_writer;
grant insert (cik, registered_country, business_country, kind, annual_form, structured) on companies.listing_records to ingest_writer;
create policy read_job on companies.listing_records for select to ingest_writer using (true);
create policy insert_job on companies.listing_records for insert to ingest_writer with check (true);
