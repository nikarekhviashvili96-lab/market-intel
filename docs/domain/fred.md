---
id: fred
type: domain
title: FRED — terms of use, API, series DGS10, missing values
status: living
updated: 2026-12-26
related:
  - "[[SPEC-0002-overview-and-economy-us]]"
  - "[[SPEC-0001-foundation-walking-skeleton]]"
---

# FRED (Federal Reserve Bank of St. Louis)

Checked 2026-11-15 against the official pages linked under each fact. Re-verify before a source's sharing flag is
changed or before SPEC-0002 adds more FRED series.

## Terms of use

Source: <https://fred.stlouisfed.org/legal/> and <https://fred.stlouisfed.org/docs/api/terms_of_use.html>
(no last-updated date shown on either page).

- FRED serves data "for non-commercial, educational, and personal uses"; commercial use needs the Bank's prior
  written consent.
- Attribution is required for any FRED content: cite the data source and say the data was obtained from FRED.
- An application using the API must prominently display: "This product uses the FRED® API but is not endorsed or
  certified by the Federal Reserve Bank of St. Louis." An application built for other users must also link to the
  FRED Terms of Use and state that using the app means accepting them.
- Copyrighted third-party series carry the word "Copyright" in their notes; for "Copyrighted: Pre-approval
  required" series the data owner's permission is needed for anything beyond personal use.
- An API key is required (32-character lowercase alphanumeric); requests with an invalid key are blocked.
- No per-minute rate limit is published; the Bank may impose bandwidth or transaction limits at its discretion.
  An application may not replicate or replace FRED's essential user experience.

## Series DGS10

Source: <https://fred.stlouisfed.org/series/DGS10>, read 2026-11-15.

- Title: "Market Yield on U.S. Treasury Securities at 10-Year Constant Maturity, Quoted on an Investment Basis".
- Units: Percent, Not Seasonally Adjusted. Frequency: Daily. Source: Board of Governors of the Federal Reserve
  System (US), release H.15 Selected Interest Rates.
- Suggested citation: "Board of Governors of the Federal Reserve System (US), Market Yield on U.S. Treasury
  Securities at 10-Year Constant Maturity, Quoted on an Investment Basis [DGS10], retrieved from FRED, Federal
  Reserve Bank of St. Louis; https://fred.stlouisfed.org/series/DGS10".
- **FRED's own signals conflict.** The page shows "Data in this graph are copyrighted. Please review the copyright
  information in the series notes before sharing.", while the series tags read "Public Domain: Citation Requested"
  and the notes contain no "Copyright" line.

## Origin of DGS10: Federal Reserve H.15 and U.S. Treasury

Checked 2026-11-15 on the official pages, at the owner's request.

- Federal Reserve Board website terms, <https://www.federalreserve.gov/disclaimer.htm> (last update 2024-08-02):
  "Unless otherwise indicated, information on Board's website is in the public domain and may be copied and
  distributed without permission. Please cite to the Board as the source of the information." Material identified
  as belonging to a non-Board source (e.g. under copyright) needs that source's permission: "Permission to use
  copyrighted materials must be obtained from the original source and cannot be obtained from the Board."
- H.15 release page, <https://www.federalreserve.gov/releases/h15/>: no copyright notice. Footnote for Treasury
  nominal constant maturities: "Source: U.S. Treasury." Yields "are interpolated by the U.S. Treasury from the daily
  yield curve"; market yields come from "composites of quotations obtained by the Federal Reserve Bank of New York."
