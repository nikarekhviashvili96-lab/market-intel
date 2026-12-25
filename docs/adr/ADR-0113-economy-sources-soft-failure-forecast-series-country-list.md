---
id: ADR-0113
type: adr
title: Emerging Markets figures — a source's failure is a note and not a red run, IMF forecasts are registry series of their own, and the country list stays in the code
status: proposed
date: 2026-12-23
deciders: owner (`/approve`); proposed by Claude Fable 5.2
related:
  - "[[SPEC-0018-economy-emerging-markets]]"
  - "[[PLAN-0010-emerging-markets-figures]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[economy-central-asia-caucasus-sources]]"
  - "[[intent]]"
---

# ADR-0113: Emerging Markets figures — soft failures, forecast series, the country list

## Context

[[SPEC-0018-economy-emerging-markets]] §3 "Decisions the plan must record before building" asks for an ADR before
step B: "**The soft-failure class in the daily run** — which sources' failures are notes, the exit code, and what the
owner is told (REQ-1807, REQ-1820)". Two more choices of step B are hard to take back, so they are recorded here with
it, each on its own number so the owner can say no to one.

What the code does today (read on 2026-12-23, `main` at a3696a1):

- `ingest/__main__.py` runs every registry series of the FRED, Georgia, ECB and price sources. A failed series joins
  the list `failed` unless its error text starts with `fmp.PLAN_LIMIT` or `prices.SOFT_FAIL`, and the last line
  returns 1 when `failed` is not empty. So one unreachable outside source turns the daily prices run red and GitHub
  emails the owner. News, Radar and CFTC failures are already notes.
- `ingest/georgia.py` already stops asking one host after its first failed connection in a run (`_connect_guard`,
  for `pensions.ge` only).
- The database is append-only for every role ([[ADR-0101-data-and-access-model]]): `markets.observations` refuses
  UPDATE and DELETE by trigger, and no role may delete a row of `core.series` or `core.sources`. A value or a
  registry row, once on live, stays.
- `markets.observations` has no column that says "forecast". REQ-1805 requires that an IMF value for a year after
  the flag `LATEST_ACTUAL_ANNUAL_DATA` "is stored apart from actuals".
- `web/lib/economy/countries.ts` is a list in the code; [[intent]] §5 "Where a country lives" says: "Whether that
  list should be a table is a stage-3 question (an ADR)", and the file's own comment defers it to the phase that
  adds countries — this one.

## Decision

