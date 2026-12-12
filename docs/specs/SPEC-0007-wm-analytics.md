---
id: SPEC-0007
type: spec
title: WM Analytics — a blended benchmark and six risk tools for a portfolio
status: approved
created: 2026-12-11
updated: 2026-12-12
intent: "[[intent]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
related:
  - "[[SPEC-0005-portfolio-and-watchlist]]"
  - "[[SPEC-0006-named-watchlists]]"
---

# SPEC-0007: WM Analytics

The owner's instruction of 2026-12-11 ("v3 — WM Analytics"): a Portfolio → Analytics tab like the old dashboard's WM
Analytics, computed from the stored adjusted closes, with no new paid source. Two new owner-only tables, so a short
spec; built in the same PR, it waits for `/approve spec 0007`.

## 1. Requirements

- **REQ-701 Asset classes.** Eight classes, each with one benchmark ETF: US equity → SPY, US IG bonds → AGG, US high
  yield → HYG, Europe equity → IEUR, EM equity → IEMG, EM bonds → EMB, gold/commodities → GLD, cash → BIL. A ticker's
  default class comes from Yahoo's quote type and fund category (stored with its quote fields; a fixed list for
  well-known ETFs first); the owner can override it per ticker — `portfolio.asset_classes (user_id, symbol,
  asset_class)`, owner-only like `portfolio.lots`.
- **REQ-702 Benchmark history.** The eight ETFs are registered as Yahoo price series and listed in
  `markets.benchmark_etfs`; `portfolio.tracked_symbols` includes them, so the daily job and the backfill give them 10
  years through the existing path. No ticker of the owner's is added to any public log.
- **REQ-703 Blended benchmark.** Weights = the portfolio's current market-value weights summed by benchmark ETF;
  benchmark return = those weights rebalanced daily. The page says so in one line ("today's mix applied to history").
- **REQ-704 Engine.** Pure TypeScript in `web/lib/wm/`, run on the server (owner data never leaves Vercel and the
  owner's browser; nothing logged). Daily simple returns from adjusted closes; dates aligned across the holdings and
  benchmark ETFs (inner join); window 3Y default, 1Y and 5Y; as-of date and number of observations shown. The
  portfolio series is the current weights rebalanced daily, like the benchmark. A holding with fewer observations in
  the window than 90 % of its expected trading days (⌊0.9 × 252 × years⌋: 1Y 226, 3Y 680, 5Y 1,134 — a calendar year
  has only ~249–251 returns) is flagged, left out of the portfolio series, the correlation and the scatter, with a note.
  Without `?p=` the tab shows only the portfolio picker ("Choose a portfolio to analyse") and computes nothing.
- **REQ-705 Metrics.** Annualised return (geometric); volatility (daily σ × √252); Sharpe ((Rp − Rf) / σ, Rf = average
  DGS3MO over the window); beta (cov / var vs the blended benchmark); Jensen's alpha, annualised (Rp − [Rf + β(Rb −
  Rf)]); tracking error (σ of active daily returns × √252); information ratio ((Rp − Rb) / TE); max drawdown with peak
  and trough dates; 1-day historical VaR 95 % in % and USD on the current value of the holdings in the calculation (the tooltip says so). Each tile names its method in a tooltip.
- **REQ-706 Six panels** on `/portfolio/analytics?p=<portfolio>`: (1) Risk — 8 tiles (Sharpe, Alpha, Beta, Tracking
  error, Volatility, Max drawdown, Information ratio, VaR 95 %), benchmark composition under the title; (2)
  correlation heatmap of daily returns, −1 red … +1 green; (3) risk vs return scatter, bubble = weight, portfolio and
  benchmark as extra points; (4) rebalancer — classes current vs editable target, drift, two donuts, a flag when targets
  ≠ 100 %, targets saved per portfolio in `portfolio.targets (portfolio_id, asset_class, target_pct)`, owner-only;
  (5) Monte Carlo — 1,000 paths, monthly steps, bootstrap of the portfolio's historical monthly returns, fixed seed,
  sliders for monthly contribution and horizon, a 10th–90th percentile fan, cards median / 90th "good case" / 10th
  "bad case" / probability final ≥ 2 × (start + contributions), labelled "illustrative, not a forecast"; (6) fee impact —
  expense ratio and expected return in, vs a 0.03 % alternative, cost at 5 / 10 / 15 / 20 years.