- **Not verified:** the U.S. Treasury's own reuse terms for its yield-curve data — the official home.treasury.gov
  policy page was not found (the URL tried returned 404). A different Treasury site, Fiscal Data
  (<https://fiscaldata.treasury.gov/about-us/>), allows commercial and non-commercial reuse, but that is a different
  dataset and is only a secondary indication.
- The Board's terms allow redistribution with credit to the Board; the series is credited to the U.S. Treasury,
  whose own site terms were not found on 2026-11-15.

## Sharing decision for DGS10 — shareable

**Owner's decision, 2026-11-15:** `DGS10` is flagged **shareable** with invited viewers. Rationale, as the owner
gave it (source: owner — the legal reading is the owner's, not verified by the agent):

- U.S. Treasury data is a work of the U.S. federal government and is not subject to copyright under
  17 U.S.C. §105.
- The Federal Reserve Board's terms allow copying and distribution with citation (above).
- Use is non-commercial, with at most 5 invited viewers ([[vercel-hobby]]).

Required on the chart (owner, 2026-11-15):

- Credit line: "Source: U.S. Treasury via Federal Reserve H.15; retrieved from FRED, Federal Reserve Bank of
  St. Louis".
- FRED's API notice: "This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank
  of St. Louis.", a link to FRED's Terms of Use, and the statement that using the site means accepting them.

## API: observations

Source: <https://fred.stlouisfed.org/docs/api/fred/series_observations.html>.

- `limit` accepts 1–100000 (default 100000) — 10 years of a daily series fits in one request.
- `realtime_start` / `realtime_end` (default today) and `vintage_dates` select data as it stood on a date (ALFRED
  vintages) — usable for point-in-time revisions.
- **Missing observations are returned as the value `"."`** (e.g. US holidays). Source: the owner (2026-11-15) and
  secondary sources; FRED's own help page uses a holiday (2000-07-04) as its example of a missing daily value and its
  blog says FRED does not impute missing values. The official observations page does not state the marker.
  **Confirmed 2026-11-15 from FRED's own API answer** (`tests/fixtures/fred_dgs10.json`, `DGS10`, 2016-11-13 …
  2026-11-13): 110 dates carry `"value": "."` — US holidays such as 4 July, Thanksgiving and Christmas — and no
  other non-numeric value appears. Rule: `"."` is stored as no observation (skipped or null), never as 0.

## SPEC-0002 series

Checked 2026-11-28 on each series' FRED page (`https://fred.stlouisfed.org/series/<id>`: title, units, frequency,
tags) and its newest value on FRED's public CSV (`fredgraph.csv?id=<id>`).

| id | Units | Frequency | FRED copyright tag | Newest on 2026-11-28 |
|---|---|---|---|---|
| DGS1MO, DGS3MO, DGS6MO, DGS1, DGS2, DGS3, DGS5, DGS7, DGS20, DGS30 | Percent, NSA | Daily | public domain | 2026-11-25 |
| DFF (Federal Funds Effective Rate) | Percent, NSA | Daily, 7-day | public domain | 2026-11-26 |
| CPIAUCSL, CPILFESL (CPI-U all items / less food and energy) | Index 1982-1984=100, SA | Monthly | public domain | 2026-10-01 |
| UNRATE | Percent, SA | Monthly | public domain | 2026-10-01 |
| PAYEMS (All Employees, Total Nonfarm) | Thousands of Persons, SA | Monthly | public domain | 2026-10-01 |
| GDPC1 (Real GDP) | Billions of Chained 2017 Dollars, SAAR | Quarterly | public domain | 2026-07-01 |
| VIXCLS (CBOE Volatility Index: VIX) | Index, NSA | Daily, close | **copyrighted: citation required** | 2026-11-26 |
| CP0000EZ19M086NEST (HICP, euro area 19) | Index 2025=100, NSA | Monthly | **copyrighted: citation required** | 2026-10-01 |

`CP0000EZ20M086NEST` (euro area 20) does not exist on FRED (404, 2026-11-28).