1. **The soft-failure class is a fixed list of source ids in the job's code.** The registry sources that
   [[PLAN-0010-emerging-markets-figures]] adds for S1 and S3–S9 (the IMF, the World Bank's data, the five national
   banks) are "economy sources". When a series of one of them fails because the source could not be reached or its
   answer was refused by the parser:
   - nothing from that answer is stored and its failed run record is written to `core.job_runs`, exactly as today;
   - the public log gets one line naming the source and the kind of error (no address with a query, no body text);
   - the series joins the run's **notes**, not `failed`: the exit code is 0 if nothing else failed;
   - the run's last lines count them: "economy sources: N ok, M unreachable: …", naming each.

   **Not soft, on purpose:** a database error while storing an economy series stays a hard failure (it is not the
   source's fault and may mean the whole run is unsound); FRED, the National Bank of Georgia, Geostat, the Pension
   Fund and the ECB keep today's behaviour — the Pension Fund's failing series are the owner's own open decision
   (D-096) and are not settled by this ADR. Step B2's five policy-rate pages join the same list when they are
   built (REQ-1820 names REQ-1807's note); no new ADR is needed for that.
2. **One wait limit per host.** Each request to an economy source waits at most 25 seconds (the limit the source
   check's probe used); after one failed connection to a host, the same host is not asked again in that run and its
   remaining series are recorded as failed with the reason "skipped, an earlier request could not connect". This is
   the existing `_connect_guard` made to cover the hosts of the economy sources.
3. **What the owner is told.** No email. The page shows every figure's period and the "stale" badge; the run's log
   names what was unreachable; the failed run records stay in the database for the owner. Whether a source that has
   failed for many days in a row should turn the run red is left as an open question of the plan — the spec marks
   "nobody is emailed" as Claude's hypothesis. **Answered by the owner on 2026-12-25** (the recommendation): notes
   only for the first month on live, then decided with the run logs in hand.
4. **An IMF forecast is a registry series of its own.** A World Economic Outlook value for a year after its
   country's and indicator's `LATEST_ACTUAL_ANNUAL_DATA` is stored under a series whose id, title and definition say
   "IMF forecast". No series ever holds both an actual and a forecast, so no page, chart or later AI text can read a
   forecast as an actual by mistake, and no new column or table is needed. The job reads the flag from each answer;
   a year at or before the flag is never written to a forecast series.
5. **The country list stays a list in the code.** A country is one entry of data in `web/lib/economy/`; the five new
   countries are five more entries. Which countries a reader is shown is worked out per request from what is stored
   and what that reader may see (REQ-1803), not from a stored list. No table is added.

## Alternatives considered

- **For 1 — a `soft` column on `core.sources`.** The class could be changed without a deploy. Not chosen: it needs a
  migration and a grant, the job would have to trust a flag anyone with database rights can flip, and changing which
  failures stay quiet should pass review and tests like code.
- **For 1 — an error-text prefix, as `prices.SOFT_FAIL` does.** Not chosen: every place that raises would have to
  remember the prefix, and one forgotten place turns the run red on a bank's bad day; a list of source ids covers
  every error of the source in one place, while the database-error exception is one explicit check.
- **For 1 — keep failures hard.** Not chosen: REQ-1807 requires that seven more outside hosts do not hold up the
  other countries or the Digest; the World Bank timed out on about half the requests from the owner's machine
  ([[economy-central-asia-caucasus-sources]] 2.3).
- **For 4 — a `forecast` column on `markets.observations`.** Not chosen: every reader of observations (the site's
  loaders, the closes function, the Digest's facts) would have to learn to filter it, and one that forgot would draw
  a forecast as an actual — the very fault REQ-1805 forbids.
- **For 4 — do not store forecasts; show none.** Not chosen: REQ-1804 lists the IMF's projections under "More data".
- **For 5 — a table `core.countries`.** A country could be added without a deploy. Not chosen now: seven entries;
  an entry also names tiles, charts and captions that are checked by the template's tests when they change; a table
  would add a read to every country page and a migration, access rules and tests of its own. It can still be done
  later — the entry's shape would be the table's.

## Consequences

- (+) A central bank's or the World Bank's bad day costs one stale badge, not a red run and a held-up Digest.
- (+) The Digest, FRED and Georgia behave exactly as before; `tests/test_ingest_main.py` proves "the same failure of
  a FRED series still exits 1" (AC-1808).
- (+) No schema change: the migration of the plan only inserts registry rows.
- (−) A source can disappear quietly: nobody is emailed. The log line and the badge are the only signals until the
  owner looks again after the first month on live (decision 3).
- (−) Ten more registry rows (two forecast series per country), and a forecast for a year that later becomes actual
  stays stored under the forecast series for ever (append-only). The page shows only forecast years from the current
  year on, so it is not drawn.
- (−) Adding or renaming a country needs a pull request.
- **Cannot be undone:** registry rows and stored values stay in the live database after a revert of the code
  (append-only, and the owner's rule "no delete"); they are then simply not shown.

## Verification

- `tests/test_ingest_main.py` "an economy source's failure is a note": one economy source cannot connect, one answers
  garbage → the others are stored, both are recorded as failed, both are named, the unreachable host is asked once,
  exit 0; the same failure of a FRED series → exit 1; a database error on an economy series → exit 1.
- `tests/test_economy_sources.py` "actual or forecast": every year after the flag goes to the forecast series, none
  at or before it.
- `web/tests/economy-template.test.tsx`: the five new entries are drawn by the same files; the template's code names
  no country.
