# URL-state inventory (Phase 2) — 2026-12-13

D-079, SPEC-0016 REQ-1621 / AC-1621 / M-1604. Branch `design-p2-nav`; **nothing here is deployed**. REQ-1621 asks for
the list of every control that changes what a page shows — tab, filter, range, period, sort, pager — with its file and
its address key, before the build; the browser test `web/e2e/url-state.spec.ts` runs over this list by the row number.

How to read the table:

- **Key** — the word in the address (`?key=value`). The default value is left out of the address.
- **History** — *push*: the change adds a history entry, so Back returns to the previous choice (tabs, filters,
  pagers). *replace*: the change rewrites the current entry, so Back leaves the page and coming back restores the choice
  (chart ranges, table sorts, an open row).
- **Where the data is** — *server*: the page is read again for the new address (it was so before this phase).
  *browser*: the data is already in the browser; the address is changed with the browser's History API
  (`web/lib/use-url-state.ts`) and nothing is asked from the server — the test fails if a page request goes out.
- **Was** — *already*: in the address before this phase. *new*: was component state, lost on Back, until this phase.

A wrong value in the address reads as the default (`pick` in `web/lib/url-state.ts`, and each page's own parser for the
server keys); the test opens every row with a nonsense value and expects the default view and HTTP 200.

| # | Page | Control | File (under `web/`) | Key | Default | History | Data | Was |
|---|---|---|---|---|---|---|---|---|
| 1 | Radar | Institutions (multi-select) | `app/components/RadarFilters.tsx`, `lib/radar-query.ts` | `i` | all | push | server | already |
| 2 | Radar | Themes (multi-select) | `app/components/RadarFilters.tsx`, `lib/radar-query.ts` | `t` | all | push | server | already |
| 3 | Radar | Type | `app/components/RadarBar.tsx` | `type` | all types | push | server | already |
| 4 | Radar | Date range | `app/components/RadarBar.tsx` | `range` | `all` | push | server | already |
| 5 | Radar | Sort (newest / by institution) | `app/components/RadarBar.tsx` | `sort` | newest | replace | server | already; was push, now replace |
| 6 | Radar | Pager | `app/components/Pager.tsx`, `app/markets/radar/page.tsx` | `page` | 1 | push | server | already |
| 7 | News | Region (Global / Georgia / AI) | `app/components/RegionToggle.tsx`, `lib/news-regions.ts` | `region` | global | push | server | already |
| 8 | News | Topic chips | `app/components/FeedCards.tsx` (`Chips`), `app/markets/news/page.tsx` | `c` | all | push | server | already |
| 9 | News | Donut: category / sentiment | `app/markets/news/page.tsx` | `d` | category | push | server | already |
| 10 | News | Pager | `app/components/Pager.tsx`, `app/markets/news/page.tsx` | `page` | 1 | push | server | already |
| 11 | Digest | Day (the archive list) — **removed 2026-12-27** by the owner's order: the archive is gone and `date` selects nothing; an address with it shows the newest digest (`web/e2e/digest.spec.ts`) | `app/markets/digest/page.tsx` | `date` | the newest | — | — | removed |
| 12 | Series | Chart range 1Y / 5Y / 10Y | `app/components/SeriesView.tsx` | `range` | `1Y` | replace | browser | new |
| 13 | Company | Price chart range (8 ranges) | `app/company/[symbol]/PriceChart.tsx` | `range` | `1D` | replace | browser | new |
| 14 | Company | Price chart currency (own / USD) | `app/company/[symbol]/PriceChart.tsx` | `ccy` | own (`local`) | replace | browser | new |
| 15 | Company | Financials: annual / quarterly | `app/company/[symbol]/FinancialBars.tsx` | `fin` | `annual` (quarterly when no annual figures) | replace | browser | new |
| 16 | Watchlist | List picker | `app/portfolio/WatchlistBar.tsx` | `list` | General | push | server | already |
| 17 | Portfolios | Portfolio picker | `app/portfolio/portfolios/PortfolioBar.tsx` | `p` | the first | push | server | already |
| 18 | Portfolios | Performance view (Tickers / All / Portfolio) | `app/portfolio/portfolios/PerformanceChart.tsx` | `view` | `Portfolio` | replace | browser | new |
| 19 | Portfolios | Performance period (1M … 10Y) | `app/portfolio/portfolios/PerformanceChart.tsx` | `period` | `1Y` | replace | browser | new |
| 20 | Portfolios | Benchmark chart period | `app/portfolio/portfolios/BenchmarkChart.tsx` | `bm` | `1Y` | replace | browser | new |
| 21 | Portfolios | Holdings: which holding's lots are open | `app/portfolio/portfolios/HoldingsTable.tsx` | `lots` | none | replace | browser | new |
| 22 | Analytics | Portfolio picker | `app/portfolio/analytics/Controls.tsx` (`Picker`) | `p` | none ("choose a portfolio") | push | server | already |
| 23 | Analytics | Window 1Y / 3Y / 5Y | `app/portfolio/analytics/Controls.tsx` (`Picker`) | `w` | `1Y` | push | server | already |
| 24 | Analytics | Tabs (Overview … Planning) | `app/portfolio/analytics/Tabs.tsx` | `tab` | `overview` | push | server | already |
| 25 | Analytics | Benchmark weights | `app/portfolio/analytics/Batch2.tsx` (`BenchSwitch`) | `bench` | the default rule | push | server | already |
| 26 | Analytics | Holding statistics: sort | `app/portfolio/analytics/HoldingsStats.tsx` | `sort` | `weight` (largest first); `ret.asc` = smallest first | replace | browser | new |
| 27 | Analytics → Planning | Planner: return model | `app/portfolio/analytics/Planner.tsx` | `model` | `bootstrap` | replace | browser | new |
| 28 | Analytics → Planning | Planner: real / nominal values | `app/portfolio/analytics/Planner.tsx` | `values` | `real` | replace | browser | new |