Sharing (agent's default, 2026-11-28, until the owner decides): the US-government series follow the owner's DGS10
reasoning (above) and stay on source `fred` (shareable). VIXCLS (Cboe) and the HICP (Eurostat) are third-party
copyrighted, so they sit on source `fred-third-party`, **not shareable**: the owner sees them, viewers do not.
Flipping it is one row (`core.sources.shareable`) and the owner's call.
**Owner's decision, 2026-11-29 (D-026):** every non-shareable source — `fred-third-party` (VIX, HICP), `nbg` and
`fmp` — stays owner-only until the owner invites viewers; there are no viewers yet.

## SPEC-0023 series

Read 2026-12-25 on each series' FRED page, with a web tool that turns a page into text. Both pages carry the tag "Public
Domain: Citation Requested" and also the sentence "Data in this graph are copyrighted. Please review the copyright
information in the series notes before sharing." (the same conflict as DGS10, above).

| id | Title | Units | Frequency | Source, release | Newest | Sharing |
|---|---|---|---|---|---|---|
| PCEPI | Personal Consumption Expenditures: Chain-type Price Index | Index 2017=100, SA | Monthly | U.S. Bureau of Economic Analysis, Personal Income and Outlays | Nov 2026: 132.847 | owner-only (default) |
| DFEDTARU | Federal Funds Target Range - Upper Limit | Percent, NSA | Daily, 7-day | Board of Governors of the Federal Reserve System (US), FOMC Press Release | 2026-12-25: 4.25 | owner-only (default) |

- The target is a range: the lower limit is its own series, `DFEDTARL` (4.00 on 2026-12-25), and is not stored. The site
  shows the upper limit and says so.
- **Owner-only by default:** the owner's decision of 2026-11-15 covers DGS10 only. Both rows sit on `fred-third-party` until
  the owner says otherwise.
- **The Federal Reserve's 2 % goal is defined on PCE:** "inflation at the rate of 2 percent, as measured by the annual change
  in the price index for personal consumption expenditures" — Statement on Longer-Run Goals and Monetary Policy Strategy,
  <https://www.federalreserve.gov/monetarypolicy/monetary-policy-strategy-tools-and-communications-statement-on-longer-run-goals-monetary-policy-strategy-2025.htm>
  (read the same day, the same way).

## SPEC-0024 series

Checked 2026-12-25 on each series' FRED page (`https://fred.stlouisfed.org/series/<id>`), read with a web tool that
summarises long notes, so notes are not quoted in full here. "Copyrighted" = the page's tag "Copyrighted: Citation
Required" or a copyright line in the notes, with "Data in this graph are copyrighted. Please review the copyright
information in the series notes before sharing." That sentence also stands on the H.10 pages, whose tag is
"Public Domain: Citation Requested" (the same conflict as DGS10, above). The owner's decision of 2026-11-15 covers
DGS10 only, so the three H.10 series are owner-only by default until the owner says otherwise.

| id | Title (short) | Units | Frequency | Last observation | Copyright note | Sharing (proposed) |
|---|---|---|---|---|---|---|
| CP0000EZCCM086NEST | HICP, euro area (EA11-1999 … EA20-2023) | Index 2025=100, NSA | Monthly | Nov 2026 | copyrighted, European Union | owner-only |
| 00XEFDEZCCM086NEST | HICP excl. energy, food, alcohol, tobacco, euro area | Index 2025=100, NSA | Monthly | Nov 2026 | copyrighted, European Union | owner-only |
| ECBDFR | ECB Deposit Facility Rate | Percent, NSA | Daily, 7-day | 2026-12-23 | "Copyright, 2021, European Central Bank. Reprinted with permission." | owner-only |
| CLVMNACSCAB1GQEA | Real GDP, euro area (to EA20-2023) | Millions of Chained 2010 Euros, SA | Quarterly | Q3 2026 | copyrighted, Eurostat | owner-only |
| DEXUSEU | US dollars to one euro | NSA | Daily (H.10) | 2026-12-18 | public domain tag | owner-only (default) |
| IUDSOIA | SONIA | Percent, NSA | Daily | 2026-12-22 | copyrighted, Bank of England | owner-only |
| LRHUTTTTGBM156S | Unemployment rate 15+, UK | Percent, SA | Monthly | Aug 2026 | copyrighted, OECD | owner-only |
| NGDPRSAXDCGBQ | Real GDP, UK | Millions of domestic currency, SA | Quarterly | Q3 2026 | copyrighted, IMF | owner-only |
| DEXUSUK | US dollars to one pound | NSA | Daily (H.10) | 2026-12-18 | public domain tag | owner-only (default) |
| IRLTLT01GBM156N | 10-year government bond yield, UK | Percent, NSA | Monthly | Nov 2026 | copyrighted, OECD | owner-only |
| IRSTCI01JPM156N | Call money / interbank rate, Japan | Percent, NSA | Monthly | Nov 2026 | copyrighted, OECD | owner-only |
| LRHUTTTTJPM156S | Unemployment rate 15+, Japan | Percent, SA | Monthly | Oct 2026 | copyrighted, OECD | owner-only |
| JPNRGDPEXP | Real GDP, Japan | Billions of Chained 2015 Yen, SA | Quarterly | Q3 2026 | "Copyright, 2016, Cabinet Office of Japan." | owner-only |
| DEXJPUS | Yen to one US dollar | NSA | Daily (H.10) | 2026-12-18 | public domain tag | owner-only (default) |
| IRLTLT01JPM156N | 10-year government bond yield, Japan | Percent, NSA | Monthly | Nov 2026 | copyrighted, OECD | owner-only |

The IMF's copy of the UK's GDP is owner-only because the FRED page says "copyrighted", although the IMF's own terms
allow publishing with attribution ([[economy-central-asia-caucasus-sources]] §2.1) — the owner may change that.

**Read and left out as stopped** (last observation): GBRCPIALLMINMEI and CPALTT01GBM659N (Mar 2025),
GBRCPALTT01IXNBM (Nov 2023), JPNCPIALLMINMEI and CPALTT01JPM659N (Jun 2021), JPNCPIALLQINMEI (Q2 2021), BOERUKM
(Jan 2017), IRSTCB01JPM156N (Dec 2023), LRHUTTTTEZM156S (Jan 2023), IRLTLT01EZM156N (Jan 2026).
FPCPITOTLZGGBR (World Bank, annual, newest 2025) is current but annual, and is not used.

### SPEC-0024 series against FRED's pages (2026-12-26)

Read again on 2026-12-26, at the owner's request, before the rows become permanent: each series' own public page, one
request each, no API key. All 15 pages opened. The pages were read with a web tool that quotes through a small model,
so a title here is that tool's quotation of the page, not a copy made by hand. None of the 15 pages marks its series
"DISCONTINUED" and none names a successor. "Was" is what the migration `20261226001500_spec0024_fred_series.sql` held
before this check; the row now holds FRED's title and units (`tests/test_spec0024_fred_rows.py` holds the table).
Units are stored without the seasonal adjustment, which stands in the row's definition, as for the SPEC-0002 rows.

| id — page | FRED's title | FRED's units | FRED's frequency | Source — release | Newest | Differed in the migration |
|---|---|---|---|---|---|---|
| CP0000EZCCM086NEST — <https://fred.stlouisfed.org/series/CP0000EZCCM086NEST> | Harmonized Index of Consumer Prices: Total for Euro Area (EA11-1999, EA12-2001, EA13-2007, EA15-2008, EA16-2009, EA17-2011, EA18-2014, EA19-2015, EA20-2023) | Index 2025=100, Not Seasonally Adjusted | Monthly | Eurostat — Harmonized Indices of Consumer Prices (HICP) | Nov 2026 | title (was shortened: "for the Euro Area (EA11-1999 ... EA20-2023)") |
| 00XEFDEZCCM086NEST — <https://fred.stlouisfed.org/series/00XEFDEZCCM086NEST> | Harmonized Index of Consumer Prices: Overall Index Excluding Energy, Food, Alcohol, and Tobacco for Euro Area (same list of compositions) | Index 2025=100, Not Seasonally Adjusted | Monthly | Eurostat — Harmonized Indices of Consumer Prices (HICP) | Nov 2026 | title (was "Total Excluding Energy, Food, Alcohol and Tobacco for the Euro Area (EA11-1999 ... EA20-2023)") |
| ECBDFR — <https://fred.stlouisfed.org/series/ECBDFR> | ECB Deposit Facility Rate for Euro Area | Percent, Not Seasonally Adjusted | Daily, 7-Day | European Central Bank — Key ECB Interest Rates | 2026-12-23 | title ("for the Euro Area"); frequency is stored as "Daily", as for DFF — the job treats both the same |
| CLVMNACSCAB1GQEA — <https://fred.stlouisfed.org/series/CLVMNACSCAB1GQEA> | Real Gross Domestic Product for Euro Area (same list of compositions) | Millions of Chained 2010 Euros, Seasonally Adjusted | Quarterly | Eurostat — National Accounts - GDP (Eurostat) | Q3 2026 | title (was "for the Euro Area (to EA20-2023)") |
| DEXUSEU — <https://fred.stlouisfed.org/series/DEXUSEU> | U.S. Dollars to Euro Spot Exchange Rate | U.S. Dollars to One Euro, Not Seasonally Adjusted | Daily | Board of Governors of the Federal Reserve System (US) — H.10 Foreign Exchange Rates | 2026-12-18 | title and units (were "US Dollars to One Euro, Spot Exchange Rate", "US dollars to one euro") |
| IUDSOIA — <https://fred.stlouisfed.org/series/IUDSOIA> | Daily Sterling Overnight Index Average (SONIA) Rate | Percent, Not Seasonally Adjusted | Daily | Bank of England — SONIA Interest Rate Benchmark | 2026-12-22 | title (was "SONIA, the Sterling Overnight Rate") |
| LRHUTTTTGBM156S — <https://fred.stlouisfed.org/series/LRHUTTTTGBM156S> | Infra-Annual Labor Statistics: Monthly Unemployment Rate Total: 15 Years or over for United Kingdom | Percent, Seasonally Adjusted | Monthly | Organization for Economic Co-operation and Development — Main Economic Indicators | Aug 2026 (updated 15 Dec 2026; "Next Release Date: Not Available") | title (was "Unemployment Rate, Age 15 and over, for the United Kingdom") |
| NGDPRSAXDCGBQ — <https://fred.stlouisfed.org/series/NGDPRSAXDCGBQ> | Real Gross Domestic Product (GDP) for United Kingdom | Millions of Domestic Currency, Seasonally Adjusted | Quarterly | International Monetary Fund — International Financial Statistics | Q3 2026 | title (was "Real Gross Domestic Product for the United Kingdom") |
| DEXUSUK — <https://fred.stlouisfed.org/series/DEXUSUK> | U.S. Dollars to U.K. Pound Sterling Spot Exchange Rate | U.S. Dollars to One U.K. Pound Sterling, Not Seasonally Adjusted | Daily | Board of Governors of the Federal Reserve System (US) — H.10 Foreign Exchange Rates | 2026-12-18 | title and units (were "US Dollars to One Pound Sterling, Spot Exchange Rate", "US dollars to one pound") |
| IRLTLT01GBM156N — <https://fred.stlouisfed.org/series/IRLTLT01GBM156N> | Interest Rates: Long-Term Government Bond Yields: 10-Year: Main (Including Benchmark) for United Kingdom | Percent, Not Seasonally Adjusted | Monthly | Organization for Economic Co-operation and Development — Main Economic Indicators | Nov 2026 | title (was "10-Year Government Bond Yield for the United Kingdom") |
| IRSTCI01JPM156N — <https://fred.stlouisfed.org/series/IRSTCI01JPM156N> | Interest Rates: Immediate Rates (< 24 Hours): Call Money/Interbank Rate: Total for Japan | Percent, Not Seasonally Adjusted | Monthly | Organization for Economic Co-operation and Development — Main Economic Indicators | Nov 2026 | title (was "Call Money / Interbank Rate for Japan") |
| LRHUTTTTJPM156S — <https://fred.stlouisfed.org/series/LRHUTTTTJPM156S> | Infra-Annual Labor Statistics: Monthly Unemployment Rate Total: 15 Years or over for Japan | Percent, Seasonally Adjusted | Monthly | Organization for Economic Co-operation and Development — Main Economic Indicators | Oct 2026 | title (was "Unemployment Rate, Age 15 and over, for Japan") |
| JPNRGDPEXP — <https://fred.stlouisfed.org/series/JPNRGDPEXP> | Real Gross Domestic Product for Japan | Billions of Chained 2015 Yen, Seasonally Adjusted | Quarterly | JP. Cabinet Office — National Accounts of Japan | Q3 2026 | nothing |
| DEXJPUS — <https://fred.stlouisfed.org/series/DEXJPUS> | Japanese Yen to U.S. Dollar Spot Exchange Rate | Japanese Yen to One U.S. Dollar, Not Seasonally Adjusted | Daily | Board of Governors of the Federal Reserve System (US) — H.10 Foreign Exchange Rates | 2026-12-18 | title and units (were "Japanese Yen to One US Dollar, Spot Exchange Rate", "Yen to one US dollar") |
| IRLTLT01JPM156N — <https://fred.stlouisfed.org/series/IRLTLT01JPM156N> | Interest Rates: Long-Term Government Bond Yields: 10-Year: Main (Including Benchmark) for Japan | Percent, Not Seasonally Adjusted | Monthly | Organization for Economic Co-operation and Development — Main Economic Indicators | Nov 2026 | title (was "10-Year Government Bond Yield for Japan") |

No row differed in its frequency, its seasonal adjustment or the kind of its unit (a level stays a level, a rate a
rate; none is shown by FRED as a change). The job reads no unit: it stores FRED's value as answered, and it reads the
frequency only as "daily or not" (`is_daily`, `ingest/job.py`).

Left as they are, for the owner to know:

- **Credit lines.** FRED names the source of the five OECD series "Organization for Economic Co-operation and
  Development" and of Japan's GDP "JP. Cabinet Office"; the rows credit "Organisation for Economic Co-operation and
  Development" (the OECD's own spelling — not checked on the OECD's site in this run) and "Cabinet Office of Japan" (the
  words of the page's copyright line, "Copyright, 2016, Cabinet Office of Japan.").
- **The UK's unemployment rate is four months behind** (newest August 2026) though FRED updated the series on
  15 December 2026; the page does not call it discontinued.
- **The 10-year yields and Japan's rate are monthly figures** of the OECD, not daily market yields; SONIA and the ECB's
  rate are daily.

**FRED's terms, read the same day** (<https://fred.stlouisfed.org/legal/>, no date on the page) — a difference from
"Terms of use" above, **reported, not decided**: among the prohibitions the page lists "Store, cache, or archive any
portion of the FRED® Services or FRED® Content;" and, for the API, "Use the FRED® API in connection with storing,
caching, or archiving any portion of the FRED® Services or FRED® Content;". The section above (2026-11-15) does not
record these sentences, and the project stores FRED's observations in its database. The page also lists "Use the FRED®
Services or FRED® Content in connection with the development or training of any software program or system" and
"Redistribute any third party's proprietary content" "for commercial use without first obtaining express written
permission from the data provider." For "Copyrighted: Citation required" series it says: "These series are under
copyright; but, provided you have not engaged in any prohibited uses, you may use these data series with proper
attribution of the source". The sentences are the web tool's quotations; the page should be read by a person before
anything is decided on them.

### The two figures from outside FRED (2026-12-25)

- **Euro-area unemployment, ECB Data Portal.**
  `https://data-api.ecb.europa.eu/service/data/LFSI/M.U2.S.UNEHRT.TOTAL0.15_74.T?format=csvdata` answered with
  "Unemployment rate, age 15 to 74, total; euro area (changing composition); seasonally adjusted", monthly, newest
  2026-10. Terms: ESCB statistics may be reused free of charge if "the source is quoted" and they are not changed;
  third-party data needs the originator's permission
  (<https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html>).
  The series is planned on its own source row `ecbdata`, owner-only (the project's `ecb` row is the Radar's feed and is
  left as it is).
- **UK and Japan inflation, IMF `CPI` dataflow.**
  `https://api.imf.org/external/sdmx/2.1/data/CPI/GBR+JPN.CPI._T.YOY_PCH_PA_PT.M` answered with both series, newest
  2026-M11. Terms: [[economy-central-asia-caucasus-sources]] §2.1.
