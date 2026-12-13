# Fewer reads per request (Phase 1b) — 2026-12-13

D-084, SPEC-0016 REQ-1602, REQ-1605, REQ-1606 / AC-1604. Branch `design-p1b-reads`; **nothing here is deployed**. The
numbers come from the production build on the owner's machine against the fake Supabase (40 ms per call, the Yahoo
stand-in 300 ms more), the same script as [Phase 0](2026-12-13-speed-after.md):

```bash
cd web
SPEED=1 SPEED_LABEL=p1b-after FAKE_LATENCY_MS=40 FAKE_YAHOO_MS=300 timeout 900 npm run e2e -- speed
node scripts/speed-table.mjs ../docs/perf/data/speed-p1b-before.json ../docs/perf/data/speed-p1b-after.json
```

## Calls per request, before → after

One plain request for the page's HTML, counted by the fake per table (`/__fake/counts` now also returns `detail`: every
call as `schema.table [filters] +offset`; raw lists in [data/speed-p1b-before.json](data/speed-p1b-before.json) and
[data/speed-p1b-after.json](data/speed-p1b-after.json)). The count is exact and does not depend on the machine.

| Page | Data calls | Tables whose calls changed | Unchanged (calls) |
|---|---|---|---|
| Overview | 34 → 11 | `core.last_success` 2 → 1; `core.sources` 2 → 1; `markets.observations_latest` 25 → 4 | `core.rpc/app_role` 1, `core.run_status` 1, `core.series` 1, `markets.digests` 1, `markets.feed_items` 1 |
| US Economy | 8 → 5 | `markets.observations_latest` 5 → 2 | `core.rpc/app_role` 1, `core.series` 1, `core.sources` 1 |
| Georgia | 22 → 16 | `core.sources` 2 → 1; `markets.observations_latest` 15 → 10 | `core.last_success` 1, `core.rpc/app_role` 1, `core.run_status` 1, `core.series` 1, `markets.feed_items` 1 |
| News | 14 → 8 | `core.sources` 2 → 1; `markets.observations_latest` 6 → 1 | `core.last_success` 1, `core.rpc/app_role` 1, `core.run_status` 1, `core.series` 1, `markets.feed_items` 1, `markets.news_sentiment` 1 |
| Radar | 5 → 5 | — | `core.last_success` 1, `core.rpc/app_role` 1, `core.run_status` 1, `core.sources` 1, `markets.feed_items` 1 |
| Digest | 2 → 2 | — | `core.rpc/app_role` 1, `markets.digests` 1 |
| Company (MSFT) | 23 → 17 | `markets.observations_latest` 12 → 6 | `core.rpc/app_role` 1, `core.series` 2, `markets.news_sentiment` 1, `markets.quotes_latest` 2, `portfolio.lots` 2, `portfolio.portfolios` 1, `portfolio.watchlist` 1, `portfolio.watchlists` 1 |
| Series (DGS10) | 7 → 7 | — (its three pages are now asked 1 + 2 side by side instead of one after another) | `core.rpc/app_role` 1, `core.run_status` 1, `core.series` 1, `core.sources` 1, `markets.observations_latest` 3 |
| Watchlist | 15 → 9 | `markets.observations_latest` 10 → 4 | `core.rpc/app_role` 1, `core.series` 1, `markets.quotes_latest` 1, `portfolio.watchlist` 1, `portfolio.watchlists` 1 |
| Portfolios | 54 → 41 | `markets.observations_latest` 48 → 35 | `core.rpc/app_role` 1, `core.series` 1, `markets.quotes_latest` 1, `portfolio.asset_classes` 1, `portfolio.lots` 1, `portfolio.portfolios` 1 |
| Analytics | 60 → 49 | `markets.observations_latest` 51 → 40 | `core.rpc/app_role` 1, `core.series` 1, `markets.quotes_latest` 1, `portfolio.asset_classes` 1, `portfolio.ips` 1, `portfolio.ips_ranges` 1, `portfolio.lots` 1, `portfolio.portfolios` 1, `portfolio.targets` 1 |
| Factsheet | 60 → 55 | `markets.observations_latest` 51 → 46 | the same nine as Analytics |