Also in the address already, and left as they were (the factsheet has no control of its own; the two forms are typed
input sent with a button):

| Page | What | File | Key |
|---|---|---|---|
| Factsheet | which portfolio and window it shows (set by the link from Analytics) | `app/portfolio/analytics/factsheet/page.tsx` | `p`, `w` |
| Analytics → Scenarios | What-if mix, candidate screen (GET forms) | `app/portfolio/analytics/WhatIf.tsx` | `mix`, `cand`, `cw` |

## Looked at and not URL state

- **Typed drafts** (REQ-1621 names them): planner inputs, shocks, the fee-impact inputs, a half-filled lot, the
  rebalancer's target draft, the ticker search box.
- **Open panels of a form**: New / Rename / Delete in `PortfolioBar.tsx` and `WatchlistBar.tsx`, a lot's Edit and
  Delete confirmation in `HoldingsTable.tsx`, the Methodology dialog, the Radar's "More" institutions (it opens by
  itself when one of its institutions is selected).
- **No such control exists**: the Watchlist table (`WatchlistTable.tsx`) and the holdings table (`HoldingsTable.tsx`)
  have no sort; Overview, US Economy and Georgia have no tab, filter or range of their own.
- **Theme (light / dark)**: a preference of the device, kept in the browser, not a view of a page.

## Choices made while building

- Row 5, the Radar's sort, changed from push to replace, as REQ-1621 says for sorts; the list is still sorted on the
  server (it is cut into pages there).
- Row 23, the Analytics window, stays push: it is a filter of the whole page, computed on the server, not a chart's
  range.
- Rows 17 and 22: the fake Supabase of the browser tests holds one portfolio, so the test opens the copied address and
  a nonsense value but cannot switch between two. The picker is the same code path as row 16 (`router.push`), which
  the test does switch.
