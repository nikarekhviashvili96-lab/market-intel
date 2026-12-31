-- SPEC-0026 REQ-2602; ADR-0119; the owner's order of 2026-12-30 (Companies: search while I type) — the tickers a source
-- knows, so that the site's own server can suggest a company while the owner types, without asking anybody outside.
-- The first source is the SEC: its list of tickers, which the Companies job already reads, and its sister list with the
-- exchanges. `source` is there so that other lists can stand beside it later; nothing else is built for them.
--
-- Only adds: one table, one index, one view and one function in the schema `companies`. No existing table, role, right,
-- policy or function is touched. Rights and row rules are those of the sister tables (20261229170000_spec0026_companies.sql):
-- the owner alone reads; `ingest_writer` (the job) reads and adds; a viewer and an account without a role read 0 rows;
-- `anon` and `ai_reader` have no right at all; nobody changes or deletes a row. What changed is a new row, a ticker that left
-- the list is a new row that says so, and the view shows one row for each ticker that is listed now.
--
-- Undo: a later migration that drops the function, then the view, then the table. Nothing else refers to them, and the
-- next run of the job would write the list again.

create table companies.listings (
  id bigint generated always as identity primary key,
  as_of timestamptz not null default now(),
  source text not null check (source ~ '^[a-z][a-z0-9_]{0,19}$'),
  ticker text not null check (ticker ~ '^[A-Z0-9][A-Z0-9.-]{0,14}$'),
  cik text check (cik ~ '^[1-9][0-9]{0,9}$'),  -- the SEC's number, as in companies.companies
  name text not null check (btrim(name) <> '' and length(name) <= 300),
  exchange text check (btrim(exchange) <> '' and length(exchange) <= 40),  -- empty: the source names none
  list_order integer not null check (list_order >= 1),  -- in the source's list when the row was written: which of two equal matches comes first
  listed boolean not null,  -- false: it left the list
  -- the name in capitals with single spaces: what the search compares
  words text not null generated always as (btrim(regexp_replace(upper(name), '[^A-Z0-9]+', ' ', 'g'))) stored,
  check (source <> 'sec' or cik is not null)
);
create index listings_newest on companies.listings (source, ticker, as_of desc, id desc);

create view companies.listings_current with (security_invoker = true) as
select n.* from (
  select distinct on (x.source, x.ticker) x.* from companies.listings x order by x.source, x.ticker, x.as_of desc, x.id desc
) n where n.listed;

-- What was typed → at most eight tickers: the ticker itself, then a ticker that starts so, then a name that starts so, then
-- a word of the name that starts so. Everything but letters and digits becomes a space, and nothing is a pattern: starts_with
-- and strpos compare plain text. `site_id` and `site_ticker` name the company when it is on the site already; two share
-- classes of one company have one number, so both name it. It runs with the caller's own rights: the row rules decide.
create function companies.search_listings(p_query text)
returns table (source text, ticker text, name text, exchange text, site_id uuid, site_ticker text)
language sql stable set search_path = ''
as $$
  with asked as (
    select btrim(regexp_replace(upper(left(p_query, 40)), '[^A-Z0-9]+', ' ', 'g')) as q
  ), found as (
    select l.source, l.ticker, l.cik, l.name, l.exchange, l.list_order,
           case when t.letters = a.q then 1 when starts_with(t.letters, a.q) then 2 when starts_with(l.words, a.q) then 3 else 4 end as rank
    from asked a
    cross join companies.listings_current l
    cross join lateral (select translate(l.ticker, '.-', '  ') as letters) t
    where a.q <> '' and (starts_with(t.letters, a.q) or strpos(' ' || l.words, ' ' || a.q) > 0)
    order by rank, l.list_order, l.ticker
    limit 8
  )
  select f.source, f.ticker, f.name, f.exchange, c.id, c.ticker
  from found f left join companies.company_list c on f.source = 'sec' and c.cik = f.cik
  order by f.rank, f.list_order, f.ticker
$$;

-- ---------------------------------------------------------------- append-only, row-level security and the owner's reading

alter table companies.listings enable row level security;
create trigger append_only before update or delete on companies.listings
  for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.listings
  for each statement execute function core.refuse_change();
create policy read_owner on companies.listings for select to authenticated
  using ((select core.app_role()) = 'owner');

-- ---------------------------------------------------------------- rights: first everything off, then the named ones only

revoke all on companies.listings from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on companies.listings_current from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on sequence companies.listings_id_seq from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on function companies.search_listings(text) from public, anon, authenticated, service_role, ai_reader, ingest_writer;

grant select on companies.listings to authenticated;  -- the row rule lets only the owner through
grant select on companies.listings_current to authenticated;
grant execute on function companies.search_listings(text) to authenticated;

-- The job: no right on the view or the function, and none on `id` or `as_of`: a row dated by hand could stand before a newer one.
grant select on companies.listings to ingest_writer;
grant insert (source, ticker, cik, name, exchange, list_order, listed) on companies.listings to ingest_writer;
create policy read_job on companies.listings for select to ingest_writer using (true);
create policy insert_job on companies.listings for insert to ingest_writer with check (true);
