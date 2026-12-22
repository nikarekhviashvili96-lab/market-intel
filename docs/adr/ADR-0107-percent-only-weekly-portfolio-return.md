---
id: ADR-0107
type: adr
title: A percent-only reading of one portfolio's return for the Weekly letter — two percentages and a week, computed by the site, read by the job
status: proposed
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

So the job has no way to learn the two percentages, and the decision to make is how it gets them without reading a
holding.

## Decision

1. **The site computes, the job only reads the result.** The two returns for a finished week — the flagged
   portfolio's time-weighted return and its blended benchmark's return, Friday close to Friday close — are computed by
   the site's own existing code, under the owner's signed-in session, and saved as one row of a new table,
   `portfolio.weekly_returns`.
2. **What a row holds, and nothing else:** the week (its Friday's date), the portfolio's return in percent, the
   benchmark's return in percent, when it was computed, and the owner's user id (needed by the row-level rule). No
   portfolio name or id, no ticker, no weight, no quantity, no price and no amount of money.
3. **Who can do what.** The owner's account inserts and reads its own rows (the same `…_owner` rule as the other
   portfolio tables); rows are not changed afterwards — a later computation for the same week is a new row, and the
   newest one is used. `ingest_writer` gets `select` on this one table and nothing more. Viewers, accounts without a
   role, `anon` and `ai_reader` get nothing.
4. **When the site saves a row.** (a) When the owner presses Generate for a Weekly letter: the server route, already
   running as the owner, computes and saves the week's row before it starts the run. (b) When the owner opens the
   Portfolio or Home page after a week has ended and no row for that week exists. There is no third way: nothing
   computes the figures without the owner's session.
5. **What the job may read about the portfolio after this ADR:** `portfolio.tracked_symbols` (as before) and
   `portfolio.weekly_returns`. It still cannot read `watchlist`, `portfolios`, `lots` or `sales`. The Weekly's guard
   may use `tracked_symbols` and the registry names of those symbols — both already readable by the job — as a list
   of words the portfolio section must not contain; it keeps the list in memory, writes it to no file, log or stored
   record (ADR-0102 decision 4), and reads nothing new for it.
6. **This does not reopen ADR-0102.** No rule on the three portfolio tables or on `sales` changes, and no role gains
   a reading of a holding. It adds one object beside the view that decision 1 names. Because decision 1 says the job
   "reads only" that view, accepting this ADR is the owner's explicit yes to this one addition; nothing in ADR-0102
   is superseded.

## Alternatives considered

- **A database function that returns only two percentages to the job's role** (a function running with its owner's
  rights over `lots`, `sales` and the closes). The scheduled letter would always have its figures. Not chosen: the
  time-weighted line with sales, several currencies and the blended benchmark exists only in TypeScript, so the
  function would be a second computation of the same figure in SQL — two figures for one thing that can drift apart,
  the fault this product was rebuilt to remove — and it would be code with full rights over the holdings, where a
  mistake in what it returns exposes them.
- **Reproducing the site's return math in the job (Python), with a grant on the portfolio tables.** Not chosen: it
  has the same "two computations of one figure" risk, and it would put every lot, quantity and price paid on a
  runner of a public repository; it would have to supersede ADR-0102 decision 1.
- **No stored result: the site passes the two numbers to the workflow as inputs.** Not chosen: a workflow's inputs
  are shown on its public run page (the reason ADR-0102 rejected tickers as an input).
- **No portfolio section at all.** The owner chose answer (a), not (c).

## Consequences

- + One computation: the letter's two percentages are the site's own figures, not a copy of the math.
- + Nothing but the owner's account ever reads a holding; what leaves the owner's session is two percentages and a
  date, readable by the job and given to the writer.
- + Small to build and to undo: one table, one grant, one save step; removing the grant turns the section off.
- − **A scheduled Saturday letter has the portfolio section only if the owner's session saved that week's row
  first** — that is, if the owner opened the Portfolio or Home page between Friday's closes being stored (about
  22:30 UTC) and 05:30 UTC on Saturday. Otherwise the scheduled issue says "Portfolio: not in this issue — the
  week's two figures were not computed yet", and a generated issue for the same week has them. If the owner finds
  this too weak, the database-function alternative is the one that fixes it, at the costs named above.
- − The two percentages of each week stay in the database (owner and job can read them). They are returns, not
  amounts; a series of them still says something about the portfolio.
- − The job's role reads one more object in schema `portfolio`.

## Verification

- A database test (`tests/db/test_weekly_returns_access.py`, CI database): `ingest_writer` reads a row of
  `portfolio.weekly_returns` and is refused on `portfolio.lots`, `portfolio.sales`, `portfolio.portfolios` and
  `portfolio.watchlist`; a viewer, an account without a role, `anon` and `ai_reader` get no row of the new table;
  only the owner can insert, and nobody can update a row.
- The same test reads the table's columns from the catalogue and fails if there is any column beyond the week, the
  two figures, the time computed and the user id.
- A unit test on the site (`web/tests/weekly-portfolio.test.ts`): on one fixture portfolio with a sale inside the
  week and a holding in another currency, the saved two figures equal what the Portfolio page and Analytics show for
  the same week, to two decimals.
- [[SPEC-0020-weekly-letter]] AC-2003, AC-2004 and AC-2013 carry these checks; the migration is written with the
  plan, after the owner's decision on this ADR.
