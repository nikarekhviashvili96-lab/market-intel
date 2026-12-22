---
id: ADR-0109
type: adr
title: One newsletter workflow for every kind — started by Supabase's scheduler on the 3rd at 04:30 UTC, by two GitHub backups, by hand and by the site's Generate; one writer at a time; no new secret
status: proposed
date: 2026-12-22
deciders: owner (`/approve`); proposed by Claude Fable 5.2
related:
  - "[[SPEC-0019-regulatory-newsletter]]"
  - "[[SPEC-0020-weekly-letter]]"
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0103-scheduler-supabase-pg-cron]]"
  - "[[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]"
  - "[[PLAN-0006-regulatory-newsletter]]"
---

# ADR-0109: One newsletter workflow — schedule, backups, hand start and Generate

## Context

[[SPEC-0019-regulatory-newsletter]] REQ-1903, REQ-1904, REQ-1909 and REQ-1914 fix what must happen: one workflow for
every kind of issue; the monthly start at 04:30 UTC on the 3rd (08:30 in Tbilisi) by Supabase's scheduler with two
GitHub backups; the concurrency group `newsletter-writer`; Generate limited to 3 runs a Tbilisi day, 30 minutes
apart, counted over all kinds, and refused while a run is running or waiting. They leave open how the pieces are
wired, and the wiring is hard to change once the scheduler and the site both depend on it. The first automatic issue
is due on 2027-01-03.

What exists (read in the code on 2026-12-22):

- `.github/workflows/digest.yml` — the model: a first job `slot` that decides whether a backup should write
  (`ingest/schedule.py`), then the writer job in its own group, `claude-code-action` with the secret
  `CLAUDE_CODE_OAUTH_TOKEN`, the database through the secret `INGEST_DATABASE_URL`, full output off.
- `scheduler.dispatch(workflow, inputs)` (`20261217000100_spec0013_radar_ai_schedule.sql`,
  [[ADR-0103-scheduler-supabase-pg-cron]]) starts a workflow with the token kept in Supabase Vault as
  `github_dispatch_token`; it accepts only `ingest.yml` and `digest.yml`.
- The Digest's Regenerate (`web/app/api/digest/regenerate/route.ts`, `web/lib/regenerate.ts`) checks the owner by
  `core.app_role()`, counts its limits from the workflow's run list on GitHub and starts the run with
  `GITHUB_DISPATCH_TOKEN` from Vercel's environment ([[ADR-0102-portfolio-records-and-dispatch-token]]).

## Decision

