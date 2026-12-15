-- NOT TO BE MERGED OR APPLIED UNTIL THE OWNER ACCEPTS ADR-0106 (prepared in the night batch of 2026-12-15/16).
--
-- ADR-0106 (proposed) — closes in one database answer. The portfolio pages read 5–10 years of daily closes for 14–17
-- series; through the data API that is 35–46 pages of 1000 rows per request. This function returns the same closes as
-- one JSON value: {series_id: [[date, value], …]}, dates ascending, the latest vintage per date — read from
-- markets.observations_latest and nothing else.
--
-- It runs with the CALLER's rights (security invoker): row-level security on markets.observations decides what each
-- role gets, exactly as for the view — the function holds no access rule of its own (ADR-0101). A series the caller may
-- not read, or with no row in the window, is simply absent from the answer.
--
-- Limits, so one call cannot ask for everything: at most 40 ids, and no earlier than 15 years (5,479 days) before
-- today. A null argument or a request beyond a limit is refused (22023), never answered empty.
--
-- This migration creates the function and its grants, nothing else.

create function markets.closes(p_ids text[], p_since date) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  answer jsonb;
begin
  if p_ids is null or p_since is null then
    raise exception 'markets.closes: ids and since are both required' using errcode = '22023';
  end if;
  if cardinality(p_ids) > 40 then
    raise exception 'markets.closes: at most 40 ids in one call, got %', cardinality(p_ids) using errcode = '22023';
  end if;
  if p_since < current_date - 5479 then
    raise exception 'markets.closes: since may be at most 15 years back, got %', p_since using errcode = '22023';
  end if;

  select coalesce(jsonb_object_agg(t.series_id, t.points), '{}'::jsonb)
    into answer
    from (
      select l.series_id,
             jsonb_agg(jsonb_build_array(l.observation_date, l.value) order by l.observation_date) as points
        from markets.observations_latest l
       where l.series_id = any (p_ids)
         and l.observation_date >= p_since
       group by l.series_id
    ) t;
  return answer;
end
$$;

-- the same three that may select from markets.observations_latest; anon has no usage on the schema either
revoke all on function markets.closes(text[], date) from public, anon;
grant execute on function markets.closes(text[], date) to authenticated, ai_reader, ingest_writer;
