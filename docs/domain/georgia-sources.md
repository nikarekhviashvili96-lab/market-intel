---
id: georgia-sources
type: domain
title: Georgia data sources — NBG exchange rates and policy rate, Geostat CPI; and the ETF price source check
status: living
updated: 2026-11-29
related:
  - "[[SPEC-0003-georgia-and-etfs]]"
  - "[[fred]]"
---

# Georgia data sources (and the ETF price source)

Checked 2026-11-29 by fetching each URL below (HTTP status and a sample answer seen). Re-verify before relying on a
fact that has changed hands since.

## National Bank of Georgia (NBG) — official exchange rates

- One date (JSON): `https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/en/json/?currencies=USD&date=YYYY-MM-DD`
  — an array with `{date, currencies: [{code, quantity, rateFormated, diffFormated, rate, name, diff, date,
  validFromDate}]}`. It takes no date range: `start`/`end`, `startDate`/`endDate` and `dateFrom`/`dateTo` all return
  only the latest day.
- A date range (CSV), the export the site's own page uses (found in its scripts as
  `url_monetary_policy_currency_current_export_csv`):
  `https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/export/csv?currencies=USD&start=YYYY-MM-DD&end=YYYY-MM-DD`
  — header `Code,Quantity,Rate,Diff,Name,Date,ValidFromDate`, dates `M/D/YYYY`, newest first, `Name` in Georgian.
  `Date` is the day the rate was set, `ValidFromDate` the day it applies to. 10 years for USD: 3,050 rows in one answer.
- The export repeats a row now and then: USD on 2021-12-17 appears twice, identical. An identical repeat is kept once;
  two different values for one date refuse the answer (ingest/georgia.py).
- Values seen: USD 2.5911 and EUR 2.8406 valid from 2026-11-28.

## NBG — monetary policy rate

- `https://nbg.gov.ge/gw/api/ct/MonetaryPolicy/Rates?take=99&skip=N` (found in the site's scripts as
  `url_monetary_policy`) — `{meta: {skip, take, count, total}, data: [{id, date, rate, change, file}]}`, newest first;
  `take` must be below 100 (`less_than.100`). One entry per Monetary Policy Committee decision, unchanged ones
  included: 174 decisions from 2008-01-23; the latest 2026-10-21 at 8.25% (raised by 0.25 on 2026-05-06).
- `.../MonetaryPolicy/Rates/years` lists 2008–2026. `.../MonetaryPolicy/Forecast/PolicyRate` is the projection, not
  history. BIS's policy-rate dataset (WS_CBPOL) has no Georgia series (`M.GE`: "No results for query").

## Geostat — consumer price index, year on year

- `https://geostat.ge/media/83814/consumer-price-index-to-the-same-month-of-previous-year.xlsx`, linked from
  `https://www.geostat.ge/en/modules/categories/26/consumer-price-index-inflation` (the page's CSV links are
  `javascript:void`, unusable).
- Sheet `Georgia` (then Tbilisi, Kutaisi, Batumi, Gori, Telavi, Zugdidi): row 3 `Level | Code | Groups | 2004 …` with
  the year only at each January column, row 4 the months `I … XII`, row 5 `Total` = the index with the same month of
  the previous year = 100. Annual inflation = Total − 100. Unpublished months hold `...`. From January 2004.
- Latest seen: October 2026, 105.8512 (5.85%); NBG's own headline (`.../MonetaryPolicy/AnnualInflation`) says 5.9.

## Terms

- **Geostat** (`https://www.geostat.ge/en/page/monacemta-gamoyenebis-pirobebi`): users may "download, use, adapt,
  modify, create derivative works of, disseminate, copy, and share" statistical data "for any purpose, including
  commercial and non-commercial use, without restriction"; "Users should indicate Geostat as a source of
  information when using data of GEOSTAT." → source `geostat` is shareable, the credit line names Geostat.
- **NBG**: no reuse terms found. `https://nbg.gov.ge/en/user-policy` covers personal data only;
  `/en/page/terms-of-use` answered HTTP 500 and `/en/page/api` HTTP 500. → source `nbg` is not shareable with
  viewers until the owner decides (the same default as FRED's third-party series).

## ETF prices — Tiingo checked, not used

Read 2026-11-29 on `https://www.tiingo.com/about/pricing`, `https://www.tiingo.com/documentation/end-of-day` and
`https://www.tiingo.com/tos` (the `/about/terms` address answers 404).

- Free "Starter" plan: 50 requests an hour, 1,000 a day, 500 unique symbols a month, 30+ years of history; EOD rows
  carry `adjClose` (adjusted). URL form `https://api.tiingo.com/tiingo/daily/<ticker>/prices?startDate=…`; a token
  is required.
- Licence on the pricing table: "Internal Use Only" — "you may only use the data for your own personal use and you
  may not display or share the data with another person or organization". Terms §1.6(a) for Starter/Trial: "you may
  not write, save, archive, back up, or otherwise retain Tiingo Data in any persistent or durable storage."
  §1.6(c) prohibits "dashboards, charts, downloads, or query tools that display, deliver, or permit extraction of
  Tiingo Data". The paid "Power" plan is also "Internal Use Only"; redistribution is a separate arrangement.
- Consequence: this project stores every value in its database and shows it on charts, so the free plan is ruled out
  even for an owner-only, non-shareable source (§1.6(a) forbids the storage itself). The owner decides the next step
  (SPEC-0003 "Open").
- Part of the `/tos` page was read through a summary, not verbatim; the three quotes above are verbatim.
