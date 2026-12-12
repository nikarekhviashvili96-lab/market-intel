-- ADR-0103 follow-up (owner, 2026-12-12): scheduler.dispatch_log records GitHub's real answer, not just "sent".
-- pg_net sends the request after the calling transaction commits and keeps the answer in net._http_response (for six
-- hours), so the status cannot be known inside scheduler.dispatch itself. A job every 5 minutes copies each answer onto
-- its log row: 204 = GitHub accepted the dispatch; anything else (401 bad token, 404 wrong workflow or no access, 422 bad
-- inputs) or no answer within 15 minutes is a refusal, written as such. Never the token, never the answer's body.

alter table scheduler.dispatch_log
  add column status_code integer,
  add column error text,
  add column checked_at timestamptz;

create function scheduler.record_responses() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  answered integer;
begin
  update scheduler.dispatch_log l
     set status_code = r.status_code,
         error = left(r.error_msg, 200),
         checked_at = now(),
         outcome = case
           when r.status_code = 204 then 'accepted (204)'
           when r.status_code is not null then 'refused (' || r.status_code || ')'
           when r.timed_out then 'failed: timed out'
           else 'failed: ' || coalesce(left(r.error_msg, 100), 'no status')
         end
    from net._http_response r
   where r.id = l.request_id and l.checked_at is null;
  get diagnostics answered = row_count;
  update scheduler.dispatch_log l
     set outcome = 'failed: no answer within 15 minutes', checked_at = now()
   where l.request_id is not null and l.checked_at is null and l.at < now() - interval '15 minutes';
  return answered;
end
$$;
revoke all on function scheduler.record_responses() from public, anon, authenticated;

select cron.schedule('dispatch-responses', '*/5 * * * *', $$select scheduler.record_responses()$$);

-- What the ingest job prints at its start, so the public run log shows whether the schedule works: the last dispatches'
-- workflow, part, time and outcome only. The log table itself stays closed to every role of the site and the job.
create function scheduler.recent_dispatches(n integer default 6)
returns table (at timestamptz, workflow text, part text, outcome text, status_code integer)
language sql stable security definer set search_path = ''
as $$
  select l.at, l.workflow, l.inputs ->> 'part', l.outcome, l.status_code
    from scheduler.dispatch_log l
   order by l.id desc
   limit least(greatest(n, 1), 20)
$$;
revoke all on function scheduler.recent_dispatches(integer) from public, anon, authenticated;
grant usage on schema scheduler to ingest_writer;
grant execute on function scheduler.recent_dispatches(integer) to ingest_writer;
