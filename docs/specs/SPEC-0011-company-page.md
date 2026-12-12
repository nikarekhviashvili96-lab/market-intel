---
id: SPEC-0011
type: spec
title: Company page (v4a) — one listing's price, chart, statistics, profile, financials, analysts, position and news
status: approved
created: 2026-12-12
updated: 2026-12-12
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
related:
  - "[[SPEC-0010-multi-currency-and-positioning-fix]]"
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[yahoo-company-data]]"
  - "[[logos]]"
---

# SPEC-0011: Company page (v4a — a simple stock view, no AI analysis)

At the owner's instruction of 2026-12-12 (batch Phase 2): clicking a ticker anywhere opens `/company/<symbol>`. A
stock, a fund or an index gets the same page with the sections that apply. Every number comes from Yahoo Finance (or
the site's own arithmetic on Yahoo's figures and the official rates); no model produces a number; anything missing
shows "—". The sources and their traps: [[yahoo-company-data]].

## 1. Data and access

- **REQ-1110 Sources and cache.** Yahoo's quoteSummary modules, fundamentals time series, chart and search headlines,
  read server-side; each call's answer is kept 15 minutes per server instance only when it succeeded, so a failed or
  malformed answer is asked for again on the next visit while the others are not repeated. Finnhub company
  news for a US listing when the website has `FINNHUB_API_KEY` (an owner step; until then Yahoo's headlines only).
  Nothing new is stored in the database.
- **REQ-1119 Access.** Yahoo and Finnhub are owner-only sources (ADR-0101, `shareable = false`), so the page is the
  owner's, like the Portfolio section: a viewer reads one sentence saying so and nothing outside is fetched for them;
  an account without a role gets the no-access page.

## 2. Sections

- **REQ-1111 Header.** Logo (the same `TickerLogo` and `logoProfileOf` profile as Watchlist, Portfolios and
  Overview), name, symbol, exchange, currency (a pence listing says Yahoo quotes it in pence and the page shows
  pounds); last price, day change and %; "As of <time in the exchange's zone>, market open / closed", Yahoo's delay;
  the USD value at the official rate in force today (SPEC-0010); "In Watchlist: <lists>" or an "Add to Watchlist"
  button (the Watchlist's own add action, General list); "In portfolio: <portfolios>".
- **REQ-1112 Chart.** 1D, 5D, 1M, 6M, YTD, 1Y, 5Y, All, each tab showing its return (latest price ÷ the range's base
  close − 1; 1D's base is the previous close, drawn as a dashed line; 5D's the close before the five sessions; the
  calendar ranges' the last close on or before their start; All's the first close after the last six-month break in
  Yahoo's history). A range the history does not reach has no return. Local currency, with a USD toggle that converts
  each close at the rate in force on its date (shown only when a rate is stored).
- **REQ-1113 Key statistics.** Previous close, open, day range, 52-week range, volume and average volume; for a stock
  also market cap (local and USD), beta, P/E (TTM), EPS (TTM), forward dividend and yield, ex-dividend date, next
  earnings date (marked when Yahoo calls it an estimate), the analysts' 1-year target (mean, low–high, number of
  analysts). Prices in pence become pounds; the dividend's unit is checked against its yield.
- **REQ-1114 Funds.** Issuer, type, expense ratio, assets (AUM, currency not stated by Yahoo), yield, inception and
  the top holdings with weights, where Yahoo gives them.
- **REQ-1115 Financials.** Last 4 years and last 4 quarters of revenue, net income, EPS, operating margin (operating
  income ÷ revenue of the same period) and free cash flow, as small bar charts with each period's end date and figure;
  in the reporting currency as Yahoo gives it; the sources named on the card. Yahoo gives no annual EPS (shown "—").
- **REQ-1116 Analysts.** The strong buy … strong sell counts for this month and the months before (Yahoo's
  recommendation trend), each month a segmented bar on a diverging scale with a legend that names every part.
- **REQ-1117 My position.** For each of the owner's portfolios holding the ticker: quantity, cost and value in the
  ticker's currency and in USD, local / FX / USD return and weight in that portfolio — the same functions as the
  Portfolios tab.
- **REQ-1118 Links and news.** The ticker opens its page from the Watchlist and Portfolios tables, the Overview's ETF
  tiles (owner only — a viewer keeps the series chart) and the Watchlist search's "Open" button. News: the latest
  headlines about the ticker (Yahoo search by symbol and by the company's name; Finnhub's for a US listing when keyed),
  each kept only if its title names the symbol, its base, the company's short name or a fund's issuer — and, for
  Yahoo, its related tickers name the symbol — with our sentiment label where the daily scorer judged the same
  headline.

## 3. Acceptance criteria

- **AC-1101** (REQ-1110–1117) One parser test per Yahoo module on a saved real answer
  (`web/tests/company-parse.test.ts`), the page model for BGEO.L, ASML.AS, VWRA.L, MSFT and ^FTSE
  (`web/tests/company-model.test.ts`), the ranges, cache and position (`company-ranges`, `company-position`).
- **AC-1102** (REQ-1111–1118) Playwright (`web/e2e/company.spec.ts`) with the saved answers served by the fake: BGEO.L
  £125.60 from 12,560 pence, the target £151.60, the USD value, the position, GEL financials, 4 headlines; MSFT's
  profile; VWRA.L's fund facts, 10 holdings, no financials or analysts, the add button; a Watchlist ticker opens its
  page; an unknown ticker says so.
- **AC-1103** Screenshots of BGEO.L, MSFT and VWRA.L at 375 and 1440 px, light and dark, no sideways scroll.
- **AC-1104** The coverage of BGEO.L, ASML.AS, VWRA.L and MSFT is written in [[yahoo-company-data]].

## 4. Out of scope

AI analysis of a company; valuation models; storing company data; peers and comparisons; Finnhub for non-US listings;
intraday FX; a currency for fund assets Yahoo does not state.
