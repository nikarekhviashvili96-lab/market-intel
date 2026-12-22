---
id: ADR-0107
type: adr
title: A percent-only reading of one portfolio's return for the Weekly letter — two percentages computed in the owner's session and shown by code; the job and the writer read nothing of the portfolio
status: accepted
date: 2026-12-22
deciders: owner (`/approve`); proposed by Claude Fable 5.2
related:
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0105-sales-table-and-raw-close-storage]]"
  - "[[SPEC-0020-weekly-letter]]"
  - "[[SPEC-0019-regulatory-newsletter]]"
  - "[[SPEC-0007-wm-analytics]]"
---

# ADR-0107: A percent-only reading of one portfolio's return for the Weekly letter

## Context

The owner decided on 2026-12-22 how the Weekly letter ([[SPEC-0020-weekly-letter]]) speaks of the portfolio:
"Portfolio: answer (a). The writer gets only my portfolio's and the benchmark's return in percent; no holding is
named. Write the ADR it needs."

What exists today (read in the migrations and the code on 2026-12-22, not in the database):

- [[ADR-0102-portfolio-records-and-dispatch-token]], decision 1: only the owner's own account reads and writes
  `portfolio.watchlist`, `portfolio.portfolios` and `portfolio.lots` (row-level rules `…_owner`:
  `core.app_role() = 'owner' and user_id = auth.uid()`); "No other role — viewers, accounts without a role, `anon`,
  `ai_reader`, `ingest_writer` — has any grant on these tables. The daily job reads only the view
  `portfolio.tracked_symbols` (ticker names, nothing else)." `portfolio.sales`
  ([[ADR-0105-sales-table-and-raw-close-storage]]) follows the same rule. Decision 4 keeps ticker names out of
  public places.
- The newsletter job runs on GitHub's runner as the database role `ingest_writer` — the same role as the daily job.
  The writer (Claude, through the owner's subscription) reads only files that job prepares.
- The portfolio's time-weighted return and its blended benchmark are computed **in the site**, in TypeScript, under
  the owner's signed-in session (`web/lib/portfolio-math.ts`, `web/lib/wm/analytics.ts`). Nothing stores a
  portfolio's return; the database holds lots, sales and closes.
- The owner flags at most one portfolio "Show on Today" (`portfolio.portfolios.show_on_today`).
- **The timing.** A week is finished once Friday's closes are stored — the prices run starts at 22:30 UTC on Friday
  (02:30 on Saturday in Tbilisi). The scheduled letter is written at 05:30 UTC on Saturday (09:30 in Tbilisi). The
  job has no session of the owner, so anything only the owner's session can compute exists at 05:30 UTC only if the
  owner used the site between 02:30 and 09:30 on Saturday morning, Tbilisi time.

So the decision is how the letter gets two percentages without anything but the owner's session reading a holding —
and the timing above decides most of it.

## Decision

1. **The two percentages are computed in the owner's session and shown by code; the job and the writer read nothing
   of the portfolio.** When the owner opens a weekly issue (or the list at Markets → Weekly) and the issue's week
   has no saved figures, the site computes — with the code the Portfolio page and Analytics already use — the
   time-weighted return of the flagged portfolio and its blended benchmark's return, last stored close on or before
   the Friday before to last stored close on or before the week's Friday, and saves them. The issue page then shows,
   in the section "Your portfolio against its benchmark", one sentence built by code from a fixed template: the two
   returns in percent and their difference in percentage points, with the day they were computed.
2. **What is saved, and nothing else:** one row of a new table, `portfolio.weekly_returns`: the week (its Friday's
   date), the portfolio's return in percent, the benchmark's return in percent, when it was computed, and the
   owner's user id (needed by the row-level rule). No portfolio name or id, no ticker, no weight, no quantity, no
   price and no amount of money.
3. **Who can do what.** The owner's account inserts and reads its own rows (the same `…_owner` rule as the other
   portfolio tables). Nobody updates or deletes a row — not the owner from the site either; the table refuses both,
   as the market tables do. The first row saved for a week is the one every later opening of that week's issues
   shows, so a letter does not change when a lot is corrected afterwards; the computed day is shown with it.
   `ingest_writer`, `ai_reader`, viewers, accounts without a role and `anon` get no grant.
