-- SPEC-0013 — News & Radar redesign: six more Radar institutions, five AI news sources, the latest successful run per
-- source for "Updated … Tbilisi", and the schedule on Supabase (pg_cron + pg_net → GitHub workflow_dispatch, ADR-0103).
-- Sources, endpoints and terms: docs/domain/radar-sources.md and docs/domain/ai-news-sources.md (checked 2026-12-12).
-- No new role and no new grant to ingest_writer: the items go through markets.feed_items' existing policies (ADR-0101).

-- ── Sources ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- Every one owner-only (D-026), like the six regulators already on the Radar and every news outlet: for FDIC and ADB the
-- terms pages refuse automated readers, and for the rest no term found grants reuse of the feed to other people. Only
-- title, link, source, category and date of each item are stored.
insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('srb', 'Single Resolution Board', 'https://www.srb.europa.eu/en/content/legal-notice', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0013)',
   date '2026-12-12'),
  ('fdic', 'Federal Deposit Insurance Corporation', 'https://www.fdic.gov/about/website-policies', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0013)',
   date '2026-12-12'),
  ('worldbank', 'World Bank', 'https://www.worldbank.org/ext/en/legal/terms-conditions', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0013)',
   date '2026-12-12'),
  ('adb', 'Asian Development Bank', 'https://www.adb.org/terms-use', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0013)',
   date '2026-12-12'),
  ('eib', 'European Investment Bank', 'https://www.eib.org/en/terms-of-use.htm', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0013)',
   date '2026-12-12'),
  ('aiib', 'Asian Infrastructure Investment Bank', 'https://www.aiib.org/en/terms-of-use/index.html', false,
   'Owner-only by default (D-026); only title, link, category and date of each publication are stored (SPEC-0013)',
   date '2026-12-12'),
  ('openai', 'OpenAI', 'https://openai.com/policies/terms-of-use/', false,
   'Owner-only by default (D-026); only title, link, source, category and date of each item are stored (SPEC-0013)',
   date '2026-12-12'),
  ('deepmind', 'Google DeepMind', 'https://policies.google.com/terms', false,
   'Owner-only by default (D-026); only title, link, source, category and date of each item are stored (SPEC-0013)',
   date '2026-12-12'),
  ('mittr', 'MIT Technology Review', 'https://www.technologyreview.com/terms-of-service/', false,
   'Owner-only by default (D-026); only title, link, source, category and date of each item are stored (SPEC-0013)',
   date '2026-12-12'),
  ('arstechnica', 'Ars Technica', 'https://www.condenast.com/user-agreement', false,
   'Owner-only by default (D-026); only title, link, source, category and date of each item are stored (SPEC-0013)',
   date '2026-12-12'),
  ('theverge', 'The Verge', 'https://www.voxmedia.com/legal/terms-of-use', false,
   'Owner-only by default (D-026); only title, link, source, category and date of each item are stored (SPEC-0013)',
   date '2026-12-12');

-- News → AI uses region 'ai' (markets.feed_items.region already takes any lower-case word, SPEC-0012): no change here.

-- ── The latest successful run per source (SPEC-0013 REQ-1323: "Updated … Tbilisi") ──────────────────────────────────
-- Like core.run_status (metadata every account with a role may read): source, and when its last successful run ended.
create view core.last_success with (security_invoker = false) as
select j.source_id, max(j.ended_at) as ended_at
from core.job_runs j
where j.result = 'success' and (core.app_role() is not null or current_user = 'ai_reader')
group by j.source_id;
revoke all on core.last_success from public, anon;
grant select on core.last_success to authenticated, ai_reader;

-- ── The schedule (ADR-0103) ───────────────────────────────────────────────────────────────────────────────────────
-- pg_cron starts each part on time; pg_net sends GitHub's workflow_dispatch. The GitHub token is the one already used
-- by the site (GITHUB_DISPATCH_TOKEN, ADR-0102: fine-grained, this repository only, Actions read and write). The owner
-- stores it in Supabase Vault under the name 'github_dispatch_token' (one dashboard step, docs/domain/supabase.md);
-- until then every job writes "skipped: no secret" to scheduler.dispatch_log and sends nothing.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create schema if not exists scheduler;
revoke all on schema scheduler from public, anon, authenticated;

-- What each job did: sent (with pg_net's request id), or skipped and why. Never the token.
create table scheduler.dispatch_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  workflow text not null,
  inputs jsonb not null,
  outcome text not null,
  request_id bigint
);
revoke all on scheduler.dispatch_log from public, anon, authenticated;

-- Starts one of two workflows, with fixed inputs, through GitHub's API; the token is read from Vault inside the
-- function and never returned, logged or stored. Only the cron jobs (run as postgres) call it.
create function scheduler.dispatch(workflow text, inputs jsonb default '{}'::jsonb) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  token text;
  request bigint;
begin
  if workflow not in ('ingest.yml', 'digest.yml') then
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
revoke all on function scheduler.dispatch(text, jsonb) from public, anon, authenticated;

-- UTC times; Tbilisi is UTC+4 all year. The feeds at :05 of every even hour, so the 02:05 run (06:05 Tbilisi) lands
-- well before the digest at 03:30 (07:30 Tbilisi); prices and macro at 22:30 (02:30 Tbilisi), after the US close.
select cron.schedule('feeds-every-2-hours', '5 */2 * * *',
  $$select scheduler.dispatch('ingest.yml', '{"part": "feeds"}'::jsonb)$$);
select cron.schedule('prices-after-us-close', '30 22 * * *',
  $$select scheduler.dispatch('ingest.yml', '{"part": "prices"}'::jsonb)$$);
select cron.schedule('digest-0730-tbilisi', '30 3 * * *',
  $$select scheduler.dispatch('digest.yml')$$);
