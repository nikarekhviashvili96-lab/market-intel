---
id: SPEC-0005
type: spec
title: Portfolio section — Watchlist and Portfolios (holdings, P&L, time-weighted performance)
status: approved
created: 2026-11-29
updated: 2026-11-29
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
related:
  - "[[SPEC-0004-prices-news-radar]]"
  - "[[github]]"
---

# SPEC-0005: Portfolio section — Watchlist and Portfolios

v2 at the owner's instruction of 2026-11-29: the old dashboard's Watchlist and Portfolio Tracker (Market-Dashboard
Showcase §5, §7; Build Guide §10, §12), rebuilt on this site's data layer and design. Written and built in one go (one
PR); it waits for `/approve spec 0005`, and its three departures from ADR-0100/0101 wait in
[[ADR-0102-portfolio-records-and-dispatch-token]]. Traces to [[intent]] §1 (a portfolio module in its own schema) and
§4 (phases 2 and 4, brought forward by the owner), and to goals G1 (figures match the stored source), G6 (opening a
page calls no outside API), G8 (phone, light and dark) and G9 (nothing without login and role).

## 1. Requirements

- **REQ-500 Navigation (owner).** A second top-nav section **Portfolio** with tabs Watchlist (`/portfolio`) ·
  Portfolios (`/portfolio/portfolios`), the same bar and design as Markets; Markets' tiles are not touched.
- **REQ-501 Owner-only data (ADR-0102).** Schema `portfolio`: `watchlist`, `portfolios`, `lots` (ticker, quantity,
  buy price, buy date; several lots per ticker). Only the owner reads or changes them; every other role gets nothing;
  the job sees only tracked ticker names. A ticker added here becomes an owner-only `core.series` row (viewers see
  neither it nor its prices); its quote fields (name, market cap, 52-week low and high) go to `markets.quotes`.
- **REQ-502 Ticker check before saving.** Only the owner's session may add (checked before anything leaves the
  server). The ticker is normalised (upper case, letters, digits, `.` `-`, at most 15) and checked with the price
  adapter's primary source, Yahoo Finance, on the site's server — only when adding, never when a page opens (G6).
  Unknown → "Unknown ticker: X."; not USD → "X is quoted in EUR; only USD is supported for now."; not a stock, ETF or
  mutual fund → refused with what it is; Yahoo unreachable → "try again", nothing saved.
- **REQ-503 History within minutes.** After a ticker without prices is saved, the site starts `ingest.yml` through
  `workflow_dispatch` with `backfill: true`, using `GITHUB_DISPATCH_TOKEN` (ADR-0102). That run takes only the tracked
  tickers that lack their 10 years — no other series, News or Radar. Tracked tickers keep 10 years (owner, 2026-11-29;
  the Markets ETFs keep 13 months); the FMP fallback never fetches more than its 13 months. Until prices arrive the row
  says "loading prices…" and the page checks again every 20 s (15 min at most). Without the token the ticker is still
  saved and the page says prices come with the next daily run (02:17 UTC).
- **REQ-504 Watchlist.** Table: ticker + name, price, 1D change ($ and %), market cap (blank when Yahoo gives none),
  52W low–high, 1-year sparkline, remove; a ticker box to add; an empty state.
- **REQ-505 Portfolios.** Several portfolios (dropdown; create, rename, delete with a confirm step). Lots: add, edit,
  delete (confirm); quantity and price above 0, buy date not in the future. Four cards: market value, P&L $, P&L %, day
  change. Allocation donut + weight bars. Holdings by ticker (lots under it): weight, ticker, name, quantity, average
  buy price, latest close, market value, P&L $ / %, and a total row whose weights are 100%. USD only.
- **REQ-506 Money rules (pure, tested: `web/lib/portfolio-math.ts`).** Stored prices are adjusted closes. Market value
  = quantity × latest close; P&L = value − quantity × buy price; weight = ticker value ÷ total value. Day change =
  quantity × (latest − previous close) for lots held at the previous close; quantity × (latest close − buy price) for a
  lot bought on the latest close's date. 52W range and market cap come from the quote fields, never from the history.
- **REQ-507 Performance (total return, said on the chart).** Periods 1M 3M 6M 1Y 5Y 10Y; views Tickers (each = 100 at
  its first close in the period), All (every ticker and the portfolio), Portfolio. The portfolio line is time-weighted:
  each day's return uses the quantities held at the previous close (a lot counts from its buy date's close), so a
  purchase never moves it. A ticker whose prices start more than 7 days after it was needed is named ("history for X
  starts …") and left out until then.
- **REQ-508 Privacy.** The repository and its Actions logs are public: no ticker, quantity or price paid is sent to
  GitHub; the job prints an owner-only ticker as "a private ticker". Holdings never go to logs. Screenshots use a
  made-up demo portfolio.

## 2. Acceptance criteria

| AC | Given → then | Verified by | What you will see or do |
|---|---|---|---|
| AC-501 | owner / viewer / no role / anon / `ai_reader` / `ingest_writer` read and write the three tables → only the owner can; `ingest_writer` reads names only; a viewer sees no owner-only registry row or its prices | `tests/db/test_portfolio_access.py` (`unit`, CI database) | not visible on screen — a test proves it |
| AC-502 | `msft`, `brk-b` → normalised; `^GSPC`, `EURUSD=X`, 16 characters → refused without a call; Yahoo 404 → unknown; EUR → USD-only; crypto → type message; 429, 500 or a network error → "try again" (recorded answers, no network) | `web/tests/ticker.test.ts` (`unit`) | you type a made-up ticker and read "Unknown ticker" |
| AC-503 | a backfill run → only tracked tickers lacking 10 years (a new one, a Markets ETF just added), never FRED, NBG or an untracked one; FMP asked for 13 months at most | `tests/test_ingest_tickers.py` (`unit`) | a ticker you add shows prices after the run (about 2–5 min) |
| AC-504 | one lot; two lots of one ticker; a lot bought on the latest date or after it; a ticker without prices; an empty portfolio → value, cost, P&L, day change, weights summing to 100 | `web/tests/portfolio-math.test.ts` (`unit`) | the total row says 100.00% |
| AC-505 | a second lot bought mid-period at another price → no jump on the buy date, the line equals the chain of daily returns; late history named; the 10Y edge (history starting 1–3 days late) not named | `web/tests/portfolio-math.test.ts` (`unit`; a deliberately broken line turns it red) | the Portfolio line is smooth across your buy dates |
| AC-506 | demo data at 375 and 1440 px → both pages render, the total row is 100%, the All view draws every line, no sideways page scroll | `web/e2e/portfolio.spec.ts` (screenshots in the PR) | the screenshots in the PR |
| AC-507 | the dispatch body is `{ ref: "main", inputs: { backfill: "true" } }` only; no token → no call; an owner-only ticker is logged as "a private ticker"; the token's name is not in the browser build | `web/tests/lot-input.test.ts`, `tests/test_ingest_tickers.py`, `web/e2e/build-scan.spec.ts` | not visible on screen — tests prove it |

## 3. Known limits

- P&L compares the buy price with the latest close; dividends received are not added (the chart, on adjusted closes,
  is total return — so the two can differ for a dividend payer).
- The ticker check uses Yahoo only; whether Yahoo answers Vercel's servers is not verified before the first live add.
- Adjusted closes older than the re-fetch window are not re-adjusted after a later dividend (as SPEC-0004).
- Yahoo has no public API terms for this use: personal use, owner-only (as SPEC-0004).
