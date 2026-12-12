-- Logos at Add (owner, 2026-12-12): a newly added ticker shows its logo at once, not after the next daily quote run.
-- What ties a logo to the company — its website, a fund's issuer (web/lib/logos.ts; docs/domain/logos.md) — moves to
-- the ticker's registry row, where every page that shows the ticker reads it (Watchlist, Portfolios, Overview, and the
-- company page next): the site keeps Yahoo's profile there at Add (portfolio.set_logo_profile), the daily job fills a
-- row that has none and refreshes the tracked ones (ingest/prices.py store_profiles). markets.quotes keeps its own
-- copy with every quote, as before. Plain text, never a picture.

alter table core.series
  add column website text check (length(website) <= 200 and website ~* '^https?://'),
  add column fund_family text check (length(fund_family) <= 100);

-- The job writes these two columns only (least privilege: no other column of the registry, no insert or delete).
grant update (website, fund_family) on core.series to ingest_writer;
create policy series_profile_ingest on core.series for update to ingest_writer using (true) with check (true);

-- At Add: the owner's site keeps the profile Yahoo gave on the ticker's row. Only a price series; a value Yahoo did not
-- give leaves the stored one.
create function portfolio.set_logo_profile(p_symbol text, p_website text default null, p_fund_family text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  site text := nullif(btrim(coalesce(p_website, '')), '');
  family text := nullif(btrim(coalesce(p_fund_family, '')), '');
begin
  if core.app_role() is distinct from 'owner' then
    raise exception 'only the owner can add tickers' using errcode = '42501';
  end if;
  if site is not null and (length(site) > 200 or site !~* '^https?://[^[:space:]]+$') then
    raise exception 'not a website' using errcode = '22023';
  end if;
  if family is not null and length(family) > 100 then
    raise exception 'not a fund family' using errcode = '22023';
  end if;
  if site is null and family is null then
    return;
  end if;
  update core.series s
     set website = coalesce(site, s.website), fund_family = coalesce(family, s.fund_family)
   where s.id = p_symbol and s.source_id in ('yahoo', 'fmp');
end
$$;
revoke all on function portfolio.set_logo_profile(text, text, text) from public, anon;
grant execute on function portfolio.set_logo_profile(text, text, text) to authenticated;

-- Backfill now: every ticker whose newest quote already holds a profile (the tracked ones, since 2026-12-11).
update core.series s
   set website = q.website, fund_family = q.fund_family
  from markets.quotes_latest q
 where q.series_id = s.id
   and s.website is null and s.fund_family is null
   and (q.website is not null or q.fund_family is not null);