- **REQ-707 Portfolios tab.** A chart of portfolio (time-weighted, as today) vs blended benchmark vs SPY (faded),
  1Y / 3Y / 5Y, with a composition bar of the benchmark under it.
- **REQ-708 Batch 1 (owner, D-064): risk depth, layout, Monte Carlo.** No new data source and no schema change.
  (1) A KPI strip (return, volatility, Sharpe, Sortino, max drawdown, VaR 95 %) with each figure's difference vs the
  blended benchmark; tabs Overview | Risk | Scenarios | Planning kept in the address (`?tab=`); a methodology drawer
  with every formula, which also says that holiday carry-forward slightly lowers volatility and correlation and that
  markets close at different times. (2) Risk decomposition: each holding's Euler contribution to volatility and to the
  1-day VaR (the parts add up to the totals), table and bars. (3) Stress tests on today's mix — Q4 2018, COVID
  (19 Feb – 23 Mar 2020), 2022 — with each holding's contribution in pp and $; a holding without closes at a window's
  edges is excluded and named, never guessed; custom shocks by asset class. (4) Market shock: β × shock against SPY,
  in % and $, beside a 100 % equity line and the historical stress results. (5) Underwater chart; rolling 1Y Sharpe,
  volatility and beta; the five deepest drawdowns (depth, start, trough, recovery, length, recovery time, "not
  recovered"). (6) Sortino, Calmar, expected shortfall 97.5 %, up / down capture, best / worst month, a monthly
  histogram with skew and excess kurtosis. (7) A sortable per-holding table. (8) Planning Monte Carlo replacing the two
  sliders: start, monthly contribution and withdrawal, horizon, inflation (real values), target → probability;
  bootstrap or custom μ / σ; fixed seed; sample paths; P5 / P25 / P50 / P75 / P95 and probability of loss. Every
  panel names its window, observations and benchmark. The page loads closes from 20 Sep 2018 (the first stress window).

## 2. Acceptance criteria

- **AC-701** (REQ-704, REQ-705) Every metric has a unit test on a small hand-computed fixture —
  `web/tests/wm-*.test.ts`; one formula broken on purpose turns its test red, then restored (recorded in the PR).
- **AC-702** (REQ-701, REQ-706) A database test: a viewer, an account with no role and `anon` read and write no
  `asset_classes` or `targets` row; the owner cannot set a target on another account's portfolio; the job's tracked
  list holds the eight benchmark ETFs — `tests/db/test_portfolio_access.py`.
- **AC-703** (REQ-701) Default class from quote type and category — `web/tests/wm-classes.test.ts`; the category is
  parsed from Yahoo's quote — `tests/test_prices.py`.
- **AC-704** (REQ-706, REQ-707) Screenshots at 375 and 1440 px of the Analytics tab with a demo portfolio (the fake
  Supabase of `web/e2e/`), and the owner's look on live.
- **AC-705** (REQ-708) Every new formula has a unit test against hand-computed values on a small fixed series —
  `web/tests/wm-analytics-batch1.test.ts`, and the parts-add-up checks in `web/tests/wm-analytics.test.ts`; the four
  tabs, the drawer and screenshots at 375 and 1440 px, light and dark — `web/e2e/portfolio.spec.ts`.

## 3. Known limits

- Today's mix applied to history: neither series is the portfolio's real past (the Portfolios tab keeps that line).
- A ticker without a stored quote category defaults to US equity until the owner overrides it.
- Monthly returns for Monte Carlo come from the chosen window only (36 months at 3Y); fees are applied once a year.
- Prices are in US dollars as Yahoo quotes them; no currency conversion.
- Component VaR scales the historical VaR by each holding's share of the variance (exact for returns linear in the
  holdings', an approximation of the historical tail). Stress tests hold today's holdings unchanged (no rebalancing).
