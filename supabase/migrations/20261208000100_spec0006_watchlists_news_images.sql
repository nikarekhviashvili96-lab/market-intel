-- SPEC-0006 — named watchlists (D-045), the one-call ticker add (owner, 2026-12-08) and News images.

-- ---------------------------------------------------------------- the lists (REQ-601)

create table portfolio.watchlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
create unique index watchlists_one_default on portfolio.watchlists (user_id) where is_default;

alter table portfolio.watchlists enable row level security;
revoke all on portfolio.watchlists from public, anon, authenticated;
grant select, insert, update, delete on portfolio.watchlists to authenticated;

create policy watchlists_owner_read on portfolio.watchlists for select to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid());
create policy watchlists_owner_insert on portfolio.watchlists for insert to authenticated
  with check (core.app_role() = 'owner' and user_id = auth.uid());
create policy watchlists_owner_update on portfolio.watchlists for update to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (core.app_role() = 'owner' and user_id = auth.uid());
-- General is never deleted (REQ-603)
create policy watchlists_owner_delete on portfolio.watchlists for delete to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid() and not is_default);

-- An account's General list, made when it is first needed. Runs as the caller, so row-level security applies to the
-- site; the migration below runs it as the database owner.
create function portfolio.general_list(p_user uuid default auth.uid()) returns uuid
language plpgsql set search_path = ''
as $$
declare
  found uuid;
begin
  select w.id into found from portfolio.watchlists w where w.user_id = p_user and w.is_default;
  if found is null then
    insert into portfolio.watchlists (user_id, name, is_default) values (p_user, 'General', true)
    on conflict do nothing
    returning id into found;
    if found is null then  -- made meanwhile, or a list already named "General": that one becomes the default
      update portfolio.watchlists w set is_default = true where w.user_id = p_user and w.name = 'General'
      returning id into found;
    end if;
  end if;
  return found;
end
$$;
revoke all on function portfolio.general_list(uuid) from public, anon;
grant execute on function portfolio.general_list(uuid) to authenticated;

-- ---------------------------------------------------------------- membership (REQ-602)

alter table portfolio.watchlist add column watchlist_id uuid references portfolio.watchlists (id) on delete cascade;

-- A row written without a list goes to its owner's General list.
create function portfolio.watchlist_default_list() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.watchlist_id is null then
    new.watchlist_id := portfolio.general_list(new.user_id);
  end if;
  return new;
end
$$;
create trigger watchlist_default_list before insert on portfolio.watchlist
  for each row execute function portfolio.watchlist_default_list();

-- Moves every row that has no list into its owner's General list; makes General for every owner too. The migration
-- runs it once; the database test runs the same function on rows made the old way (AC-602).
create function portfolio.adopt_into_general() returns void
language plpgsql set search_path = ''
as $$
begin
  perform portfolio.general_list(u.user_id)
  from (
    select distinct w.user_id from portfolio.watchlist w
    union
    select r.user_id from core.user_roles r where r.role = 'owner'
  ) u;
  update portfolio.watchlist w
  set watchlist_id = l.id
  from portfolio.watchlists l
  where w.watchlist_id is null and l.user_id = w.user_id and l.is_default;
end
$$;
revoke all on function portfolio.adopt_into_general() from public, anon, authenticated;

select portfolio.adopt_into_general();

alter table portfolio.watchlist alter column watchlist_id set not null;
alter table portfolio.watchlist drop constraint watchlist_pkey;
alter table portfolio.watchlist add primary key (watchlist_id, symbol);
create index watchlist_user on portfolio.watchlist (user_id);

-- Is this list the caller's own? Volatile on purpose: a row written without a list gets its General list from the
-- trigger above, in the same statement, and only a fresh snapshot sees a list made that way (a plain sub-query in
-- the policy reads the table as it was when the statement began).
create function portfolio.owns_list(p_list uuid) returns boolean
language sql volatile security definer set search_path = ''
as $$ select exists (select 1 from portfolio.watchlists l where l.id = p_list and l.user_id = auth.uid()) $$;
revoke all on function portfolio.owns_list(uuid) from public, anon;
grant execute on function portfolio.owns_list(uuid) to authenticated;

drop policy watchlist_owner on portfolio.watchlist;
create policy watchlist_owner on portfolio.watchlist for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (core.app_role() = 'owner' and user_id = auth.uid() and portfolio.owns_list(watchlist_id));

-- ---------------------------------------------------------------- the one-call add (owner, 2026-12-08)

-- Registers a ticker the site has just checked with Yahoo (track_symbol) and puts it in a list, in one round trip.
-- Returns false when the ticker was already in that list. Runs as the caller: track_symbol refuses anyone but the
-- owner, and row-level security guards the insert.
create function portfolio.watch_symbol(p_list uuid, p_symbol text, p_name text) returns boolean
language plpgsql set search_path = ''
as $$
declare
  added int;
begin
  perform portfolio.track_symbol(p_symbol, p_name);
  insert into portfolio.watchlist (watchlist_id, symbol) values (p_list, p_symbol) on conflict do nothing;
  get diagnostics added = row_count;
  return added = 1;
end
$$;
revoke all on function portfolio.watch_symbol(uuid, text, text) from public, anon;
grant execute on function portfolio.watch_symbol(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------- News images (owner, 2026-12-08)

-- Finnhub's picture for a headline; older rows stay empty. The site shows it through its own image route only.
alter table markets.feed_items add column image_url text check (image_url ~ '^https://' and length(image_url) <= 2000);
