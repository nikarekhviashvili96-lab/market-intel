---
id: yahoo-company-data
type: domain
title: Yahoo Finance company data — quoteSummary modules, fundamentals time series, chart ranges, search news; Finnhub company news
status: living
updated: 2026-12-12
related:
  - "[[SPEC-0011-company-page]]"
  - "[[news-and-radar-sources]]"
  - "[[logos]]"
  - "[[SPEC-0010-multi-currency-and-positioning-fix]]"
---

# Yahoo Finance company data (the company page)

Checked 2026-12-12 by requests from the author's machine to `query1.finance.yahoo.com` for MSFT, BGEO.L, ASML.AS,
VWRA.L and ^FTSE; the answers are saved in `web/tests/fixtures/yahoo/` and every parser is tested on them
(`web/tests/company-parse.test.ts`). Yahoo publishes no documentation or terms for these endpoints: they are the same
unofficial service the site already uses for prices, for personal use only ([[news-and-radar-sources]]). Re-verify
before relying on a field that is not in the fixtures, and whenever a section goes blank for every ticker.

## Endpoints

| What | Endpoint | Session |
|---|---|---|
| Modules | `/v10/finance/quoteSummary/<symbol>?modules=…&crumb=…` | cookie from `fc.yahoo.com` + crumb from `/v1/test/getcrumb` ([[logos]]) |
| Operating income, free cash flow | `/ws/fundamentals-timeseries/v1/finance/timeseries/<symbol>?type=…&period1=…&period2=…` | none |
| Prices | `/v8/finance/chart/<symbol>` — `range=1d&interval=5m`, `range=5d&interval=30m`, `period1/period2&interval=1d` (5 years + 40 days), `range=max&interval=1mo` | none |
| Headlines | `/v1/finance/search?q=<symbol or name>&quotesCount=0&newsCount=10` | none |

Modules read: `price`, `summaryDetail`, `defaultKeyStatistics`, `financialData`, `calendarEvents`, `assetProfile`,
`fundProfile`, `topHoldings`, `recommendationTrend`, `incomeStatementHistory`, `incomeStatementHistoryQuarterly`,
`earningsHistory`. An index (^FTSE) answers only `price`, `summaryDetail`, `defaultKeyStatistics`, `quoteType`.

## What Yahoo no longer gives (seen 2026-12-12)

- The statement modules are emptied except revenue (`totalRevenue`) and `netIncome`; every other line is `{}` or
  `{raw: 0, fmt: null}` — a blank, not a zero. The cash-flow modules carry only net income.
- The time series answers `annualOperatingIncome`, `annualFreeCashFlow`, `quarterlyOperatingIncome`,
  `quarterlyFreeCashFlow` (and net income), but **empty** lists for `annualTotalRevenue`, `annualDilutedEPS`,
  `quarterlyDilutedEPS`, with or without a crumb. So **annual EPS is not available**; quarterly EPS comes from
  `earningsHistory` (with its own currency).
- A bank (BGEO.L) has no operating income (so no operating margin) and no quarterly free cash flow.
- VWRA.L: `fundProfile.feesExpensesInvestment.annualReportExpenseRatio` is `{}` — **no expense ratio**; `assetProfile`
  is empty for a fund.

## Units — the traps

- **Pence (GBp)**: `price`, `summaryDetail` prices and ranges, and `financialData` targets and `currentPrice` are in
  pence (BGEO.L 12,560; target mean 15,160). **Market cap is in pounds** (5,387,735,040), as SPEC-0010 found.
- **BGEO.L dividend**: `dividendRate` 3.84 is in **pounds** beside prices in pence; `dividendYield` 0.0306 = 3.84 ÷
  125.60. The parser takes the dividend in whichever unit its implied yield matches Yahoo's yield, and leaves it out
  when there is no yield to check against.
- **BGEO.L trailing EPS**: `trailingEps` 15.91 is in pounds (125.60 ÷ P/E 7.894 = 15.91); `earningsHistory` labels its
  quarterly EPS `GBP`.