4. **The writer is given nothing about the portfolio** — not the two percentages either — and writes no sentence
   about it. **This departs from the owner's words** "the writer gets only my portfolio's and the benchmark's return
   in percent": the limit the owner set is kept and tightened (the writer gets less, never more), but the portfolio
   sentence is a plain line by code and not part of the letter's story. That is the owner's to choose; the
   alternative that follows the words exactly is the first one below.
5. **ADR-0102 is not changed.** With this decision the job gains no reading: it still reads only
   `portfolio.tracked_symbols`. Nothing in ADR-0102 is superseded, decision 1 and decision 4 stand as written, and
   this ADR carries no `supersedes` field.

## Alternatives considered

- **A saved row the job reads, so that the writer gets the two percentages** — the owner's words followed exactly.
  The site saves the same row when the owner presses Generate for a weekly issue or opens the Portfolio or Home page
  after the week is finished; `ingest_writer` gets `select` on that one table; the job gives the writer three facts.
  Not recommended, for its price: **a scheduled letter would almost never have the portfolio section** — it would
  need the owner on the site between 02:30 and 09:30 on Saturday morning, Tbilisi time — while a generated letter
  always could. It also adds a reading for the job: ADR-0102 decision 1 says the job "reads only" the tracked
  symbols, so this option supersedes that decision in part (the word "only"), decision 4 kept. The `supersedes`
  field would make the approval mark the whole of ADR-0102 superseded, so the option needs a new ADR that restates
  ADR-0102's four decisions with this one change. If the owner chooses it, that ADR is written before any build.
- **A database function that returns only two percentages to the job's role** (running with its owner's rights over
  `lots`, `sales` and the closes). Every scheduled letter would have its figures and the writer would get them. Not
  chosen: the time-weighted line with sales, several currencies and the blended benchmark exists only in TypeScript,
  so the function would be a second computation of the same figure in SQL — two figures for one thing that can drift
  apart, the fault this product was rebuilt to remove — and it would be code with full rights over the holdings. It
  too supersedes ADR-0102 decision 1 in part.
- **Reproducing the site's return math in the job (Python), with a grant on the portfolio tables.** Not chosen: the
  same "two computations of one figure" risk, and every lot, quantity and price paid on a runner of a public
  repository; it supersedes ADR-0102 decision 1.
- **The site passes the two numbers to the workflow as inputs.** Not chosen: a workflow's inputs are shown on its
  public run page (the reason ADR-0102 rejected tickers as an input).
- **No portfolio section at all.** The owner chose answer (a), not (c).

## Consequences

- + Every letter, scheduled or generated, shows the portfolio section when the owner opens it.
- + One computation: the two percentages are the site's own figures.
- + Nothing but the owner's account reads a holding, and nothing about the portfolio — not even a percentage —
  reaches the job, the runner, the writer or a log. ADR-0102 stands unchanged.
- − The portfolio line is a fixed sentence by code, not woven into the story, and the writer cannot relate the
  week's markets to the portfolio's result. It departs from the letter of the owner's words (decision 4).
- − The figures are computed when the issue is first opened, not when it is written: if the owner corrects a lot in
  between, the letter shows the corrected book. Once saved they do not change.
- − The issue stored by the job is not the whole letter: the portfolio line is joined to it on the page, and in the
  print, from the owner-only row.
- − The two percentages of each week stay in the database, readable by the owner only.

## Verification

- A database test (`tests/db/test_weekly_returns_access.py`, CI database): the owner inserts and reads a row;
  `ingest_writer`, `ai_reader`, a viewer, an account without a role and `anon` get no row and cannot insert; an
  update and a delete are refused for every role, the owner included; `ingest_writer` is still refused on
  `portfolio.lots`, `portfolio.sales`, `portfolio.portfolios` and `portfolio.watchlist`.
- The same test reads the table's columns from the catalogue and fails if there is any column beyond the week, the
  two figures, the time computed and the user id.
- A unit test on the site (`web/tests/weekly-portfolio.test.ts`): on one fixture portfolio with a sale inside the
  week and a holding in another currency, the saved two figures equal what the Portfolio page and Analytics show for
  the same week, to two decimals; the sentence shown holds those figures, their difference and no other number.
- A unit test of the job (`tests/test_weekly_facts.py`): the writer's files hold no word or number about the
  portfolio.
- [[SPEC-0020-weekly-letter]] AC-2003, AC-2004 and AC-2013 carry these checks; the migration is written with the
  plan, after the owner's decision on this ADR.