Each page also makes one auth call (the session check), unchanged.

**Where the calls came from.** On every page almost all of them were `markets.observations_latest`: one query per
series (`series_id in (one id)`), and for a long history two more pages of 1000 rows after it, one after another.

**What was changed** (no cache between requests, no new database object, no service key):

- `readObservations` (`web/lib/load-many.ts`) reads all series of a window in one query. The first page asks the
  exact row count; if there is more than one page, the rest are asked side by side (`web/lib/paged.ts`). A long window
  is split into groups of series sized so one query spans about 10,000 rows at most. The rows are checked against the
  count; a read that does not add up is repeated page by page. `web/tests/paged.test.ts` proves no row is lost with
  more rows than one page (2,537 rows; exact page boundaries; a server that answers fewer rows than asked; rows that
  arrive mid-read; twelve series in one query).
- A benchmark ETF that is also a holding was read twice (as a holding and as a benchmark); it is read once now.
- `core.sources` and `core.last_success` were read twice on a page by two loaders; once per request now.
- The fake now answers at most 1000 rows per request, as the real data API does, so a read that forgets to page
  shows as a wrong figure in the browser tests.

**Why Portfolios, Analytics and Factsheet are still at 41–55.** The data API answers at most 1000 rows per request
(`max_rows`, Supabase's default). These pages read 5–10 years of daily closes for 14–17 series — 35,000 to 46,000 rows
— so they need at least that many thousands of rows' worth of calls however the queries are grouped. Batching removed
the per-series overhead and the double reads, nothing more. On production the Overview will also need about 7 calls,
not 4: the fake has data for only some of its series (19 daily series × about 280 rows is about 5,300 rows).

### Proposals — not built (each needs the owner's decision)

1. **A database function that returns closes as one answer**, e.g. `markets.closes(ids text[], since date)` returning
   one JSON object `{series_id: [[date, value], …]}`. A single value is not cut at 1000 rows, so Portfolios and
   Analytics would make about 10 calls instead of 41–55. It must run with the caller's rights so row-level security
   still decides what a viewer sees. A migration and an ADR; the right fix for these three pages.
2. **Raise `max_rows`** in the Supabase project's API settings (for example to 10,000): no code change — the reader
   already follows the page length the server really uses — and the three pages drop to about 12–15 calls. A project
   setting only the owner can change; larger answers per call.
3. **One query for several windows** with PostgREST's `or=(and(…),and(…))` filter: Georgia's five windows would
   become one read (16 → about 12). Not done because it could not be tried against the real data API from here.
4. The cache of ADR-0104 (Phase 1c) removes most of these reads on a warm visit whichever of the above is chosen.

## Timings, before → after — read with care

**The before and after timings below are not a clean comparison.** While measuring, the fake Supabase itself turned
out to be a large part of the lab time: it re-read the `in (…)` list for every row of its table on every call. With
one id per call (the old code) that cost was hidden in every number measured so far, Phase 0's included; with many
ids per call it grew, and the first after-run came out *slower* (Analytics 2388 ms LCP,
[data/speed-p1b-after-slowfake.json](data/speed-p1b-after-slowfake.json)). The fake now reads the list once per call.
The after-column was measured with the corrected fake, the before-column with the old one.

Phone profile (375 px, 4G-like, 4× slower CPU), warm visit:

| Page | TTFB, ms | LCP, ms | Data on screen, ms | INP, ms |
|---|---|---|---|---|
| Overview | 151 → 151 | 664 → 880 | 811 → 952 | 32 → 32 |
| US Economy | 151 → 151 | 548 → 324 | 652 → 441 | 24 → 24 |
| Georgia | 151 → 151 | 348 → 296 | 761 → 670 | 24 → 24 |
| News | 151 → 151 | 248 → 660 | 624 → 702 | 32 → 32 |
| Radar | 151 → 151 | 284 → 312 | 665 → 700 | 24 → 24 |
| Digest | 151 → 151 | 360 → 264 | 439 → 663 | 32 → 24 |
| Company (MSFT) | 151 → 151 | 876 → 784 | 984 → 984 | 88 → 264 |
| Series (DGS10) | 151 → 151 | 592 → 352 | 791 → 478 | 104 → 160 |
| Watchlist | 151 → 151 | 328 → 324 | 800 → 764 | 40 → 56 |
| Portfolios | 151 → 151 | 2376 → 1872 | 2428 → 2055 | 32 → 56 |
| Analytics | 151 → 151 | 1220 → 892 | 1340 → 1147 | 48 → 48 |
| Factsheet | 151 → 151 | 1180 → 604 | 1241 → 756 | 32 → 16 |

Desktop (1440 px, no throttle), warm visit: Overview 456 → 436 ms LCP, Portfolios 1152 → 620, Analytics 1128 → 564,
Factsheet 1144 → 612; the other pages within 30 ms of before. Full tables: run the second command above.

**The clean comparison, same fake, same hour** (old read code against new read code, both with the corrected fake;
phone profile, five warm visits each; [data/ab/ab-oldcode-fixedfake.json](data/ab/ab-oldcode-fixedfake.json),
[data/ab/ab-newcode-fixedfake.json](data/ab/ab-newcode-fixedfake.json)):

| Page | LCP old code, ms | LCP new code, ms | Data on screen old, ms | Data on screen new, ms |
|---|---|---|---|---|
| Analytics | 776–848 (median 792) | 688–964 (median 764) | 936–1060 (median 996) | 903–1006 (median 954) |
| Factsheet | 716–900 (median 784) | 740–792 (median 748) | 836–954 (median 900) | 858–913 (median 889) |

So, plainly: **the batching cut the number of calls, and in the lab it did not make these pages measurably faster or
slower.** Most of the drop in the big table (1220 → 892, 2376 → 1872) is the fake's own correction. The lab charges a
flat 40 ms per call with all calls running at once, so it cannot show what fewer calls are worth on the real database
(fewer connections, fewer permission checks, less work per request); that can only be seen on production — Vercel
Speed Insights, once switched on.

Not measured on the real database: a batched query with a deep page (`offset` up to about 9,000) makes Postgres skip
the rows before it; the groups are capped at about 10,000 rows for that reason. The exact count is one more pass over
the same rows, once per query.

## The Analytics and Factsheet "slowdown" of Phase 0: measurement noise

Phase 0 reported Analytics 1232 → 1748 ms LCP and Factsheet 1200 → 1484 ms. A/B on this machine: the code before
Phase 0 (`31bcb52`) against `main` after it (`0d427f0`), each in its own folder with its own packages, three runs
each, alternating old/new, five warm phone visits per page per run ([data/ab/](data/ab/)):

| Run | Analytics LCP, old | Analytics LCP, new | Factsheet LCP, old | Factsheet LCP, new |
|---|---|---|---|---|
| 1 | 1344–1572 | 1204–1320 | 1224–1292 | 1076–1328 |
| 2 | 1216–1324 | 1232–1260 | 1208–1280 | 1108–1436 |
| 3 | 1380–1672 | 1940–2516 | 1472–1800 | 1736–3388 |
| median of 15 | 1376 | 1260 | 1276 | 1328 |

- In runs 1 and 2 the Phase 0 code is as fast as the code before it, or slightly faster.
- In run 3 **both** got slower — the old code too (Analytics up to 1672, Factsheet up to 1800) — and the new code more
  so. The machine was busier then (files were being edited and scripts run beside it); the code was the same as in
  runs 1 and 2. A whole run moves by 300–900 ms with the machine's load.
- The first speed run of this phase measured Analytics on unchanged `main` at 1220 ms and Factsheet at 1180 ms — the
  same as Phase 0's *before* numbers (1232, 1200).

Conclusion: no regression in the Phase 0 changes to these pages; the 1748 and 1484 were runs on a busier machine.
Nothing was changed for it. What is not proven: which of the four Phase 0 changes costs or saves how much — they were
not separated, because together they show no loss.

## Yahoo warm-up on page open (REQ-1605)

The Watchlist and Portfolios pages no longer start a Yahoo session when they open. The ticker search still starts one
while the owner types, so the Watchlist's Add finds it ready (`web/e2e/watchlist-add.spec.ts` passes). The Portfolios
page adds a lot through a plain ticker field without the search: the first lot of a ticker new to the site, on a
server instance with no session yet, now waits for the session inside the Add (two Yahoo round trips, about half a
second by the 2026-12-11 measurements) — then the session is kept for an hour.

`web/e2e/outside-calls.spec.ts` (AC-1604): the company page asks Yahoo on its first open and makes 0 outside calls on
the second; Overview, US Economy, Georgia, News, Radar, Digest, Series, Watchlist, Portfolios, Analytics and
Factsheet open with 0 outside calls. Not covered: the Analytics tabs other than the first — Exposures and Performance
read Yahoo profiles and Kenneth French's factor files on their first open (kept in memory afterwards).

## Misses against the budget (TTFB < 400 ms, LCP < 2.0 s phone 4G, INP < 200 ms, JS < 200 KB gzip)

1. **Company page, phone: INP 264 ms** for the chart-range tap (224 ms in the first after-run; 88 ms before, 104 ms
   in Phase 0). Above the budget in both runs of this phase. Nothing in this phase changed that page's browser code;
   **the cause is not established** — it may be the machine's load this evening, it may be real.
2. **Portfolios, phone: 1872 ms LCP, data on screen after 2055 ms** — under the LCP budget only with the corrected
   fake, and by little. Still 41 calls and about 35,000 rows per request.
3. **Live production: not measured** (the pages need the owner's login). No lab number here is a production number.
4. **Total JavaScript downloaded per page**: 228–371 KB on every page but Login, unchanged (first-load JavaScript, the
   number the build check holds, is under 200 KB on every page — `web/e2e/js-budget.spec.ts`).
5. **TTFB on a cold function** (5–7.7 s seen on live in Phase 0): not touched.
6. Series page, phone: INP 160 ms (104 before) — inside the budget, near it.
7. The Watchlist's Add on the phone: 152 ms INP, row on screen after 263 ms (64 and 148 before; 136 and 265 in
   Phase 0) — inside the budget.

Inside the budget in this lab run: TTFB everywhere (151 ms phone, 56–62 ms desktop), LCP on every page.

## Browser tests in CI

The `e2e` gate (`tools/gates/gates.toml`) is switched on with the owner's yes of 2026-12-13: `bash scripts/e2e.sh`
runs every browser check, the page-JavaScript budget among them, in CI and in a full `gate.py` run; a commit does not
run it. CI installs Playwright's Chromium (`scripts/setup_web.sh --browsers`). **Not verified: the CI run itself** —
nothing was pushed. Unknown until it runs: how long the job takes with the browser checks (its limit is 30 minutes;
locally they take about 7 minutes and the drill 5–14), and whether any layout check behaves differently on Linux.

## Not done, not verified

- Nothing was tried against the real Supabase data API: the exact-count header and the grouped `in (…)` reads are
  standard, but only the fake and the unit tests have answered them.
- The before-timings were not re-measured with the corrected fake for every page (only Analytics and Factsheet, in
  the clean comparison above).
- No drill case was added for the `e2e` gate: `tools/gates/drill.py` was outside this change's permission.