- **Reporting currency**: statements are in `financialData.financialCurrency` — GEL for BGEO.L (listed in GBp), EUR
  for ASML.AS. The page labels them so; it never converts statements.
- **Analyst targets** are scaled by price ÷ `financialData.currentPrice` (both in the same unit), which turns pence
  into pounds and is 1 elsewhere.
- **Fund assets** (`totalAssets`): Yahoo does not state the currency; the page shows the number and says so.

## History quirks

- BGEO.L's monthly history starts in December 2006 at 22.5 and has no prices from late 2007 to January 2012, then
  1,120 pence: an older line under the same symbol. "All" therefore starts after the last break of six months or more
  (`web/lib/company/ranges.ts` `sinceLastGap`).
- Daily closes for the 5Y range are fetched from 5 years + 40 days back, so the range's start always has a close on or
  before it.

## Market state and time

`price.marketState`: `REGULAR` = open, `PRE` = pre-market, `POST` = after hours, `CLOSED` / `PREPRE` / `POSTPOST` =
closed. `price.regularMarketTime` (unix seconds) is the price's time; `exchangeDataDelayedBy` the delay in minutes
(15 for LSE). The chart's `meta.exchangeTimezoneName` ("Europe/London") is the zone the page writes the time in.

## Headlines

- Yahoo's search by symbol returns headlines for US tickers (MSFT: 10) but **none for BGEO.L, ASML.AS, VWRA.L**.
  Searching by the company's name returns some (BGEO.L: 5, ASML.AS: 10, VWRA.L: 0). The page searches both.
- **`relatedTickers` is loose**: all 10 MSFT headlines carry MSFT, but 8 are about others (Estée Lauder's data hub,
  Arista, CrowdStrike, smartphone prices…). So a headline is kept only if its related tickers name the symbol or its
  base (BGEO, ASML) **and** its title names the symbol, the base, the company's short name (legal suffixes removed:
  "Microsoft", "Lion Finance", "ASML") or, for a fund, its issuer's first word ("Vanguard") — `web/lib/company/parse.ts`
  `aboutTicker`. Live on 2026-12-12 that leaves MSFT 2, BGEO.L 3, ASML.AS 3, VWRA.L 0. Finnhub's items take the same
  title rule.
- **Finnhub company news** — `GET https://finnhub.io/api/v1/company-news?symbol=…&from=YYYY-MM-DD&to=YYYY-MM-DD&token=…`,
  a JSON list of `{category, datetime, headline, id, image, related, source, summary, url}` per Finnhub's documentation
  (<https://finnhub.io/docs/api/company-news>); the free plan covers North American companies. **Not verified against a
  live answer**: the key (`FINNHUB_API_KEY`) is a GitHub secret of the daily job and is not set for the website.
  Terms: <https://finnhub.io/terms-of-service>; source `finnhub` is not shareable.
- Our sentiment label exists only for headlines the daily scorer judged (Finnhub's general news,
  `markets.news_sentiment`); a company headline gets one only if it is the same link.

## Coverage, 2026-12-12 (live run through the page's own code)

| Section | BGEO.L | ASML.AS | VWRA.L | MSFT |
|---|---|---|---|---|
| Header, price, day change, state | filled | filled | filled | filled |
| Chart, 8 ranges | filled | filled | filled | filled |
| Key stats (stock) | all filled | all filled | fund: no market cap, EPS, dividend, earnings, target (do not apply) | all filled |
| Fund facts | — | — | filled except expense ratio "—" (Yahoo empty); 10 holdings | — |
| Profile | filled | filled | none (Yahoo empty for funds) | filled |
| Financials, annual | revenue, net income, FCF 4/4; EPS "—"; margin "—" (bank) | all 4/4 but EPS "—" | — | all 4/4 but EPS "—" |
| Financials, quarterly | revenue, net income 4/4; EPS 3/4; margin and FCF "—" | all 4/4 | — | all 4/4 |
| Analysts | 4 months | 4 months | — | 4 months |
| News (about the ticker) | 3 | 3 | none | 2 |
