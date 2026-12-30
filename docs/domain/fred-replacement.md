---
id: fred-replacement
type: domain
title: Replacing FRED by the original publishers — a proposal for the owner (D-703)
status: living
updated: 2026-12-30
related:
  - "[[fred]]"
  - "[[economy-central-asia-caucasus-sources]]"
---

# Replacing FRED by the original publishers — a proposal

> 2026-12-30: one series, the 10-year yield (DGS10), is moved to the Board's own file on the owner's word — §8. For every
> other series this page is still a proposal.

A proposal for the owner. **It decides nothing and changes nothing**: no code, no series, no database row, no workflow was
touched to write it. Everything below was read on **2026-12-27** unless a line gives another date.

## What is NOT verified — read this first

- **Every quotation is a web tool's quotation, not a copy made by hand.** The pages were read with a tool that turns a
  page into text and answers through a small model. Words in quotation marks are what that tool returned as the page's
  words; where it joined two pieces of a sentence this page says so. One exception: the BEA's API terms are a PDF that
  was read directly, page by page. **A person should read each quoted page before anything is decided on it.**
- **No legal reading.** Whether "may be reused" covers storing figures in our database every night is the owner's
  reading, not this page's. Where a publisher's page is silent on storing, the table says "silent".
- **Not read (a refusal or an error; no other address of the same body was tried):**
  - OECD terms, <https://www.oecd.org/en/about/terms-conditions.html> — HTTP 403. Five series name the OECD as source.
  - Open Government Licence v3.0, <https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/> — HTTP 403.
    The Bank of England and the ONS point to it; its own words (commercial reuse, the attribution sentence) are not
    quoted here.
  - ECB Data Portal API help, <https://data.ecb.europa.eu/help/api/overview> — HTTP 503, twice. (The project already reads
    that service for euro-area unemployment, [[fred]] "The two figures from outside FRED".)
  - New York Fed Markets API documentation, <https://markets.newyorkfed.org/static/docs/markets-api.html> — the page
    opened but only its heading came through (the content is drawn by script). No endpoint is confirmed.
  - Bank of Japan's "Notice Regarding the Use of the API Service" (a PDF linked from its notice page) — not opened.
  - Bank of Japan's main-site copyright page and the Cabinet Office's and the Ministry of Finance's English terms pages:
    the addresses tried returned 404 (`boj.or.jp/en/about/services/copyright.htm`, `boj.or.jp/en/footer/copyright.htm`,
    `cao.go.jp/notice/rule_en.html`, `mof.go.jp/english/terms_of_use.htm`). The Bank of Japan's statistics-site notice,
    the Cabinet Office's Japanese terms page and the Ministry of Finance's English notice page were read instead (below).
  - A Bank of England page listing yield series codes — 404. The code of a UK 10-year yield series is not confirmed.
  - e-Stat (Japan's statistics portal) and its API — not opened.
- **U.S. Treasury's own reuse terms: still not found.** Its "Site Policies and Notices" and "Privacy Policy" pages hold no
  sentence on copyright or reuse (below). This was also open on 2026-11-15 ([[fred]]).
- **Replacement identifiers are mostly not confirmed.** Where a series code at the publisher was seen on a page today it
  is given; otherwise the table says "identifier not verified". No code here comes from memory.
- **History was compared on metadata pages only**, as ordered — no data was downloaded and no values were compared. FRED's
  series pages did not show a first observation date to the tool, so "start date" is the publisher's stated start
  against the 10 years (plus 13 months for monthly and quarterly series) the job keeps (`history_start`, `ingest/job.py`).
  Whether the publisher's numbers equal FRED's to the last digit is **not verified** for any series.
- **The count of 36 is from the migration files**, not from the live database (no database was read).
- **Builder hours are estimates** by the agent, with the basis stated; nothing was measured.
- The FRED pages of 15 series (SPEC-0024) were not re-opened today; their source and release are taken from [[fred]]
  (read 2026-12-26). The pages of DGS10 and of nine other Treasury maturities were not re-opened either: DGS1MO was
  opened today as the sample of that family, DGS10 was read on 2026-11-15.

## Why

FRED's legal page, <https://fred.stlouisfed.org/legal/> (no date on the page), re-read today. Among the prohibitions:

- "Store, cache, or archive any portion of the FRED® Services or FRED® Content;" and "or incorporate any FRED® Content in
  any database, compilation, archive, cache, or other medium."
- For the API: "Use the FRED® API in connection with storing, caching, or archiving any portion of the FRED® Services or
  FRED® Content;"
- The licence: "for your personal, non-commercial use, provided that you keep all copyright or other proprietary notices
  intact."

The nightly job stores FRED's observations in the project's database (`ingest/job.py`, `fred_fetch`). The owner's order
of 2026-12-27: add no new FRED series; write a plan, documents only, to replace FRED by the original publishers.

## 1. The series the job reads from FRED: 36

The job reads every row of `core.series` whose source is `fred` or `fred-third-party`
(`FRED_SOURCES`, `ingest/__main__.py` line 94; the query at line 284). The rows come from four migrations; no later
migration removes or moves one (searched: every `update core.series` and `delete from core.series` in
`supabase/migrations/`).

| Migration | Series | Count |
|---|---|---|
| `20261128000200_core_and_markets.sql` | DGS10 | 1 |
| `20261128000300_spec0002_series.sql` | DGS1MO, DGS3MO, DGS6MO, DGS1, DGS2, DGS3, DGS5, DGS7, DGS20, DGS30, DFF, VIXCLS, CPIAUCSL, CPILFESL, CP0000EZ19M086NEST, UNRATE, PAYEMS, GDPC1 | 18 |
| `20261226001500_spec0024_fred_series.sql` | CP0000EZCCM086NEST, 00XEFDEZCCM086NEST, ECBDFR, CLVMNACSCAB1GQEA, DEXUSEU, IUDSOIA, LRHUTTTTGBM156S, NGDPRSAXDCGBQ, DEXUSUK, IRLTLT01GBM156N, IRSTCI01JPM156N, LRHUTTTTJPM156S, JPNRGDPEXP, DEXJPUS, IRLTLT01JPM156N | 15 |
| `20261226002000_spec0023_us_target_series.sql` | PCEPI, DFEDTARU | 2 |
| | **Total** | **36** |

A comment in `ingest/job.py` (line 253) says "34 series"; it predates the two SPEC-0023 rows.
`web/lib/registry.ts` holds only DGS10's texts and the FRED notice; the pages read the other rows from the database.

## 2. The series by the publisher FRED names

"Source — release" is FRED's own series page, `https://fred.stlouisfed.org/series/<id>`: read today for the rows marked
(today), on 2026-12-26 for the others ([[fred]]).

| Publisher named by FRED | Release | Series | Count | FRED's copyright tag |
|---|---|---|---|---|
| Board of Governors of the Federal Reserve System (US) | H.15 Selected Interest Rates | DGS1MO (today), DGS3MO, DGS6MO, DGS1, DGS2, DGS3, DGS5, DGS7, DGS10, DGS20, DGS30 | 11 | Public Domain: Citation Requested |
| Board of Governors | H.15 Selected Interest Rates | DFF (today) | 1 | Public Domain: Citation Requested |
| Board of Governors | FOMC Press Release | DFEDTARU (today) | 1 | Public Domain: Citation Requested |
| Board of Governors | H.10 Foreign Exchange Rates | DEXUSEU, DEXUSUK, DEXJPUS | 3 | Public Domain: Citation Requested |
| U.S. Bureau of Labor Statistics | Consumer Price Index; Employment Situation | CPIAUCSL, CPILFESL, UNRATE, PAYEMS (all today) | 4 | Public Domain: Citation Requested |
| U.S. Bureau of Economic Analysis | Gross Domestic Product; Personal Income and Outlays | GDPC1, PCEPI (both today) | 2 | Public Domain: Citation Requested |
| Eurostat | HICP; National Accounts - GDP | CP0000EZ19M086NEST (today), CP0000EZCCM086NEST, 00XEFDEZCCM086NEST, CLVMNACSCAB1GQEA | 4 | Copyrighted: Citation Required ("Copyright, European Union") |
| European Central Bank | Key ECB Interest Rates | ECBDFR | 1 | Copyrighted ("Copyright, 2021, European Central Bank. Reprinted with permission.") |
| Bank of England | SONIA Interest Rate Benchmark | IUDSOIA | 1 | Copyrighted |
| Organization for Economic Co-operation and Development | Main Economic Indicators | LRHUTTTTGBM156S, IRLTLT01GBM156N, IRSTCI01JPM156N, LRHUTTTTJPM156S, IRLTLT01JPM156N | 5 | Copyrighted |
| International Monetary Fund | International Financial Statistics | NGDPRSAXDCGBQ | 1 | Copyrighted |
| JP. Cabinet Office | National Accounts of Japan | JPNRGDPEXP | 1 | Copyrighted ("Copyright, 2016, Cabinet Office of Japan.") |
| Chicago Board Options Exchange | CBOE Market Statistics | VIXCLS (today) | 1 | Copyrighted: Citation Required ("Copyright, 2016, Chicago Board Options Exchange, Inc. Reprinted with permission.") |
| | | **Total** | **36** | |

Two of these are not the first publisher of their figures, by the Board's own pages: the Treasury yields ("Source: U.S.
Treasury", H.15 footnote, read 2026-11-15, [[fred]]) and the federal funds effective rate, which the Federal Reserve Bank
of New York produces (<https://www.newyorkfed.org/markets/reference-rates/effr>: "calculated as a volume-weighted median
of overnight federal funds transactions reported in the FR 2420 Report of Selected Money Market Rates."). The five OECD
series and the IMF's one are copies of national figures (UK: Office for National Statistics, Bank of England; Japan:
Statistics Bureau, Bank of Japan, Ministry of Finance) — that the OECD takes them from exactly these bodies is **not
verified**.

## 3. Each publisher's own terms and data service

All pages read 2026-12-27. "Silent" = the page read holds no sentence on the point.

| Publisher | Terms page | Reuse, redistribution, attribution — the page's words | Storing | Machine-readable service; key; limits |
|---|---|---|---|---|
| Federal Reserve Board | <https://www.federalreserve.gov/disclaimer.htm> (last update August 02, 2024) | "Unless otherwise indicated, information on Board's website is in the public domain" … "and may be copied and distributed without permission." "Please cite to the Board as the source of the information." Third-party material: "permission to copy and distribute such photo, graphic, or material must be obtained from the non-Board source." | silent | Data Download Program, <https://www.federalreserve.gov/datadownload/Choose.aspx?rel=H15>: CSV packages and "Download all H15 data as a single XML file [SDMX/ZIP, 67.7 MB]"; no key mentioned; no limits stated. **Being retired:** "the Board plans to remove the preformatted data package option on March 31, 2027", the page itself on July 1, 2027; "The XML format is still available on Board statistical release pages." The Board directs users to FRED. H.10: <https://www.federalreserve.gov/releases/h10/current/> links `/releases/h10/data/FRB_h10_xml.zip` and per-country pages (`dat00_eu.htm`, `dat00_uk.htm`, `dat00_ja.htm`, <https://www.federalreserve.gov/releases/h10/hist/default.htm>). FOMC target range: <https://www.federalreserve.gov/monetarypolicy/openmarket.htm>, an HTML table only (columns "Date", "Increase", "Decrease", "Level (%)"), years 2003–2026, older in an archive page. |
| U.S. Treasury | <https://home.treasury.gov/subfooter/site-policies-and-notices> and <https://home.treasury.gov/subfooter/privacy-policy> | **No sentence on copyright, reuse or attribution on either page.** Not found, as on 2026-11-15. | silent | <https://home.treasury.gov/treasury-daily-interest-rate-xml-feed>: the feed "accepts GET requests, returns XML responses, and uses standard HTTP response codes."; `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=202204` (by month, by year, or all years in pages of 300 rows); no key mentioned; no limit stated; par yield curve from 1990. |
| Federal Reserve Bank of New York | <https://www.newyorkfed.org/privacy/termsofuse.html> | "The New York Fed grants you a non-exclusive license, subject to the Terms, to use, copy, and distribute Content". "When you copy or distribute any Content, you must include any copyright notice and other source identifiers". Credit: "Content from the New York Fed subject to the Terms of Use at newyorkfed.org." "If you use or distribute reference rate data or related information posted to the website, you must include" [a statement — its words were not returned]. The rate's page: "Use of the Reference Rates are subject to important disclaimers, limitations and indemnification obligations." | "Download, store, and use Content in any format or media," | "Markets Data APIs" is linked; **its documentation was not read** (see top). Automated access is named as allowed: "Access the Content, manually or through an automated process or device, provided your access" [the condition was not returned]. |
| U.S. Bureau of Labor Statistics | <https://www.bls.gov/bls/linksite.htm> (August 5, 2016); API terms <https://www.bls.gov/developers/termsOfService.htm> (August 30, 2023) | "everything that we publish, both in hard copy and electronically, is in the public domain" "except for previously copyrighted photographs and illustrations." "You are free to use our public domain material without specific permission" "we do ask that you cite the Bureau of Labor Statistics as the source." API: "Users of the public API should cite the date that data were accessed or retrieved using the API." and **a required sentence**: "Users must clearly state that “BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.”" "Users **may not** modify or falsely represent content accessed through BLS.gov and still cite the source as BLS.gov." | silent ("Data accessed through BLS.gov do not, and should not, include controls over its end use.") | BLS Public Data API, <https://www.bls.gov/developers/api_faqs.htm>: "Registration is required for Version 2.0 of the BLS Public Data API." Version 2.0: 500 queries a day, 50 series a query, 20 years a query; version 1.0 (unregistered): 25 a day, 25 series, 10 years; both 50 requests per 10 seconds. A key = one new secret for the owner to create. |
| U.S. Bureau of Economic Analysis | <https://www.bea.gov/help/guidelines-for-citing-bea>; API terms <https://apps.bea.gov/API/_pdf/bea_api_tos.pdf> (PDF, read directly) | Citing page: "Citations are appreciated and appropriate." — no sentence on public domain or copyright there. API terms: "You may use the BEA API to develop a service or service to search, display, analyze, retrieve, view and otherwise "get" information from BEA data." **A required notice:** "All services, which utilize or access the API, should display the following notice prominently within the application: "This product uses the Bureau of Economic Analysis (BEA) Data API but is not endorsed or certified by BEA."" "You may not modify or falsely represent content accessed through the API and still claim the source is the BEA." | silent | BEA API; registration with name and e-mail and agreement to the terms (<https://apps.bea.gov/api/signup/>) — a key = one new secret. Limits: "Your use of the API may be subject to certain limitations on access, calls, or use" — no numbers in the terms. |
| Eurostat | <https://ec.europa.eu/eurostat/help/copyright-notice> | Reuse "for commercial or non-commercial purposes is authorised provided the source is acknowledged." Content "is licensed under the Creative Commons Attribution 4.0 International licence"; "This means that you can re-use the content provided you acknowledge the source and indicate any changes you have made." "When reuse involves translations of publications or modifications to the data or text, this must be stated clearly to the end user of the information." "A disclaimer regarding the non-responsibility of Eurostat shall be included." Excluded: "Data identified as belonging to sources other than Eurostat." and data of non-EU countries ("Examples are data for the United States of America, Japan or China."). | silent (CC BY 4.0) | <https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-introduction>: "free of charge programmatic access to statistical metadata and data"; base `https://ec.europa.eu/eurostat/api/dissemination` (SDMX 2.1, SDMX 3.0, a JSON statistics API); no key mentioned; no limits stated; datasets "updated twice a day, at 11:00 and at 23:00 CET". |
| European Central Bank | <https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html> | "All publicly available ESCB statistics may be reused free of charge on the condition that the source is quoted" and "that the statistics (including metadata) are not modified", "irrespective of any subsequent commercial or non-commercial use". "The right of free reuse does not apply to third-party data without a prior permission from the originator." | silent | ECB Data Portal API — its help page was **not read today** (503). The rates' own page, <https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html>, is a table from 1999 (columns "Date (with effect from)", "Deposit facility", …) and links <https://data.ecb.europa.eu/data/data-categories/ecbeurosystem-policy-and-exchange-rates/official-interest-rates>. |
| Bank of England | <https://www.bankofengland.co.uk/legal> | Site in general: "download, display or print the Resources for personal use or internal use within an individual organisation" "for non-commercial purposes." Its statistical database: "Reproduction of data in the Database is subject to the terms of the UK Open Government Licence" "allowing and encouraging free and flexible data reuse." but "selected exchange rate data and series are excluded from this licence" "as they are reproduced by the Bank under licence from third parties." SONIA: "In relation to SONIA data only, please use the following attribution statement" — "SONIA and/or SONIA Compounded Index data licensed under the Open Government Licence v3.0" "and copyright the Governor and Company of the Bank of England." (returned in two pieces). "The trade marks “Bank of England” and “SONIA” are registered trade marks of the Bank of England." | silent (the licence's own text was not read) | <https://www.bankofengland.co.uk/boeapps/database/help.asp>: CSV by address, `https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes` with `Datefrom`, `Dateto`, `SeriesCodes`, `CSVF`, `UsingCodes=Y`; no key mentioned; up to 300 series codes a request. |
| OECD | <https://www.oecd.org/en/about/terms-conditions.html> | **not read: HTTP 403** | not read | not read |
| International Monetary Fund | <https://www.imf.org/en/about/copyright-and-terms> | "Users may download, extract, copy, create derivative works, publish, distribute, and use Data" [under conditions]. "Distributed or reproduced Data must appear accurately with attribution to the IMF as the source"; form: "Source: International Monetary Fund, Database Name, <<link to the dataset>>." "For any potential commercial reuse of IMF Data, email copyright@imf.org to request permission." | silent; but "The IMF prohibits bulk download of information by automated technology without explicit permission" | The project already reads the IMF's API for other figures ([[economy-central-asia-caucasus-sources]] §2.1); not re-read today. |
| Cabinet Office of Japan | <https://www.cao.go.jp/notice/rule.html> (Japanese; the English is the tool's translation) | "権利表記の記載がない限り公共データ利用規約（第1.0版）（デジタル庁）が適用されます。" — translation: unless a rights notice is given, the Public Data License (Version 1.0) applies. That licence, <https://www.digital.go.jp/en/resources/open_data/public_data_license_v1.0> (English "for reference only"): content "may be freely used, copied, publicly transmitted, translated or otherwise modified"; "Commercial use of “This Content” is also permitted."; "The user must cite the source when using “This Content”."; "numerical data, simple tables, graphs, etc. are not subject to copyright protection." | silent | No API was found. <https://www.esri.cao.go.jp/en/sna/data/sokuhou/files/toukei_top.html> is an index of yearly release pages (2008SNA: 2016 to 2026); the data files' addresses were not read. |
| Bank of Japan (statistics site) | <https://www.stat-search.boj.or.jp/info/notice_en.html> | "The information included in this site may be copied or reproduced with the exceptions below." Exception: "The copying or reproduction of the content for commercial purposes." — "In such cases, please contact the Research and Statistics Department of the Bank in advance to request permission." "When copying or reproducing, the source, the Bank of Japan, should be explicitly credited." "The contents of the site may not be altered or erased without the prior permission of the Bank." | silent | "The API service" is linked from <https://www.stat-search.boj.or.jp/index_en.html>; its notice (a PDF) was **not read**. |
| Ministry of Finance, Japan | <https://www.mof.go.jp/english/about_mof/notice/index.html> | Copyright "belongs to the Ministry of Finance unless otherwise provided"; the Public Data License (Version 1.0) "applies unless any rights are indicated." (the licence's words: the row above). | silent | Files by address, <https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/index.htm>: `jgbcme.csv` (current) and `historical/jgbcme_all.csv` ("Historical Data (1974~)"); no key. |
| Statistics Bureau of Japan | <https://www.stat.go.jp/english/info/riyou.html> | Content "may be freely used, copied, publicly transmitted, translated or otherwise modified"; "Commercial use of Content is also permitted."; "The user must cite the source when using the Content." — "Source: Statistics Bureau, Ministry of Internal Affairs and Communications website (URL of the relevant page)"; "The Terms of Use are compatible with the Creative Commons Attribution License 4.0". | silent | Not read (e-Stat was not opened). |
| Office for National Statistics (UK) | <https://www.ons.gov.uk/help/termsandconditions> | "All content is available under the Open Government Licence v3.0 (opens in a new tab), except where otherwise stated"; "Reproduction of information is subject to the terms of the OGL and the UK Government Licensing Framework." | silent (the licence's own text was not read) | A CSV address on each series page (`/generator?format=csv&uri=…`); "We make most of the content on this website available through feeds for other websites and applications to use."; a fair-use policy is named, not read. |
| Cboe (Chicago Board Options Exchange) | <https://www.cboe.com/terms>; <https://www.cboe.com/use-of-content> | "You may view, print and download one copy of the Materials for your personal non-commercial use". "You may not otherwise copy, reproduce, alter, store either in hard copy or in an electronic retrieval system" … "publish, rent, sublicense, distribute, or otherwise use in whole or in part in any other manner the Materials" … "without Cboe's prior written consent". Use of Content: "In order to use any Cboe logo, data, photo/image or other content contained in Cboe websites" you "must receive approval in advance from Cboe."; "You are not approved to use Cboe Content until a license agreement has been signed by both you and Cboe." | **forbidden without written consent** (the sentence above) | A file exists — <https://www.cboe.com/tradable_products/vix/vix_historical_data/> links `https://cdn-api.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv` (1990 to present, "daily closing values") — but the terms above stand over it. |

## 4. Each series: the replacement, the history, the hours, the verdict

Verdicts: **clean** = the publisher's own terms, read today, allow reuse with credit, a documented service by address
exists, and the series is the same concept. **With a difference** = possible, and the difference is named.
**NO CLEAN REPLACEMENT** = the reason is named. "History" compares the publisher's stated start with the roughly 11 years
the job keeps; values were not compared (see top).

Hours are for one builder: a reader with its tests (test first), the registry rows and credit lines, and a check of the
backfill against what is stored. The basis is the size of the project's existing single-source readers
(`ingest/ecb.py`, `ingest/georgia.py`, `ingest/policy_rate.py`) — an estimate, not a measurement.

| # | Series | Replacement at the publisher | History and what would differ on the site | Hours | Verdict |
|---|---|---|---|---|---|
| 1 | DGS1MO, DGS3MO, DGS6MO, DGS1, DGS2, DGS3, DGS5, DGS7, DGS10, DGS20, DGS30 (11) | **Either** the U.S. Treasury's XML feed (`data=daily_treasury_yield_curve`, address in §3) **or** the Board's H.15 XML file. The feed's field names per maturity: identifier not verified. | Treasury's feed starts 1990 — covers what the job keeps. Same figures by the Board's own footnote (yields "are interpolated by the U.S. Treasury", [[fred]], 2026-11-15); per-maturity start dates and missing-day marking not read. The credit line would drop "retrieved from FRED". The difference: the Treasury's pages give **no written reuse terms** (the owner's reading of 2026-11-15 rests on 17 U.S.C. §105); the Board's terms are clear but its light CSV route is being retired in 2027 and its XML file is 67.7 MB for the whole release. | 6 | **with a difference** (no written terms at the Treasury; or a heavy file at the Board) |
| 2 | DFF | New York Fed, effective federal funds rate (EFFR), Markets Data API — identifier and address not verified (documentation not read). Or the Board's H.15 XML. | FRED's series is "Daily, 7-Day" (a value for every calendar day); the New York Fed's rate is a transactions rate — whether it carries weekends is not read, probably business days only: the chart would have fewer points, the same levels. A statement must accompany reference-rate data (its words not read). | 4 | **with a difference** (business days; the required statement to be read) |
| 3 | DFEDTARU | The Board's table of target-range changes, <https://www.federalreserve.gov/monetarypolicy/openmarket.htm> (HTML only; "Level (%)" e.g. 4.00-4.25). | The Board publishes changes, not a daily series: the reader builds the daily upper limit from the dates of change (the project does the same for five central banks, `ingest/policy_rate.py`). Years 2003–2026 on the page; older in an archive. No machine-readable file. | 3 | **with a difference** (a table of changes read from a web page) |
| 4 | DEXUSEU, DEXUSUK, DEXJPUS (3) | The Board's H.10: `/releases/h10/data/FRB_h10_xml.zip` or the per-country pages `dat00_eu.htm`, `dat00_uk.htm`, `dat00_ja.htm`. | The same release FRED copies: "The data are noon buying rates in New York for cable transfers payable in foreign currencies."; euro and pound in "U.S. dollars per currency unit", yen per dollar — the same units as stored. Published weekly with daily values ("Release Date: December 21, 2026" for 14–18 December), so no fresher than today. Start dates not stated on the page ("2000 to Present" tab). | 4 | **clean** |
| 5 | CPIAUCSL, CPILFESL | BLS Public Data API. Series ids: identifier not verified (FRED's pages did not name them). | BLS publishes both seasonally adjusted, index 1982-84=100 (FRED's units; BLS's own metadata page not opened). Version 2.0 gives 20 years a query. New on the site: the BLS sentence (§3) and the date retrieved. | 5 for the four BLS series | **clean** (a key and one new required sentence) |
| 6 | UNRATE, PAYEMS | BLS Public Data API, `LNS14000000` and `CES0000000001` (both named in FRED's notes, read today). | As row 5. Payrolls are revised every month and re-benchmarked yearly; the job already stores revisions as new rows. | (in row 5) | **clean** |
| 7 | GDPC1, PCEPI | BEA API; FRED's notes name BEA's codes `A191RX` and `DPCERG`. The table and dataset names for the API: identifier not verified. | Same publisher, same concept; units (chained 2017 dollars, index 2017=100) to be confirmed on BEA's side. New on the site: BEA's notice (§3), next to or in place of FRED's. | 6 | **clean** (a key and one new required notice) |
| 8 | CP0000EZCCM086NEST, 00XEFDEZCCM086NEST | Eurostat API, HICP (metadata `prc_hicp`, <https://ec.europa.eu/eurostat/cache/metadata/en/prc_hicp_esms.htm>, last updated 21 April 2026). Dataset code and series key: identifier not verified. | Metadata: "Index (2025=100)." — FRED's unit; "covers the time period from January 1996 onwards."; the euro-area index adds members as they join (Bulgaria from 1 January 2026) — FRED's title stops at "EA20-2023", so Eurostat's is the more current aggregate. "The HICP series, including back data, is revisable at any point in time". Eurostat asks for its source line and a non-responsibility disclaimer. | 6 for the four Eurostat series | **clean** |
| 9 | CP0000EZ19M086NEST | Eurostat, HICP for the fixed 19-country euro area — whether Eurostat still publishes this aggregate: not verified. | It duplicates row 8 with an older composition. Whether any page still draws it was not traced; if none does, the cheaper course is to stop reading it — the owner's call (the order says no series is removed by this document). | (in row 8) | **with a difference** (the aggregate may not exist at the publisher; may be dropped instead) |
| 10 | CLVMNACSCAB1GQEA | Eurostat API, quarterly national accounts. Dataset and key: identifier not verified. | FRED's unit is "Millions of Chained 2010 Euros"; Eurostat's current reference year was not read and may differ — the level would shift, growth rates would not. | (in row 8) | **with a difference** (reference year to be confirmed) |
| 11 | ECBDFR | ECB Data Portal (the project's `ecbdata` reader exists, `ingest/ecb.py`); series key: identifier not verified (help page 503). | The ECB's table starts 1999, by date of change; FRED's is daily, 7-day. The reader fills the days between changes, or the portal's daily series is used. | 2 | **clean** (terms); identifier to be confirmed |
| 12 | IUDSOIA | Bank of England database, CSV by address (§3), `SeriesCodes=IUDSOIA` — that the Bank's code equals FRED's id: identifier not verified. | The same rate from its administrator. New on the site: the Bank's SONIA attribution sentence (§3). | 3 | **clean** |
| 13 | LRHUTTTTGBM156S (UK unemployment) | **At the OECD: terms not read (403).** National source: ONS series `MGSX`, "Unemployment rate (aged 16 and over, seasonally adjusted): %", <https://www.ons.gov.uk/employmentandlabourmarket/peoplenotinwork/unemployment/timeseries/mgsx/lms>, CSV address on the page. | Differences: ONS says aged 16 and over, the OECD series "15 Years or over"; whether ONS's monthly value is a three-month average was not read. ONS is fresher: released 15 December 2026, next 19 January 2027, while FRED's copy stands at August 2026. | 4 for the two ONS series | **NO CLEAN REPLACEMENT at the OECD (terms not read)**; national source: **with a difference** |
| 14 | NGDPRSAXDCGBQ (UK real GDP) | At the IMF: terms allow reuse with credit but forbid "bulk download … by automated technology without explicit permission"; the dataset's key at the IMF's API: identifier not verified. National source: ONS series `ABMI`, "Gross Domestic Product: chained volume measures: Seasonally adjusted £m", <https://www.ons.gov.uk/economy/grossdomesticproductgdp/timeseries/abmi/pn2>. | The same concept in the same unit (£ million, seasonally adjusted); the reference year is not stated on ONS's page, FRED's says only "Millions of Domestic Currency". | (in row 13) | **with a difference** (national source in place of the IMF) |
| 15 | IRLTLT01GBM156N (UK 10-year yield) | **At the OECD: terms not read.** National source: Bank of England database (the reader of row 12); series code: identifier not verified (the listing page returned 404). | The OECD figure is monthly; the Bank's yields are daily estimates — the site would show either a monthly average it computes (a derived figure) or a daily series (a different chart). | 2 | **NO CLEAN REPLACEMENT at the OECD**; national source: **with a difference** |
| 16 | IRSTCI01JPM156N (Japan call money rate) | **At the OECD: terms not read.** National source: Bank of Japan, "Uncollateralized Overnight Call Rate(average)(Updated every business day)", statistic `FM01`, daily and monthly versions listed on <https://www.stat-search.boj.or.jp/index_en.html>. | The Bank's monthly version may equal the OECD's — not verified. The Bank's terms allow copying with credit **except "for commercial purposes"** (permission needed); the API notice was not read. | 5 | **NO CLEAN REPLACEMENT at the OECD**; national source: **with a difference** (non-commercial only; API notice unread) |
| 17 | LRHUTTTTJPM156S (Japan unemployment) | **At the OECD: terms not read.** National source: Statistics Bureau of Japan, Labour Force Survey, <https://www.stat.go.jp/english/data/roudou/index.html>; a service by address: not read. | Terms are open (§3). The page says seasonally adjusted data "will be revised retroactively starting with the January 2026 results". Age group and the series' address not read. | 6 | **NO CLEAN REPLACEMENT at the OECD**; national source: **with a difference** (service not read) |
| 18 | IRLTLT01JPM156N (Japan 10-year yield) | **At the OECD: terms not read.** National source: Ministry of Finance, `historical/jgbcme_all.csv` (from 1974) and `jgbcme.csv` (§3). | Daily yields by maturity against the OECD's monthly figure — as row 15. The page states neither the unit nor the method (a Q&A page is linked, not read). | 3 | **NO CLEAN REPLACEMENT at the OECD**; national source: **with a difference** |
| 19 | JPNRGDPEXP (Japan real GDP) | Cabinet Office (ESRI), Quarterly Estimates of GDP; files per release, addresses not read; no API found. | Terms are open (Public Data License 1.0, by the tool's translation). The file addresses seem to change with each release (yearly pages) — the reader would have to find the newest file. Base year and seasonal adjustment to be confirmed against "Billions of Chained 2015 Yen". | 6 | **with a difference** (no stable address read; the costliest official one) |
| 20 | VIXCLS | Cboe's own CSV exists (§3). | — | 0 (a decision, not a build) | **NO CLEAN REPLACEMENT**: Cboe's terms forbid storing and any use beyond one personal copy "without Cboe's prior written consent"; a signed licence is required. The ways out are the owner's: ask Cboe for a licence, or stop showing the VIX. |

### The count

- **clean: 13** — DEXUSEU, DEXUSUK, DEXJPUS, CPIAUCSL, CPILFESL, UNRATE, PAYEMS, GDPC1, PCEPI, CP0000EZCCM086NEST,
  00XEFDEZCCM086NEST, ECBDFR, IUDSOIA.
- **with a difference: 22** — the 11 Treasury yields, DFF, DFEDTARU, CP0000EZ19M086NEST, CLVMNACSCAB1GQEA,
  NGDPRSAXDCGBQ, JPNRGDPEXP, and the five OECD series through a national source (LRHUTTTTGBM156S, IRLTLT01GBM156N,
  IRSTCI01JPM156N, LRHUTTTTJPM156S, IRLTLT01JPM156N).
- **NO CLEAN REPLACEMENT: 1** — VIXCLS (Cboe). **And at the publisher FRED names, five more** — the OECD series above:
  the OECD's terms could not be read today, so nothing can be said for the OECD route; they are counted under "with a
  difference" only because a national publisher exists for each.

### Hours

| Publisher (reader) | Series | Hours | Series per hour |
|---|---|---|---|
| U.S. Treasury or Board H.15 (yields) | 11 | 6 | 1.8 |
| BLS | 4 | 5 | 0.8 |
| Board H.10 | 3 | 4 | 0.75 |
| Eurostat | 4 | 6 | 0.67 |
| ECB (existing reader) | 1 | 2 | 0.5 |
| ONS | 2 | 4 | 0.5 |
| Bank of England (SONIA, then the 10-year yield) | 2 | 5 | 0.4 |
| BEA | 2 | 6 | 0.33 |
| Board, FOMC table | 1 | 3 | 0.33 |
| Ministry of Finance, Japan | 1 | 3 | 0.33 |
| New York Fed | 1 | 4 | 0.25 |
| Bank of Japan | 1 | 5 | 0.2 |
| Statistics Bureau of Japan | 1 | 6 | 0.17 |
| Cabinet Office of Japan | 1 | 6 | 0.17 |
| Cboe | 1 | 0 | — |
| Shared work: new source rows and credit lines, the new notices on the pages (BLS, BEA, Eurostat, SONIA) and FRED's notice taken off where no FRED figure is left, a comparison of each backfill with the stored FRED values, the switch itself | — | 8 | — |
| **Total** | **36** | **73** | |

### Proposed order (most series per hour first; third parties last)

1. The 11 Treasury yields — after the owner chooses the Treasury's feed or the Board's file.
2. BLS (4), Board H.10 (3), Eurostat (4): 11 series, 15 hours, all official bodies with read terms.
3. ECB (1), ONS (2), Bank of England (2): 5 series, 11 hours.
4. BEA (2), the FOMC table (1), Ministry of Finance of Japan (1), New York Fed (1): 5 series, 16 hours.
5. Bank of Japan (1), Statistics Bureau of Japan (1), Cabinet Office of Japan (1): 3 series, 17 hours — the weakest return;
   each needs its service read first.
6. Last, the third party: VIXCLS — a decision, not a build.

After steps 1–2 (21 hours), 22 of the 36 series no longer come from FRED.

## 5. Questions the owner decides

1. **Whether to replace at all, and how fast.** This page only prices it.
2. **The Treasury yields:** the Treasury's feed (light, no written reuse terms) or the Board's file (clear terms, heavy).
3. **VIX:** ask Cboe for a licence, or stop showing it.
4. **The five OECD series:** take the national sources with their differences (a monthly figure becomes a daily one or
   a computed average; UK unemployment becomes 16 and over), or have a person read the OECD's terms first.
5. **Two new keys** (BLS, BEA) are two new secrets only the owner can create.
6. **What happens to the FRED observations already stored** — FRED's terms speak of storing itself. Not addressed here.
7. **CP0000EZ19M086NEST:** replace or stop reading it.

## 6. The notice FRED's API terms require

FRED's API terms, <https://fred.stlouisfed.org/docs/api/terms_of_use.html>, re-read 2026-12-27 (no date on the page):

- "Place the following notice prominently on your application:" — "This product uses the FRED® API but is not endorsed or
  certified by the Federal Reserve Bank of St. Louis." The site's constant `FRED_API_NOTICE`
  (`web/lib/registry.ts`, line 35) holds these words exactly.
- For an application made "for use by other users": "display to the users of your application the link to these Terms of
  Use" and "explicitly state in your application's terms of use that, by using your application, your users are agreeing to
  be bound by the FRED® API Terms of Use." The site's `FRED_TERMS_URL` is that page's address; its acceptance sentence is
  "By using this site you accept the" followed by the link "FRED Terms of Use" (`TERMS_ACCEPTANCE`).
- Third-party series: "Before using data series owned by third parties for anything other than your own personal use,"
  "you must contact the data owner to obtain permission."

### The notice, page by page

Read from the code on 2026-12-27 (`web/app`, branch from `origin/main`), not from the running site and not from the
stored rows; no browser test was run. The notice is drawn by `web/app/components/SourcesLine.tsx` (line 19),
`web/app/components/SectionCard.tsx` (line 87), `web/app/components/SeriesView.tsx` (line 151),
`web/app/economy/CountryView.tsx` (line 470) and `web/app/page.tsx` (line 657) — each with the acceptance sentence and
the link.

| Page | FRED figures on it | Shows the notice | Where |
|---|---|---|---|
| `/` (Today) | the US policy-rate chart (DFEDTARU or DFF, PCEPI or CPIAUCSL); the digest's text for the owner | **yes, when a FRED series is drawn** | `web/app/page.tsx` lines 644 and 655; `web/lib/policy-rates.ts` line 100 |
| `/markets` (Overview) | the yield curve, DFF, VIXCLS, CPI, HICP, UNRATE, PAYEMS, GDPC1 | **yes, always** | `web/app/markets/page.tsx` line 125 |
| `/markets/digest` | the stored digest's figures (VIX, 2- and 10-year yields, CPI, payrolls, unemployment) and the VIX chart | **NO** | `web/app/markets/digest/page.tsx` — no sources line at all |
| `/markets/weekly` | the first paragraph of each letter, which may quote VIX or yields | **NO** | `web/app/markets/weekly/page.tsx` — no sources line |
| `/markets/weekly/[id]` | the letter's text; its writer is given VIXCLS, DGS2, DGS10, DGS30 and the macro series (`ingest/weekly_facts.py`) | **NO** | `web/app/markets/weekly/[id]/page.tsx` — no sources line |
| `/economy/united-states` | CPIAUCSL, CPILFESL, DFF, PAYEMS, UNRATE | **yes** | `web/lib/economy/united-states.ts` line 59; `CountryView.tsx` line 468 |
| `/economy/euro-area`, `/economy/united-kingdom`, `/economy/japan` | the 15 SPEC-0024 series | **yes** | `web/lib/economy/advanced-economy.ts` line 100; `CountryView.tsx` line 468 |
| `/economy/georgia` and the five Emerging Markets pages | none (NBG, Geostat, IMF, World Bank, central banks) | no — none owed | `web/lib/economy/georgia.ts` line 134; `emerging-markets.ts` line 76 |
| `/series/[id]` | any one FRED series | **yes, when the credit line names FRED** — every FRED row in the migrations does | `SeriesView.tsx` line 149 |
| `/portfolio/analytics` (all tabs) | Sharpe, Sortino and alpha use DGS3MO; the what-if uses CPIAUCSL | **yes, always** | `web/app/portfolio/analytics/page.tsx` lines 184–186 |
| `/portfolio/analytics/factsheet` | Sharpe and alpha with the risk-free rate from DGS3MO; its last line names "FRED (DGS3MO)" | **NO** | `web/app/portfolio/analytics/factsheet/page.tsx` lines 149, 154, 255 |
| `/portfolio`, `/portfolio/portfolios`, `/company/[symbol]`, `/news/[region]`, `/regulatory/radar` | none | no — none owed | `fred={false}` on each |
| `/regulatory/newsletter`, `/regulatory/research` and their item pages | no FRED series is loaded; whether a stored text quotes a FRED number was not determined | no | — |

There is no Economy hub page: `/economy` redirects to the first country.

**Result: four pages show figures taken or computed from FRED without the notice** — the Digest, the Weekly list, a
Weekly letter and the Factsheet. One narrow case on Today: the notice follows the policy-rate chart, so if that chart had
no US series to draw while the owner's digest text still quoted a FRED figure, the notice would be absent (left as it
is; reported). The fix for the four pages is the one code change the owner's order allows. **On 2026-12-27 it was
written but not committed:** the builder's worktree had no web dependencies installed, the commit check stops a web
change without them, and installing was not allowed. Until a pull request from a branch `fred-notice-everywhere` is
merged, the four pages still lack the notice.

## 7. The Federal Reserve Board's own files — confirmed for a reader (D-717, 2026-12-28)

Preparation only, on the owner's order of 2026-12-27 (night). **Nothing is switched on:** the reader `ingest/board.py`
is called by no job, no workflow and no registry row. The owner decides after reading.

**How this section was read.** Every page and file below was fetched from `www.federalreserve.gov` by a plain request
(curl, User-Agent `market-intel/1.0 (personal dashboard)`, one request per address, a pause between them) on
**2026-12-28 between 02:10 and 02:14 Tbilisi time (2026-12-27 22:10–22:14 UTC)**, saved, and its text read directly —
**not through the web tool's small model**. The quotations are the pages' own words, copied from the saved text.
Nothing here is from memory.

### 7.1 The terms

- **Reuse** — <https://www.federalreserve.gov/disclaimer.htm> ("Last Update: August 02, 2024"), under
  "Copyright/trademark": "Unless otherwise indicated, information on Board's website is in the public domain and may be
  copied and distributed without permission. Please cite to the Board as the source of the information. For any photo,
  graphic, or other material that is identified as being associated with a non-Board (such as materials with a copyright
  or trademark) permission to copy and distribute such photo, graphic, or material must be obtained from the non-Board
  source."
- **Storing** — the page is silent: no sentence on storing, caching or archiving. ("Copied and distributed without
  permission" is the nearest sentence. Whether it covers a nightly store is the owner's reading, not this page's.)
- **Automated reading** — the disclaimer has no sentence on automated access, robots, scraping or request rates. Its
  opening notice says: "You are accessing a U.S. government website. To intentionally cause damage to it or to any
  Federal Reserve electronic facility or data through the knowing transmission of any program, information, code, or
  command is unlawful." and that the site is "subject to monitoring".
- **One word to weigh** — the notice on the H.15 and H.10 release pages (below) says the XML format stays "for users
  who wish to **manually** download Board data from the Board's website". That sentence describes who the files are
  kept for; it does not forbid a program from fetching them, and no other page read forbids it. It is recorded here so
  that the owner reads it before the reader is switched on. The reader asks for each file once per run, two requests a
  run in all.
- **robots.txt** — <https://www.federalreserve.gov/robots.txt> answered **HTTP 404** (the site's "Page not Found"
  page). The Board publishes no robots file at that address, so no robots rule refuses `/releases/h15/data/` or
  `/releases/h10/data/` — and none allows them either.
- **Not read:** `/website-linking-policies.htm`, `/privacy.htm`, `/vulnerability-disclosure-policy.htm` and the
  "Technical Q&As" of the releases (linked from the pages read; none was opened).

### 7.2 Which files stay after the Data Download Program is retired

The plan's sentence (§3) is confirmed, on three pages of the Board:

- <https://www.federalreserve.gov/datadownload/Choose.aspx?rel=H15>: "the Board plans to remove the preformatted data
  package option on March 31, 2027, in preparation for the July 1, 2027, DDP page removal. Users who rely on
  preformatted data package can access expanded data retrieval functionality through the Federal Reserve Bank of St.
  Louis's Federal Reserve Economic Data (FRED) or by downloading the XML format on Board statistical release pages."
- <https://www.federalreserve.gov/releases/h15/> and <https://www.federalreserve.gov/releases/h10/current/>, the same
  notice on both: "On March 31, 2027, the preformatted data package feature in the Data Download Program (DDP) will be
  retired in preparation for the July 1, 2027, DDP page removal." … "The XML format is still available on Board
  statistical release pages for users who wish to manually download Board data from the Board's website."

The files that stay are the ones the release pages' "XML" button links — **not** an address under `/datadownload/`:

| Release | Address | Size on 2026-12-28 | Inside |
|---|---|---|---|
| H.15 Selected Interest Rates | `https://www.federalreserve.gov/releases/h15/data/FRB_h15_xml.zip` | 4.3 MB (zip) | `H15_data.xml` (71 MB, 263 series), `H15_struct.xml`, three `.xsd` files |
| H.10 Foreign Exchange Rates | `https://www.federalreserve.gov/releases/h10/data/FRB_h10_xml.zip` | 2.1 MB (zip) | `H10_data.xml` (27 MB), `H10_struct.xml`, two `.xsd` files |

(The plan's "67.7 MB" is the unpacked size the download page names; the transfer is 4.3 MB.) Both files are SDMX 1.0
"compact" XML: one `Series` element per series with a `SERIES_NAME` and a `FREQ`, one `Obs` per date with
`TIME_PERIOD`, `OBS_VALUE` and `OBS_STATUS`. The H.15 page: "The release is posted daily Monday through Friday at
4:15pm. The release is not posted on holidays or in the event that the Board is closed." (release date on the page:
December 23, 2026; the file's own stamp: prepared 2026-12-23T16:40:02). The H.10 page: "Release Date: December 21,
2026" (the file: prepared 2026-12-21T18:33:29) — weekly, as §4 row 4 says.

**Missing values.** The files' code list `CL_OBS_STATUS` (`H15_struct.xml`): "A" = "Normal", "NA" = "Not available",
"ND" = "No data", "NC" = "Not calculable". A row that is not "A" carries `OBS_VALUE="-9999"`. The reader skips every
such row; `-9999` must never be stored.

### 7.3 Each of the 16 series

The Board's code is the `SERIES_NAME` in the file; "frequency" is the file's `FREQ` code with its description from
`H15_struct.xml` ("8" = "Daily", "9" = "Business day"). The descriptions are the file's own annotations.

| Site id | Board's code | File | Frequency | The file's description; unit | First date in the file | Confirmed |
|---|---|---|---|---|---|---|
| DGS1MO | `RIFLGFCM01_N.B` | H.15 | 9 Business day | "Market yield on U.S. Treasury securities at 1-month constant maturity, quoted on investment basis"; `Percent:_Per_Year` | 2001-07-31 | yes |
| DGS3MO | `RIFLGFCM03_N.B` | H.15 | 9 | 3-month, as above | not read | yes |
| DGS6MO | `RIFLGFCM06_N.B` | H.15 | 9 | 6-month | not read | yes |
| DGS1 | `RIFLGFCY01_N.B` | H.15 | 9 | 1-year | not read | yes |
| DGS2 | `RIFLGFCY02_N.B` | H.15 | 9 | 2-year | not read | yes |
| DGS3 | `RIFLGFCY03_N.B` | H.15 | 9 | 3-year | not read | yes |
| DGS5 | `RIFLGFCY05_N.B` | H.15 | 9 | 5-year | not read | yes |
| DGS7 | `RIFLGFCY07_N.B` | H.15 | 9 | 7-year | not read | yes |
| DGS10 | `RIFLGFCY10_N.B` | H.15 | 9 | "Market yield on U.S. Treasury securities at 10-year constant maturity, quoted on investment basis" | 1962-01-02 | yes |
| DGS20 | `RIFLGFCY20_N.B` | H.15 | 9 | 20-year (a second series `H0.RIFLGFCY20_N.B` with the same maturity exists in the file, described there only as "20-YEAR U.S. GOVERNMENT CONSTANT MATURITY YIELD"; it is not used) | not read | yes |
| DGS30 | `RIFLGFCY30_N.B` | H.15 | 9 | 30-year | not read | yes |
| DFF | `RIFSPFF_N.D` | H.15 | 8 Daily | "Federal funds effective rate"; `Percent:_Per_Year`. A value for every calendar day (1954-07-03 and -04, a weekend, carry values) — the same shape as FRED's "Daily, 7-Day". The business-day series `RIFSPFF_N.B` is **not** used. | 1954-07-01 | yes |
| DEXUSEU | `RXI$US_N.B.EU` | H.10 | 9 | "EMU Members Euro (USD per EUR)"; the site stores "USD per EUR" | 1999-01-04 | yes |
| DEXUSUK | `RXI$US_N.B.UK` | H.10 | 9 | "United Kingdom Pound (USD per GBP)"; the site stores "USD per GBP" | 1971-01-04 | yes |
| DEXJPUS | `RXI_N.B.JA` | H.10 | 9 | "Japan Yen"; the release page: "(Rates in currency units per U.S. dollar except as noted by an asterisk)", and Japan carries no asterisk — yen per dollar; the site stores "JPY per USD" | 1971-01-04 | yes |
| DFEDTARU | — | — | — | — | — | **NO Board data source — left out** |

**DFEDTARU is left out of the reader.** The H.15 file holds no series of the target range (the word "target" does not
occur in `H15_data.xml`). The Board shows the range only as a web page's table,
<https://www.federalreserve.gov/monetarypolicy/openmarket.htm> ("FOMC's target federal funds rate or range, change
(basis points) and level"; columns "Increase", "Decrease", "Level (%)"; years 2026 back to 2003 and a "Historical
Archive" page) — the page links no XML, CSV or other data file. On the order for this step no other body (the New York
Fed) was looked at. It stays with FRED until the owner decides (§4 row 3 prices reading the table).

**That the Board's codes are the series FRED copies is by description, unit and frequency only.** FRED's pages do not
name the Board's codes, and no value was compared: the comparison (below) was built and tested on small samples but
**not run**, because it needs FRED's key.

### 7.4 Caution — the Board is not the first publisher of 12 of the 15

The H.15 release page's own footnotes:

- Treasury yields (footnote 9): "Yields on actively traded non-inflation-indexed issues adjusted to constant
  maturities." … "Source: U.S. Treasury." And: "Yields on Treasury nominal securities at “constant maturity” are
  interpolated by the U.S. Treasury from the daily yield curve for non-inflation-indexed Treasury securities." …
  "These market yields are calculated from composites of quotations obtained by the Federal Reserve Bank of New York."
- Federal funds (footnote 1): "As of March 1, 2016, the daily effective federal funds rate (EFFR) is a volume-weighted
  median of transaction-level data collected from depository institutions in the Report of Selected Money Market Rates
  (FR 2420)." The page does not name who computes it (the New York Fed, by its own page, §2).

So the Board's "public domain … Please cite to the Board" covers the Board's page; the eleven yields are the
Treasury's figures republished, and the Treasury's own reuse terms are still not found (top of this page). The
disclaimer's "unless otherwise indicated" was not seen applied to these series: neither the release page nor the file
marks them as copyrighted or as third-party material. The sentence of §3 on the H.10 ("noon buying rates in New York")
was **not found on the H.10 page today**; the page read today states only the units.

### 7.5 The reader and the dry comparison

- `ingest/board.py` reads the two files (one request each, the readers' 60-second limit and User-Agent) into the
  site's ids, units and dates. It stores nothing and nothing calls it. The full files of 2026-12-28, fetched once,
  parse from the disk: 15 series, last days 2026-12-22 (H.15) and 2026-12-18 (H.10). **The module's own request to
  the Board's live server was not made** (one fetch per file was the limit of this step): it is tested on a stand-in.
- `python -m ingest.board compare` reads both files and FRED's answers for the 15 series and prints, per series,
  counts only: days in both, days only at the Board, days only at FRED, days that differ by more than half a unit of
  the last decimal, the largest difference, the first and the last date. It opens no database connection
  (`tests/test_board_compare.py` proves the module never loads the storage layer). It needs `FRED_API_KEY` in the
  environment; **it was not run** — the builder has no key and did not look for one.

## 8. DGS10 moved to the Board's own file (2026-12-30)

**On whose word.** The owner, 2026-12-30: "Move this one series, the 10-year yield, to the Board's own file now. This is my
word on D-703 for this series only." Every other FRED series stays as it is. In force from the first daily prices run
(22:30 UTC) after the change is merged and its migration applied; the lines below describe the code, not a run seen.

**What moved.** The daily job takes DGS10 from `RIFLGFCY10_N.B` in the H.15 file (§7.2, §7.3) and no longer asks FRED for it.
The request is the one the job already made each day for the federal funds rate (`FRBFEDFUNDS`): one file, one request, both
series. A new value carries the source `frbh15`; the id, the registry row and every stored value stay. The window is the
last 30 days, as before. A failure ends the run red, as at FRED, so the
backup run asks again; the stored value stays, and the page's
"stale" mark follows its date.

**What was compared.**

| Date | What | Days with a value on both sides | Different | On one side only |
|---|---|---|---|---|
| 2026-12-28 | the Board's file against FRED's answer, by the workflow (run 52252494696), 2015-12-28 … 2026-12-22 | 2,747 | 0 | 0 |
| 2026-12-30 | the Board's file (prepared 2026-12-29T16:40:05, fetched once) against the recorded FRED answer `tests/fixtures/fred_dgs10.json`, 2016-11-14 … 2026-11-12 | 2,499 | 0 | 0; the 110 days without a value are the same days |

The database was not read. Its daily log of 2026-12-29 says 2,520 days stored, newest 2026-12-28; the Board's file holds
2,520 values from 2016-11-28 (ten years before the first run) to 2026-12-28.

**The file.** Two decimals; a day without a value is a row marked "ND" (25 December 2026), never a number; no weekend rows;
from 1962-01-02. The server's stamp on the file of 2026-12-29 is 21:15 UTC (4:15 p.m. in New York, the hour the release page
names), 75 minutes before the job. A day's yield comes the next business day, as at FRED: in the runs of 28 and 29 December
the Board's federal funds rate and FRED's DGS10 and DFF ended on the same or a neighbouring day (29 December: all three on
28 December).

**Who may read it.** Reading follows the source of each value. `frbh15` is shareable, because the owner decided on
2026-11-15 that viewers may read this series ([[fred]]); the Board's other data (`frbdata`) stays owner only.

**The credit line — open, the owner's word is needed.** The site shows the registry row's line, "Source: U.S. Treasury via
Federal Reserve H.15; retrieved from FRED, Federal Reserve Bank of St. Louis". It names the Board's release, but "retrieved
from FRED" is true only of the values stored before the move. A migration was allowed to add only, so the row was not
changed. No code of the site has to change; this one statement would do it (it still names FRED, whose values stay in the
history, so FRED's notice stays under the chart):

```sql
update core.series set
  credit_line = 'Source: Board of Governors of the Federal Reserve System, release H.15 (yields of the U.S. Treasury); values stored before 31 December 2026 were retrieved from FRED, Federal Reserve Bank of St. Louis',
  source_url = 'https://www.federalreserve.gov/releases/h15/'
where id = 'DGS10';
```

**Answered, 2026-12-30.** The owner: "Yes, correct the credit line under the ten-year yield: the source is now the Federal
Reserve Board's file. Change only that text, no figure." So the text alone changes (migration
`20261230200000_ten_year_yield_credit_line.sql`); the link `source_url` above is not changed. It is merged after the log of
the first run (30 December, 22:30 UTC) shows the Board's file read.

The date in it is the first run's and must be checked against the log. `tests/db/test_access.py` holds the old line. The
values retrieved from FRED before the move are still stored: D-703 is not settled for them.
