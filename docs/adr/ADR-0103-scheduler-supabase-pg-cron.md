---
id: ADR-0103
type: adr
title: Scheduler — Supabase pg_cron + pg_net start the GitHub workflows; GitHub cron stays as a late backup
status: accepted
date: 2026-12-12
deciders: owner (`/approve`); proposed by Claude Opus 5.5
related:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[SPEC-0013-news-radar-redesign]]"
  - "[[github]]"
  - "[[supabase]]"
---

# ADR-0103: Scheduler on Supabase pg_cron

## Context

The jobs run on GitHub Actions ([[ADR-0100-stack-and-hosting]]) and were started by GitHub's own cron. GitHub runs
scheduled workflows late, often by tens of minutes and sometimes not at all under load ([[github]]). The owner wants
feeds every 2 hours, prices and macro once a day after the US close, and one AI digest at 07:30 Tbilisi that comes
after the latest feeds — not one digest per feed run, which is what `workflow_run` in `digest.yml` did.

## Decision

1. **Supabase starts the runs.** Migration `20261217000100_spec0013_radar_ai_schedule.sql` turns on `pg_cron` and
   `pg_net` and adds three cron jobs that call `scheduler.dispatch(workflow, inputs)`:
   `feeds-every-2-hours` (`5 */2 * * *`, `ingest.yml` part=feeds), `prices-after-us-close` (`30 22 * * *`,
   `ingest.yml` part=prices) and `digest-0730-tbilisi` (`30 3 * * *`, `digest.yml`).
2. **The same token.** `scheduler.dispatch` reads the existing `GITHUB_DISPATCH_TOKEN`
   ([[ADR-0102-portfolio-records-and-dispatch-token]]) from Supabase Vault under the name `github_dispatch_token`. No
   new token. Placing it in Vault is one owner step; until then each call only logs `skipped: no secret`.
3. **Least privilege.** The function is `security definer` with an empty `search_path`, allows only `ingest.yml` and
   `digest.yml` on `main`, and is executable by no site role; its log `scheduler.dispatch_log` is not readable by
   the site ([[ADR-0101-data-and-access-model]]).
3b. **GitHub's real answer is recorded** (owner, 2026-12-12): pg_net answers after the transaction, so a job every 5
   minutes (`scheduler.record_responses`) copies each status from `net._http_response` onto its `dispatch_log` row —
   `accepted (204)`, `refused (<status>)`, or `failed: no answer within 15 minutes`. Each ingest run prints the last six
   outcomes at its start (`scheduler.recent_dispatches`, the job's only read of the scheduler).
4. **GitHub cron as backup.** Each workflow keeps a later cron (feeds :45, prices 23:10 UTC, digest 04:10 UTC). Its
   first job (`ingest/schedule.py`) looks for a dispatched run of the same slot (within 600 minutes for the daily prices and digest — GitHub's
   cron can start an hour or more late, and a second digest is a second Claude run — and 100 minutes for the
   2-hourly feeds, shorter than the gap to the slot before) and skips
   when one is running or succeeded. `digest.yml` loses `workflow_run`; `workflow_call` (Regenerate) and
   `workflow_dispatch` stay.

## Alternatives considered

- **GitHub cron only** — free and simple, but late and unreliable: the reason for this decision.
- **Vercel cron** — the Hobby plan allows daily jobs only ([[vercel-hobby]]); not every 2 hours.
- **An outside cron service** — another account and another place for the token.

## Consequences

- Runs start within a minute of their time; the GitHub backup covers a Supabase outage or a missing secret.
- The token now lives in two places (Vercel and Supabase Vault); rotating it means updating both.
- Claude runs per day fall to one scheduled digest (up to two calls with its retry) plus manual Regenerates.

## Verification

`tests/db/test_radar_ai_schedule.py` (CI): the three jobs and their schedules; no secret → `skipped`, no request;
a workflow outside the list is refused; site roles cannot call the function or read its log. After the owner step:
`select * from scheduler.dispatch_log order by id desc` shows `sent`, and the Actions list shows runs named
`ingest feeds`, `ingest prices` and `digest` at their times.
