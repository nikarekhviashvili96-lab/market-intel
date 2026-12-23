-- SPEC-0019 REQ-1903, ADR-0109 decisions 3 and 7: the scheduler may start newsletter.yml, and starts it on the 3rd of
-- every month at 04:30 UTC (08:30 in Tbilisi) for the previous calendar month. Extends ADR-0103's list by one name.
-- The function is the one of 20261217000100 with that one name added; `create or replace` keeps its owner and its
-- rights (closed to every role of the site and to the job), so none is given or taken here.

create or replace function scheduler.dispatch(workflow text, inputs jsonb default '{}'::jsonb) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  token text;
  request bigint;
begin
  if workflow not in ('ingest.yml', 'digest.yml', 'newsletter.yml') then
    raise exception 'scheduler.dispatch: % is not a scheduled workflow', workflow;
  end if;
  select s.decrypted_secret into token from vault.decrypted_secrets s where s.name = 'github_dispatch_token' limit 1;
  if token is null or btrim(token) = '' then
    insert into scheduler.dispatch_log (workflow, inputs, outcome) values (workflow, inputs, 'skipped: no secret');
    return 'skipped';
  end if;
  select net.http_post(
    url := 'https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/' || workflow || '/dispatches',
    body := jsonb_build_object('ref', 'main', 'inputs', inputs),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || btrim(token),
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'market-intel-scheduler',
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 10000
  ) into request;
  insert into scheduler.dispatch_log (workflow, inputs, outcome, request_id) values (workflow, inputs, 'sent', request);
  return 'sent';
end
$$;

-- The period is worked out each time the entry fires. The four names are the inputs of .github/workflows/newsletter.yml;
-- `request` is empty: only the site's Generate has a stored request.
select cron.schedule('newsletter-regulatory-0830-tbilisi', '30 4 3 * *',
  $$select scheduler.dispatch('newsletter.yml', jsonb_build_object(
    'kind', 'regulatory',
    'origin', 'scheduled',
    'period', to_char((now() at time zone 'UTC') - interval '1 month', 'YYYY-MM'),
    'request', ''))$$);
