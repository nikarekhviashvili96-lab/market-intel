---
id: ADR-0115
type: adr
title: The country analysis has its own workflow, started only by hand or by the site's Generate — one country per run, one run at a time, no schedule, no new secret
status: proposed
date: 2026-12-25
deciders: owner (`/approve`); proposed by Claude
related:
  - "[[SPEC-0018-economy-emerging-markets]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0109-one-newsletter-workflow-schedule-and-generate]]"
  - "[[ADR-0110-one-guard-core-and-the-writers-boundary]]"
---

# ADR-0115: The workflow of the country analysis

## Context

REQ-1812 of [[SPEC-0018-economy-emerging-markets]]: the owner's button starts one GitHub workflow for one country
through the existing dispatch token; feeds refreshed if older than 30 minutes; facts, writer on the subscription,
guard, store; nothing on a schedule; 10 runs a Tbilisi day over all countries, one at a time, 5 minutes after the
previous ended, read from this workflow's own run list, apart from the Digest.
[[ADR-0109-one-newsletter-workflow-schedule-and-generate]] owns `newsletter.yml`, which the owner ruled untouchable
around 3 January 2027.

## Decision

1. **A new file `.github/workflows/country-analysis.yml`**, events: `workflow_dispatch` only, one input `country`
   (a fixed list of seven). No schedule, no `workflow_call`, no entry in Supabase's scheduler.
2. **Run name** "country analysis <country>": only the country's address name is public.
3. **One job**, concurrency group `country-analysis`, `cancel-in-progress: false`, stopped after 15 minutes:
   `python -m ingest --feeds-only --fresh-minutes 30` → facts → writer (`--model sonnet`, one tool: read the prepared
   file) → guard with one second attempt for a format fault → store → remove the files. Full output off; the log
   holds counts and rule names.
4. **The site** (`web/app/api/economy/analysis/route.ts`) checks the owner, the country against the fixed list, and
   the limits from this workflow's run list, then dispatches with `GITHUB_DISPATCH_TOKEN`
   ([[ADR-0102-portfolio-records-and-dispatch-token]]), as Regenerate does.
5. **Modules of its own** (`ingest/analysis_*.py`). They import the Digest's and the newsletter's guard functions
   unchanged ([[ADR-0110-one-guard-core-and-the-writers-boundary]]) and edit neither.
6. **No new secret:** `CLAUDE_CODE_OAUTH_TOKEN`, `INGEST_DATABASE_URL`, `FINNHUB_API_KEY`, `GITHUB_DISPATCH_TOKEN`.

## Alternatives considered

- **A new kind in `newsletter.yml`.** Why not: it would touch the newsletter's file and share its limits and group.
- **A job in `digest.yml` or `regenerate.yml`.** Why not: it ties the analysis's failures to the daily Digest, and
  the limits must be counted apart.
- **The writer called from the site's server.** Why not: it needs an API key and a paid service; the owner's rule is
  the subscription.

## Consequences

- (+) Removing the feature is removing one file and one button.
- (−) A run started by hand on GitHub's page counts towards the limits but is not refused by them.
- (−) GitHub keeps only one waiting run of a group; the site refuses while one is running, so this needs two hand
  starts to matter.
- (−) If the dispatch or subscription token expires, this stops with the Digest.

## Verification

A unit test reads the workflow: no `schedule`, the group, the one allowed tool, no upload. `web/tests/country-generate.test.ts`
has the seven states of AC-1812. One real run by the owner (AC-1815).
