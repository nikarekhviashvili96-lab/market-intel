---
id: economy-central-asia-caucasus-sources
type: domain
title: Economy hub, five countries (Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan) — figures, news feeds, terms, runner reachability
status: living
updated: 2026-12-27
related:
  - "[[news-and-radar-sources]]"
  - "[[georgia-sources]]"
---

# Economy hub sources for Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan

Checked 2026-12-22 between 05:42 and 06:10 UTC by requesting every address below (curl and Python's standard library,
a generic user agent, no key, no registration). Read-only: no product code, no database. **Every figure, period and
address here was seen in an answer during that check**; whatever was not requested, or did not answer, is in
[Not verified](#not-verified). Figures are quoted only to show what the answer held — re-request before building on
one.

The owner's key figures (decision of 2026-12-22): **headline inflation, policy rate, real GDP growth, exchange rate
against the US dollar**. Unemployment only where it came for free. Core inflation and the 10-year yield were dropped
from the check; what was seen by the way is noted in section 2.

## 1. Summary — country by figure

"Latest" is the newest period in the answer of 2026-12-22. "IMF" in the inflation, rate and exchange-rate columns
means the IMF's SDMX data service (`api.imf.org`), not the World Economic Outlook (WEO).

| Country | Headline inflation | Policy rate | Real GDP growth | Exchange rate per US dollar | News items fitting the topics (found / days covered) |
|---|---|---|---|---|---|
| Kazakhstan | IMF `CPI` dataflow, monthly, latest **2026-11**, actual | **no machine-readable source found** (the IMF series has no Kazakhstan rows from 2024 on; the National Bank shows it only in HTML: 15.75% on its home page) | IMF WEO, annual; latest actual **2024** as the WEO states it, 2025 is in the series but not marked actual, **projections 2026–2031** | National Bank of Kazakhstan XML, daily, latest **2026-12-22**, actual | **58** — two feeds read back 30 days (The Astana Times 38, The Times of Central Asia 15), the rest cover 1–13 days |
| Uzbekistan | IMF `CPI`, monthly, latest **2026-09**, actual | **no current machine-readable source found**: IMF monthly series stops at **2025-08**; the Central Bank's open-data JSON is stale (newest row "from 26.03.2024"); current value only in HTML (14% from 04.11.2026) | IMF WEO, annual; latest actual **2025**, projections 2026–2031 | Central Bank of Uzbekistan JSON, daily, latest **2026-12-22**, actual | **43** — 20 of them the Central Bank's own releases (26 days), The Times of Central Asia 11 (29 days), others 2–12 days |
| Kyrgyzstan | IMF `CPI`, monthly, latest **2026-06** (six months old), actual | **no current machine-readable source found**: IMF monthly series stops at **2024-11**; the National Bank publishes an HTML table (12.00% dated 01.12.2026) | IMF WEO, annual; latest actual **2025**, projections 2026–2031 | National Bank of the Kyrgyz Republic XML, daily, latest **2026-12-22**, actual | **16** — The Times of Central Asia 8 (29 days), 24.kg 3 (4 days), Trend 3 (2 days), AKIpress 2 (1 day) |
| Armenia | IMF `CPI`, monthly, latest **2026-09**, actual | IMF `MFS_IR` series `MFS166_RT_PT_A_PT`, monthly, latest **2026-09**, actual (the Central Bank's home page already shows a newer value, HTML only) | IMF WEO, annual; latest actual **2025**, projections 2026–2031 | Central Bank of Armenia SOAP service (XML), daily, latest **2026-12-21**, actual | **1** — feeds cover 2 days only (News.am, Azatutyun); Armenpress has no feed |
| Azerbaijan | IMF `CPI`, monthly, latest **2026-09**, actual | IMF `MFS_IR` series `MFS166_RT_PT_A_PT`, monthly, latest **2026-10**, actual | IMF WEO, annual; latest actual **2024** as the WEO states it, projections 2026–2031 | Central Bank of Azerbaijan XML, daily, latest **2026-12-22**, actual | **8** — feeds cover 2 days only (Trend, APA, AzerNews) plus 2 regional items |

How full each page would be, on machine-readable sources only:

- **All five countries reach four figures** (inflation, GDP growth, exchange rate, and unemployment from the WEO or
  the World Bank), so each passes a "three figures" floor.
- **Policy rate is the weak cell.** Machine-readable and reasonably current only for Armenia (2026-09) and Azerbaijan
  (2026-10), both through the IMF and one to three months behind the central banks' own pages. For Kazakhstan,
  Uzbekistan and Kyrgyzstan the current rate exists only as text or a table in an HTML page.
- **GDP growth is annual everywhere**; no quarterly series was found (the IMF quarterly national-accounts query was
  not completed — see Not verified).
- **Kyrgyzstan's monthly inflation is six months old** at the IMF; no machine-readable national series was found.
- **Unemployment** (not a key figure): IMF WEO `LUR`, annual, latest actual 2024 (Kazakhstan, Kyrgyzstan, Armenia) or
  2025 (Uzbekistan, Azerbaijan), projections to 2031; World Bank `SL.UEM.TOTL.ZS` (modelled ILO estimate), annual,
  latest 2025.

## 2. Figures — per source

### 2.1 IMF World Economic Outlook (annual; actuals and projections)

Two routes to the same database, edition **"World Economic Outlook (October 2026)"** (the DataMapper's own `source`
field, last modified 2026-10-08).

- **SDMX**: `https://api.imf.org/external/sdmx/2.1/data/WEO/KAZ+UZB+KGZ+ARM+AZE.NGDP_RPCH+PCPIPCH+PCPIEPCH+LUR.A?startPeriod=2023`
  — HTTP 200, SDMX-ML (XML), no key. Series run to **2031**. This route says which years are actual: each
  country-and-indicator group carries `LATEST_ACTUAL_ANNUAL_DATA`:

  | Indicator | Kazakhstan | Uzbekistan | Kyrgyzstan | Armenia | Azerbaijan |
  |---|---|---|---|---|---|
  | `NGDP_RPCH` real GDP growth | 2024 | 2025 | 2025 | 2025 | 2024 |
  | `PCPIPCH` inflation, average | 2024 | 2025 | 2025 | 2025 | 2025 |
  | `PCPIEPCH` inflation, end of period | 2024 | 2025 | 2025 | 2025 | 2025 |
  | `LUR` unemployment rate | 2024 | 2025 | 2024 | 2024 | 2025 |

  Every later year is an IMF estimate or projection and must be labelled so. Example seen: Kazakhstan `NGDP_RPCH`
  2024 = 5, 2025 = 6.500001, 2026 = 4.414725 (country update date 9/24/2026).
- **DataMapper**: `https://www.imf.org/external/datamapper/api/v1/NGDP_RPCH/KAZ/UZB/KGZ/ARM/AZE` (same for `PCPIPCH`,
  `PCPIEPCH`, `LUR`) — HTTP 200, JSON, no key, years to 2031. Two traps: (1) **it answers HTTP 403 ("Access Denied")
  to a user agent beginning `Mozilla/5.0`** (a browser's, and `Mozilla/5.0 (compatible; source-check/1.0)`) and HTTP
  200 to `curl/8.5.0` — measured from this machine and from the GitHub runner alike; (2) the answer held all countries (229 for
  `NGDP_RPCH`), not only the five asked for, and **carries no actual/projection flag**. Prefer the SDMX route.
  Indicator list: `https://www.imf.org/external/datamapper/api/v1/indicators`.
- Terms: `https://www.imf.org/en/about/copyright-and-terms` (answered to the `curl` agent), section "Special Terms
  for Statistical Data": users "may download, extract, copy, create derivative works, publish, distribute, and use
  Data" with attribution "Source: International Monetary Fund, Database Name, link"; "for any potential commercial
  reuse of IMF Data" write to the IMF for permission.

### 2.2 IMF SDMX data service (monthly)

All HTTP 200, SDMX-ML (XML), no key. Dataset header of the interest-rate answer: published 2026-12-22T03:36Z.

| Figure | Address requested | Latest period per country |
|---|---|---|
| Headline CPI, year on year (`YOY_PCH_PA_PT`, also index and month-on-month) | `https://api.imf.org/external/sdmx/2.1/data/CPI/KAZ+UZB+KGZ+ARM+AZE.CPI._T..M?startPeriod=2026` | Kazakhstan 2026-M11 (9.24) · Uzbekistan 2026-M09 (6.41) · Kyrgyzstan 2026-M06 (10.98) · Armenia 2026-M09 (4.31) · Azerbaijan 2026-M09 (5.44) |
| Exchange rate, national currency per US dollar (`XDC_USD`; `PA_RT` period average, `EOP_RT` end of period) | `https://api.imf.org/external/sdmx/2.1/data/ER/KAZ+UZB+KGZ+ARM+AZE.XDC_USD.PA_RT+EOP_RT.M?startPeriod=2026` | Kazakhstan, Uzbekistan, Armenia 2026-M10 · Azerbaijan 2026-M09 · Kyrgyzstan 2026-M07 |
| "Monetary policy-related, Rate, Percent per annum" (`MFS166_RT_PT_A_PT`, the IMF's own label) | `https://api.imf.org/external/sdmx/2.1/data/MFS_IR/KAZ+UZB+KGZ+ARM+AZE..M?startPeriod=2024` | Azerbaijan 2026-M10 (6.5) · Armenia 2026-M09 (6.75) · Uzbekistan 2025-M08 (14) · Kyrgyzstan 2024-M11 (9) · **Kazakhstan: no series in the answer** |

- The national daily feeds (2.4) are fresher for the exchange rate; the IMF series is a fallback and a history.
- The same `MFS_IR` answer also held, seen by the way: government bond rates `S13BOND_RT_PT_A_PT` (Armenia to
  2026-M09, Kyrgyzstan to 2025-M02) and Treasury-bill yields `GSTBILY_RT_PT_A_PT` (Armenia to 2026-M09, Uzbekistan to
  2025-M08). Neither is labelled a 10-year yield. Core inflation: the `CPI` answer for Kazakhstan held only the total
  (`_T`) with data; the twelve component indices came back empty for 2026.
- Daily exchange rates from the IMF (`...XDC_USD.PA_RT+EOP_RT.D?startPeriod=2026-11`): HTTP 200 but no series.
- The old host `dataservices.imf.org` does not resolve any more.
- Terms: as in 2.1 (the special terms name "International Financial Statistics" and "Exchange Rate Data").

### 2.3 World Bank (annual; actuals only)

`https://api.worldbank.org/v2/country/KAZ;UZB;KGZ;ARM;AZE/indicator/<CODE>?format=json&mrv=4` — JSON, no key; the
answers say `lastupdated` 2026-12-16.

| Code | What | Latest year with a value |
|---|---|---|
| `NY.GDP.MKTP.KD.ZG` | GDP growth (annual %) | 2025, all five |
| `FP.CPI.TOTL.ZG` | Inflation, consumer prices (annual %) | 2025, all five |
| `SL.UEM.TOTL.ZS` | Unemployment, modelled ILO estimate | 2025, all five |
| `SL.UEM.TOTL.NE.ZS` | Unemployment, national estimate | 2023 Armenia, Kyrgyzstan · 2022 Kazakhstan, Azerbaijan · 2020 Uzbekistan |
| `PA.NUS.FCRF` | Official exchange rate, per US dollar, period average | 2025, all five |

- No forecasts in these series. The World Bank's 2025 GDP growth for Kazakhstan (6.5) is a value the IMF WEO does
  not yet mark as actual (its latest actual year for Kazakhstan is 2024).
- **Unreliable from this machine**: about half of the requests to `api.worldbank.org` timed out (12–25 s, no
  bytes); the others answered in under a second. From the GitHub runner both requests answered (0.2 s). `FR.INR.RINR` was never
  answered here.
- Terms: `https://datacatalog.worldbank.org/public-licenses` — datasets are under "Creative Commons Attribution 4.0
  International license (CC-BY 4.0)" unless labelled otherwise; `https://www.worldbank.org/en/about/legal/terms-of-use-for-datasets`
  asks for attribution to The World Bank Group.

### 2.4 National sources — exchange rate (daily, machine-readable, no key)

| Country | Source | Address that answered | Format | Seen |
|---|---|---|---|---|
| Kazakhstan | National Bank of Kazakhstan | `https://nationalbank.kz/rss/get_rates.cfm?fdate=22.12.2026` (by date) and `https://nationalbank.kz/rss/rates_all.xml` (latest) | XML | date 22.12.2026, USD 463.77 |
| Uzbekistan | Central Bank of Uzbekistan | `https://cbu.uz/en/arkhiv-kursov-valyut/json/USD/2026-12-22/` (one currency, one date) and `https://cbu.uz/en/arkhiv-kursov-valyut/json/` (all, latest) | JSON | Date 22.12.2026, USD 12071.14 |
| Kyrgyzstan | National Bank of the Kyrgyz Republic | `https://www.nbkr.kg/XML/daily.xml` (USD, EUR, CNY, KZT, RUB); `https://www.nbkr.kg/XML/weekly.xml` (more currencies, dated 19.12.2026) | XML, windows-1251, **decimal comma** | Date 22.12.2026, USD 87,4496 |
| Armenia | Central Bank of Armenia | `POST https://api.cba.am/exchangerates.asmx`, SOAP action `http://www.cba.am/ExchangeRatesLatestByISO`, body `<ISO>USD</ISO>` (service description: `https://api.cba.am/exchangerates.asmx?WSDL`; it also lists `ExchangeRatesByDate`, `ExchangeRatesByDateRangeByISO`) | SOAP XML | CurrentDate 2026-12-21, USD 357.7 |
| Azerbaijan | Central Bank of Azerbaijan | `https://www.cbar.az/currencies/22.12.2026.xml` (the date is in the path) | XML | Date 22.12.2026, a `USD` entry is present (its value was not read) |

- The Central Bank of Armenia's plain GET `https://api.cba.am/exchangerates.asmx/ExchangeRatesLatest` answered HTTP
  500; only the SOAP POST works.
- Terms: Kazakhstan — `https://www.nationalbank.kz/en/page/data-usage-terms`: official statistical information may be
  used "freely, free of charge, indefinitely … copy, publish, distribute with reference to the source … use for the
  purpose of creation of program products and applications". Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan central
  banks: **terms not found** — the home pages carry only a copyright line ("© 2005–2026 The Central Bank of the
  Republic of Uzbekistan", "All Rights Reserved" at cba.am, "© 2026 All rights reserved" at cbar.az; none found at
  nbkr.kg).

### 2.5 National sources — policy rate

No national machine-readable source for the current policy rate was found in any of the five.

| Country | Where the current rate is | Format | Seen |
|---|---|---|---|
| Kazakhstan | `https://nationalbank.kz/en` (home page); decisions as press releases, `https://nationalbank.kz/en/news/press-relizy/rubrics/2275` | HTML only | "15.75% Base rate" |
| Uzbekistan | `https://cbu.uz/en/` (home page); `https://cbu.uz/en/monetary-policy/refinancing-rate/` | HTML only | "Policy rate 14% from 04.11.2026" |
| Uzbekistan | `https://cbu.uz/upload/open_data/0008/4-009-0008_eng.json` (open-data set 4-009-0008 "Policy rate of the Central bank", listed at `https://cbu.uz/en/services/open_data/portal/`, also XML, CSV, XLSX) | JSON, **stale** | newest row "from 26.03.2024", 13.5 — it disagrees with the home page, so it cannot be used |
| Kyrgyzstan | `https://www.nbkr.kg/index1.jsp?item=123&lang=ENG` — a table "Date / Policy rate, % / Overnight credit / Overnight deposit" | HTML only | 01.12.2026: 12.00 |
| Armenia | `https://www.cba.am/en/` (home page) | HTML only | "7.25% Policy Rate"; news item of 15.12.2026 "Policy rate has been increased by 0.25 percentage point to 7.25%" |
| Azerbaijan | `https://www.cbar.az/home?language=en` (home page) | HTML only | "From 24.09.2026 … Refinancing rate 6.5%" |

The National Bank of Kazakhstan's home page links an "Open Data Repository", `https://data.nationalbank.kz/`: it did
**not answer** from this machine (connection failed after 21 s) and was not probed from the runner.

### 2.6 National sources — inflation and GDP (statistics offices)

Each office's site answered, but **no machine-readable series address was found** for monthly inflation or quarterly
GDP in this check (the sites were searched only from their home and open-data pages; a deeper search is open).

| Country | Office | Address that answered | What was found | Terms |
|---|---|---|---|---|
| Kazakhstan | Bureau of National Statistics | `https://stat.gov.kz/en/`, `https://stat.gov.kz/en/open-data/`; links to `https://new-taldau.stat.gov.kz/iastaldaufront-2-1/en/home` (answered, a script-driven page) | HTML only | `https://stat.gov.kz/en/description/`: official statistics may be used "for any purposes … freely, free of charge … with a reference to the source" |
| Uzbekistan | Statistics agency | `https://stat.uz/en/` (13 s to answer), `https://siat.stat.uz/` | HTML only; `https://api.siat.stat.uz/sdmx/json/1` answered 404 | footer of stat.uz: "a link to www.stat.uz should be provided … Creative Commons Attribution 4.0 International" |
| Kyrgyzstan | National Statistical Committee | `https://stat.gov.kg/en/`, `https://stat.gov.kg/en/opendata/`, `https://stat.gov.kg/en/opendata/category/1/` (GDP tables) | HTML pages; no file address read | `https://stat.gov.kg/en/ATTRIBUTION-NONCOMMERCIAL-SHAREALIKE-4-INTERNATIONAL/`: Creative Commons BY-**NC**-SA 4.0 — non-commercial |
| Armenia | Armstat | `https://armstat.am/en/` | HTML only; `https://armstatbank.am/api/v1/en/ArmStatBank/` failed on its TLS certificate (name mismatch) | footer: "By using the website, please refer to Statistical Committee RA" |
| Azerbaijan | State Statistical Committee | `https://www.stat.gov.az/?lang=en`, `https://www.stat.gov.az/menu/6/opendata/` | HTML only | terms not found |

Inflation as the central banks show it on their home pages (HTML only, a cross-check, not a source): Kazakhstan
"9.2% Annual inflation", Uzbekistan "Inflation 7.0%", Armenia "4.3% Annual Inflation (November 2026)", Azerbaijan
"Annual inflation 5.5% - November 2026".

## 3. Reachability from GitHub's runners

One read-only workflow, `economy-sources-probe`, on the branch `probe-economy-sources` only (commit `a6259fa`, never
merged): no secrets, no checkout, no database, `permissions: contents: read`, one `curl` per address with a 25 s
limit. **Run 50985048359**, 2026-12-22 05:53 UTC, `ubuntu-latest`: 43 requests, **42 answered HTTP 200**; the one refusal is
the user-agent case below.

- IMF DataMapper: 200 with the `curl/8.5.0` agent, **403 with the `Mozilla/5.0 (compatible; …)` agent** — the same
  as from this machine, so it is the user agent, not the runner.
- IMF SDMX (`WEO`, `CPI`, `ER`, `MFS_IR`): 200. World Bank (`NY.GDP.MKTP.KD.ZG`, `FP.CPI.TOTL.ZG`): 200.
- National banks: `nationalbank.kz` (both rate feeds, home, press releases) 200; `cbu.uz` (rate JSON, home, both RSS
  feeds) 200; `www.nbkr.kg` (daily XML, home) 200; `api.cba.am` (WSDL and the SOAP POST) 200, `www.cba.am` 200;
  `www.cbar.az` (rate XML, press releases) 200.
- Statistics offices' home pages: `stat.gov.kz`, `siat.stat.uz`, `stat.gov.kg`, `armstat.am`, `www.stat.gov.az` 200.
- All fifteen outlet feeds of section 4.1: 200.

This is one run at one moment: "reachable on 2026-12-22", not a promise. Not probed from the runner:
`data.nationalbank.kz`, `stat.uz`, the Central Bank of Uzbekistan's open-data file, the older feed pages
(`?paged=N`), and the HTML rate pages of 2.5 other than the home pages.

## 4. News

### 4.1 Outlets — feeds that answered

All RSS 2.0, HTTP 200, every item dated. "Days held" is the span of dates in one answer of the feed.

| Outlet | Feed address | Items / days held | Terms (address — wording in short) |
|---|---|---|---|
| Eurasianet | `https://eurasianet.org/rss` | 10 / 12 days; dates as "Dec 21, 2026" (no time) | `https://eurasianet.org/about/republishing` — Creative Commons BY-ND 4.0; republishing allowed with credit and a link; no photographs |
| bne IntelliNews | `https://www.intellinews.com/feed` (`/rss` gives the same) | 37 / 2 days | `https://www.intellinews.com/terms/` — a subscriber agreement; no wording on reuse of headlines found |
| The Times of Central Asia | `https://timesca.com/feed/`; older pages `?paged=2` … | 10 per page; read back to 2026-11-20 in 26 pages | `https://timesca.com/contact-us/terms-of-service/` — "personal, non-commercial use"; no reproduction or distribution without written permission |
| The Astana Times | `https://astanatimes.com/feed/`; older pages `?paged=2` … | 10 per page; read back to 2026-11-21 in 30 pages | terms not found (footer: "© 2010-2026 The Astana Times") |
| Kursiv Media (English) | `https://kz.kursiv.media/en/feed/` | 100 / 13 days; `?paged=2`–`4` returned nothing older | terms not found (the home page could not be read as text) |
| RFE/RL (English, all topics) | `https://www.rferl.org/api/` | 20 / 5 days | `https://about.rferl.org/use-our-content/` — "welcomes the reuse, republication, and redistribution of text-based content" with credit and a link; sale and AI training prohibited |
| Kun.uz (English) | `https://kun.uz/en/news/rss` | 15 / 4 days | footer of `https://kun.uz/en` — use "permitted only with the written consent of the editorial office" |
| Daryo (English) | `https://daryo.uz/en/feed/` | 30 / 4 days | `https://daryo.uz/en/page/terms-of-use/` — copying only with written permission; quoting needs a hyperlink |
| 24.kg (English) | `https://24.kg/english/rss/` | 50 / 4 days | footer of `https://24.kg/english/` — "personal use only … may not be distributed without the written permission" |
| AKIpress | `https://akipress.com/rss/news.rss` | 20 / 1 day | footer of `https://akipress.com/` — republication prohibited without a written agreement; "any citation must be accompanied by a hyperlink" |
| Azatutyun (RFE/RL's Armenian service; the feed's items are in English) | `https://www.azatutyun.am/api/` | 20 / 2 days | not verified for this site (RFE/RL's page above was read for rferl.org) |
| News.am (English) | `https://news.am/eng/rss/` | 100 / 2 days | footer of `https://news.am/eng/` — content may not be republished "without proper attribution" |
| Trend (English) | `https://en.trend.az/feeds/index.rss` | 25 / 2 days | `https://www.trend.az/copyright`, `https://www.trend.az/terms-of-service` — personal, non-commercial use; reprinting needs written permission |
| APA (English) | `https://en.apa.az/rss` | 50 / 2 days | footer of `https://en.apa.az/` — "When you use information from this site link to the relevant required" |
| AzerNews | `https://www.azernews.az/feed.php` | 25 / 2 days | `https://www.azernews.az/copyright` — quotation up to one third with a hyperlink; **no use "in … news aggregators, or datasets" and no automated copying without written permission** |

Did not answer as a feed: Armenpress (`https://armenpress.am/en/rss/` 404; `https://armenpress.am/en?feed=2`, the
address its home page links, returned the HTML page; terms at `https://armenpress.am/en/terms` require written
permission for reproduction); `https://eurasianet.org/rss.xml`, `/feed` (404 — the working address is `/rss`);
`https://caspiannews.com/feed` (403); `https://www.interfax.kz/rss/en` (404); `https://www.intellinews.com/feed/kazakhstan`
(an HTML page, no items).

Showing a headline with a link to the outlet is the lightest use and still needs the owner's reading of each term:
Eurasianet and RFE/RL allow reuse outright; AzerNews names aggregators as needing permission; several others restrict
"distribution" of their material without saying whether a linked headline counts.

### 4.2 The central banks' own English press releases

| Bank | Feed? | Address that answered | Seen |
|---|---|---|---|
| National Bank of Kazakhstan | **no feed found** — HTML list | `https://nationalbank.kz/en/news/press-relizy` | dated items, e.g. 04.12.2026 "On maintaining the base rate at 15.75% following the forecast round" |
| Central Bank of Uzbekistan | **RSS** | `https://cbu.uz/en/press_center/releases/rss/` (17 items, 2026-11-20 to 2026-12-18) and `https://cbu.uz/en/press_center/news/rss/` (4 items) | dated items in English |
| National Bank of the Kyrgyz Republic | **no feed found** — HTML lists | `https://www.nbkr.kg/index1.jsp?item=2546&lang=ENG` (Board's policy-rate press releases), `https://www.nbkr.kg/index1.jsp?item=141&lang=ENG` | newest "26.10.2026: Press release on policy rate of the National Bank of the Kyrgyz Republic" |
| Central Bank of Armenia | **no feed found** — HTML list | `https://www.cba.am/en/press-releases/` | the home page lists news dated 15.12.2026 |
| Central Bank of Azerbaijan | **no feed found** — HTML list | `https://www.cbar.az/press-releases?language=en` | dated items, e.g. 10.12.2026 "Moody's upgrades Azerbaijan's sovereign credit rating to Baa2 for the first time" |

"No feed found" means: the home page and the press page hold no link containing `rss`, `feed` or `atom`, and the
guesses `https://www.nbkr.kg/rss.jsp?lang=ENG` and `https://www.cbar.az/rss/press-releases?language=en` answered 404.
Terms: as in 2.4 (found only for Kazakhstan, and those speak of statistical information, not press releases).

### 4.3 How many items fit the owner's topics

The sample was **1,069 real items** dated 2026-11-22 to 2026-12-22 from the seventeen feeds (fifteen outlets and the
two Central Bank of Uzbekistan feeds), each with its feed, date, title, link, the country assignment and the yes/no
judgement. Summaries are not stored (the repository is public and several outlets forbid reuse); the file records
which country matches came from the title alone.

The file saved next to this document, `docs/domain/economy-em-news-sample-2026-12-22.json`, now holds **648 items of
ten feeds**. On 2026-12-22, on the owner's decision (D-106), the 421 items of the seven outlets whose terms restrict
reuse were removed from it entirely — title, link and date: The Times of Central Asia (256), 24.kg (50), Trend (25),
AzerNews (25), Kun.uz (15), Daryo (30) and AKIpress (20). For them the file keeps only counts, in its
`titles_removed` block: items removed, items assigned to each country, and how many of those were judged yes, no or
not judged. The figures in this section were computed on 2026-12-22 on the full sample before the titles of N3/N4
outlets were removed from the public file; they cannot be recomputed from the public file for those outlets (N3 and
N4 are SPEC-0018's names for the outlets left out for their terms: these seven).

**Country** — a case-insensitive keyword match in title plus feed summary:

- Kazakhstan: `kazakh`, `astana`, `almaty`, `tenge`, `nbk`, `tokayev`, `kase`, `aifc`
- Uzbekistan: `uzbek`, `tashkent`, `cbu`, `mirziyoyev`, `soum`, `samarkand`
- Kyrgyzstan: `kyrgyz`, `bishkek`, `nbkr`, `japarov`, `osh`
- Armenia: `armenia`, `yerevan`, `dram`, `pashinyan`, `cba`
- Azerbaijan: `azerbaijan`, `azeri`, `baku`, `manat`, `cbar`, `aliyev`, `socar`
- every item of the Central Bank of Uzbekistan's own feeds counts as Uzbekistan.

An item can belong to several countries. A national outlet's item with no such word gets **no** country (so a 24.kg
headline about a processing plant in a Kyrgyz region, which names the region and not the country, is not counted). 727 items got a country; 124 of them only
through the summary.

**Topic** — yes/no by reading the title of each of the 727 items: yes when the title is about the economy (growth,
inflation, trade and export figures, the budget, taxes, public debt, investment at national level, ratings), financial
stability, the financial sector (banks, lending, payments, capital markets, the state funds) or central banking. No
for single-company deals, energy and transport projects without a money angle, politics, culture, sport. All 20 items
of the Central Bank of Uzbekistan's own feeds are yes. The 342 items with no country were not judged.

Result: **121 items are yes.** Per country (an item can count twice): Kazakhstan 58, Uzbekistan 43, Kyrgyzstan 16,
Azerbaijan 8, Armenia 1.

| Feed | Items in the window / days covered | Kazakhstan | Uzbekistan | Kyrgyzstan | Armenia | Azerbaijan |
|---|---|---|---|---|---|---|
| The Astana Times (read back through 30 pages) | 291 / 30 | 38 of 291 | 1 of 13 | 0 of 1 | 0 of 0 | 0 of 9 |
| The Times of Central Asia (read back through 26 pages) | 256 / 29 | 15 of 94 | 11 of 63 | 8 of 40 | 0 of 1 | 1 of 10 |
| Central Bank of Uzbekistan — press releases | 16 / 26 | – | 16 of 16 | – | – | – |
| Central Bank of Uzbekistan — news | 4 / 4 | – | 4 of 4 | – | – | – |
| Kursiv Media (English) | 100 / 13 | 3 of 40 | 0 of 3 | 0 of 0 | 0 of 0 | 1 of 1 |
| Eurasianet | 10 / 12 | 1 of 4 | 1 of 4 | 0 of 0 | 0 of 1 | 0 of 2 |
| RFE/RL (English, all) | 20 / 5 | 0 of 0 | 0 of 0 | 0 of 0 | 0 of 0 | 0 of 1 |
| Kun.uz (English) | 15 / 4 | 0 of 0 | 6 of 13 | 0 of 0 | 0 of 0 | 0 of 0 |
| Daryo (English) | 30 / 4 | 0 of 3 | 2 of 25 | 0 of 3 | 0 of 0 | 0 of 0 |
| 24.kg (English) | 50 / 4 | 0 of 0 | 0 of 0 | 3 of 42 | 0 of 0 | 0 of 0 |
| bne IntelliNews | 37 / 2 | 0 of 0 | 0 of 0 | 0 of 0 | 0 of 0 | 0 of 0 |
| Azatutyun | 20 / 2 | 0 of 0 | 0 of 0 | 0 of 0 | 0 of 3 | 0 of 0 |
| News.am (English) | 100 / 2 | 0 of 0 | 0 of 0 | 0 of 0 | 1 of 40 | 0 of 6 |
| Trend (English) | 25 / 2 | 1 of 4 | 2 of 2 | 3 of 3 | 0 of 0 | 3 of 10 |
| APA (English) | 50 / 2 | 0 of 0 | 0 of 0 | 0 of 0 | 0 of 0 | 1 of 11 |
| AzerNews | 25 / 2 | 0 of 0 | 0 of 0 | 0 of 0 | 0 of 2 | 2 of 11 |
| AKIpress | 20 / 1 | 0 of 1 | 0 of 2 | 2 of 10 | 0 of 0 | 0 of 0 |

Each cell is "fitting items of items assigned to that country".

**These are not thirty-day counts except for the first three rows.** Only The Astana Times and The Times of Central
Asia (through `?paged=N`) and the Central Bank of Uzbekistan's releases reach back about thirty days; every other
feed holds one to thirteen days, so Armenia's 1 and Azerbaijan's 8 come from two days of their national outlets.
Nothing was extrapolated.

What the sample shows for a filter rule:

- A mechanical keyword pre-check for the topic (stored as `topic_keyword_hit`) agreed poorly with reading: of the 727
  items, 105 were keyword-yes and read-yes, **130 keyword-yes but read-no**, 16 keyword-no but read-yes, 476 both no.
- Country false matches seen: `manat` catches Turkmenistan's currency (a headline from The Times of Central Asia
  about a Turkmen manat banknote was assigned to Azerbaijan); The Astana Times' summaries open with the dateline
  "ASTANA", so nearly every item of that feed is assigned to Kazakhstan whatever its subject (e.g. "EDB Plans to
  Invest at Least $500 Million in Uzbekistan in 2027").
- bne IntelliNews' general feed held no item naming any of the five countries in two days.

## Not verified

- **The 30-day news count** for every feed except The Astana Times, The Times of Central Asia and the Central Bank of
  Uzbekistan's releases: those feeds hold 1–13 days. The yes/no judgement is one reader's, from titles only.
- **Quarterly GDP**: the IMF quarterly national-accounts dataflow (`QNEA`) answered HTTP 400 to two guessed keys
  (wrong number of dimensions); the right key was not worked out. No national quarterly series was found.
- **Whether `MFS166_RT_PT_A_PT` is each central bank's headline policy rate**: its IMF label is "Monetary
  policy-related, Rate"; Azerbaijan's 6.5 (2026-M10) equals the refinancing rate on the bank's home page, the others
  were not compared period by period.
- **A machine-readable national source for the policy rate** in any of the five, and for monthly inflation or GDP at
  any statistics office: not found from the pages read; deeper pages (the Central Bank of Uzbekistan's "CBUSS"
  statistics portal, Kazakhstan's `new-taldau`, `data.gov.kg`, the offices' data tables) were not explored.
- `https://data.nationalbank.kz/` (no connection); `https://armstatbank.am/` (TLS certificate name mismatch);
  World Bank `FR.INR.RINR` (timed out).
- **Terms not found**: the central banks of Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan; Azerbaijan's statistics
  committee; The Astana Times; Kursiv Media; Azatutyun. bne IntelliNews' terms page was read but nothing on headline
  reuse was found. No terms page was read in full; the wording quoted is what a search of the page text returned.
- The US dollar value in the Central Bank of Azerbaijan's file: not read on 2026-12-22, **read on 2026-12-25**
  ("Re-checked for PLAN-0010" above).
- **The Central Bank of Armenia's answer in full**: on 2026-12-25 the host did not accept a connection from the build
  machine, three times; its exact XML shape is not recorded here.
- **Runner reachability** is one run (50985048359); the addresses listed at the end of section 3 were not in it.
- Core inflation and the 10-year yield: dropped from the check by the owner's decision; only what section 2.2 notes
  was seen.
- No key was needed by any address here; none of the sources was registered with.

## Re-checked for PLAN-0010 (2026-12-25, 10:13–10:16 UTC)

Asked from the build machine with the daily job's own HTTP client and its ordinary user agent (`python-httpx/…`), no
key, one request per address below. The answers are the test files in `tests/fixtures/economy/` (a bank's file cut to
its US-dollar entry). What a GitHub runner gets is known only after the first daily run.

| Source | Answer | How a span of dates is asked | Newest value seen |
|---|---|---|---|
| IMF `CPI` | 200 in 1.1 s | `startPeriod=2026-01`; periods read "2026-M11" | `YOY_PCH_PA_PT`: Kazakhstan 2026-M11 9.237875 · Kyrgyzstan 2026-M06 10.977246 |
| IMF `WEO` | 200 in 0.6 s | `startPeriod=2023`; to 2031 | the actual flag as in 2.1: `NGDP_RPCH` 2024 for Kazakhstan and Azerbaijan, 2025 for the others |
| World Bank `NY.GDP.MKTP.KD.ZG` | 200 in 0.5 s | `date=2015:2026&per_page=1000` | 2025, all five |
| World Bank `SL.UEM.TOTL.ZS` | 200 in 0.4 s — **the series answers**; not yet asked from a runner | the same | 2025, all five: Armenia 12.871, Azerbaijan 5.457, Kazakhstan 4.771, Kyrgyzstan 3.526, Uzbekistan 4.622 |
| National Bank of Kazakhstan `rates_all.xml` | 200 in 0.8 s | the latest day only; `get_rates.cfm?fdate=DD.MM.YYYY` by date | 25.12.2026, 459.23 per 1 |
| Central Bank of Uzbekistan, dated JSON | 200 in 0.7 s | the date in the path | 25.12.2026, 12106.23 per 1 |
| National Bank of the Kyrgyz Republic `daily.xml` | 200 in 0.7 s | none | **Date 26.12.2026** (the next day), 87,4500 per 1 |
| Central Bank of Armenia, SOAP | **no connection, three times** (21–22 s each) | — | **not read: no recorded answer exists** |
| Central Bank of Azerbaijan, dated XML | 200 in 1.0 s | the date in the path | 25.12.2026, **USD 1.7 per 1 — the value is read** |

- **A rate's date is the day it applies to**, and the Kyrgyz file already carries the next day's by the afternoon. The
  daily run starts at 22:30 UTC, when it is already the next day in all five countries (UTC+4 to UTC+6).
- **Weekends**, asked for Sunday 20 December 2026: Kazakhstan's dated address answers with the Sunday's own date
  (463.02, change 0.00); Uzbekistan's answers with 19.12.2026; Azerbaijan's with 18.12.2026 (Friday). Asked for the next
  day (26 December), Uzbekistan's and Azerbaijan's answer with their newest, 25.12.2026. The Kyrgyz and Armenian files
  take no date in the address used, so their weekend date was not seen.

**The Pension Fund of Georgia** ([[georgia-sources]]), asked the same day from the same machine: all seven series
answered in 2.7 s together (four monthly news items read), newest 2026-12-25.

## Re-checked for PLAN-0012 (2026-12-25, 13:05 UTC): the five policy-rate pages

One request per address from the build machine, through the daily job's own request code and its ordinary user agent
(`python-httpx/0.28.1`), no key. No page needs scripts: label and number are in the answer itself. Trimmed copies:
`tests/fixtures/policy_rate/`. What a GitHub runner gets is known only after the first daily run.

| Bank | `robots.txt` | Page | Shown on 2026-12-25 | Where the number is |
|---|---|---|---|---|
| Kazakhstan, `https://nationalbank.kz/en` | 200; the home page is not among the forbidden addresses | 200, 0.7 MB | "15.75%" "Base rate" | `p.stats__number` before `p.stats__label`; "Base rate" also stands as a news item's topic and in headlines with other numbers |
| Uzbekistan, `https://cbu.uz/en/` | 200; the home page is not forbidden (only internal folders and addresses with technical parameters) | 200, 0.4 MB | "Policy rate" "14%" "from 04.11.2026" | `div.dashboard__informer_title`, then `span` and `small`; "Policy rate" also stands in two menus |
| Kyrgyzstan, `https://www.nbkr.kg/index1.jsp?item=123&lang=ENG` | **404: none published** | 200, 60 kB | newest row 01.12.2026: 12.00 | a table of 8 rows, 27.01.2026 to 01.12.2026, newest first; rows repeat an unchanged rate under a new date |
| Armenia, `https://www.cba.am/en/` | **none published**: the address answers 200 with the bank's home page in Armenian, not with rules | 200, 63 kB | "7.25%" "Policy Rate" | `span.statistic-list__percent` before `div.statistic-list__title` |
| Azerbaijan, `https://www.cbar.az/home?language=en` | **404: none published** | 200, 135 kB | "Interest rates", "From 24.09.2026", "Refinancing rate" "6.5%" | the card "Interest rates": its date, then the label and the number |

- No wording that forbids automated reading was found on these five pages (searched for "robot", "automat", "scrap",
  "crawl", "copyright", "rights reserved"): only the notices "All Rights Reserved" (Armenia, Azerbaijan) and "©" (Uzbekistan).
  Terms pages were not searched again: section 2.4 stands.
- **The reader run once on each full page as fetched** (`ingest/policy_rate.py`, 2026-12-25; the full pages are not in
  the repository): Kazakhstan 15.75, no date on the page; Uzbekistan 14 from 2026-11-04; Kyrgyzstan 12.00 from
  2026-12-01; Armenia 7.25, no date on the page; Azerbaijan 6.5 from 2026-09-24. All five are read; none is left out.
- **Armenia's web page answers** although its exchange-rate address (`api.cba.am`) did not on the same day.
- The Kyrgyz page also names a file "for automatic loading" with its policy and overnight rates,
  `http://www.nbkr.kg/XML/weeklyRates.xml`: **not requested**; the spec names the page.

## Re-checked for D-144 (2026-12-26, 12:05–12:12 UTC): the Central Bank of Armenia, its terms and the dram's rate

Six requests from the build machine with the daily job's HTTP client and its ordinary user agent
(`python-httpx/0.28.1`), no key, each address once. This section replaces what sections 2.4 and "Not verified" say of
this bank's terms ("terms not found").

| Address | Answer | What it holds |
|---|---|---|
| `https://www.cba.am/robots.txt` | **302 to `/`: no rules are published** | — |
| `https://api.cba.am/robots.txt` | **no connection** (21 s) | — |
| `POST https://api.cba.am/exchangerates.asmx` (`ExchangeRatesLatestByISO`, USD) | **no connection** (21 s) — the fifth failed try in two days (three on 2026-12-25) | nothing: the service's answer is still not recorded |
| `https://www.cba.am/en/` (home page) | 200, 63 kB, 1.3 s | the box "Exchange Rates": "USD", "1", "357.13", a change of "0.06", and under the table "Updated at: 25.12.2026" (also EUR and RUB); the policy rate "7.25%" as before |
| `https://www.cba.am/en/terms-of-use/` | 200, 43 kB | the bank's terms of use, quoted below |
| `https://www.cba.am/en/exchange-rates-retrieval/` | 200, 41 kB | the bank's own page on its rates service, quoted below |

- **Terms of use** (`https://www.cba.am/en/terms-of-use/`, read in full, English version): "By accessing or using the
  Website, you agree to be bound by the terms and conditions set forth herein". On the content: "All content, including
  but not limited to text, graphics, logos, images, audio clips, digital downloads, and software, available on the
  Website is the property of Central Bank or its licensors and is protected by copyright, trademark, and other
  intellectual property laws." On its use: "The information provided on the Website is for general informational
  purposes only and does not constitute financial, investment, or legal advice." And: "In case of conflict between the
  English and Armenian versions of these Terms and the texts in different languages, the Armenian shall prevail." (the
  Armenian version was not read). **Nothing in them speaks of automated reading, robots or scraping, and nothing
  forbids reading the site; nothing gives leave to republish its content either.** So: reading is not forbidden; the
  values stay owner only.
- **The bank invites programs to read its rates** (`https://www.cba.am/en/exchange-rates-retrieval/`): "Below mentioned
  functions give access to receive information about CBA rates and integrate them to your web parts." It lists
  `ExchangeRatesByDate`, `ExchangeRatesByDateByISO`, `ExchangeRatesLatest` ("Retrieve the latest published rates.
  Including trend. Recommanded for Web sites integration."), `ExchangeRatesLatestByISO` and `ISOCodes`, all at
  `http://api.cba.am/exchangerates.asmx` — the host that does not accept a connection from the build machine. A GitHub
  runner reached it once (section 3, 2026-12-22); whether it still does was not tried.
- **Where the dram's rate is read from, therefore: the home page**, the same address and the same single daily request
  as the policy rate (PLAN-0012). Markup: `h2.news__right-title` "Exchange Rates"; a `table.news__table` with a row per
  currency of four `td.news__table-cell` (code, the number of units, the rate with `news__table-cell--value`, the
  change); then `span.news__exchange-date` "Updated at: DD.MM.YYYY". No script is needed. A trimmed copy with the
  US-dollar row alone: `tests/fixtures/economy/cba.html`. The reader (`ingest/economy.py`, `parse_cba`) run once on the
  full page as fetched (not in the repository): 357.13 for 2026-12-25.
- **How the rate is dated**: by the box's "Updated at" day. On Saturday 2026-12-26 the page still said 25.12.2026
  (Friday), so the bank does not move the date on a weekend. Whether "Updated at" is the day the rate was set or the
  day it applies to was **not established**; the other four banks' files give the day the rate applies to.
- **History**: the home page holds the newest rate only; the page `https://www.cba.am/en/exchange-rates-archive/` is
  linked from it and was **not requested**. The stored history therefore begins with the first daily run.
- **Seen by the way, never requested**: the home page ends with a link without text to an address of random letters
  (a trap for crawlers that follow every link, by its look). The job asks for the one address written in its code and
  follows no link from a page.
- **Other sources of the dram's rate that were not used** (a new source is the owner's decision): the bank's own rates
  service above, once its answer can be recorded; the IMF's `ER` data set, on the IMF service the job already asks for
  other figures (section 2.2: monthly, Armenia to 2026-M10 as seen on 2026-12-22 — a monthly figure two months late,
  not a daily rate). BIS statistics were not looked at.

## Re-checked for D-712 (2026-12-27, 18:19–18:30 UTC): may a year of past rates be read from each of the five banks?

The owner's question (2026-12-27): does each central bank give its past official rates, and do its terms and its
`robots.txt` allow reading them? The owner's rule for the answer: a page that refuses, or terms that forbid **or are
silent**, mean no reading for that bank, and no other address of the same bank is tried to get round it. Asked from
the build machine with the daily job's HTTP library and its ordinary user agent (`python-httpx/…`), no key, one request
at a time with a pause, redirects not followed. Every quotation below is from the answer's own bytes as saved in this
check (none came through the web tool). The stored series are the five of `ingest/economy.py` (`_RATE_OFFSETS`).

| Bank (series) | Past rates at an official address | `robots.txt` today | Terms on reading and reuse | May the year be read? |
|---|---|---|---|---|
| National Bank of Kazakhstan (`NBKKZTUSD`) | `https://nationalbank.kz/rss/get_rates.cfm?fdate=DD.MM.YYYY`: 200, XML, 14 kB, all currencies of one day; asked once, for 24.12.2026 | 200; the address is not among the forbidden ones | allow it in words | **yes** |
| Central Bank of Uzbekistan (`CBUUZSUSD`) | not seen today | **no connection** (two tries) | **not read today**; "terms not found" on 2026-12-22 | **no** |
| National Bank of the Kyrgyz Republic (`NBKRKGSUSD`) | not looked for: `daily.xml` takes no date | **404: none published** | **none found** on the home page | **no** |
| Central Bank of Armenia (`CBAAMDUSD`) | the page `https://www.cba.am/en/exchange-rates-archive/` (a form "From"/"To" and a link "Download"); the rates service on `api.cba.am` | `www.cba.am`: **302 to `/`, no rules published**; `api.cba.am`: **no connection** | **silent** on automated reading | **no** |
| Central Bank of Azerbaijan (`CBARAZNUSD`) | `https://www.cbar.az/currencies/DD.MM.YYYY.xml`: 200, XML, 13 kB; asked once, for 24.12.2026 | **404: none published** (the answer is the site's own "not found" page) | **none found**: a privacy page and "© 2026 All rights reserved" | **no** |

- **Kazakhstan — yes.** `https://nationalbank.kz/robots.txt` (200, 64 lines, one group `User-agent: *`): the only lines
  under `/rss/` are "Disallow: /rss/gold_rate.xml", "Disallow: /rss/gold_rates.xml" and the three
  "Disallow: /en/rss/inflation_rates.xml" (also `/kz/`, `/ru/`); `/rss/get_rates.cfm` and `/rss/rates_all.xml` are not
  named. Terms, `https://nationalbank.kz/en/page/data-usage-terms` (200; the `www.` address answers 301 to it), under
  the heading "Сonditions for the use of official statistical information.": "Users can use official statistical
  information (including repeatedly) freely, free of charge, indefinitely and without limitation of the territory of
  use, including copy, publish, distribute with reference to the source, modify and combine with other information, as
  well as use for the purpose of creation of program products and applications." The dated answer's form: a root
  `<rates>` with one `<date>24.12.2026</date>` and an `<item>` per currency (`<title>USD</title>`,
  `<description>461.66</description>`, `<quant>1</quant>`) — the day stands once at the top, not in each item as in
  `rates_all.xml` (`pubDate`). A trimmed copy: `tests/fixtures/economy/nbk_dated.xml`. **How far back the address
  answers was not established**: the dates asked so far are 20, 22 (2026-12-22) and 24 December 2026; a date a year
  back was never asked. One day needs one request, so a year is 365 requests.
- **Uzbekistan — no, because nothing could be read today.** `https://cbu.uz/robots.txt` (twice), `https://cbu.uz/en/`
  and `https://cbu.uz/en/arkhiv-kursov-valyut/json/USD/2026-12-24/` each ended without a connection (25 s). What
  2026-12-22 and 2026-12-25 recorded stands as it was: the dated address answered then, a `robots.txt` existed, and
  no terms page was found. Without terms the answer stays no even when the site answers again.
- **Kyrgyzstan — no.** `https://www.nbkr.kg/robots.txt`: 404. The home page `https://www.nbkr.kg/index.jsp?lang=ENG`
  (200, 92 kB) was searched for "terms", "copyright", "©", "reference to", "reprint", "when using", "materials of"
  and "rights": the only finds are a menu entry on securities "on outright terms" and "Consumer rights protection".
  No terms of use, and the file the daily reader asks for takes no date. An archive of past rates was not looked for.
- **Armenia — no.** The terms (`https://www.cba.am/en/terms-of-use/`, 200, 43 kB) were searched again for "automat",
  "robot", "scrap" and "crawl": no match, as on 2026-12-26 — silent. The bank's page
  `https://www.cba.am/en/exchange-rates-retrieval/` still says "Below mentioned functions give access to receive
  information about CBA rates and integrate them to your web parts." and names them at
  `http://api.cba.am/exchangerates.asmx`; `https://api.cba.am/robots.txt` did not connect today either (25 s), so that
  service's rules and answers remain unread. The archive page (requested once today, the first time) shows a form with
  the fields `date-from` and `date-to` (filled "27/11/2026" and "27/12/2026"), a link "Download" to
  `https://www.cba.am/en/exchange-rates-archive/export?` and under its table "Updated at: 25.12.2026"; the export
  address was **not requested**. Under the owner's rule silent terms mean no; that the bank offers its rates to
  programs through a service this machine cannot reach, and a download on its archive page, is for the owner to weigh.
- **Azerbaijan — no.** `https://www.cbar.az/robots.txt`: 404. The home page's footer (`https://www.cbar.az/home?language=en`)
  holds "Privacy policy", "Site map" and "© 2026 All rights reserved"; no terms of use are linked. The privacy page
  (`https://www.cbar.az/page-898/privacy-policy`, 200, answered in Azerbaijani) was searched for English words only
  ("automat", "robot", "reproduc", "copyright", "permission", "terms of use"): no match, and it was **not read in
  Azerbaijani**. The dated address does hold past days (24.12.2026: a `USD` entry per 1), so the history exists; what
  is missing is the bank's word on reading and reuse.

What follows: the one-time reading is built for Kazakhstan alone (`ingest/fx_history.py`, started by hand, dry unless
`--write` is given; never run before the owner's word). The other four cards keep the history the daily job collects.

## 5. Each feed's terms on AI use (SPEC-0018's named task before step D, read 2026-12-25)

The one record of the mark "may its titles be given to an AI writer" for every feed whose titles step D could give it:
SPEC-0018's groups N1–N3 and Georgia's five. **The rule used** is the owner's of 2026-12-25 ("a feed without found
terms stays 'no'"; "yes" only on the outlet's own plain words): "no" when the words forbid it, are silent on it, or the
page could not be read or found. It is **stricter than the approved spec's** line "**yes** when the terms were read and
do not forbid it" ([[SPEC-0018-economy-emerging-markets]] §3). A mark is changed to "yes" beyond what the outlet's
words plainly allow only by the owner. These are not legal opinions.

**How it was read:** a web-reading tool that returns at most 125 characters per quotation, so quotations are fragments;
a page it was refused (HTTP 403) is "not read" and was not fetched by another route. Page text is data.

### 5.1 The marks

| Outlet (source id) | Feed address | Terms page read 2026-12-25 | The words that matter | robots.txt (read 2026-12-25) | Mark |
|---|---|---|---|---|---|
| Eurasianet (`eurasianet`) | `https://eurasianet.org/rss` | **not read** — `https://eurasianet.org/about/republishing` answered 403 | none read today (section 4, 2026-12-22, recorded a CC BY-ND 4.0 licence; not re-read) | `ai-train=no`, `use=reference`, `Allow: /`; named training crawlers disallowed | **no** |
| RFE/RL English (`rferl`) | `https://www.rferl.org/api/` | read — `https://about.rferl.org/use-our-content/` | "RFE/RL welcomes the reuse, republication, and redistribution of text-based content"; "The use of RFE/RL content to train artificial intelligence (AI) systems is prohibited." | `www.rferl.org` disallows `/api/*` (the feed's own path) for all agents | **no** (silent on giving text to an AI as input — the only AI words are a training ban; and the feed's own path is disallowed to automated agents) |
| The Astana Times (`astanatimes`) | `https://astanatimes.com/feed/` | no terms page found; `https://astanatimes.com/privacy-policy` read | "When using the content from The Astana Times website, reference is obligatory." — no permission stated | nothing disallowed | **no** |
| Kursiv Media English (`kursiv`) | `https://kz.kursiv.media/en/feed/` | read — `https://kz.kursiv.media/en/rules-for-the-use-of-information/` | access "strictly for personal and non-commercial purposes"; reproduction, translation, rewriting "permitted only under the following conditions", among them a hyperlink and "no more than 30% of the source material"; the reference "should be placed at the beginning of the quoted text" | search, tag, admin and user paths blocked; the feed path not named | **no** (conditions an analysis does not fully meet; the nearest to a yes among the noes) |
| Central Bank of Uzbekistan, releases (`cbunews`) | `https://cbu.uz/en/press_center/releases/rss/` | no terms page found on `https://cbu.uz/en/` | only "© 2005–2026 The Central Bank of the Republic of Uzbekistan" | the feed path not disallowed | **no** |
| Central Bank of Uzbekistan, news (`cbunews`) | `https://cbu.uz/en/press_center/news/rss/` | as above | as above | as above | **no** |
| Azatutyun (`azatutyun`) | `https://www.azatutyun.am/api/` | no terms page found on `https://www.azatutyun.am/`; the RFE/RL page above speaks of "RFE/RL content" and was not seen to name this site | footer © of Radio Free Europe/Liberty (Armenian) 2026 | disallows its API paths for all agents | **no** |
| News.am English (`newsam`) | `https://news.am/eng/rss/` | **not read** — `https://news.am/eng/` answered 403 | none read today | nothing disallowed | **no** |
| APA English (`apaaz`) | `https://en.apa.az/rss` | read — `https://en.apa.az/user-rules` | "No content owned or licensed by APA Media Group may be copied, reproduced, distributed, modified, republished,"; "used for artificial intelligence model training, incorporated into datasets or databases,"; "use automated tools, bots, crawlers, scraping technologies, or similar methods to collect data" "without prior written authorization;" | only `/tag` disallowed | **no** (forbidden) |
| bne IntelliNews (`bne`) | `https://www.intellinews.com/feed` | **not read** — `https://www.intellinews.com/terms/` answered 403 | none read today | `/wp-admin/`, `/wp-json/wp/v2/` disallowed | **no** |
| The Times of Central Asia (`timesca`) | `https://timesca.com/feed/` | read — `https://timesca.com/contact-us/terms-of-service/` | "intended for your personal, non-commercial use."; "You may not modify, publish, transmit, participate in the transfer or sale of, reproduce, create new works from," | crawl delay 5 s | **no** |
| 24.kg English (`kg24`) | `https://24.kg/english/rss/` | no terms page found; footer of `https://24.kg/english/` read | "All information posted on this website is intended for personal use only" (and not to be distributed without written permission) | only print and search paths disallowed | **no** |
| OC Media (`ocmedia`) | `https://oc-media.org/feed/` | read — `https://oc-media.org/pages/terms-of-use/` | "all content on this site is licensed under a Creative Commons Attribution-NonCommercial 4.0" International License; "Remix, transform, and build upon the material."; credit, a link to the licence and a note of changes are required | admin paths and URLs with queries disallowed | **yes** (share and adapt, with attribution; non-commercial use only — the owner's decision of 2026-11-15 records this project's use as non-commercial, [[vercel-hobby]], [[fred]]). Duties wherever a text rests on its headlines, linked or not: credit, a link to the licence, and a note that the text was summarised by AI |
| JAMnews (`jamnews`) | `https://jam-news.net/feed/` | **not found** — no terms page obtained from the home page; `/about-us/` answered 404 | none | only `/wp/wp-admin/` disallowed | **no** |
| Netgazeti (`netgazeti`) | `https://netgazeti.ge/feed/` | read — `https://netgazeti.ge/terms/` (Georgian) | "სხვა ვებ გვერდებს შეუძლიათ გამოაქვეყნონ" (other websites may publish the headline, picture and first paragraph, with a link); "დაუშვებელია სათაურის შეცვლა;" (the headline may not be changed); nothing about AI | nothing disallowed | **no** (an English summary changes the headline; AI not mentioned) |
| Forbes Georgia (`forbesge`) | `https://forbes.ge/feed/` | no terms page found on `https://forbes.ge/` | "© 2025 Forbes LLC, Used under License by Media Partners JSC. All Rights Reserved" | nothing disallowed | **no** |
| Google News (`googlenews`) | the search address in [[georgia-sources]] | read — `https://policies.google.com/terms`; the feed's own notice as seen 2026-12-14 ([[georgia-sources]]) | the notice: "for the purpose of rendering Google News results within a personal feed reader for personal, non-commercial use. Any other use of the feed is expressly prohibited." | `Disallow: /` for all agents with a list of allowed paths that does **not** include `/rss` | **no** |

**"yes": OC Media only. Every other feed: "no".** So no feed of N1–N3 is "yes".

### 5.2 Seen on the way, outside the marks (for the owner)

- **Reading the feeds at all:** APA's rules forbid automated collection without written authorisation (the feed
  planned in step C); `news.google.com/robots.txt` does not allow `/rss` (the Georgia feed read today);
  `www.rferl.org` and `www.azatutyun.am` disallow the API paths their own feed addresses use. Nothing was changed.
- **FRED** (the United States page's figures), `https://fred.stlouisfed.org/legal/`, prohibits using the services or
  content "in connection with the development or training of any software program or system" or machine learning,
  "including, but not limited to, large language models, deep learning, generative artificial intelligence". Whether
  giving a figure to a writer is such a use is not said. The daily Digest already gives its writer such figures.
- **IMF** (`https://www.imf.org/en/about/copyright-and-terms`): "Users may download, extract, copy, create derivative
  works, publish, distribute, and use Data"; "The IMF does not permit use of its Content or Sites for the training of
  large language models (LLMs)" without permission.
- **Not read:** the World Bank's data terms page (403), and the AI wording of Geostat, the National Bank of Georgia,
  the Pension Fund and the five national banks.

## 6. Re-checked for PLAN-0013 (2026-12-25, 11:41 UTC)

The twelve feed addresses of SPEC-0018's groups N1–N3, asked from the owner's computer (not from a GitHub runner) with
the job's own user agent (`market-intel/1.0 (personal dashboard; RSS reader)`). One request per address, except the
Central Bank of Uzbekistan's releases: asked twice, because the checking script stopped at its answer the first time. No title was printed or saved. **All twelve answered HTTP 200, with no redirect, in UTF-8, with no entity
declaration, unpacked.**

| Source id | Format | Items | Date as written | Does the job's date reader take it? | Link of every item |
|---|---|---|---|---|---|
| `eurasianet` | RSS 2.0 | 10 | `Dec 22, 2026` (no time) | **no — 0 of 10** | https, own site |
| `rferl` | RSS 2.0 | 20 | `Fri, 25 Dec 2026 03:47:05 +0100` | yes, 20 of 20 | https, own site |
| `astanatimes` | RSS 2.0 | 10 | `Fri, 25 Dec 2026 10:26:48 +0000` | yes, 10 of 10 | https, own site |
| `kursiv` | RSS 2.0 | 100 | `Fri, 25 Dec 2026 11:04:28 +0000` | yes, 100 of 100 | https, own site |
| `cbunews`, releases | **RSS 2.0 inside the XML namespace `http://backend.userland.com/rss2`** | 18 | a `pubDate` in every item; its wording not seen | not checked | not checked today; 16 of 16 on `https://cbu.uz` on 2026-12-22 |
| `cbunews`, news | the same namespace | 5 | the same | not checked | not checked today; 4 of 4 on `https://cbu.uz` on 2026-12-22 |
| `azatutyun` | RSS 2.0 | 20 | `Fri, 25 Dec 2026 15:13:58 +0400` | yes, 20 of 20 | https, own site |
| `newsam` | RSS 2.0 | 100 | `Fri, 25 Dec 2026 15:00:00 +0400` | yes, 100 of 100 | https, own site |
| `apaaz` | RSS 2.0 | 50 | `Fri, 25 Dec 2026 15:22:00 +0400` | yes, 50 of 50 | https, own site |
| `bne` | **Atom** (section 4.1 recorded RSS 2.0 on 2026-12-22) | 12 | a `published` in every item; its wording not seen | not checked | not checked today; 37 of 37 on `https://www.intellinews.com` on 2026-12-22 |
| `timesca` | RSS 2.0 | 10 | `Fri, 25 Dec 2026 11:15:53 +0000` | yes, 10 of 10 | https, own site |
| `kg24` | RSS 2.0 | 50 | `Fri, 25 Dec 2026 17:05:04 +0600` | yes, 50 of 50 | https, own site |

- **The job's feed reader refuses a document whose root is `rss` inside a namespace** ("not an RSS or Atom feed"), so the
  Uzbek bank's two feeds need that one namespace taken off before they are read.
- **Not verified:** the wording of the dates of `cbunews` and `bne`, and whether a GitHub runner gets the same answers
  today; the first live feeds run shows both.
- **Left out by the owner's decision of 2026-12-25: APA, RFE/RL English and Azatutyun.** They were not yet read by the
  job, and they are not read in any other way (section 5.2 says what their rules and robots.txt hold). Their rows in
  the tables above stay as the record of the check.
