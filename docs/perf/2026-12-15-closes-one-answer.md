# Closes in one database answer — database calls per page, before and after (night N4, 2026-12-16)

Measured on the night of 2026-12-15/16 for ADR-0106 (`docs/adr/ADR-0106-closes-in-one-answer.md`), on branch
`night-n4-closes` (draft PR #119), when the ADR was still proposed and nothing was merged or applied. The owner
accepted the ADR on 2026-12-20; #119 was then split into the decision (PR #123), the migration (PR #124) and the code
pull request that carries this note. The numbers below are that night's and were not measured again.

## What was measured, and how

The number of calls to the data API that one plain request for a page's HTML causes, counted by the fake Supabase
(`/__fake/counts`, the counter of `web/e2e/speed.spec.ts`) against the production build. The count is exact and does
not depend on the machine. No timing was measured: the machine was slow and short on memory this night.

- "Before" is this same branch with the switch off (`CLOSES_RPC=off`): the paged reads of
  `markets.observations_latest`, as on `main` plus tonight's cache work. "After" is the switch on (the branch's
  default): one call to `markets.closes` per group of up to 40 series.
- Each page was asked twice in a fresh run: the first request (nothing in the cross-request cache of ADR-0104) and a
  second one. The Markets pages are served from that cache on the second request; the portfolio pages are not cached,
  so both requests cost the same.

```bash
cd web
CLOSES_RPC=off npm run e2e -- e2e/closes-calls.spec    # before → test-results/closes-calls-off.json
npm run e2e -- e2e/closes-calls.spec                   # after  → test-results/closes-calls-on.json
```

Raw lists, every call as `schema.table [filters] +offset`: [data/closes-calls-off.json](data/closes-calls-off.json),
[data/closes-calls-on.json](data/closes-calls-on.json). Each page also makes one auth call (the session check),
unchanged and not counted here.

## Data calls per request

| Page | Before: first / second | After: first / second | Reads of closes, before → after |
|---|---|---|---|
| Today | 12 / 12 | 7 / 7 | 7 pages of `observations_latest` → 2 × `markets.closes` |
| Overview | 13 / 1 | 13 / 1 | unchanged (cached reader, keeps `as_of`) |
| US Economy | 5 / 1 | 5 / 1 | unchanged |
| Georgia | 16 / 1 | 16 / 1 | unchanged |
| News | 8 / 2 | 8 / 2 | unchanged |
| Radar | 5 / 1 | 5 / 1 | unchanged |
| Digest | 2 / 1 | 2 / 1 | unchanged |
| Series (DGS10) | 7 / 1 | 7 / 1 | unchanged |
| Company (MSFT) | 17 / 17 | 13 / 13 | 6 → 2 |
| Watchlist | 9 / 9 | 7 / 7 | 4 → 2 |
| **Portfolios** | **41 / 41** | **9 / 9** | 35 → 3 |
| **Analytics** | **51 / 51** | **14 / 14** | 41 → 3, plus 1 read of `observations_latest` (monthly CPI, one series, left as it was) |
| **Factsheet** | **55 / 55** | **12 / 12** | 46 → 3 |

The three calls on the portfolio pages are the three places that read closes, each asking all its series at once:
the holdings, the benchmark ETFs with the risk-free rate, and the currency rates. They could become one call if the
loaders were joined; that was not done — it would change the loaders' shape, not only the reader.

Today, the Company page and the Watchlist gain as well because they use the same instrument loader
(`loadInstruments` in `web/lib/load-portfolio.ts`).

## What was checked

- `web/e2e/closes-calls.spec.ts` (new, runs in the normal browser suite): with the switch on, the three portfolio
  pages call `markets.closes`, ask no later page of `observations_latest` and make at most 20 data calls; with the
  switch off, nothing calls the function. Passed both ways.
- `web/tests/closes.test.ts`: the reader gives the same points through the function and through the paged reads for
  twelve series over 8,400 rows; the parser refuses a malformed answer.
