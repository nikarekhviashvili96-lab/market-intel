---
id: SPEC-0014
type: spec
title: Analytics Batch 2 — explaining returns and acting on them (real-history performance, attribution, exposures, IPS)
status: approved
created: 2026-12-12
updated: 2026-12-12
intent: "[[intent]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
related:
  - "[[SPEC-0007-wm-analytics]]"
  - "[[SPEC-0011-company-page]]"
  - "[[fama-french-factors]]"
---

# SPEC-0014: Analytics Batch 2 (D-065)

The owner's Batch 2 of 2026-12-12 ("explaining returns and acting on them") on Portfolio → Analytics
([[SPEC-0007-wm-analytics]]). Short spec: one schema change (IPS limits, owner-only) and one new outside source
(Kenneth R. French's data library, [[fama-french-factors]]). Built in the same PR; it waits for `/approve spec 0014`.
Every number is computed by code in `web/lib/wm/` from stored prices, lots and Yahoo fields — never by a model.
Out of scope (owner): efficient frontier / optimisation, ETF look-through.

## 1. Requirements

- **REQ-1401 Performance on the real history.** A book of the lots: each lot from its ticker's first close on or after
  its buy date, in US dollars from adjusted closes; buys are money put in. TWR (daily, chained) and MWR (XIRR, act/365)
  side by side for 1Y, 3Y, 5Y and since inception, with value at start, money put in, money taken out and gain. The lots
  table records buys only (a deleted lot is not a sale), so withdrawals are 0 and the page says so. A period longer than
  the portfolio shows "—".
- **REQ-1402 Attribution.** Over the chosen window on the real history: contribution to return per holding (daily
  w × r, Cariño-linked); Brinson–Fachler by our asset classes against the benchmark's class weights and class ETFs
  (allocation, selection, interaction, Cariño-linked) — the effects add up to the active return, the residual is shown.
- **REQ-1403 Active weights.** Today's class weights vs the benchmark's: over/underweight bars and active share
  (½ Σ |active|). The benchmark is the blended one (today's mix — so today's active weights are 0, and the page says so)
  or, on the owner's choice (`?bench=targets`), the saved targets when they add up to 100 %.
- **REQ-1404 What-if.** Current mix vs a proposed one (`?mix=TICKER:w,…`, any ticker with stored closes): return,
  volatility, Sharpe, max drawdown, real return (US CPI, FRED CPIAUCSL) and a 10-year Monte Carlo (Batch 1's
  `simulatePlan`, bootstrap, fixed seed) side by side.
- **REQ-1405 Candidate screen.** "Add X?" (`?cand=X&cw=w`): X's return, volatility, Sharpe, correlation with today's
  mix, and the mix's return, volatility and Sharpe with X at weight w.
- **REQ-1406 Exposures.** Sector and country for stocks from Yahoo's company profile, currency for every holding.
  Funds are not looked through: "Fund (not looked through) · <asset class>" — never an invented split.
- **REQ-1407 Costs & income.** Expense ratio per fund and value-weighted, dividend / distribution yield, expected
  annual income in USD; a value Yahoo does not give is "—" and named, never guessed.
- **REQ-1408 IPS-lite.** Per portfolio, owner-set limits: max volatility, max drawdown, a min–max range per asset
  class — `portfolio.ips (portfolio_id, max_volatility_pct, max_drawdown_pct)` and `portfolio.ips_ranges
  (portfolio_id, asset_class, min_pct, max_pct)`, owner-only with row-level security like `portfolio.targets`.
  Status aligned / near (≥ 90 % of a limit, within 1 pp of a range edge) / breach, a line under the KPI strip on every
  tab and the checks in Planning. Telegram alerts later.
- **REQ-1409 Also.** Concentration (HHI, 1 / HHI, top-5 weight); monthly returns heatmap of the real TWR; rebalancing
  trades to the saved targets (units and $); factor exposure — Fama–French 3 and 5 factors, monthly OLS of today's mix
  over the window ([[fama-french-factors]]); a one-page factsheet `/portfolio/analytics/factsheet?p=` laid out for A4,
  saved as PDF by the browser's print (no package).
- **REQ-1410 Layout.** Tabs Overview | Performance | Risk | Exposures | Scenarios | Planning; every panel names its
  window, observations and benchmark; every formula in the methodology drawer.

## 2. Acceptance criteria

- **AC-1401** (REQ-1401 – REQ-1409) Every new formula has a unit test against hand-computed values on a small fixed
  series — `web/tests/wm-batch2.test.ts`: Brinson effects add up to the active return (one period, two linked, on a
  book); MWR on known cash flows (10 %, a withdrawal, a loss); HHI; rebalancing trades. A formula broken on purpose
  turns its test red (recorded in the PR).
- **AC-1402** (REQ-1406, REQ-1407) The profile parser on saved real Yahoo answers — `web/tests/wm-batch2.test.ts`.
- **AC-1403** (REQ-1409) The French CSV and zip readers on a stored and a deflated archive — `web/tests/wm-batch2.test.ts`.
- **AC-1404** (REQ-1408) A database test: only the owner reads and writes IPS rows, on their own portfolios; ranges
  with min > max or an unknown class are refused — `tests/db/test_portfolio_access.py`.
- **AC-1405** (REQ-1410) The new tabs, the what-if, candidate, trades, IPS and the factsheet with the demo portfolio of
  `web/e2e/fake-supabase.ts`; screenshots at 375 and 1440 px, light and dark — `web/e2e/portfolio.spec.ts`.

## 3. Known limits

- No sales are recorded, so MWR and TWR treat every lot as still held since its buy; a sold-and-deleted lot vanishes
  from the history.
- A lot enters at its buy date's close, not its buy price: the returns are total return (adjusted closes), the same
  basis as the Portfolios tab's line.
- The French factors are US-market factors, about two months behind; the regression is of today's mix, not the real
  history.
- Yahoo's profile fields can be missing or late; they are shown as "—", never filled.