1. **One workflow file, `.github/workflows/newsletter.yml`**, with four inputs on `workflow_dispatch`:
   `kind` (`regulatory` | `weekly`), `origin` (`generated` — the default — | `scheduled`), `period` (for the
   regulatory kind a month `YYYY-MM`; empty means "the last 30 days") and `request` (the id of a row of
   `markets.issue_requests`, empty unless the site started the run). A started run's name is built from the first
   three — "newsletter regulatory scheduled 2026-12", "newsletter regulatory generated" — and never from the owner's
   choices. A backup is a `schedule` event: it has no inputs and its name cannot compute a month, so it carries the
   fixed name "newsletter regulatory scheduled backup"; its kind is fixed by which backup entry fired, and its
   period — the previous calendar month — is computed in the `slot` step, not in the name. Nothing else is ever passed in: focus topics, links and pasted texts travel only through the database
   ([[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]).
2. **Two jobs.** `slot` decides; `write` — in the job-level concurrency group `newsletter-writer`,
   `cancel-in-progress: false`, stopped after 25 minutes — builds the shortlist, reads the sources, runs the writer
   and the guard, and stores the result. The Digest's workflow, group and tests are not touched.
3. **The four ways to start it.**
   - *Scheduled:* a new scheduler entry `newsletter-regulatory-0830-tbilisi`, cron `30 4 3 * *`, calls
     `scheduler.dispatch('newsletter.yml', …)` with `kind = regulatory`, `origin = scheduled` and the previous
     calendar month as `period`. The function's allow-list gains the one name `newsletter.yml`; everything else in
     ADR-0103 stays (the same Vault token, the same log, no role of the site may call it). This extends ADR-0103's
     list by one workflow, as REQ-1903 asks; it does not replace that ADR.
   - *Backups:* two `schedule` entries in the workflow, `30 6 3 * *` and `30 8 3 * *` (10:30 and 12:30 in Tbilisi),
     which run as `regulatory`, `scheduled`, previous month. The Weekly letter adds its own entries later.
   - *By hand:* GitHub → Actions → newsletter → Run workflow. This is how the first issue is made.
   - *Generate on the site:* the owner-only route `web/app/api/newsletter/generate/route.ts` checks the owner,
     reads the workflow's run list, applies the limits, inserts the request row under the owner's own session and
     starts the workflow with the kind and the request's id, using `GITHUB_DISPATCH_TOKEN` as Regenerate does.
4. **"Should this start write?" — one function, `ingest/newsletter_schedule.py`, run by `slot`.** A `generated`
   start always writes. A `scheduled` start (the scheduler's or a backup's) writes if and only if (a) the database
   holds no good (`ok`) scheduled issue of that kind and period, and (b) no other run of this workflow — the run's
   own id left out — whose name begins with that kind and "scheduled" ("newsletter regulatory scheduled …", the
   backup's fixed name included) is running or waiting. The match is on the kind and "scheduled", not on an exact
   title as `ingest/schedule.py` does for the Digest, because a backup's name holds no period. To read the run list
   the `slot` job has `permissions: actions: read` on its own job token, as the Digest's `slot` job has; no stored
   token is used for it and nothing is widened. A **refused** scheduled issue does not count as written, so the next backup tries
   again — at most three scheduled attempts a month (**hypothesis**: REQ-1903 says "does not exist"; a refused record
   is not an issue the owner can read, and a second try is the cheapest protection for the morning of the 3rd). If
   GitHub's run list cannot be read, the database's answer alone decides.
5. **Generate's limits come from this workflow's run list**, over all kinds: runs whose name carries "generated"
   count towards 3 a Tbilisi day and the 30-minute pause; any run of the workflow that is running or waiting refuses
   a new Generate; scheduled runs are outside the daily count. A hand start from GitHub's own page is a "generated"
   run and counts — so the limits hold however a run was started.
6. **No new secret.** The workflow uses the repository secrets `CLAUDE_CODE_OAUTH_TOKEN` and `INGEST_DATABASE_URL`
   (and, if set, `REVALIDATE_TOKEN` with the variable `SITE_URL`); the site uses `GITHUB_DISPATCH_TOKEN`; the
   scheduler uses the Vault entry `github_dispatch_token`. All exist for the Digest.
7. **The scheduler change is one additive migration**, `20261224000200_spec0019_newsletter_schedule.sql` (the
   function re-created with the longer list; one `cron.schedule`), merged together with the storage migration so the
   owner says yes once. Until `newsletter.yml` is on `main`, a start would only be logged as refused by GitHub, and
   the entry fires on the 3rd of a month only.

## Alternatives considered

- **A second job inside `digest.yml`.** Why not: REQ-1903 keeps the Digest's workflow and tests untouched, and a
  shared file would tie the newsletter's 25 minutes and its failures to the daily Digest.
- **One workflow per kind.** Why not: "one writer at a time over all kinds" and one shared count of Generate runs
  both need one run list; two files would need two lists added up and two concurrency declarations kept equal.
- **GitHub's own schedule as the first start.** Why not: GitHub starts scheduled runs late, sometimes by an hour or
  more ([[ADR-0103-scheduler-supabase-pg-cron]]); the owner asked for 08:30.
- **Passing the owner's choices as workflow inputs.** Why not: the repository's run pages are public (REQ-1904).
- **A refused scheduled issue ends the month's attempts.** Why not: one model slip at 04:30 on 3 January would leave
  the owner with nothing until they press a button; two more tries cost at most two more writer runs.

## Consequences

- (+) One file, one group, one run list: the Weekly letter adds a scheduler entry, two backup lines and its kind's
  code — no new route.
- (+) Nothing new to keep secret, and no new click in Supabase, Vercel or GitHub settings.
- (−) The Vault token and the Vercel token are the Digest's: if either is rotated or expires, the newsletter stops
  with it (the daily Digest shows it first).
- (−) The first real firing of the monthly scheduler entry is 2027-01-03 itself. It can be rehearsed only by the
  owner running the entry's own stored command once from Supabase's SQL editor in December, when it yields November
  ([[PLAN-0006-regulatory-newsletter]]); that is a write to live and the owner's decision.
- (−) A Digest and one issue may be written at the same time on the one subscription (REQ-1903 accepts this).
- (−) Changing an input's name later needs a new migration, because the scheduler entry names the inputs.

## Verification

- `tests/test_newsletter_schedule.py`: the "should this start write" decision, one case per state of AC-1910, the
  refused-then-retried case included, and the cases "a backup with its fixed name meets a running dispatched run"
  and "a run does not count itself"; and a test that reads `newsletter.yml` — the group `newsletter-writer` on the
  writer job with `cancel-in-progress: false`, the two backup entries, `actions: read` on the `slot` job only, and
  the four input names, compared with the names the scheduler's migration passes.
- `tests/db/test_newsletter_scheduler.py` (CI): the scheduler entry's name, cron and inputs; `scheduler.dispatch`
  accepts `newsletter.yml` and still refuses any other name; no site role can execute it;
  `tests/db/test_radar_ai_schedule.py` passes unchanged.
- `web/tests/newsletter-generate.test.ts`: every state of AC-1909.
- One hand-started run and one scheduler-started rehearsal on live, recorded in the plan.