- `web/e2e/portfolio.spec.ts`, "Portfolios at 375 px" and "at 1440 px" (figures, weights, the pound holding, the
  chart's lines), run after the counting check: passed with the switch on and with it off.
- The whole of `web/e2e/portfolio.spec.ts` with the switch on, twice: 7 of 8 passed the second time (Watchlist,
  Analytics and the Overview logos at both widths, Portfolios at 1440 px). **"Portfolios at 375 px" ran out of its
  30-second limit in both of those full runs**, as the first request for that page after the server started. The
  same four tests (Watchlist and Portfolios, both widths) were then run alone on a freshly started server, each way:
  all four passed with the switch off (Portfolios at 375 px in 17.4 s) and with it on (16.1 s). So on this machine
  that test sits near its limit on either path and went over it while the machine was busier; no difference between
  the two paths was seen. **A full green run of the spec with the switch on was not obtained locally** — the CI run on
  the pull request is the proof still owed.
- `web/e2e/analytics-tabs.spec.ts` with the switch on: its four checks passed (three more are measurement-only and
  skip themselves).

## Not measured, not verified

- **The real data API and the real database were not tried.** The fake answers the function as the migration is
  written; whether PostgREST returns one JSON value of about 1 MB without cutting it, how long Postgres needs to build
  it, and whether any response-size limit applies on the free plan are open (ADR-0106, Verification).
- **The database tests** (`tests/db/test_closes.py`: each role against the view row for row, the limits) run only in
  CI on a pull request; they were written from the existing ones and not run.
- **No timings.** Fewer calls in the lab did not make these pages measurably faster on 2026-12-13
  (docs/perf/2026-12-13-reads-before-after.md: the fake charges a flat wait per call, all at once), so no speed claim
  is made here — only the call counts.
- The full browser suite was not run locally; see the night report for which spec files were.

## The probe against the real project — 2026-12-20

ADR-0106's Verification, step 3 of its order. The ADR is accepted and is not edited; its probe's result is recorded
here and in `docs/domain/supabase-free-plan.md`. Run by the owner in their own terminal on 2026-12-20 with
`web/scripts/probe-closes.mjs` (read-only), after the migration was applied (PR #124, the `migrate` run of
2026-12-20 green). The figures are the script's printed output as the owner sent it.

- **Asked:** 21 series since 2016-12-20 — 9 tickers from the lots, the 11 benchmark ETFs, the risk-free rate (the
  currency-rate series are not in the probe's list).
- **`markets.closes`, as the owner:** 1 call, HTTP 200, **1,258.7 KB** as received (after decompression),
  **1,691 ms**.
- **The paged read of the same series, as today:** 53 calls, 3,624.4 KB in all, 37,014 ms in all. The script sends
  these one after another so each can be timed; the site sends its pages side by side, so 37 seconds is **not** what
  a page waits today and the two times are not a before-and-after of page speed.
- **No point missing:** 52,137 points in the paged read; in the one answer 0 missing, 0 extra, 0 with a different
  value.

What this settles, of the three things ADR-0106 point 5 listed as not verified: the data API returned one JSON value
of about 1.26 MB whole (the row limit did not cut its inside); no response-size limit stopped it; the database and
the data API together needed 1.7 seconds, against the documented 8-second limit of a logged-in account's statement.
The computed size (0.8–1.1 MB for 35,000–46,000 points) was a little low because the real request held 52,137
points: about 24.7 bytes a point, as computed.

**Still owed — the viewer check.** The owner had no viewer account at hand and skipped it (the script's last line:
"PROBE: CLEAN for the owner — the VIEWER check was skipped and is still owed"). The owner's decision, 2026-12-20:
this is clean enough to merge the code, because `tests/db/test_closes.py` proves in CI, against the real policies on
a test database, that a viewer gets only shareable series and never an owner-only ticker. Not verified on the real
project: the same call as a real viewer account (tasks/todo.md, D-091). One measurement, one day, one network: no
claim about the time on other days.
