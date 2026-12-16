# Analytics tabs switch in the browser (night N2) — 2026-12-15

Branch `night-n2-tabs`; **nothing here is deployed**. Before: every click on an Analytics tab ran the whole page again
on the server. After: Overview, Risk, Scenarios and Planning come with the page and a click asks the server for nothing;
Performance and Exposures ask for their own block once, the first time they are opened in a page view.

## Method

`web/e2e/analytics-tabs.spec.ts`, the test "measure: click-to-content of every tab", run on request:

```bash
cd web
N2_PHASE=before npm run e2e -- analytics-tabs.spec   # on the code as it was (commit 08b83ca)
N2_PHASE=after  npm run e2e -- analytics-tabs.spec   # on this branch
```

The production build on the owner's machine against the test backend (the fake Supabase, no added latency), Chromium,
at 375 px and 1440 px. One page view, five rounds over the six tabs (30 clicks). For each click: the time from the click
to the moment the tab's own first card is visible (measured from the test process, so it includes a few milliseconds of
the test tool's own overhead), and the number of requests to the site's own address that are not static files
(`/_next/static/…`, images, fonts). "By address" is the time from opening the tab's address to its first card, five
times, median. The raw tables and every tab's full text are in `web/.tmp/night/n2/` (`measure-*.json`, `texts-*.json`;
that folder is not in git).

## Requests to the server per click — exact, does not depend on the machine

| Tab | Before (5 clicks) | After (5 clicks) |
|---|---|---|
| Overview | 1, 1, 1, 1, 1 | 0, 0, 0, 0, 0 |
| Risk | 1, 1, 1, 1, 1 | 0, 0, 0, 0, 0 |
| Scenarios | 1, 1, 1, 1, 1 | 0, 0, 0, 0, 0 |
| Planning | 1, 1, 1, 1, 1 | 0, 0, 0, 0, 0 |
| Performance | 1, 1, 1, 1, 1 | 1, 0, 0, 0, 0 |
| Exposures | 1, 1, 1, 1, 1 | 1, 0, 0, 0, 0 |

Before, each of those requests ran the whole page (about 49 database calls, `2026-12-13-reads-before-after.md`). After,
the one request of Performance or Exposures reads and computes that block only. The same at both widths (at 375 px; the
1440 px figures of the after-run are in the raw file).

## Click-to-content, before (median of 5, ms)

| Tab | 375 px | 1440 px | By address, 375 px | By address, 1440 px |
|---|---|---|---|---|
| Overview | 174 | 172 | 407 | 391 |
| Performance | 281 | 274 | 401 | 366 |
| Risk | 223 | 210 | 404 | 447 |
| Exposures | 173 | 170 | 371 | 345 |
| Scenarios | 243 | 150 | 373 | 351 |
| Planning | 268 | 321 | 437 | 417 |

These are with a test backend that answers at once: on the live site every database call adds its own network time, so
the before-figures there are larger and the gain from asking nothing is larger too.

## Click-to-content, after — NOT measured under comparable conditions

The after-runs were made while the machine was heavily loaded by other work of the same night (other builds and browser
runs): in the same run a plain page load took 4–18 seconds instead of the 0.4 second of the before-run, a unit-test run
could not even start its workers. The times of that run say nothing about the change and are not put beside the
before-figures here; they are in `web/.tmp/night/n2/measure-after-*.json` for the record. What that run does show
reliably is the request count above. **To do on a quiet machine:** run the two commands again (the before-run needs a
checkout of `08b83ca`) and fill this table.

### A second after-run (2026-12-16, 01:45, on merged `5bbf82e`) — still a loaded machine

The machine was still slow: a page opened by its address took 1.3–2.9 s in this run against 0.4 s in the before-run, so
these are an upper bound, not a fair comparison. Median of 5 clicks, ms; in brackets the first click.

| Tab | 375 px | 1440 px |
|---|---|---|
| Overview | 219 (221) | 141 (155) |
| Performance | 160 (1124 — the one load) | 105 (1085 — the one load) |
| Risk | 438 (711) | 267 (504) |
| Exposures | 145 (1058 — the one load) | 80 (1051 — the one load) |
| Scenarios | 124 (155) | 56 (54) |
| Planning | 424 (501) | 239 (370) |

What it shows: even on a machine three times slower than in the before-run, a switch between tabs costs about what a
full server round trip cost before in the lab, where the test backend answers at once. The gain the owner will feel is
on the live site, where the before-click ran the whole page with its database calls and the after-click asks nothing —
that was **not measured on live**.

## The numbers on the page did not change

The same test records the full text of the page for each of the six tabs opened by its address, before and after, at
both widths; the test "every tab's text is the text recorded before it" compares them character for character (the
tab row's scroll arrows aside): equal for all six tabs at 375 px and 1440 px. A second test compares each tab's text
after an in-browser switch with the same tab opened by its address.

## Not measured

- Nothing on the live site (real network, real database).
- The size and time of the first response now that it carries four tabs instead of one: not measured (see above — no
  quiet machine). The four tabs were already computed on every request before the change (one `computeAnalytics` call
  serves them all); what is new in the first response is the drawing of the three tabs that are not open and the
  Planning tab's own three small reads.
- Opening Performance by its address now reads the portfolio twice (the page's five years and the block's ten), started
  side by side: its time by address is not measured.
