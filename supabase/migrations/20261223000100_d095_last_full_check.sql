-- D-095 (PLAN-0003 T9; ADR-0105 decision 4): the weekly full check needs one fact from the run log — when the last
-- full pass succeeded. The job's role (ingest_writer) may only INSERT into core.job_runs (ADR-0101) and that stays so:
-- it gets no SELECT on the table. This function is the one narrow exception: it answers with that single time.
-- It returns one timestamptz and nothing else — no row, no other column, no count, no ticker; NULL when no full pass
-- has succeeded yet. It takes no argument, so the caller cannot steer what is read.
-- "A full pass" is recorded by ingest/job.py `record_pass` as one run of its own: result 'success' only when every
-- ticker succeeded, kind 'full-check' (the weekly check) or 'basis-backfill' (the backfill the owner starts), and the
-- time is ended_at — the same three things ingest/job.py read from the table before (tests/test_full_pass.py holds
-- the two texts together).
-- SECURITY DEFINER: it reads core.job_runs as its owner, like core.run_status and scheduler.recent_dispatches do.
-- Closed to every role of the site (not logged in, every signed-in account, ai_reader), so the data API's
-- /rpc/last_full_check answers none of them; the ingest job alone may call it.
-- No table, column, row, policy or grant on a table is changed.
-- Undo: supabase/down/20261223000100_d095_last_full_check.down.sql (merged as a later migration).

create function core.last_full_check() returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select max(j.ended_at)
    from core.job_runs j
   where j.result = 'success' and j.kind in ('full-check', 'basis-backfill')
$$;
revoke all on function core.last_full_check() from public, anon, authenticated, ai_reader, ingest_writer;
grant execute on function core.last_full_check() to ingest_writer;
