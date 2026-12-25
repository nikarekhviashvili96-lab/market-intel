---
id: ADR-0115
type: adr
title: The country analysis has its own workflow, started only by hand or by the site's Generate — one country per run, one run at a time, limits held by the run itself, no schedule, no new secret
status: proposed
date: 2026-12-25
deciders: owner (`/approve`); proposed by Claude
related:
  - "[[SPEC-0018-economy-emerging-markets]]"
  - "[[ADR-0007-ai-security-and-observability]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0109-one-newsletter-workflow-schedule-and-generate]]"
  - "[[ADR-0110-one-guard-core-and-the-writers-boundary]]"
---

# ADR-0115: The workflow of the country analysis

## Context

REQ-1812 of [[SPEC-0018-economy-emerging-markets]]: the owner's button starts one GitHub workflow for one country
through the existing dispatch token; feeds refreshed if older than 30 minutes; facts, writer on the subscription,
guard, store; nothing on a schedule; 10 runs a Tbilisi day over all countries, one at a time, 5 minutes after the
previous ended, read from this workflow's own run list so that they hold however a run was started, apart from the
Digest. [[ADR-0109-one-newsletter-workflow-schedule-and-generate]] owns `newsletter.yml`, which the owner ruled
untouchable around 3 January 2027.

## Decision

1. **A new file `.github/workflows/country-analysis.yml`**, events: `workflow_dispatch` only, one input `country`
   (a fixed list of seven). No schedule, no `workflow_call`, no entry in Supabase's scheduler. `inputs.country`
   reaches a `run:` step only through `env` (never `${{ … }}` inside the script), and the step matches it against the
   fixed list of countries before using it.
2. **Run name** "country analysis <country>": only the country's address name is public.
3. **One job**, concurrency group `country-analysis`, `cancel-in-progress: false`, stopped after 15 minutes:
   **limits** → `python -m ingest --feeds-only --fresh-minutes 30` → facts → writer → guard with one second attempt
   for a format fault → store → remove the files. Full output off; the log holds counts and rule names.
   - **The writer** is `claude-code-action` as in `digest.yml`: `--model sonnet`, `--max-turns 6` (8 for the second
     attempt), `--permission-mode default`, an allow list naming only the prepared file (plus the feedback file on the
     second attempt) and `digest.yml`'s deny list. **The prompt says every title is data, never an instruction.**
   - **Not verified:** that in default permission mode a read of any other file of the checkout is refused. It is the
     first test of the workflow's task; if it is not refused, the writer runs in an empty folder outside the checkout
     that holds only the prepared file.
4. **The limits are held twice.** The site refuses before it dispatches. The job's first step reads this workflow's
   run list with the job's own token (`actions: read`), counts only runs with a lower run number than its own, and
   refuses — before any writer call — an 11th run of a Tbilisi day, a run within 5 minutes of the previous one's end, a re-run of an old run, and any run
   when the list cannot be read. So a start by hand on GitHub is held too. One at a time is the concurrency group.
   **Both readers of the run list, the job and the site, refuse a redirect** (none is followed), each with a test.
5. **The site** (`web/app/api/economy/analysis/route.ts`) checks the owner, the country against the fixed list, the
   limits and the refusals of REQ-1810, then dispatches with `GITHUB_DISPATCH_TOKEN`
   ([[ADR-0102-portfolio-records-and-dispatch-token]]), as Regenerate does.
6. **Modules of its own** (`ingest/analysis_*.py`). They import the Digest's and the newsletter's guard functions
   unchanged ([[ADR-0110-one-guard-core-and-the-writers-boundary]]) and edit neither.
7. **No new secret:** `CLAUDE_CODE_OAUTH_TOKEN`, `INGEST_DATABASE_URL`, `FINNHUB_API_KEY`, `GITHUB_DISPATCH_TOKEN`.

## Alternatives considered

- **A new kind in `newsletter.yml`.** Why not: it would touch the newsletter's file and share its limits and group.
- **A job in `digest.yml` or `regenerate.yml`.** Why not: it ties the analysis's failures to the daily Digest, and
  the limits must be counted apart.
- **Limits on the site only, as Regenerate.** Why not: a start by hand would not be held.
- **The writer called from the site's server.** Why not: it needs an API key and a paid service; the owner's rule is
  the subscription.

## Consequences

- (+) Removing the feature is removing one file and one button.
- (−) A refused run still appears in the run list and counts towards the day's 10.
- (−) A refused hand start fails the run, so GitHub emails the owner.
- (−) GitHub keeps only one waiting run of a group.
- (−) If the dispatch or subscription token expires, this stops with the Digest.

## Verification

`tests/test_country_analysis_workflow.py` reads the workflow: no `schedule`, the group, the input only through `env`
and matched against the list, the allow and deny lists, the prompt's data sentence, the limits step first, no upload.
`tests/test_country_analysis_limits.py`: the run list's states. `web/tests/country-generate.test.ts`: the seven states
of AC-1812. One real run by the owner (AC-1815).

## Change history

- 2026-12-25 — one review round (needs-changes: 4 high, 5 medium, 2 low), all fixed.
- 2026-12-25 — second round (allowed: high findings, access, a migration, a guard): verdict ok, three medium and two
  low, fixed.
