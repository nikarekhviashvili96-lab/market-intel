---
id: ADR-0111
type: adr
title: The tick box "Skip what I already have" is one new column of the request row — an additive migration; the workflow keeps its four inputs and the period keeps its two date columns
status: proposed
date: 2026-12-23
deciders: owner (`/approve`); proposed by Claude Fable 5.2
related:
  - "[[SPEC-0022-newsletter-generate-period-and-skip]]"
  - "[[SPEC-0019-regulatory-newsletter]]"
  - "[[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]"
  - "[[ADR-0109-one-newsletter-workflow-schedule-and-generate]]"
  - "[[PLAN-0007-newsletter-generate]]"
---

# ADR-0111: The skip tick box is a column of the request row

## Context

[[SPEC-0022-newsletter-generate-period-and-skip]] gives Generate three period choices and a tick box, "Skip what I
already have" (owner, 2026-12-23). The choices must reach the job that writes the issue. Two accepted decisions
already say how an owner's choice travels:

- [[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]: the request row in `markets.issue_requests` holds
  "the choices the job works from", and its id is "the only thing passed to the workflow".
- [[ADR-0109-one-newsletter-workflow-schedule-and-generate]], decision 1: the workflow has four inputs — `kind`,
  `origin`, `period`, `request` — and "nothing else is ever passed in", because the repository's run pages are
  public. Its last consequence: "Changing an input's name later needs a new migration, because the scheduler entry
  names the inputs."

What the request row holds today (read in `supabase/migrations/20261224000100_spec0019_issues.sql`, 2026-12-23):
`id`, `kind`, `period_start date`, `period_end date`, `origin`, `focus text[]`, `links jsonb` (checked to be a list
of at most 5), `created_at`, `created_by`. The table is append-only. The owner may insert only rows with
`origin = 'generated'` and their own id as `created_by`; the job may insert only rows with no focus, no links and no
creator.

So the period needs nothing: every choice is one pair of days and the two date columns take any pair. The tick has
no place: there is no free JSON column, `links` is checked to be a list, and `focus` holds topic names the job
checks against its rules. This is a change to live data's shape while PLAN-0006 is still being built and the first
automatic issue is due on 2027-01-03, so it is written down as a decision.

## Decision

1. **One new column on `markets.issue_requests`: `skip_covered boolean not null default false`.** Rows stored
   before it, and every row the job stores itself, read `false`.
2. **One new check on the same table: the tick may be true only when `origin = 'generated'` and `created_by` is
   set.** With the existing insert rules this means only a request the owner stored from the site can carry it. A
   scheduled request and a hand start from GitHub's page can never carry it, so "the automatic monthly issue never
   skips" (SPEC-0022 REQ-2204) holds in the database as well as in the job's code. That a hand start never skips
   is Claude's proposal in the spec (its open question 3), not the owner's words; if the owner wants a hand start
   to skip, this check is the place that changes, before the migration is written.
3. **Nothing else in the database changes.** No policy, grant, trigger, index or existing check is changed or
   removed — a policy would have to be dropped and made again, and this project deletes nothing. `markets.issues` and
   `markets.issue_sources` get no column: what an issue says about its skipping goes into the existing `body`
   (JSON). Which items an earlier issue "already had" is read from columns that exist today, whichever way the
   owner answers SPEC-0022's open question 1: the issues' periods, the moment each was asked for
   (`issue_requests.created_at`) and the moment each item was stored (`feed_items.as_of`) for the recommended
   answer, with `issue_sources.used` and `issue_sources.item_link` for its rule on copies; `issue_sources.used`,
   `issue_sources.item_link` and `issues.shortlist` for the other. Where "Since my last issue" starts (SPEC-0022
   open question 2) is worked out from the same columns under every answer. None of it needs a new column or
   index.
4. **The workflow keeps exactly its four inputs.** The site starts it with `kind`, `origin = generated`, an empty
   `period` and the request's id, as ADR-0109 decision 3 already says. The scheduler's entry and its migration are
   not touched. ADR-0108 and ADR-0109 stay in force; this decision adds one column to the first and changes nothing
   in the second.
5. **One additive migration**, written as the first task of [[PLAN-0007-newsletter-generate]], applied to live only
   by a merge to `main` through `.github/workflows/migrate.yml` with the owner's yes. It has no down script: undoing
   it is leaving the column unused. It is merged before PLAN-0006's freeze (1 January 2027, 12:00 UTC) or after the
   issue of 3 January has been seen — never between.

## Alternatives considered

- **A fifth workflow input, `skip`, and no migration.** Why not: it breaks ADR-0109's rule that no choice of the
  owner is a workflow input, and puts one on a public run page; it changes `newsletter.yml` and the test that
  compares its input names with the scheduler's migration, days before the first automatic run; and the request row,
  which is the lasting record of what the owner asked for, would not say whether the issue skipped.
- **Put the tick inside an existing column** (a reserved word in `focus`, or an entry in `links`). Why not: both
  columns have a meaning the job and the database check; a hidden second meaning is the kind of thing a later reader
  gets wrong, and `links` is limited to 5 entries the owner may need.
- **Store nothing: every generated issue skips.** Why not: the owner asked for a tick box that can be taken off, to
  get a complete issue for a chosen stretch.
- **A general `options jsonb` column** for this and future choices. Why not: a typed column with a check lets the
  database itself refuse a scheduled request that skips; a free JSON field could not, and nothing else is waiting
  for it.
- **Keep the tick only in the written issue's `body`.** Why not: the job needs it before there is an issue, and a
  run that writes nothing would leave no record of the choice.

## Consequences

- (+) The owner's choice travels the way every other choice does — through the owner-only table, by reference.
- (+) The rule "a scheduled issue never skips" is held twice: by the database's check and by the job.
- (+) The workflow file, the scheduler's entry, every existing policy and the Digest are untouched.
- (−) One more migration on live, needing the owner's yes, in the weeks around the first automatic issue; hence the
  rule in decision 5 about when it may be merged.
- (−) The table is append-only and nothing is deleted, so the column stays even if the tick box were later dropped.
- (−) The Weekly letter (SPEC-0020) inherits the column; its own spec decides whether its form shows the tick.

## Verification

- `tests/db/test_issue_access.py` (CI), new cases: the owner stores a generated request with the tick; the job's
  role is refused one with the tick; a scheduled row with the tick is refused; a row stored without the column reads
  `false`; viewer, no-role and anonymous still read 0 rows; update, delete and truncate are still refused. Every
  existing case passes unedited.
- `migrate.yml`'s dry run on the pull request shows exactly one new migration and no changed policy.
- `tests/test_newsletter_workflow.py` "four inputs" passes unedited, and `git diff --stat main --
  .github/workflows/newsletter.yml` shows no change to the `inputs:` block.
- **Not verified:** that adding a column with a default to an append-only table passes on Supabase without the
  "refuse change" triggers firing. It is expected — they fire on row updates and deletes — and is proven when the
  migration runs on the test database in the plan's first task, before any merge.
