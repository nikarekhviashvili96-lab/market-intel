---
id: SPEC-0018
type: spec
title: The site's menu, the new country page order, and the Economy hub's Emerging Markets (Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan)
status: approved
created: 2026-12-22
updated: 2026-12-26
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0104-cross-request-data-cache]]"
related:
  - "[[SPEC-0017-economy-hub-phase-1]]"
  - "[[SPEC-0016-design-batch-warm-desk]]"
  - "[[SPEC-0013-news-radar-redesign]]"
  - "[[SPEC-0012-georgia-section]]"
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[SPEC-0005-portfolio-and-watchlist]]"
  - "[[SPEC-0004-prices-news-radar]]"
  - "[[SPEC-0002-overview-and-economy-us]]"
  - "[[economy-central-asia-caucasus-sources]]"
  - "[[news-and-radar-sources]]"
  - "[[ai-news-sources]]"
  - "[[radar-sources]]"
---

# SPEC-0018: The site's menu, the new country page order, and Emerging Markets

**Two later decisions of the owner change this spec; both are written into the rows they change, with the old text
kept in front of a dated mark.**

- **2026-12-25 — the page order** (until now recorded only in the deviations of [[PLAN-0005-menu-and-page-order]],
  because the spec was frozen): "First the key figures, then all the data, then the news, then the sources. No "More
  data" fold any more: every group of figures and every chart is open on the page, in the format it had before the
  change. The news block keeps its look and only moves below the data. "No calendar yet" goes to the very end, after
  the news. When "What is happening" is built later, it stays at the top. Nothing the page shows today may be lost."
- **2026-12-26 — [the owner's order "New design for the whole site"](../../design/OWNER-ORDER-2026-12-26.md):** "This
  message is my approval; it replaces the rules of design/DESIGN.md, SPEC-0016, SPEC-0018 (menu order) and SPEC-0023
  (REQ-2315) where they differ." It changes the order of the menu, the place of Economy's countries, and gives the
  country pages one new template.

Rows changed: REQ-1801, REQ-1802, REQ-1803, REQ-1815, REQ-1816, REQ-1819 (the pound added), AC-1801, AC-1802,
AC-1804, AC-1817, AC-1818, AC-1819, AC-1821 and AC-1823 (the pound added). Everything else — the sources, the
figures, the news rule, the analysis and its guard, Generate, the policy-rate reader, addresses and redirects, and
the rules on what a viewer may see — is as approved on 2026-12-22; how a viewer's Georgia page looks in the new
template, before and after part A3, is said in REQ-1802. Wherever §1 to §5, §7, §8 or the page sketch still speak
of "More data" (REQ-1804 and AC-1806 among them: what they put "under More data" stands open on the page, in
cards), of "the home page's quick links", or of the menu order "Markets, Economy, News, Regulatory, Portfolio",
read them with the changed rows. Points the order of 2026-12-26 does not settle are in §9a.

## 1. Problem and goal

The site has four sections in its header — Today, Markets, Economy, Portfolio — and the Economy section has two
countries, each a page of tiles and charts ([[SPEC-0017-economy-hub-phase-1]]). On 2026-12-22 the owner decided, in
two messages, what comes next. This spec carries both; where the second message differs from the first, the second
wins.

**First message (tasks/todo.md, D-103 — owner, 2026-12-22):**

1. **Order.** Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan come BEFORE the Euro area, the United
   Kingdom and Japan.
2. **Page order.** "I do not want pages full of raw numbers. A country page reads from the top: (1) 'What is
   happening', a short AI analysis with a Generate button; (2) three or four key figures in one line; (3) important
   news; (4) everything else folded under 'More data'."
3. **Emerging Markets** has its own country filter inside: Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan.
   "An entry appears only when it has a page; no empty entries." (The tab order given in that message is replaced
   by the second message's.)
4. **The analysis** is written only when the owner presses Generate, never on a schedule. It is stored and shown with
   its date until the owner presses again.
5. **News on country pages:** only items that matter for the economy, financial stability, the financial sector or
   central banking.

**Second message (owner, 2026-12-22, quoted):**

- Menu: "Top menu: Markets, Economy, News, Regulatory, Portfolio. Remove Today from the menu: the Market Intel logo
  opens the home page, and the home page shows "Today" and the date at its top." — "Markets: Overview, Digest,
  Weekly. News: Global, Investing, AI, Georgia. Regulatory: Radar, Newsletter. Portfolio: Watchlist, Portfolios,
  Analytics." — "Economy: Georgia, United States, Emerging Markets; Euro area, United Kingdom and Japan join when
  they have pages." — "On a phone: the five sections as a bar at the bottom of the screen. Old addresses redirect." —
  "A viewer does not see the Portfolio button, nor any tab that is empty for them." — "A sixth section, Companies,
  comes much later. Make adding it easy, but show nothing of it now."
- "Accept the four steps. Step A also includes the new menu."
- "Policy rate: read it from the official page of all five central banks, as its own step after B. Refuse a value
  outside a plausible range or a page whose shape changed; show the date; mark it stale when it cannot be read; owner
  only where terms are not found. Until then leave out any policy rate known to be behind the bank's own page,
  Armenia's included."
- "News: add The Times of Central Asia and 24.kg as owner-only headlines with a link, for my personal use. Trend
  stays out. Read each feed's terms on AI use before step D, and withhold a feed from the writer if its terms forbid
  it."
- "Generate: 10 runs a day, one at a time, 5 minutes between runs, counted separately from the Digest."
- "Georgia's page news: Economy & finance and Banking only, as you propose."
- "D-105: hide the three empty National Bank tiles from a viewer."

This spec is therefore the owner of **the site's menu**, of **one country template** for seven countries, and of the
five new countries' figures, news and analysis. It serves G10 (one template), G11 (every number in the AI text equals
a stored number) and keeps G1, G2, G4, G6, G8 and G9 true. Every fact about a source in it comes from the source check
of 2026-12-22, [[economy-central-asia-caucasus-sources]] ("the source check" below), and from its sample of real news
items, [economy-em-news-sample-2026-12-22.json](../domain/economy-em-news-sample-2026-12-22.json) ("the sample").
Nothing here was taken from memory; what was not verified is listed in §10.

The work is split into five steps, each built and shown on its own (§3).

## 2. Users and scenarios

1. The owner opens the site on a phone. At the bottom of the screen is a bar with five buttons: Markets, Economy,
   News, Regulatory, Portfolio. The logo at the top opens the home page, which reads "Today" and the date.
2. The owner taps Economy: the tabs at the top of the page read Georgia · United States · Emerging Markets. Emerging
   Markets opens on Kazakhstan, with a second row to switch to Uzbekistan, Kyrgyzstan, Armenia or Azerbaijan.
3. On Kazakhstan the owner reads, from the top: a short text "What is happening" with the date it was written; one
   line of key figures, each with its period; the important headlines of the last weeks; and a closed "More data"
   line. No wall of numbers.
4. The owner presses Generate on Uzbekistan. A few minutes later the text is replaced by a new one of about 130
   words; every number in it is one of the page's stored figures and every event in it links to its headline.
5. An invited viewer opens the site: the bar has two buttons, Markets and Economy — no Portfolio, and no News or
   Regulatory either, because by the migrations every news and Radar source is owner only (§8 "What the menu shows").
   Markets has no Digest tab, and — once part A3 is built; the owner postponed it on 2026-12-22 until viewers are
   invited (§3) — Georgia's page has no empty National Bank tiles. In Emerging Markets the viewer
   finds Kazakhstan only — the other four have fewer than three figures a viewer may see.
6. The owner opens an old bookmark, `/markets/radar?…`: it opens the Radar at its new address with the same filters.
7. A bad day: the National Bank of Kazakhstan redesigns its home page. The run names that source, stores no policy
   rate from it, and after three days the last value carries the "stale" badge with its date. Nothing else is held up.
8. A thin month: Armenia has one stored headline. The news block shows that one; the analysis says in a sentence
   that little news was stored, and is shorter rather than padded.
9. The owner opens United States or Georgia: the same order as every other country, and everything the page showed
   before is still there, under "More data".

## 3. Scope

### Steps (each separately built, tested and shown), in this order

| Step | What the owner sees | New sources | Needs |
|---|---|---|---|
| **A — the new menu, and the new page order on the two existing pages** — one step, as the owner accepted it ("Step A also includes the new menu"), in three parts, each its own pull request, in this order; A1 and A2 are built and shown now, A3 is **postponed** (owner, 2026-12-22): | | none | nothing new |
| &nbsp;&nbsp;**A1 — the menu** | the five sections (a bar at the bottom of a phone), "Today" only as the home page behind the logo with "Today" and the date at its top, News and Regulatory as sections of their own, old addresses redirected, a viewer's menu without what is empty for them | none | its first task reads the live sharing flags (§10) |
| &nbsp;&nbsp;**A2 — the new page order** | United States and Georgia read: key figures in one line, news, "More data" holding every block shown today | none | nothing (independent of A1) |
| &nbsp;&nbsp;**A3 — D-105 — postponed** (owner, 2026-12-22: "A3 is postponed, because I invite no viewers for now") | a viewer's Georgia page without the three empty National Bank tiles, and Geostat's unemployment rate as the viewer's third key figure; small, and independent of A1. **Not built in step A now**; built when the owner invites viewers | none | A2; the owner's word that viewers are to be invited |
| **B — Emerging Markets pages with figures** | the tab "Emerging Markets" with its country row; five pages with three key figures (inflation, growth, exchange rate) and "More data" | IMF, World Bank, five national banks' exchange-rate files (§3 "Sources this spec proposes") | step A |
| **B2 — the policy rate from the five central banks' own pages** | a fourth key figure, "Policy rate", on the five pages, with its date | the five pages P1–P5 | step B; its first task reads the five sites' rules for automated readers (§10) |
| **C — country news with the filter** | "Important news" on the five pages, filtered to the four topics; Georgia's country page narrowed to two topics | the news feeds of §3 | step B |
| **D — "What is happening" with Generate** | the analysis block and the owner's Generate button on all seven pages (what each page's analysis is built from is fixed in REQ-1810) | none (the owner's Claude subscription, as the Digest) | steps A–C; **the task "each feed's terms on AI use"** done and recorded (below); the ADRs listed under "Decisions the plan must record" |

Steps B2 and C do not depend on each other; B2 is built first because the owner named it "after B".

**The owner sees part A1 first on live** — the new menu — then A2, the new page order on the two existing pages.
Step A is shown and complete with A1 and A2.

**Part A3 is postponed (owner, 2026-12-22):** "A3 is postponed, because I invite no viewers for now." It is not
built in step A and holds up no later step. It covers REQ-1819, AC-1823, the viewer's Georgia key line with Geostat's
unemployment rate (REQ-1802) and the viewer clauses of AC-1801 and AC-1802 that rest on them. It is built, as its
own pull request, when the owner says viewers are to be invited — before the first viewer is invited. Until then a
viewer's Georgia page keeps, in the new order, what it shows a viewer today: the three National Bank tiles with
their "not available to viewers" note, as the "before" record's two viewer states hold them. The decision itself is
made: when A3 is built, it is built as written here.

Which acceptance criterion belongs to which part or step:

| Part or step | Acceptance criteria |
|---|---|
| A1 — the menu | AC-1817, AC-1818, AC-1819, AC-1820, AC-1821, AC-1822 |
| A2 — the page order | AC-1801, AC-1802, AC-1803 (without the clauses marked "A3" in AC-1801 and AC-1802) |
| A3 — D-105 — **postponed**, not part of step A now | AC-1823; the clauses marked "A3" in AC-1801 and AC-1802 |
| B | AC-1804, AC-1805, AC-1806, AC-1807, AC-1808, AC-1826 |
| B2 | AC-1824, AC-1825 |
| C | AC-1809, AC-1810 |
| D | AC-1811, AC-1812, AC-1813, AC-1815, AC-1816 |
| every part and step | AC-1814 |

Reason for the order: the owner's first complaint is the shape of the page ("pages full of raw numbers") and the menu is the
frame every later page hangs in; step A needs no new source and carries no data risk, and building the five new pages
on the old shape first would mean laying them out twice. Step B follows and brings Kazakhstan, Uzbekistan and
Kyrgyzstan — the countries the owner cares most about — with Armenia and Azerbaijan in the same step, because a
country is an entry of data and not page code (G10). News comes before the analysis because the analysis must link
every event to a stored news item. Until step D the "What is happening" block is absent. A page with no country news
to show has one line, the same on every page and in every step: "No country news in the last 30 days" (from step A
it replaces the United States page's "No country news yet"; its link now leads to News).

**The named task before step D — "each feed's terms on AI use".** For every feed whose titles could be given to the
writer — the feeds of groups N1, N2 and N3 below and Georgia's five news sources — the terms page is read for
wording on AI or automated use, and the result is recorded, dated and with the wording quoted, in `docs/domain/` and
stored as the feed's mark "may be given to the writer": **no** when the terms forbid it (the owner: "withhold a feed
from the writer if its terms forbid it"), **yes** when the terms were read and do not forbid it. Until the task is
recorded every mark is "no" and step D is not built. Where a feed's terms cannot be found at all, the mark stays
"no" — the cautious way — the record says "terms not found", and the feed is named to the owner, whose yes turns it
to "yes" (§9 question 1 — the owner, 2026-12-22: "stays open. The default holds, and you ask me before step D"; the
owner's rule speaks only of terms that forbid). What the source check already holds is the starting point, not the result: RFE/RL prohibits
"sale and AI training"; Eurasianet's licence is BY-ND (no adapted versions); The Times of Central Asia and 24.kg
allow personal use only.

**What a viewer gets, said plainly.** An invited viewer has two sections, Markets and Economy, and sees the
shareable figures: the United States, Georgia without the National Bank's figures, and Kazakhstan with three figures
(inflation, growth, exchange rate — its policy rate is owner only, the owner's decision of 2026-12-22). The viewer does not see Uzbekistan, Kyrgyzstan, Armenia or
Azerbaijan (two visible figures each), sees almost no country news — the two shareable feeds showed no item under the
rule in the sample — and will practically never see an analysis, because nearly every analysis cites an owner-only
headline or figure. This changes only when the owner widens sharing source by source, after its terms are read and
recorded.

### In

- The site's menu: five sections, their tabs, the phone's bottom bar, the home page behind the logo, the redirects
  from old addresses, what a viewer sees of it, and one list that a later section is added to.
- The page order of D-103 for every country; "More data"; the key-figure line.
- A viewer's country page shows nothing of a source that is not shareable (D-105) — decided, and its building
  postponed as part A3 until the owner invites viewers (owner, 2026-12-22).
- Five countries: Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan; their policy rate read from the five
  central banks' pages.
- Country news for the five, by an allowlist of feeds and a rule written here and tested on the sample.
- The analysis "What is happening", its guard, its storage and the owner's Generate.
- A source of this spec that cannot be reached no longer turns the daily run red and never stops another country.

### Out

- The pages behind three tabs the owner named: **Markets → Weekly** (SPEC-0020, a draft not on this branch),
  **Regulatory → Newsletter** (SPEC-0019, likewise) and **News → Investing** (SPEC-0021, likewise; it also moves the
  Markets and Companies topics from Global to Investing). Each of those specs adds its own tab by adding its entry to
  the menu's list (REQ-1815); this spec shows nothing of them.
- The section Companies: nothing of it is shown, linked or reserved on screen (REQ-1815 only makes adding it easy).
- Euro area, United Kingdom, Japan (their own spec, after this one; they join the Economy tabs when they have pages).
- Core inflation and a 10-year yield for the five countries (dropped by the owner on 2026-12-22, per the source
  check); a release calendar's data; a page comparing countries; quarterly GDP (none found — §10).
- Any analysis written on a schedule. Any AI call when a page is opened (G6).
- Storing an outlet's summary or text: only title, link, outlet, date, as the News and the Radar do today
  ([[news-and-radar-sources]]).
- News for the United States page beyond what it shows today; any change to what the News pages, the Radar or the
  Digest show — step A changes only where they sit in the menu and their addresses.
- The Pension Fund of Georgia's failing series (D-096): they wait for the owner's own decision.

### Sources this spec proposes

Intent names only the IMF and the World Bank for these countries (intent.md line 53 and line 168). **Each row below
is a separate proposal; approving this spec accepts the rows as written, and the owner can strike any row.** Every
cell is from the source check (sections 2.1–2.5, 3); "runner" is GitHub's machine in run 50985048359 of 2026-12-22,
one run at one moment.

Figures of step B:

| # | Source | Address | What it gives | Terms as found | Runner | Proposed sharing with viewers |
|---|---|---|---|---|---|---|
| S1 | IMF SDMX data service — `CPI` | `https://api.imf.org/external/sdmx/2.1/data/CPI/KAZ+UZB+KGZ+ARM+AZE.CPI._T..M` | headline inflation, year on year, monthly, all five | IMF terms: may "publish, distribute, and use Data" with attribution; commercial reuse needs permission | 200 | yes (attribution shown) |
| S3 | IMF SDMX — `WEO` (October 2026 edition) | `https://api.imf.org/external/sdmx/2.1/data/WEO/KAZ+UZB+KGZ+ARM+AZE.NGDP_RPCH+PCPIPCH+PCPIEPCH+LUR.A` | annual actuals and projections to 2031, with the flag `LATEST_ACTUAL_ANNUAL_DATA` that says which years are actual | as S1 | 200 | yes |
| S4 | World Bank API | `https://api.worldbank.org/v2/country/KAZ;UZB;KGZ;ARM;AZE/indicator/<CODE>?format=json` | annual actuals: GDP growth `NY.GDP.MKTP.KD.ZG`, unemployment `SL.UEM.TOTL.ZS` (2025 for all five) | CC BY 4.0, attribution to The World Bank Group | 200 for `NY.GDP.MKTP.KD.ZG` and `FP.CPI.TOTL.ZG`; **`SL.UEM.TOTL.ZS` was not probed from the runner — not verified** (it answered from the owner's machine, where about half of the requests to this host timed out) | yes |
| S5 | National Bank of Kazakhstan | `https://nationalbank.kz/rss/rates_all.xml`, by date `https://nationalbank.kz/rss/get_rates.cfm?fdate=DD.MM.YYYY` | tenge per US dollar, daily | may be used "freely, free of charge … with reference to the source" | 200 | yes |
| S6 | Central Bank of Uzbekistan | `https://cbu.uz/en/arkhiv-kursov-valyut/json/USD/YYYY-MM-DD/` | soum per US dollar, daily | **terms not found** (a copyright line only) | 200 | no — owner only until terms are read |
| S7 | National Bank of the Kyrgyz Republic | `https://www.nbkr.kg/XML/daily.xml` | som per US dollar, daily (windows-1251, decimal comma) | **terms not found** | 200 | no — owner only |
| S8 | Central Bank of Armenia | `POST https://api.cba.am/exchangerates.asmx`, SOAP action `http://www.cba.am/ExchangeRatesLatestByISO` | dram per US dollar, daily | **terms not found** ("All Rights Reserved") | 200 | no — owner only |
| S9 | Central Bank of Azerbaijan | `https://www.cbar.az/currencies/DD.MM.YYYY.xml` | manat per US dollar, daily — **not verified: a `USD` entry is present, its value was not read in the check** | **terms not found** ("All rights reserved") | 200 | no — owner only |

(There is no S2: the first draft's S2, the IMF's monthly "monetary policy-related rate", is no longer proposed —
see "Policy rate" in §8.)

The policy rate, step B2 — the five central banks' own pages, each exactly as the source check's section 2.5 records
it (HTML, no key):

| # | Bank | Page address | What the source check saw there on 2026-12-22 | Terms as found | Runner | Sharing |
|---|---|---|---|---|---|---|
| P1 | National Bank of Kazakhstan | `https://nationalbank.kz/en` (home page) | "15.75% Base rate" | `https://www.nationalbank.kz/en/page/data-usage-terms`: official statistical information may be used "freely, free of charge, indefinitely … with reference to the source" — the wording speaks of statistical information, not of a rate shown on the home page | 200 | no — owner only (the owner's decision, 2026-12-22) |
| P2 | Central Bank of Uzbekistan | `https://cbu.uz/en/` (home page); the same rate is on `https://cbu.uz/en/monetary-policy/refinancing-rate/` | "Policy rate 14% from 04.11.2026" | **terms not found** | home page 200; the second page was not probed from the runner | no — owner only |
| P3 | National Bank of the Kyrgyz Republic | `https://www.nbkr.kg/index1.jsp?item=123&lang=ENG` | a table "Date / Policy rate, % / Overnight credit / Overnight deposit"; row 01.12.2026: 12.00 | **terms not found** | **not probed from the runner** (the bank's home page and daily file answered 200) | no — owner only |
| P4 | Central Bank of Armenia | `https://www.cba.am/en/` (home page) | "7.25% Policy Rate" | **terms not found** | 200 | no — owner only |
| P5 | Central Bank of Azerbaijan | `https://www.cbar.az/home?language=en` (home page) | "From 24.09.2026 … Refinancing rate 6.5%" | **terms not found** | **not probed from the runner** (the bank's rate file and press page answered 200) | no — owner only |

The source check holds an address for all five, so none is left "to be confirmed"; what it does not hold — P3 and P5
from the runner, and the sites' rules for automated readers — is the plan's first task for step B2 (§10).

**Checked first, or left out.** Cells above that rest on something the source check did not see: the US dollar value
in S9's file, S4's unemployment series from the runner, and P3 and P5 from the runner. Reading each is the first task
of its step; a figure that fails its check is left out of the page (REQ-1806) and the owner is told.

Considered and **not proposed** — each national source the source check looked at (its sections 2.5, 2.6):

| Source | Address seen | Why it is not proposed |
|---|---|---|
| Kazakhstan — Bureau of National Statistics | `https://stat.gov.kz/en/`, `https://stat.gov.kz/en/open-data/` | HTML and a script-driven page only; no machine-readable series address found (its terms would allow use with a reference) |
| Uzbekistan — Statistics agency | `https://stat.uz/en/`, `https://siat.stat.uz/` | HTML only; `https://api.siat.stat.uz/sdmx/json/1` answered 404 (terms: CC BY 4.0 with a link) |
| Kyrgyzstan — National Statistical Committee | `https://stat.gov.kg/en/opendata/` | HTML pages, no file address read; terms are CC BY-NC-SA 4.0 (non-commercial) |
| Armenia — Armstat | `https://armstat.am/en/` | HTML only; `https://armstatbank.am/api/v1/en/ArmStatBank/` failed on its TLS certificate |
| Azerbaijan — State Statistical Committee | `https://www.stat.gov.az/menu/6/opendata/` | HTML only; terms not found |
| National Bank of Kazakhstan — "Open Data Repository" | `https://data.nationalbank.kz/` | did not answer |
| Central Bank of Uzbekistan — open-data policy-rate file | `https://cbu.uz/upload/open_data/0008/4-009-0008_eng.json` | stale (newest row "from 26.03.2024") and disagrees with the home page |
| IMF SDMX — `MFS_IR`, series `MFS166_RT_PT_A_PT` ("Monetary policy-related, Rate") | `https://api.imf.org/external/sdmx/2.1/data/MFS_IR/KAZ+UZB+KGZ+ARM+AZE..M` | behind the banks' own pages (the owner's decision, §8 "Policy rate"); no Kazakhstan rows at all |

The IMF DataMapper that intent names is **not** proposed: it answers HTTP 403 to a browser-like user agent and carries
no actual/projection flag; the SDMX route gives the same World Economic Outlook with the flag (source check 2.1). No
key and no registration is needed by any row.

News feeds (source check 4.1, 4.2). Only title, link, outlet and date are stored; every headline links to the outlet.

| Group | Feeds | Why | Shown to | Given to the writer |
|---|---|---|---|---|
| **N1 — shareable** | Eurasianet (`https://eurasianet.org/rss`, CC BY-ND 4.0, reuse with credit and a link); RFE/RL English (`https://www.rferl.org/api/`, reuse of text welcomed with credit and a link) | the terms allow reuse outright | owner and viewers | as the task before step D records |
| **N2 — owner only** | The Astana Times (`https://astanatimes.com/feed/`, terms not found); Kursiv Media English (`https://kz.kursiv.media/en/feed/`, terms not found); Central Bank of Uzbekistan releases and news (`https://cbu.uz/en/press_center/releases/rss/`, `…/news/rss/`, terms not found); Azatutyun (`https://www.azatutyun.am/api/`, terms not verified for this site); News.am English (`https://news.am/eng/rss/`, "not … without proper attribution"); APA English (`https://en.apa.az/rss`, asks for a link); bne IntelliNews (`https://www.intellinews.com/feed`, nothing found on headline reuse) | terms not found, or they ask only for attribution; treated as the existing Google News source is — owner only until the terms are recorded | owner | as the task before step D records |
| **N3 — owner only for the owner's personal use (owner's decision, 2026-12-22)** | The Times of Central Asia (`https://timesca.com/feed/`); 24.kg English (`https://24.kg/english/rss/`) | the source check's terms lines: The Times of Central Asia — "personal, non-commercial use"; no reproduction or distribution without written permission; 24.kg — "personal use only … may not be distributed without the written permission". **The owner decided, knowing these lines:** "add The Times of Central Asia and 24.kg as owner-only headlines with a link, for my personal use." | the owner only, as a title and a link; **never shared with a viewer**, whatever is decided for other feeds, unless the outlet gives written permission | no, unless the terms read before step D allow it |
| **Left out** | Trend ("Trend stays out" — owner, 2026-12-22; personal, non-commercial use, reprinting needs written permission); AzerNews (no use "in … news aggregators, or datasets" and no automated copying without written permission); Kun.uz (use only with written consent); Daryo (copying only with written permission); AKIpress (republication prohibited without a written agreement); Armenpress (no working feed; reproduction needs written permission) | the owner's decision, or the terms forbid it or ask for written permission | nobody | no |

A note on names: the sample file and the source check were written before this decision and call The Times of
Central Asia, 24.kg and Trend "N3" and the next four "N4". Whatever the group, **no title of any of those seven
outlets is written into this public repository** — not in a fixture, a test, a spec or a log (owner's decision
D-106); their stored titles live only in the database, behind the owner's sign-in.

The other four central banks publish their press releases as HTML lists with no feed (source check 4.2); they are not
read. Civil.ge stays Georgia's (intent §5 question 11).

### What this changes in approved specs

They are not edited; this list is the record, and approving this spec approves these changes.

The menu (step A):

- [[SPEC-0017-economy-hub-phase-1]] — **REQ-1701** and **AC-1701** (four header items "Today, Markets, Economy,
  Portfolio"; at 375 px all inside the header) are replaced by REQ-1815 and REQ-1816: five sections, no item "Today",
  a bottom bar on a phone. Its §9 first question (the logo stands for Today at phone width) is settled the same way
  at every width. **REQ-1706** and **AC-1708** ("Markets has four tabs: Overview, News, Radar, Digest") become:
  Markets has Overview and Digest; News and the Radar are sections of their own; Today's quick links follow the new
  list. **REQ-1702** and **AC-1702**: `/economy` leads to Georgia, the first tab (it led to the United States); the
  three old redirects stay. §7's "the four section items … at least 44 px high" holds for the five.
- [[SPEC-0016-design-batch-warm-desk]] — the header's sections (two buttons by the owner's design decision of
  2026-12-15, four since SPEC-0017) are five, and on a phone they are a bottom bar; the buttons' and the tabs' look
  is unchanged. **REQ-1631**: the home page "Today" keeps its blocks; its "quick links to every section" list the
  five sections' visible tabs. **REQ-1624** (44 px tap targets) and **REQ-1625** (one rule for overflowing tab rows)
  hold unchanged and now also bind the bottom bar. **REQ-1621** (every tab is in the address) holds: the News
  regions become addresses of their own. `design/DESIGN.md` "Navigation" still describes two main buttons and no
  bottom bar; step A's plan updates it with the owner's yes.
- [[SPEC-0013-news-radar-redesign]] — **REQ-1308** (AI is a third region of the News page, `?region=ai`) and
  [[SPEC-0012-georgia-section]] **REQ-1207** (a region switch at the top of the News page, `?region=georgia`): the
  region switch becomes the News section's tabs — Global, AI, Georgia — each at its own address (REQ-1817); what
  each shows is unchanged. The Radar's page (REQ-1301–REQ-1306) is unchanged; it sits under Regulatory.
- [[SPEC-0004-prices-news-radar]] — its Markets tabs "News" and "Radar", each "its own route under `/markets/…`",
  move to `/news/…` and `/regulatory/…`; the old routes redirect.
- [[SPEC-0005-portfolio-and-watchlist]] **REQ-500** — the Portfolio section and its three tabs stay at their
  addresses; a viewer no longer sees the section's button.
- [[SPEC-0008-ai-digest-and-news-sentiment]] — the Digest stays at `/markets/digest` (REQ-809) with its own
  Regenerate limits; a viewer no longer sees its tab. The guard's number check is reused by step D, not copied
  (intent §5 "One guard, not two"; how is an ADR at the plan).

The country pages:

- [[SPEC-0017-economy-hub-phase-1]] — REQ-1703's block order (intro, Indicators, More for this country, Calendar,
  News) becomes: What is happening, key figures, Important news, More data (which holds Indicators with their charts,
  More for this country and Calendar). REQ-1704/AC-1703/AC-1704: for the owner nothing shown today is lost, but most
  of it sits under "More data"; the allowed additions grow by the "More data" line and, from step D, the analysis
  block. REQ-1705: "No calendar yet" moves under "More data", and the United States line "No country news yet"
  becomes "No country news in the last 30 days". AC-1706: its clause "no intro paragraph is shown on either page"
  holds until step D and ends there. AC-1709: the outside-call rule stays; the limits on database reads stay for
  step A — the menu adds none (REQ-1818) — and from steps C and D a country page may make one more read for its
  country news and one for its analysis; the new limits are recorded in the plan; the page JavaScript budget is not
  raised.
- **D-105** (part A3 — postponed by the owner on 2026-12-22; the changes of this item take effect when A3 is built,
  and until then SPEC-0017's viewer states and the test's two allowances stand) — [[SPEC-0017-economy-hub-phase-1]]
  scenario 3 and **REQ-1704** ("every … viewer note … is the same as
  before"), **AC-1703** and **AC-1704**, and the approved "before" record `web/tests/fixtures/economy-before.json` in
  its two viewer states: a viewer's Georgia page no longer holds the three National Bank of Georgia tiles with their
  "not available to viewers" note, their `/series/<id>` links or that source's credit line (REQ-1819). The owner's
  two states of the record are unchanged. The test `web/e2e/economy-numbers.spec.ts` on main, which today **allows**
  the three ids inside the empty tiles' links and the credit line once in the footer, is tightened to allow neither.
- [[SPEC-0002-overview-and-economy-us]], [[SPEC-0012-georgia-section]] — the two pages' content is unchanged for the
  owner; its order on the page changes as above.
- [[SPEC-0012-georgia-section]] **REQ-1206** (and SPEC-0017 REQ-1704's "five latest Georgia headlines of the four
  topics") — from step C the Georgia country page shows two of the four topics, "Economy & finance" and "Banking"
  (the owner's decision of 2026-12-22); the rule itself and News → Georgia are unchanged.

### Decisions the plan must record before building (ADRs)

A deliverable of the plan, not built or decided here; each is an ADR with status proposed for the owner, and where it
changes an accepted ADR it is a new ADR that supersedes it, never an edit:

1. **The soft-failure class in the daily run** — which sources' failures are notes, the exit code, and what the owner
   is told (REQ-1807, REQ-1820); before step B.
2. **Where an analysis is stored** — the table, its append-only rule, who may read it and how the viewer's rule is
   enforced on the server (REQ-1813; ADR-0101's access model); before step D.
3. **The new dispatch workflow** — a second workflow started with the site's dispatch token, its input and its limits
   (REQ-1812; ADR-0102 is the decision on the dispatch token); before step D.
4. **One guard, not two** — how the Digest's number check is shared without weakening the Digest's tests (intent §5);
   before step D.

### Intent lines this touches

intent.md is accepted and is not edited by this spec. The owner's decisions of 2026-12-22 differ from these accepted
lines; the proposed change is for the owner's next reopening of intent.md.

| Line | Text today (quoted) | Decision of 2026-12-22 | Proposed change |
|---|---|---|---|
| 47 | "**One Economy section.** US Economy and Georgia — today two pages under Markets — become one section, "Economy", that stands next to Markets in the top navigation." | the top menu is Markets, Economy, News, Regulatory, Portfolio; Today is the home page behind the logo; on a phone the sections are a bar at the bottom | add after it: "**The menu.** Five sections — Markets, Economy, News, Regulatory, Portfolio — at the top of a computer screen and as a bar at the bottom of a phone; the logo opens the home page, 'Today'. A viewer sees no Portfolio button and no tab that is empty for them. (SPEC-0018)" |
| 48 | "**One country template.** Every country page is the same page with the same four blocks: indicators, calendar, news, and an intro paragraph." | the page reads: "What is happening", three or four key figures, important news, "More data" | "…the same page in the same order: 'What is happening' (an AI analysis), three or four key figures in one line, important news, and everything else folded under 'More data'." |
| 49 | "**The intro paragraph.** 3–5 sentences of plain English, written by AI from numbers the code fetched and checked by a guard before it is shown, the way the Digest works." | about 120 to 150 words, built from the stored figures **and the stored news items**, written only when the owner presses Generate | "**What is happening.** About 120–150 words of plain English, written by AI only when the owner presses Generate, from the country's stored figures and stored news items, checked by a guard before it is shown; stored and shown with its date." |
| 52–53 | "2. **Euro area, United Kingdom, Japan** — from FRED." / "3. **Armenia, Azerbaijan, Kazakhstan, Uzbekistan, Kyrgyzstan** — …" | the five countries come before the Euro area, the United Kingdom and Japan | swap the two phases |
| 53 (line 168 says the same in §5: "the IMF DataMapper / the World Bank API for indicators; English-language news from an allowlist of outlets (Eurasianet, bne IntelliNews, Civil.ge and similar)") | "indicators from the IMF DataMapper / the World Bank API (annual or quarterly is enough), plus English-language news by an allowlist of outlets (Eurasianet, bne IntelliNews, Civil.ge and similar)" | prefer a monthly or daily official national figure; the DataMapper is replaced by the IMF's SDMX service; the five national banks are added twice — their exchange-rate files (S5–S9) and, for the policy rate, **their official HTML pages** (P1–P5); the news allowlist is SPEC-0018's, with The Times of Central Asia and 24.kg for the owner only | "indicators from the IMF's data service, the World Bank API and the five national banks — their exchange-rate files and, for the policy rate, their official pages, read with the checks of SPEC-0018 (a monthly or daily official figure is preferred over an annual one); news by the allowlist of SPEC-0018, some of it for the owner only" |
| 73 (G10) | "…rendered by the same page code with the same four blocks…" | as line 48 | "…with the same blocks in the same order…" |
| 74 (G11) | "…a refused or missing paragraph leaves the block out — an unchecked text is never shown…" | the block also holds the owner's Generate button, and a refused new text leaves the last good one in place | add: "the owner still sees the Generate button and the last good text; a refused text is never shown" |
| 176 (§5 question 1, a recommendation) | "(Rec.: Overview, News, the Regulatory Radar and the Digest stay under Markets unchanged; only US Economy and Georgia move.)" | News and the Radar leave Markets: News is a section, the Radar is Regulatory → Radar | mark the question settled: "Markets keeps Overview and Digest (and Weekly); News and Regulatory are sections — owner, 2026-12-22" |
| 179 (§5 question 4, a recommendation) | "…"Economy" opens on the United States…" | Economy's tabs start with Georgia | "…"Economy" opens on Georgia, its first tab…" |
| 180 (§5 question 5, a recommendation) | "(Rec.: Today · Markets · Economy · Portfolio.)" | Markets, Economy, News, Regulatory, Portfolio; no "Today" item | "Markets · Economy · News · Regulatory · Portfolio; on a phone a bar at the bottom; Today is the home page behind the logo — owner, 2026-12-22" |

Lines 54 and 99 ("the Regulatory Newsletter is not started") are touched by the tab Regulatory → Newsletter, which
is SPEC-0019's to change, not this spec's: step A shows no Newsletter tab. Line 169 (each source's and outlet's terms
are read at the spec of its phase and recorded) is followed, and for the AI use of titles it becomes the named task
before step D.

Not contradictions, noted so nothing is hidden: §5 question 13 (line 188) leaves the order of work open, so the
five-countries-first decision contradicts only lines 52–53. G6 (line 69) is not stretched: a page calls no outside
service; the Generate state is read by the site's own server (REQ-1814), as the Digest page's Regenerate state is
today; the central banks' pages are read by the daily run, never by a page.

§5 questions 6–15 (lines 181–190) are open questions with Claude's recommendation, not accepted decisions. What this
spec does with each one it touches:

- **6 (common indicator list)** — set aside: the owner's four key figures of 2026-12-22 replace the longer list; core
  inflation and a 10-year yield are out. "A missing one is left out with no empty tile" is followed, and by D-105 it
  holds for a viewer on Georgia's page too once part A3 is built (postponed, §3).
- **7 (when rewritten, model, cost)** — set aside by the owner's decision: written only on Generate, never "when a
  number it cites changes" and not in the Digest workflow. The same model class as the Digest is followed. The
  "monthly cost ceiling enforced in code" is set aside: the writer runs on the subscription, which has no price per
  call, so the ceiling is the daily limit on runs (REQ-1812), not a sum of money.
- **8 (which numbers, who sees it)** — followed for numbers (only the country's own stored figures, each with its
  period) and for viewers (only when every cited source may be shared); widened by the owner's requirement that the
  text is also built from the country's stored news items.
- **10 (periods and forecasts)** — followed (REQ-1805).
- **11 (news allowlist)** — followed: an outlet list verified for feed and terms, assignment by a country word list,
  Civil.ge for Georgia only.
- **14 (little data)** — followed: a country is listed once three key figures are stored (REQ-1803).
- **15 (old or annual figures)** — followed in both halves: the text names the period of every figure it cites, and
  no analysis is written when the newest of a country's key figures is older than 18 months (REQ-1810).

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-1801 | **One page order for every country (step A).** Every country page reads from the top: (1) "What is happening" (from step D; absent before); (2) the key figures — three or four, in one line on a computer and at most two rows on a phone; (3) "Important news"; (4) "More data", closed when the page opens, which holds every other block. Below it, always visible, the sources and credit lines. The page is still one template drawn from one entry of data per country; the page code names no country and has no branch on one. Which stored figures are the key figures is part of the entry: an ordered list of candidates, of which the line shows the first four the reader may see. **Replaced on 2026-12-25 by the owner's word (page order), and on 2026-12-26 by the owner's order (the template) — the order of the page; one template from one entry per country, with no country named in the page code, stands.** Every country page reads from the top: (0) "What is happening", from step D — the owner on 2026-12-25: "it stays at the top"; the order of 2026-12-26 does not speak against it, so that word stands; (1) "Row 1: four key figures side by side, small line beside the figure, the change in one line of words"; (2) "Row 2: the main chart two thirds, exchange rates in one card one third"; (3) "Then the rest of the data in the same cards" — every group of figures and every chart open on the page, with no "More data" fold (2026-12-25); (4) "then news"; (5) "then sources" — "sources go in one small line at the end of the page". "Nothing the pages show today may be lost: every figure, chart, date, "stale" mark, link to the series page and source stays. A figure appears once on a page. No large empty areas." On a phone: "one column in the same order, key figures two by two, no sideways scroll of the page, targets at least 44 px". Every block is a card of the site's new look, and the colour of a change on these pages follows the order: "Economy figures and exchange rates are neutral grey with their sign, because higher is not better there" — no green or red on them. A country with fewer than four key figures the reader may see shows those it has (REQ-1806, unchanged; §9a "Three key figures"). "No calendar yet" stands after the news and above the sources, so that the sources end the page as the order says. The order protects what was checked before: "Text contrast at least 4.5:1" and "loosen no accessibility, viewer or data check" — proven by the existing tests, which stay as they are (the accessibility scan in both themes, the viewer's raw-answer checks, the comparison with the record of the old pages). | G10 | must |
| REQ-1802 | **Nothing lost for the owner on the two existing pages (step A).** United States and Georgia keep, for the owner, every figure, chart, caption, headline, note, "stale" badge, credit line and series link they show today. Key figures — United States: the four it shows today (CPI year on year, Fed funds rate, unemployment rate, payrolls monthly change); Georgia: policy rate, CPI, GDP, GEL/USD, and as a fifth candidate Geostat's unemployment rate (the owner's decision of 2026-12-22, accepting the default; **built with part A3, which is postponed** until the owner invites viewers — §3): the owner's line is the first four — policy rate, CPI, GDP, GEL/USD — and a viewer, who may see neither of the National Bank's two, has three — CPI, GDP, unemployment (Geostat is shareable by its migration, `supabase/migrations/20261129000100_spec0003_georgia.sql` line 17). Everything else, including the charts, the Pension Fund's tiles and "No calendar yet", is under "More data". Opening "More data" loads nothing new. Step A adds no figure, no source and no AI text. What a viewer loses on Georgia is REQ-1819's, and nothing else — and nothing at all until part A3 is built: until then a viewer's Georgia page keeps every item of the "before" record's viewer states, the three National Bank tiles with their note included, and the fifth candidate is not in the entry. **Replaced on 2026-12-25 and 2026-12-26 by the owner — the fold and Georgia's key figures; "nothing lost" stands and is the order's own rule:** (a) there is no "More data": everything this requirement puts under it stands open on the page (2026-12-25), in cards (2026-12-26). (b) Georgia's key figures are the order's: "Georgia: policy rate, inflation, real GDP growth, unemployment" — GEL/USD leaves the key line and Geostat's unemployment rate, until now the postponed fifth candidate, is the owner's fourth key figure now. (c) Georgia's exchange rates stand in one card beside the main chart: "Georgia: dollar, euro, pound". (d) "Georgia: the Pension Fund's figures one third and its unit-price chart two thirds, then the news." (e) "A figure appears once on a page": a key figure or an exchange rate drawn in rows 1 and 2 is not drawn a second time in its group lower down. The United States' four key figures are not named by the order and stay (CPI year on year, Fed funds rate, unemployment rate, payrolls monthly change). A viewer on Georgia, while part A3 stays postponed: the viewer's key line is the same four places as the owner's (as built and checked since 2026-12-24 — [[PLAN-0005-menu-and-page-order]], T9) — the policy rate's tile with its "not available to viewers" note, CPI, GDP and unemployment — and in the exchange-rate card each National Bank rate, GEL/USD among them, is a tile with the same note; no value of a source that is not shared reaches a viewer, as today. After A3: three figures — CPI, GDP, unemployment — and no tile, note, link or credit line of the National Bank (REQ-1819). The pound's rate (series `NBGGELGBP`, source `nbg`, registered by `supabase/migrations/20261213000100_spec0010_multi_currency.sql` and shown on the home page by SPEC-0023 REQ-2303) is new on Georgia's page; it is no new source, and for a viewer it is treated exactly as the dollar's and the euro's rate are, before and after A3 (REQ-1819). | G10, G1, G2 | must |
| REQ-1803 | **Economy's tabs and the country row (steps A, B).** The Economy tabs are, in this order, Georgia, United States, Emerging Markets — each only when it has a page; where the Euro area, the United Kingdom and Japan stand in the row is fixed by their own spec when they have pages. After step A "Georgia · United States", after step B "Georgia · United States · Emerging Markets". Inside Emerging Markets a second row lists Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan in that order; a country is listed for a reader only when at least three of its key figures are stored **and visible to that reader** — the owner's "three or four key figures" is counted on what the reader can see. With the sharing proposed in §3 the owner sees all five; a viewer sees Kazakhstan only (§8 "Country by figure"): for a viewer the other four are absent from the row and their addresses answer "not found", until the owner shares a third figure. The Emerging Markets tab is shown to a reader who has at least one country in it. A reader with exactly one country there — a viewer with Kazakhstan — gets no country row: the tab opens that country's page, whose title names the country (the same rule as a section with a single tab, REQ-1815). Addresses: `/economy/kazakhstan`, `/economy/uzbekistan`, `/economy/kyrgyzstan`, `/economy/armenia`, `/economy/azerbaijan`; `/economy/emerging-markets` leads to the first listed country and `/economy` to the first tab, Georgia, both with a temporary redirect. At 375 px nothing is cut off and the page does not scroll sideways. **Replaced on 2026-12-26 by the owner's order — the place and the order of the countries; who is listed, the three-figure rule, the addresses and the redirects stand:** "Economy's countries stand in one row to the right of the page title: Georgia, United States, Euro area, United Kingdom, Japan, Emerging Markets. A country without a page yet is not shown. Emerging Markets keeps its second row." So the Euro area, the United Kingdom and Japan stand between the United States and Emerging Markets once each has a page (their place was left to their own spec, SPEC-0024, until now), and the row is beside the page's title and no longer a row of tabs above it. "Addresses do not change." On a phone the row follows the title in the one column; a row wider than the screen still scrolls inside itself and the page never does (SPEC-0016 REQ-1625, unchanged). | G8, G10 | must |
| REQ-1804 | **Figures of the five countries (step B).** Stored by the daily run from the sources S1, S3–S9, each as a registry row with its source, unit and frequency (G2), append-only (intent §5 principle 2). Key figures, where stored: headline inflation (S1, monthly), real GDP growth (S4, annual actual), national currency per US dollar (S5–S9, daily); the policy rate joins in step B2 (REQ-1820) and **no policy rate is shown in step B for any country**. A monthly or daily official figure is preferred over an annual one where §3 lists a reachable source whose terms allow it. Under "More data": unemployment (S4, labelled "modelled ILO estimate"), the IMF's projections of GDP growth and inflation for the next two years, and a chart of each key figure's history. | G1, G2 | must |
| REQ-1805 | **Period, frequency, forecast.** Every figure on a country page shows its period and frequency next to the value ("Nov 2026, monthly"; "2025, annual"; "22 Dec 2026, daily") and its source in the credit line. An IMF value for a year after the flag `LATEST_ACTUAL_ANNUAL_DATA` of its country and indicator is stored apart from actuals and is shown only with the label "IMF forecast"; it is never a key figure and never drawn as an actual. | G1 | must |
| REQ-1806 | **A missing figure is left out.** A key figure that is not stored, or that the reader may not see, is not drawn: no empty tile, no dash, no note. The line then has three figures; it never has fewer, because a page with fewer than three figures visible to the reader is not shown to that reader (REQ-1803). A stored figure older than the registry's stale rule keeps its place with the "stale" badge and its period (G4). | G4, G10 | must |
| REQ-1807 | **One unreachable source does not stop the others, and is named (step B).** Each source of S1, S3–S9 and P1–P5 is fetched on its own, with one wait limit per host (after one failed connection the same host is not asked again in that run). A failure stores nothing from that source, writes its failed run record as today, and prints one line naming the source and the kind of error. It is a note, not a job failure: the run ends green if nothing else failed, so the other countries' figures and the Digest are not held up. The run's last lines count "economy sources: N ok, M unreachable" and name them. Today any failed series that is not a price or a feed makes `python -m ingest` exit 1 (`ingest/__main__.py`: the series joins `failed` unless its error starts with `fmp.PLAN_LIMIT` or `prices.SOFT_FAIL`; the last line returns 1 when `failed` is not empty) and so turns the whole `ingest.yml` prices run red; the change is one more "soft" class for the sources of this spec, and no change to `.github/workflows/ingest.yml` beyond passing nothing new (no key is needed). | G4 | must |
| REQ-1808 | **Country news: feeds and storage (step C).** The feeds of groups N1, N2 and N3 are read in the existing feeds run. Stored per item: title, link, outlet, date — no summary, no text — and the result of REQ-1809's rule: the countries the item belongs to and whether it passes the topic rule. The rule runs in one place only, the feeds run, when the item is stored; the page reads the stored result and applies no rule of its own. N1 is shareable; N2 and N3 are owner only, and N3's rows are never returned to a viewer whatever a later sharing decision says for other feeds. Each feed carries the mark "may be given to the writer", "no" until the task before step D sets it (§3). A feed that fails is a note, as feeds are today. No title of an N3 or left-out outlet is written to a log, a fixture or any file of the repository. | G4, G9 | must |
| REQ-1809 | **Country news: the rule (step C).** An item is shown on a country's page when it is assigned to that country and passes the topic rule, both read from the **title only**, by code, with whole-word, case-insensitive matches (a typographic apostrophe counts as a plain one). **Country:** Kazakhstan — kazakh…, astana, almaty, tenge, tokayev, aifc, samruk; Uzbekistan — uzbek…, tashkent, mirziyoyev, samarkand; Kyrgyzstan — kyrgyz…, bishkek, japarov; Armenia — armenia, armenia's, armenian(s), yerevan, pashinyan; Azerbaijan — azerbaijan…, azeri, baku, aliyev, socar, sofaz; every item of a central bank's own feed belongs to its country. An item may belong to several countries; an item naming none belongs to none (no fallback to the outlet's home country). Not used, because they matched wrongly in the sample: manat, dram, som, soum, osh, cba, cbu, nbk, kase, and anything in a summary. **Topic — passes when the title has a strong word:** central bank, national bank, base rate, policy rate, refinancing rate, key rate, interest rate(s), inflation, GDP, growth forecast, economic growth, tax, taxes, taxation, public debt, debt, eurobond(s), bond(s), rating(s), S&P, Fitch, Moody's, bank(s), banking, banker, loan(s), lending, microcredit, payment(s), fintech, capital market(s), stock market, stock exchange, IPO, exchange rate(s), tenge, currency, IMF, World Bank, EBRD, ADB, EDB, IFC, state fund, venture fund, Samruk-Kazyna (with a hyphen or a space), SOFAZ, pension savings, pension fund, financial, finance, financing, poverty, subsid…, dividend(s), duties, WTO, liquidity, securities, SEC; **or a weak word together with a figure** — a figure is a digit followed by "%", a "$" followed by a digit, or a number followed by "million" or "billion": invest, invests, invested, investing, investment(s), investor(s), trade, export(s), import(s), economy, economic, budget…, revenue(s), surplus, deficit, reserves, output, growth. Every item of a central bank's own feed passes. The newest 8 passing items of the last 30 days are shown, newest first, each with outlet and date; with none, the block shows the one line "No country news in the last 30 days". **Georgia is the one country with a second rule, said plainly:** its headlines are in English and Georgian and are sorted by SPEC-0012's keyword rule with Georgian word stems (REQ-1206: Economy & finance, Banking, Politics, Business, Other), which the English-only rule above cannot replace and was never tested on. In step A Georgia's block is unchanged (the four topics the owner chose on 2026-12-20, so nothing is lost). From step C the Georgia **country page** shows only the headlines that rule sorts into "Economy & finance" or "Banking" — the owner's decision of 2026-12-22: "Georgia's page news: Economy & finance and Banking only" — while News → Georgia keeps all four topics; the empty line is the same one. The United States has no stored country news (its entry has no news list; the stored Global news is general market news from Finnhub, not assigned to a country) and shows the one line. | G10 | must |
| REQ-1810 | **The analysis: what it is (step D).** "What is happening" is plain English, about 120 to 150 words, saying what is happening in the country and why it matters for the economy and financial stability. It is built only from the facts of that one page: the country's stored figures shown on the page (each given to the writer with its period, frequency and source) and the stored news items of the last 30 days that the page's own news block draws from (title, outlet, date, at most 30), leaving out every item of a feed whose mark "may be given to the writer" is "no". Per page: **the five new countries** — their figures and the items stored for the country that pass REQ-1809; **Georgia** — its stored figures and the Georgia headlines its country page shows from step C ("Economy & finance" and "Banking" by SPEC-0012's rule), from those of its five news sources whose mark is "yes" — the mark and the task before step D cover Georgia's feeds too, and a headline of an owner-only source (Google News) given to the writer makes the text owner only (REQ-1813); **United States** — its stored figures only: no country news is stored for it, so its analysis reports no event and says in one sentence that no country news is stored. It computes no number (intent §5 principle 4). It names the period of every figure it cites. When fewer than three news items are given, it says in one sentence that little or no news was stored, and may be shorter; it never fills the space. When the newest of a country's key figures is older than 18 months, no analysis is written and Generate says why (intent §5 question 15). | G11 | must |
| REQ-1811 | **The analysis: the guard (step D).** A text is stored as good only if: every number in it equals a number among the facts it was given — the same digits, unit and sign — checked by the Digest's guard code, not a copy; every date in it is among the facts; every sentence that reports an event names the news item it comes from, and that item is among the facts, so the page can link it; no cause or outside event is stated without such an item; a forecast value appears only with the words "IMF forecast"; when fewer than three items were given, the "little news" sentence is present; when no item was given, the sentence saying that no country news is stored is present and the text reports no event. Length outside 100–170 words is a format problem: one second attempt in the same run. A refused text is never shown; the last good text stays. The public log shows counts and the rule that failed, never a word of the text or of a title. | G11 | must |
| REQ-1812 | **Generate (step D).** Owner only, a button in the "What is happening" block of each country. It starts one GitHub workflow for that one country through the site's existing dispatch token (ADR-0102), as the Digest's Regenerate does; the workflow refreshes the country feeds if they are older than 30 minutes, builds the facts from the database, runs the writer through the owner's Claude subscription — the same route as the Digest, no API key — then the guard, and stores the result. Nothing starts it on a schedule. Limits (owner, 2026-12-22: "10 runs a day, one at a time, 5 minutes between runs, counted separately from the Digest"): at most **10 runs in a Tbilisi day** over all countries together; **never while a run is going**; and a new run starts no sooner than **5 minutes after the previous run ended**. They are read from this workflow's own list of runs on GitHub, so they hold however a run was started, and they neither count nor are counted by the Digest's Regenerate. The button shows the runs left today, the reason when it cannot start with the next allowed time, and the run's progress. All Generate buttons of the site draw on the one Claude subscription (§7). | G6, G9 | must |
| REQ-1813 | **The analysis: storage and who sees it (step D).** Every good text is kept (nothing is overwritten), with the country, the time it was written, the model, the facts it was given, and the list of sources it cites — the sources of every figure it names and of every news item it links. The page shows the newest good one with "Written 22 Dec 2026, 14:05" and, when a figure it cites has a newer stored value, the note "Figures have changed since this was written". The owner sees it always. A viewer sees it only when every source in its list may be shared, decided on the server; otherwise the block is absent for the viewer, with no note. With no good text yet, the owner sees one line and the button; a viewer sees nothing. | G9, G11 | must |
| REQ-1814 | **Same access, same rules.** Signed-in people only; the viewer rules of ADR-0101 hold for every new figure and item (a viewer never receives a row of a source that is not shareable). Opening a page calls no outside service (G6), for the owner as for a viewer. The Generate state (runs left, a run's progress) is asked by the owner's page from the site's own server only; the site's server reads the workflow's run list on GitHub, exactly as it does for the Digest's Regenerate today, and only on the owner's request — never while a page is drawn. All text is English, en-US formats. | G6, G9 | must |
| REQ-1815 | **The menu: five sections from one list (step A).** The sections are, in this order: **Markets, Economy, News, Regulatory, Portfolio**. There is no item "Today": the logo — the Signal mark with the name Market Intel — opens the home page `/` from every page, and no section is marked current there. The tabs, in this order — Markets: Overview, Digest, Weekly; Economy: REQ-1803's; News: Global, Investing, AI, Georgia; Regulatory: Radar, Newsletter; Portfolio: Watchlist, Portfolios, Analytics. **An entry appears only when it has a page** (the owner's standing rule), so step A shows — Markets: Overview, Digest; Economy: Georgia, United States; News: Global, AI, Georgia; Regulatory: Radar; Portfolio: Watchlist, Portfolios, Analytics — and Weekly, Newsletter and Investing appear when their own specs (SPEC-0020, SPEC-0019, SPEC-0021) add their page and their entry, at the place in the order given here. The whole menu is **one list in one file** (today `web/lib/nav.ts`, which already feeds the header, the tab rows and the home page's quick links): a section is one entry — name, address, the addresses that belong to it, its tabs, who sees it — and the header, the phone's bar, the tab rows, the home page's quick links and the redirects' targets all read that list. Adding a section or a tab is adding an entry and its page, with no change to the code that draws the menu. Nothing of a section "Companies" is in the shipped list, on screen or at an address. Which section is current: Economy on `/economy/…`, News on `/news/…`, Regulatory on `/regulatory/…`; Markets on `/markets…` and on a series page (`/series/…`); Portfolio on `/portfolio…` and on a company page (`/company/…`), as today. A section with a single visible tab draws no tab row. **Replaced on 2026-12-26 by the owner's order — the order of the sections and their look; everything else in this requirement stands:** "Order: News, Markets, Economy, Regulatory, Portfolio; the same on the phone bar. Section items are plain text; the open one is filled with the accent. Addresses do not change." The five sections, the one list in one file, no item "Today", the logo as home, the tabs of each section and their order, "an entry appears only when it has a page", which section is current, and nothing of "Companies" are unchanged. Economy's tabs are REQ-1803's, as changed the same day. Not the order's doing, noted so the row reads true: "the home page's quick links", named three times in this requirement, ended with SPEC-0023 REQ-2301 (2026-12-25); the list feeds the header, the phone's bar, the tab rows and the redirects' targets. | G8, G10 | must |
| REQ-1816 | **The menu on a phone, and the home page (step A).** Below Tailwind's `sm` width the sections are a **bar fixed at the bottom of the screen**: one button per section the reader sees (five for the owner), equal widths, each at least 44 × 44 px (SPEC-0016 REQ-1624; DESIGN.md "Navigation": "every navigation target is at least 44px high"), the current one marked as the header's buttons are (`aria-current="page"`), each name whole and never cut. The bar leaves the phone's own bottom area free (it is padded by the safe-area inset, so the home indicator does not cover a button) and never covers content: the page's last line can be scrolled clear of it. The header on a phone keeps the logo, the theme switch and the account links and holds no section button; a section's tabs stay **at the top of the page**, under the header, as today, and scroll sideways inside themselves by the existing rule (SPEC-0016 REQ-1625). From `sm` up the five are in the header as today's buttons and there is no bottom bar. The bar is absent where the header's menu is absent today (the login and password-setting pages). The home page shows the title "Today" and the date at its top, as it does now, and its quick links list the sections and tabs the reader sees, from the same list. The page never scrolls sideways at 375 px. **Replaced on 2026-12-26 by the owner's order in three clauses; the bar itself stands:** (1) the bar's buttons are in the new order, News, Markets, Economy, Regulatory, Portfolio — "the same on the phone bar"; (2) from `sm` up the five are in the header as plain text items, the open one filled with the accent, no longer "today's buttons"; (3) the home page's head is the order's "Title: the date; the three cities' times on the right" (SPEC-0023 REQ-2302 as reopened). **Replaced earlier, by SPEC-0023 REQ-2301 (2026-12-25), not by the order:** the home page's quick links are gone. Unchanged and protected by the order: each button at least 44 × 44 px, `aria-current`, names never cut, the safe area, no sideways scroll of the page. | G8 | must |
| REQ-1817 | **Addresses, and old addresses redirect (step A).** New addresses (accepted by the owner on 2026-12-22): News — `/news/global`, `/news/ai`, `/news/georgia`; Regulatory — `/regulatory/radar`. `/news` and `/regulatory` lead, with a temporary redirect, to the first tab the reader sees (as `/economy` leads to its first); for a reader who sees no tab of the section they answer "not found". Old addresses lead to the new ones **for good, in one step**, signed in or signed out: `/markets/news` → `/news/global`; `/markets/news?region=ai` → `/news/ai`; `/markets/news?region=georgia` → `/news/georgia`; `/markets/radar` → `/regulatory/radar` — each keeping everything else after `?` (a topic, a page number, the Radar's filters), so a bookmarked filter still opens filtered. An unknown, empty or repeated `region=` value leads to `/news/global`, as the News page treats it as Global today. The redirects are answered before the sign-in check, as today: a signed-out visitor is redirected to the new address and meets the login page there; after signing in, a reader for whom that tab is hidden gets what REQ-1818 says a typed address gives. The three redirects of SPEC-0017 stay as they are (`/markets/us-economy`, `/markets/georgia`, `/georgia`). Every other address stays where it is (the full list is in §8 "Every page address"). Nothing in the site's own code — a link, a tab, a button, a test — names an old address, except the redirect list and its test. | G8, G12 | must |
| REQ-1818 | **What a viewer sees of the menu (step A).** "A viewer does not see the Portfolio button, nor any tab that is empty for them." A tab is **empty for a viewer** when (a) its page is the owner's alone — the Digest (the home page already treats it so), the three Portfolio tabs (ADR-0102), and later any tab its own spec makes owner only; or (b) every source its page draws on is not shareable under ADR-0101, so a viewer's page would hold no row; or (c) for a country, REQ-1803's three-figure rule. A section none of whose tabs a viewer sees is not shown to the viewer at all. **By the flags the migrations set** (read on 2026-12-22; no migration changes a flag after setting it) case (b) covers every News tab and the Radar: Finnhub is `false` (`supabase/migrations/20261129000400_spec0004_prices_news_radar.sql` line 8), the Radar's sources are `false` (the same file, lines 11–22 and its line 3 "Every new source is owner-only"; `20261217000100_spec0013_radar_ai_schedule.sql` lines 11–28), the five AI sources are `false` (the same file, from line 29, under its line 7 "Every one owner-only"), Georgia's four outlets are `false` (`20261216000100_spec0012_georgia_section.sql` lines 19–30) and Google News is owner only (`20261220000100_spec0016_google_news_georgia.sql` line 6). So a viewer's menu is Markets and Economy. **Not verified:** the flags in the live database, which the owner could have changed by hand, and the sources a migration outside this branch adds; reading the live flags is the first task of part A1, and the test below, not this paragraph, is what decides. **How it is decided, with no extra database read:** each entry of the menu's list says who sees it — everyone, or the owner only — and the site's server draws the menu from that mark and the reader's role, which every page already asks once per request (`web/lib/role.ts`); the limits on database reads of SPEC-0017 AC-1709 and of `web/e2e/closes-calls.spec.ts` stay as they are for every page. The marks for (b) are not left to memory: a test compares each entry's mark with the sharing flags of the sources its page reads, and fails when an entry marked "everyone" has no shareable source, or an entry marked "owner only" for reason (b) has one — so when the owner shares a source, the test says which mark to change. Nothing a viewer may not see is drawn before the role is known, and the parts of the menu both roles share are in the page's first bytes (SPEC-0016 REQ-1606). Hiding a tab is not access control: a viewer who types a hidden tab's address gets what that page gives a viewer today, decided by the database's rules. An account without a role sees no menu, as today it sees no content. | G8, G9 | must |
| REQ-1819 | **A viewer's country page shows nothing of a source that is not shareable (part A3 of step A — postponed; D-105).** The owner, 2026-12-22: "A3 is postponed, because I invite no viewers for now" — this requirement is decided and is not built in step A now; it is built when the owner invites viewers (§3). The five new countries' pages do not wait for it: what a viewer may not see there is left out by REQ-1806 and REQ-1814 in steps B and B2. "Hide the three empty National Bank tiles from a viewer": on a viewer's Georgia page the three National Bank of Georgia figures (policy rate, GEL/USD, GEL/EUR) have no tile, no "not available to viewers" note, no `/series/<id>` link and no credit line; a group left with no tile loses its heading; a chart keeps only the lines the viewer may see, with a caption that names only those. **Added on 2026-12-26 with the owner's order, which puts the pound into Georgia's exchange-rate card:** the pound's rate (GEL/GBP, series `NBGGELGBP`, the same source) is a fourth National Bank figure on that page and falls under this requirement exactly as GEL/USD and GEL/EUR do — until A3 a tile with the "not available to viewers" note and no value, after A3 no tile, note, link or credit line; no new and no looser rule. The rule is the template's, for every country and every such source, not a branch on Georgia. The answer as it leaves the server for a viewer — the HTML and the data stream in it — holds none of those series' ids, values or credit lines anywhere. The owner's page is unchanged. | G9, G10 | must |
| REQ-1820 | **The policy rate, read from the five central banks' own pages (step B2).** Once a day, in the daily run, each page P1–P5 is requested and the rate is read by code from the place its country's entry names: the number beside the label "Base rate" (P1), "Policy rate" with its "from" date (P2), the newest dated row of the table's column "Policy rate, %" (P3), the number beside "Policy Rate" (P4), "Refinancing rate" with its "From" date (P5). **A page whose shape changed is refused:** when the label, the table column or a number in the expected form is not found, or two different values are found for the one label, nothing is stored. **A value outside a plausible range is refused:** it must lie between 0.5 % and 30 %, and differ from the last accepted value of that bank by at most 3 percentage points (both numbers accepted by the owner on 2026-12-22); a refused value is never stored or shown. A refusal or an unreachable page is REQ-1807's note: the run names the source and the reason and stays green. **The first read needs no step by the owner:** each bank's entry carries, as its starting "last accepted value", the value the source check saw on 2026-12-22 (15.75, 14, 12.00, 7.25, 6.5), so the 3-point rule holds from the first read on. (An owner's yes before the first read was considered — it was Claude's addition, not the owner's words — and dropped: the band, the shape check and a starting value do the same work by code, with nothing for the owner to remember.) A real move larger than 3 points stays refused and named in every run until the entry's starting value is changed by a pull request, which the owner is told about. **The date is shown:** where the page gives the date the rate is in force from (P2, P3, P5) the figure reads "in force from 4 Nov 2026"; where it gives none (P1, P4) it reads "read 22 Dec 2026", labelled as the date of reading. **Stale:** when a bank's page has given no accepted read for 3 days (accepted by the owner on 2026-12-22), its figure keeps its last value and date and carries the "stale" badge until the next accepted read; with no accepted read ever, the figure is absent (REQ-1806). **Sharing:** all five are owner only — Uzbekistan's, Kyrgyzstan's, Armenia's and Azerbaijan's because their terms were not found, and Kazakhstan's by the owner's decision of 2026-12-22 ("no, owner only"): the terms found speak of "official statistical information" and not of a rate on the home page. The figure is a registry row like every other (G2) and append-only; a page of the site never requests a bank's page (G6). | G1, G2, G4, G9 | must |

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-1801 | Given the record of the two pages taken for SPEC-0017 (`web/tests/fixtures/economy-before.json`, four states), When United States and Georgia are opened after step A and "More data" is opened, Then in the owner's two states every recorded item is on the page with the same text and value; in the viewer's two states every recorded item is there — and, **A3 (postponed):** once part A3 is built, every recorded item except those of a source that is not shareable (REQ-1819); the only additions are the "More data" line and the block headings; and the only changed text is the United States line "No country news yet", now "No country news in the last 30 days", its link leading to News. (REQ-1802) | You open Georgia, open "More data" and find every chart and tile you had. | e2e `web/e2e/economy.spec.ts` "nothing lost in the new order". **Replaced on 2026-12-25 and 2026-12-26 by the owner:** there is no "More data" to open: every recorded item of the owner's two states is on the open page, with the same text and value — "every figure, chart, date, "stale" mark, link to the series page and source stays" — and each figure is on the page once. Every value, every change's value, every date and period, every "stale" mark, every link to a series page and every source's name of the record is still found on the page. The only allowed differences in text are these, each named in the test: (1) the two headings that existed only for the fold are gone, and Georgia's lower news heading reads "More Georgia news" (both recorded on 2026-12-25 in the deviations of [[PLAN-0005-menu-and-page-order]]); (2) the wording of a change — it is now "one line of words", so the words around the change's value may differ, the value and its sign may not; (3) card headings of the new template that the old page did not have: the exchange-rate card's and the main chart's; (4) the sources' names moved out of the per-group credit lines into "one small line at the end of the page" — each name still present once; (5) one addition, the pound's rate in Georgia's exchange-rate card. The viewer's two states are compared the same way against their own record (A3 postponed: the tiles with their note stay). The cell "What you will see or do" of this row is the old one; it now reads: you open Georgia and find every chart and figure you had, open on the page, with nothing to unfold. Proof: the same comparison against the same record, which is not edited. |
| AC-1802 | Given each country entry, When its page is opened at 1440 px and 375 px, Then the blocks come in the order key figures, Important news, More data (and from step D "What is happening" first); the key line has three or four figures for the owner and for a viewer alike (demo data includes an owner-only figure); on Georgia the owner's line is exactly four — policy rate, CPI, GDP, GEL/USD — and, **A3 (postponed):** once part A3 is built, the fifth candidate is in the entry and not drawn for the owner, and a viewer's Georgia line is exactly three — CPI, GDP, unemployment; in one row at 1440 px and at most two rows at 375 px; "More data" is closed; no sideways scroll. (REQ-1801, REQ-1802) | On your phone you see the figures and the news without scrolling past charts. | e2e `economy.spec.ts` "one order for every country"; screenshots 375 and 1440 px, light and dark. **Replaced on 2026-12-25 and 2026-12-26 by the owner:** the blocks come in the order of REQ-1801 as changed — ("What is happening" first, from step D,) the key figures in one row, the main chart two thirds wide with the exchange-rate card one third beside it, the rest of the data in cards, the news, the sources in one small line — with no "More data" anywhere; on Georgia the owner's key line is exactly four: policy rate, inflation, real GDP growth, unemployment, and the exchange-rate card holds the dollar, the euro and the pound; the Pension Fund's figures are one third wide beside its unit-price chart, two thirds; no figure is drawn twice on a page; no change on the page is green or red; at 375 px one column in the same order with the key figures two by two and no sideways scroll of the page. Measured, too: each key figure's card holds the figure, a small line beside it and the change as one line of words; a change that is not zero carries its sign (+ or the minus sign U+2212) and its colour is the neutral ink, not an up or down colour; at 375 px every link, button and control is at least 44 px to the finger (the existing tap-area test, a text link inside a sentence excepted). "No large empty areas" has no number: it is judged by eye on the pictures in `docs/screens`. A viewer on Georgia, until A3 is built: the same four places as the owner's — the policy rate's tile with its "not available to viewers" note, CPI, GDP, unemployment — and the National Bank's rates in the exchange-rate card as tiles with the note; after A3, exactly three — CPI, GDP, unemployment. The cell "What you will see or do" of this row is the old one; it now reads: on your phone and on your computer you see four figures at the top, a wide chart with the exchange rates beside it, and nothing folded away. Proof: the same test with its expected order updated, and the pictures of each country page, computer and phone, light and dark, in `docs/screens`. |
| AC-1803 | Given the country list with a test-only entry, When the pages are built, Then all are drawn by the same page file, and a search of the template's code finds no country name. (REQ-1801) | Not visible on screen — a test proves it. | unit `web/tests/economy-template.test.tsx` |
| AC-1804 | Given demo data where Kyrgyzstan has two key figures stored and the others three or more, When Economy is opened, Then the tabs are Georgia, United States, Emerging Markets in that order with no entry for the Euro area, the United Kingdom or Japan; the country row lists the four countries and not Kyrgyzstan; `/economy/kyrgyzstan` and `/economy/france` answer "not found"; `/economy` and `/economy/emerging-markets` redirect temporarily to Georgia and Kazakhstan; and given Uzbekistan with three key figures stored of which one is owner only, Then the owner's row lists Uzbekistan and its page has three figures, while the viewer's row does not list it, `/economy/uzbekistan` answers the viewer "not found", and every page a viewer can open has at least three key figures. (REQ-1803, REQ-1806) | You see only entries that have a page; your guest sees only countries with three figures they may see. | e2e `economy.spec.ts` "an entry only when it has a page". **Replaced on 2026-12-26 by the owner's order in one clause:** the countries are one row to the right of the page title, in the order Georgia, United States, Euro area, United Kingdom, Japan, Emerging Markets, each only when it has a page — so in demo data without the three new pages the row still reads Georgia, United States, Emerging Markets, and with them the three stand before Emerging Markets. The country row inside Emerging Markets, the "not found" answers and the redirects are unchanged. New pictures of the row beside the title, computer and phone, light and dark, are in `docs/screens`. |
| AC-1805 | Given recorded answers of S1, S3–S9 (fixtures taken once from the real addresses), When the job runs on them, Then each figure is stored with the period, frequency, unit and source of the answer; the Kyrgyz decimal comma and the Armenian SOAP answer are read correctly; a second run adds no duplicate; and no policy rate is stored by step B. (REQ-1804) | Not visible on screen — a test proves it. | unit `tests/test_economy_sources.py`, one case per source |
| AC-1806 | Given the recorded World Economic Outlook answer, When the job runs, Then every year after `LATEST_ACTUAL_ANNUAL_DATA` is stored as a forecast, and on the page a forecast carries the label "IMF forecast", is never in the key line and is never on an actual's chart line; every figure on the five pages shows a period and a frequency. (REQ-1805) | Under "More data" you read "IMF forecast 2027" next to the projected growth. | unit `tests/test_economy_sources.py` "actual or forecast"; e2e `economy.spec.ts` "every figure has its period" |
| AC-1807 | Given demo data with no policy rate for Kazakhstan and an owner-only exchange rate for Armenia, When the owner and a viewer open the pages, Then Kazakhstan's key line has three figures and no empty tile; the owner's Armenia line has its exchange rate, and the answer a viewer gets for any page holds none of that source's values, ids or credit line. (REQ-1806, REQ-1814) | Kazakhstan shows inflation, growth and the tenge — no blank box. | e2e `economy.spec.ts` "a missing figure is left out", "who sees what" |
| AC-1808 | Given a run where one source of S1, S3–S9 cannot connect and one answers garbage, When the job runs, Then the other sources' figures are stored, the two failures are recorded as failed runs, the output names both sources, the host that could not connect is asked once, and the command exits 0; the same failure of a FRED series still exits 1. (REQ-1807) | In the run's log you read "economy sources: 6 ok, 2 unreachable: …". | unit `tests/test_ingest_main.py` "an economy source's failure is a note" |
| AC-1809 | Given the public sample as it is in the repository — **648 items of ten feeds, all of them feeds of N1 and N2; 418 judged yes or no by a person, 230 not judged** — When the rule of REQ-1809 runs on the titles, Then of the judged items it shows, at least 90 % are "yes", and of the "yes" items at least 70 % are shown (today 49 of 53, and 49 of 65); none of the 230 items the person did not judge is shown; the item of The Astana Times that the source check names as wrongly assigned by its summary (the Eurasian Development Bank's planned investment in Uzbekistan) is assigned to Uzbekistan only; no item is assigned by a summary; and given two **synthetic** titles written for this test, not taken from any outlet — "Turkmenistan puts a new 100-manat banknote into circulation" and "Ashgabat keeps the manat's official rate unchanged, central bank says" — Then each is assigned to no country. The test reads no title of an N3 or left-out outlet, because the public file holds none. (REQ-1809) | Not visible on screen — a test proves it. | unit `tests/test_country_news_rule.py` on the public sample as fixture (the rule lives in one place, the feeds run — REQ-1808) |
| AC-1810 | Given stored items of an N1 feed, an N2 feed and an N3 feed (synthetic titles), When owner and viewer open a country, Then the owner sees all three, the viewer only N1's, and the viewer's answer holds no row of N2 or N3; each headline shows outlet and date and links to the outlet; no summary is stored in any row; a country with no passing item says "No country news in the last 30 days"; and given Georgia demo headlines of all four topics, Then from step C the Georgia country page lists only those sorted into "Economy & finance" or "Banking", News → Georgia still lists all four, and Georgia's empty line is the same text. (REQ-1808, REQ-1809) | You click a headline and land on the outlet's page. | e2e `economy.spec.ts` "country news"; database test (CI) on the stored columns and on a viewer's read of N3 |
| AC-1811 | Given recorded writer answers — a good one; one with a number not in the facts; one with a wrong unit; an event with no news item; an unknown item; a forecast without "IMF forecast"; a date not in the facts; two given items and no "little news" sentence; 220 words — When the guard runs, Then only the first is stored as good, each other is refused with its rule named (the last gets one second attempt), and the Digest's own guard tests pass unchanged. (REQ-1810, REQ-1811) | Not visible on screen — a test proves it. | unit `tests/test_country_analysis_guard.py`; the existing `tests/test_digest_guard.py` |
| AC-1812 | Given the workflow's run list in each state — (1) none today; (2) 10 today, the last ended an hour ago; (3) one ended 4 minutes ago, for the same country; (4) one ended 4 minutes ago, for another country; (5) one running; (6) one ended 6 minutes ago and 9 today; (7) 6 runs of the Digest's Regenerate today and none of this workflow — When the owner's Generate is requested, Then it starts in states 1, 6 and 7 only; the others answer with the reason and the next allowed time and call nothing; a viewer gets 403 and a signed-out request 401 before GitHub is called; the workflow file has no schedule. (REQ-1812) | Under the button you read "9 runs left today". | unit `web/tests/country-generate.test.ts` (as `regenerate.test.ts`); unit test that the workflow has no `schedule` trigger |
| AC-1813 | Given a stored good text citing only shareable sources and one citing an owner-only source, When owner and viewer open the two countries, Then the owner sees both with "Written …" dates; the viewer sees the first and gets no byte of the second; after a newer value of a cited figure is stored, the note "Figures have changed since this was written" appears; a refused run leaves the earlier text in place. (REQ-1813) | You see the date under the text; your guest sees it only where allowed. | e2e `economy.spec.ts` "who sees the analysis"; database test (CI) on the viewer's read |
| AC-1814 | Given demo data and a cold start, When each of the seven country pages and each page of the menu is opened by a viewer and by the owner, Then no outside address is called except, for the owner, the Generate and Regenerate state; a signed-out visitor is sent to the login page. (REQ-1814) | Not visible on screen — a test proves it. | e2e `outside-calls.spec.ts` |
| AC-1815 | Given one real Generate on live for Kazakhstan after step D, When the run ends, Then it is green, its log shows counts only, the page shows a text of 100–170 words whose numbers are the page's figures and whose events link to headlines, and the run's real use is written into this spec's §7 in place of the estimate. (REQ-1810–1812) | You press Generate and read the result a few minutes later. | by hand, once, recorded in the plan (a live run cannot be a gate) |
| AC-1816 | Given demo data for Kazakhstan (figures; news of a feed marked "yes" for the writer, of one marked "no" and of an N3 feed marked "no"), Georgia (figures and Georgia headlines) and the United States (figures, no country news), and a country whose newest key figure is 19 months old, When the facts for a Generate run are built, Then Kazakhstan's hold its page's figures with period, frequency and source and only the passing items of the feed marked "yes"; Georgia's hold its figures and the headlines its page's news block draws from; the United States' hold figures and no news item, and a good United States text must contain the "no country news" sentence and no event; for the old country no writer call is made and the reason is returned; and given the record of the task "each feed's terms on AI use", Then every feed of N1–N3 and Georgia's five has a mark and a dated line in `docs/domain/`, and a feed without one counts as "no". (REQ-1808, REQ-1810) | On United States the text speaks of the figures and says no country news is stored. | unit `tests/test_country_analysis_facts.py`; a recorded United States case in `tests/test_country_analysis_guard.py`; unit test that every feed in the list has a recorded mark |
| AC-1817 | Given a signed-in owner at 1440 px, When any page is open, Then the header's section navigation lists exactly Markets, Economy, News, Regulatory, Portfolio in that order and no item "Today"; the logo is a link to `/`; on `/` no section is current and the page's top reads "Today" and today's date; the tab rows read — Markets: Overview, Digest; Economy: Georgia, United States; News: Global, AI, Georgia; Portfolio: Watchlist, Portfolios, Analytics; Regulatory shows the Radar and no tab row; no text "Weekly", "Newsletter", "Investing" or "Companies" is in any menu; the current section is News on `/news/ai`, Regulatory on `/regulatory/radar`, Markets on a series page. (REQ-1815) | You see five names at the top; the logo takes you to Today. | e2e `web/e2e/menu.spec.ts` "five sections, the logo is home"; screenshots 1440 px, light and dark. **Replaced on 2026-12-26 by the owner's order in two clauses:** the header lists exactly News, Markets, Economy, Regulatory, Portfolio in that order, as plain text items of which the open one is filled with the accent; and the top of `/` reads the date as its title (SPEC-0023 REQ-2302). The tab rows listed in this criterion are step A's of 2026-12-22; tabs added since by their own specs are not this criterion's. No address changes. Proof: the same test with the new order, and new pictures of the header at 1440 px, light and dark, in `docs/screens`. |
| AC-1818 | Given the menu's list and a test-only sixth section with two tabs added to a copy of it, When the header, the phone's bar, the tab row and the home page's quick links are drawn from that copy, Then the sixth section and its tabs appear in all four with no change to any drawing code; the sixth section is marked current on its own addresses and on no other, and no other section is current there; the temporary redirect from the section's bare address leads to its first visible tab, worked out from the same copy; and given the shipped list, Then it has exactly five sections, `/companies` answers "not found", and a search of `web/app` and `web/lib` finds no section named Companies. (REQ-1815) | Not visible on screen — a test proves it. | unit `web/tests/menu-list.test.tsx` "a section is an entry". **Replaced on 2026-12-26 by the owner's order in one clause:** the shipped list's five sections are in the order News, Markets, Economy, Regulatory, Portfolio. **Replaced earlier, by SPEC-0023 REQ-2301 (2026-12-25), not by the order:** "the home page's quick links" are gone, so the sixth section appears in the three places that remain — the header, the phone's bar and the tab row. |
| AC-1819 | Given a 375 px wide phone screen and the owner, When any page with the menu is open, Then a bar is fixed at the bottom with the five sections in order, each button at least 44 × 44 px, wholly inside the screen and with its name not cut; the current one carries `aria-current="page"`; the header holds no section button; the section's tabs are at the top of the page; scrolled to the end, the page's last element lies wholly above the bar; with a bottom safe-area inset of 34 px set in the test, the buttons lie above the inset; the page has no sideways scroll; at 1440 px there is no bottom bar; on the login page there is neither. (REQ-1816) | On your phone the five buttons sit under your thumb and never hide the page's last line. | e2e `menu.spec.ts` "a bar at the bottom of a phone"; the existing tap-area measurement (SPEC-0016 AC-1624); screenshots 375 px, light and dark. **Replaced on 2026-12-26 by the owner's order in one clause:** "the five sections in order" is the new order — News, Markets, Economy, Regulatory, Portfolio. Every measure of this criterion stands (44 × 44 px, names whole, the safe area, the last line clear of the bar, no sideways scroll). New pictures of the bar at 375 px, light and dark, are in `docs/screens`. |
| AC-1820 | Given the redirect list, When each old address is requested signed in and signed out — `/markets/news`, `/markets/news?region=ai&c=x&page=2`, `/markets/news?region=georgia`, `/markets/radar?x=1`, and SPEC-0017's three — Then the first answer is a permanent redirect straight to `/news/global`, `/news/ai` (with `c=x` and `page=2` kept), `/news/georgia`, `/regulatory/radar?x=1` and the three country pages, with no second redirect; `/markets/news?region=zz` and `/markets/news?region=ai&region=georgia` go to `/news/global`; a signed-out visitor who follows `/markets/radar` is redirected to `/regulatory/radar`, meets the login page, and — signing in as a viewer, for whom the Radar is hidden — gets the page a viewer gets there today, with a menu that does not list it; `/news`, `/regulatory` and `/economy` answer the owner with a temporary redirect to `/news/global`, `/regulatory/radar` and `/economy/georgia`; and a search of `web/app`, `web/lib`, `web/e2e` and `web/tests` finds `/markets/news` and `/markets/radar` only in the redirect list and its test. (REQ-1817) | You open an old bookmark of the Radar and arrive on it, filters kept. | e2e `menu.spec.ts` "old addresses lead to the new pages in one step"; unit test of the redirect list; unit `web/tests/no-old-address.test.ts` |
| AC-1821 | Given a viewer and the menu's marks as the migrations' flags make them (every News tab and the Radar owner only), When the viewer opens the site at 1440 px and 375 px, Then the menu lists exactly Markets and Economy; Markets shows no tab row and no "Digest"; the home page's quick links list the same; nothing of the hidden entries is in the answer's HTML before or after the role arrives; and given a test copy of the list in which News → Georgia is marked "everyone", Then the viewer's menu lists Markets, Economy and News, News shows Georgia only and `/news` leads there. Given the owner, Then all five and every tab of AC-1817. Given an account without a role, Then no menu. (REQ-1818) | Your guest sees two buttons, not five, and no empty page behind either. | e2e `menu.spec.ts` "what a viewer sees of the menu"; unit `web/tests/menu-list.test.tsx` for the test copy. **Replaced on 2026-12-26 by the owner's order in one clause:** the sections a reader sees stand in the order News, Markets, Economy, Regulatory, Portfolio — the viewer's two are still Markets, Economy; in the test copy the viewer's three read News, Markets, Economy; the owner's five are in the new order. **Replaced earlier, by SPEC-0023 REQ-2301 (2026-12-25), not by the order:** the clause "the home page's quick links list the same" ended with the quick links. What a viewer may see is unchanged. |
| AC-1822 | Given the menu's list and the sources' sharing flags as the migrations leave them, When the marks are compared, Then every entry marked "everyone" reads at least one shareable source and no entry marked "owner only" because of its sources reads one; and given a cold and a warm request for each page that `web/e2e/closes-calls.spec.ts` lists, Then its database-read counts are not above the limits that file holds today. (REQ-1818) | Not visible on screen — a test proves it. | database test (CI) "the menu's marks match the sources"; e2e `closes-calls.spec.ts` with its limits unchanged |
| AC-1823 | **Part A3 — postponed (owner, 2026-12-22); not a criterion of step A until the owner invites viewers.** Given the sample data's three series and credit line of a source that is not shareable (the National Bank of Georgia), When a viewer requests `/economy/georgia`, Then the page has no tile, no note and no heading for them; the answer as it left the server — HTML and data stream — contains none of the three series ids anywhere, none of the owner's values of them, and that source's credit line nowhere; the viewer's key line is CPI, GDP and unemployment; and the owner's page still has the three tiles, their links and the credit line. (REQ-1819) | Your guest's Georgia page has no blank National Bank boxes. | e2e `web/e2e/economy-numbers.spec.ts` "a viewer's raw answer", tightened: its two allowances (the id inside the empty tile's link; the credit line once in the footer) are removed; e2e `economy.spec.ts` "who sees what". **Added on 2026-12-26 with the owner's order:** the pound's series (`NBGGELGBP`) is a fourth id of the same source on Georgia's page: when A3 is built the viewer's answer holds neither its id nor its value, as for the other three, and the owner's page keeps its tile and link; the sample data carries it. Until A3 the viewer's page shows its tile with the note and no value, as it does for GEL/USD and GEL/EUR. |
| AC-1824 | Given one saved copy of each page P1–P5 (taken once from the real address) and, for each, a copy with the label removed, a copy with the number replaced by text, a copy with two different numbers under the label, a copy whose value is 45, and a copy whose value is 4 points above the last stored one, When the reader runs, Then each unchanged copy stores the one rate that copy shows (written into the test by a person who read the copy — on 2026-12-22 the pages showed 15.75, 14, 12.00, 7.25 and 6.5) with the "in force from" date for P2, P3 and P5 and the read date for P1 and P4, and every changed copy stores nothing, names its source and reason, and the command exits 0; a second run of an unchanged copy adds no duplicate value. (REQ-1820, REQ-1807) | In the run's log you read which bank's page was refused and why. | unit `tests/test_policy_rate_pages.py`, five banks × six cases |
| AC-1825 | Given demo data with a policy rate for each of the five whose last accepted read is 1 day old for Kazakhstan and 4 days old for Armenia, When the owner and a viewer open the pages, Then the owner's Kazakhstan line has four figures, the rate with its date; Armenia's rate carries the "stale" badge with its last value and date; the viewer's Kazakhstan line has three figures and no policy rate, and the viewer's answer for any page holds no policy rate, id or credit line of any of the five banks' pages; and given a first read of 19.00 for a bank whose entry starts at 15.75, Then it is refused by the 3-point rule and nothing is shown, while a first read of 16.00 is stored and shown. (REQ-1820) | You read "Policy rate 15.75% — read 22 Dec 2026" on Kazakhstan. | e2e `economy.spec.ts` "the policy rate, its date and its stale mark"; unit `tests/test_policy_rate_pages.py` "the first read is held to the starting value" |
| AC-1826 | Given a viewer whose only Emerging Markets country is Kazakhstan, and the owner with five, When each opens Economy → Emerging Markets, Then the viewer lands on Kazakhstan's page, sees no country row and reads the country's name in the page's title; the owner sees the row of five. (REQ-1803) | Your guest opens Emerging Markets and reads Kazakhstan, with no one-item row above it. | e2e `economy.spec.ts` "one country, no row" |

## 6. Success measures and evals

The owner was not asked "how will we know it works?" in the chat (the batch runs without questions); these are
Claude's proposal (**hypothesis**), approved or changed with the spec.

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-001 | Items of the "before" record still on United States and Georgia for the owner; old addresses that reach their page in one step | 100 %; all | e2e AC-1801, AC-1820, `e2e` gate | Every change |
| M-002 | Country news rule on the judged items of the public sample (648 items, feeds of N1 and N2; 418 judged): share of shown items a person called "yes"; share of "yes" items shown | at least 90 % (today 49 of 53); at least 70 % (today 49 of 65) | unit AC-1809, `unit` gate; the fixture is the public sample file | Every change |
| M-003 | Recorded bad analyses the guard lets through; changed copies of a bank's page that store a value | 0 of the recorded cases (AC-1811); 0 (AC-1824); a case is added for every bad text or bad read met on live | unit `tests/test_country_analysis_guard.py`, `tests/test_policy_rate_pages.py`; later the `evals-grounding` gate | Every change |
| M-004 | Country news on a month the rule was not tuned on: the owner marks wrong and missing headlines on Kazakhstan, Uzbekistan and Kyrgyzstan — **the first measurement of all for The Times of Central Asia and 24.kg**, whose titles are in no public test | at most 1 wrong in 10 shown; the owner names no more than 2 missed stories per country | by hand, the owner's reading, written into `progress.md` | Once, four weeks after step C is live |

## 7. Non-functional requirements

- **Use of the Claude subscription per press (no API key).** One press is one writer call and at most one second
  attempt. What we send per call, estimated: instructions about 900 words ≈ 1,200 tokens; the answer's fixed shape ≈
  400; the facts — about 12 figures × 45 tokens ≈ 540, and at most 30 news items × 40 tokens (a title of about 18
  words, its id, outlet and date) ≈ 1,200 — together ≈ **3,400 tokens in**. The writer reads the facts file in a
  second step, which sends the conversation again: ≈ **7,000 tokens in** per call. Out: 150 words ≈ 200 tokens plus the
  item ids and the shape ≈ **500 tokens out**. With a second attempt: ≈ **15,000 in, 1,000 out** at most. The United
  States page sends no news (≈ 2,200 tokens, ≈ 4,400 in per call); Georgia's is sized like a new country's. One round
  of all **seven pages**: 6 × 7,000 + 4,400 ≈ **46,000 tokens in and 3,500 out**, at most about 100,000 in and 7,000
  out if every page needs its second attempt. With the owner's limit of 10 presses a day a full round of seven fits
  in one day (seven runs with six waits of five minutes); a day is capped at 20 calls ≈ 140,000 tokens in. The
  Newsletter's and the Weekly's own Generate (SPEC-0019, SPEC-0020) and the Digest draw on the same subscription and
  are counted by their own specs. **Not verified:** the fixed overhead Claude Code itself adds to each call, and how
  the subscription counts steps; the Digest's real use per run is not recorded in the repository either. AC-1815
  replaces this estimate with a measured run.
- **Cost:** no new paid service; no key; no registration with any source.
- **Speed:** a page reads only the database; the menu adds no database read (REQ-1818); "More data" opens without a
  new load; the page JavaScript budget of the `e2e` gate is not raised — the bottom bar and the header's buttons are
  the same list drawn twice, shown by screen width. A Generate run is expected to take a few minutes, as Regenerate
  does (not measured).
- **Daily run:** S1 and S3 are one request each for all five countries together and S4 one per indicator; S5–S9 one
  request each; P1–P5 one page each, once a day. Each has a wait limit, so together they add at most a few minutes on their worst day
  (the plan sets the limit; the probe used 25 s per address). The bank pages are requested once a day with the job's
  ordinary user agent, never in a loop.
- **Security:** the country in a Generate request is matched against the fixed list on the server before anything is
  sent; only its address name travels to the public workflow. Titles from feeds and text from a bank's page are data,
  never instructions: the writer's only tool reads the prepared facts file, as in the Digest, and the policy-rate
  reader takes one number and one date from a page and nothing else. The dispatch token is used as ADR-0102 allows
  and is never returned to the browser. A hidden menu entry protects nothing by itself (REQ-1818).
- **Accessibility and phone:** the bottom bar, "More data" and the country row work by keyboard and are at least
  44 px high on a phone; the bar is a navigation landmark with a name; the current section is marked for screen
  readers; light and dark themes (G8).
- **Attribution:** every source's credit line the reader may see is visible without opening "More data" — "Source:
  International Monetary Fund, <database>", "The World Bank (CC BY 4.0)", the national bank's name, and each outlet
  beside its headline.

## 8. Risks and assumptions

### Every page address — stays, moves, or is new

Read from `web/app/` on 2026-12-22 (the pages and the redirect list in `web/next.config.ts`).

| Address today | After step A |
|---|---|
| `/` (the home page, "Today") | stays; reached by the logo, no menu item |
| `/markets` (Overview) | stays — Markets → Overview |
| `/markets/digest` | stays — Markets → Digest |
| `/markets/news` (Global) | **moves** to `/news/global`, permanent redirect |
| `/markets/news?region=ai` | **moves** to `/news/ai`, permanent redirect |
| `/markets/news?region=georgia` | **moves** to `/news/georgia`, permanent redirect |
| `/markets/radar` | **moves** to `/regulatory/radar`, permanent redirect, filters kept |
| `/economy` | stays a temporary redirect; its target changes from `/economy/united-states` to `/economy/georgia` |
| `/economy/united-states`, `/economy/georgia` | stay |
| `/markets/us-economy`, `/markets/georgia`, `/georgia` (old) | their permanent redirects of SPEC-0017 stay |
| `/portfolio`, `/portfolio/portfolios`, `/portfolio/analytics`, `/portfolio/analytics/factsheet` | stay |
| `/series/<id>` | stays; counted under Markets |
| `/company/<symbol>` | stays; counted under Portfolio |
| `/login`, `/auth/confirm`, `/account/password` | stay; `/login` and `/auth/…` have no menu, as today |
| `/api/digest/regenerate`, `/api/revalidate`, `/api/ticker-search` (not pages) | stay |
| — | **new in step A:** `/news`, `/regulatory` (temporary redirects to the reader's first tab) |
| — | **new in step B:** `/economy/kazakhstan`, `/economy/uzbekistan`, `/economy/kyrgyzstan`, `/economy/armenia`, `/economy/azerbaijan`, `/economy/emerging-markets` (temporary redirect) |
| — | **new later, by their own specs, which fix the address:** Markets → Weekly (SPEC-0020), Regulatory → Newsletter (SPEC-0019), News → Investing (SPEC-0021) |

### What the menu shows on day one (after step A)

| | Owner | Viewer |
|---|---|---|
| Sections | Markets, Economy, News, Regulatory, Portfolio | Markets, Economy |
| Markets | Overview, Digest | Overview (no tab row) |
| Economy | Georgia, United States | Georgia, United States |
| News | Global, AI, Georgia | not shown — every source of its three tabs is owner only |
| Regulatory | Radar (no tab row) | not shown — every Radar source is owner only |
| Portfolio | Watchlist, Portfolios, Analytics | not shown |

The viewer's column follows from the sharing flags the migrations set, cited file by file in REQ-1818. **Not
verified:** the flags in the live database; part A1's first task reads them, and if one differs the marks follow the
live flags (REQ-1818's test), not this table.

### Country by figure

Every cell is from the source check (its sections 1, 2.1–2.5, 4.3) as seen on 2026-12-22. "Owner" and "viewer" count
the key figures each would see.

| Country | Headline inflation | Real GDP growth | Exchange rate per US dollar | Policy rate **in step B** | Policy rate **after step B2** | Key figures in step B: owner / viewer | After B2: owner / viewer |
|---|---|---|---|---|---|---|---|
| Kazakhstan | IMF `CPI`, monthly, latest 2026-11 | World Bank, annual, latest 2025 (IMF WEO latest actual 2024, projections 2026–2031) | National Bank of Kazakhstan XML, daily, latest 2026-12-22 — shareable | none (the IMF series has no Kazakhstan rows) | P1, the bank's home page (15.75 seen) — owner only (the owner's decision, 2026-12-22) | 3 / 3 | 4 / 3 |
| Uzbekistan | IMF `CPI`, monthly, latest 2026-09 | World Bank, annual, 2025 (IMF WEO latest actual 2025) | Central Bank of Uzbekistan JSON, daily, latest 2026-12-22 — owner only | none (the IMF series stops at 2025-08) | P2 (14, from 04.11.2026) — owner only | 3 / 2: not shown to a viewer | 4 / 2: not shown to a viewer |
| Kyrgyzstan | IMF `CPI`, monthly, latest 2026-06 (six months old) | World Bank, annual, 2025 (IMF WEO latest actual 2025) | National Bank of the Kyrgyz Republic XML, daily, latest 2026-12-22 — owner only | none (the IMF series stops at 2024-11) | P3 (12.00, dated 01.12.2026) — owner only | 3 / 2: not shown to a viewer | 4 / 2: not shown to a viewer |
| Armenia | IMF `CPI`, monthly, latest 2026-09 | World Bank, annual, 2025 (IMF WEO latest actual 2025) | Central Bank of Armenia SOAP XML, daily, latest 2026-12-21 — owner only | **left out** — the IMF's value (6.75 for 2026-09) is behind the bank's page (7.25) | P4 (7.25) — owner only | 3 / 2: not shown to a viewer | 4 / 2: not shown to a viewer |
| Azerbaijan | IMF `CPI`, monthly, latest 2026-09 | World Bank, annual, 2025 (IMF WEO latest actual 2024) | Central Bank of Azerbaijan XML, daily, file dated 2026-12-22 — owner only — **the US dollar value was not read: not verified** | **left out** — see "Policy rate" below | P5 (6.5, from 24.09.2026) — owner only | 3 / 2: not shown to a viewer (owner 2, and no page at all, if the exchange-rate check fails) | 4 / 2: not shown to a viewer |

Unemployment (World Bank modelled estimate, annual, 2025; under "More data") was seen from the owner's machine only —
`SL.UEM.TOTL.ZS` was not probed from the runner. GDP growth is taken from the World Bank because it has 2025 for all
five, while the IMF's latest actual year is 2024 for Kazakhstan and Azerbaijan; the IMF's World Economic Outlook
supplies the forecasts only. The frequency is annual everywhere — no quarterly series was found.

**Policy rate — the owner's decision and how it is read here.** "Until then leave out any policy rate known to be
behind the bank's own page, Armenia's included." The only machine-readable rates before step B2 are the IMF's monthly
series for Armenia (6.75 for 2026-09) and Azerbaijan (6.5 for 2026-10). Armenia's is behind in value: the bank's
page showed 7.25, raised on 15.12.2026. **Azerbaijan's is left out too — the owner's decision of 2026-12-22 ("leave it out until step B2"):** its value equalled the
bank's page on the day (6.5), but its newest period is 2026-10, the source check's own summary calls both series "one
to three months behind the central banks' own pages", and nothing before step B2 would tell the site the day it
falls behind in value too — so it is treated as "known to be behind" and left out, and step B shows **no policy rate
for any country**. The other reading — show Azerbaijan's IMF value in step B because it matched on the day — was
put to the owner and not taken. The IMF's old values for Uzbekistan (2025-08) and Kyrgyzstan (2024-11) are not shown either.

**Which country looks thin.** In step B every country has exactly three key figures for the owner; step B2 brings
the fourth. Kyrgyzstan is the thinnest on figures: its inflation is six months old (2026-06). Azerbaijan is the one
at risk: if the unread US dollar value in its bank's file fails its check, it has two figures and no page until step
B2. On news (below) Armenia and Azerbaijan are thin — their feeds hold two days and Trend and AzerNews are left out —
while Kyrgyzstan is no longer at zero for the owner, thanks to The Times of Central Asia and 24.kg. A viewer sees
Kazakhstan only, with three figures, in step B and after B2: its inflation, growth and exchange rate are shareable
whatever is decided for its policy rate, so a viewer always has one Emerging Markets country; the four other
countries have two figures a viewer may see and stay hidden.

### The news rule, tested on the sample

**What can be recomputed, and what cannot.** On 2026-12-22, on the owner's decision D-106, the titles, links and dates
of seven outlets were removed from the public sample; the file now holds 648 items of ten feeds — all ten are feeds
of N1 and N2 — and, for the seven, counts only (its `titles_removed` block). The rule of REQ-1809 was run again by
script on the trimmed file in this session, on titles only:

| On the public sample (648 items; 418 judged by a person, 230 not judged) | Result |
|---|---|
| Shown and "yes" | **49** |
| Shown and "no" (wrong hits) | **4** |
| "Yes" and not shown (misses) | **16** |
| Not shown and "no" | 349 |
| Of the shown, "yes" | 49 of 53 — 92 % |
| Of the "yes", shown | 49 of 65 — 75 % |
| Not judged, and shown | **0 of 230** |
| Shown, by country | Kazakhstan 30, Uzbekistan 21, Armenia 1, Azerbaijan 1, Kyrgyzstan 0 |
| N1 alone | shows 0 items (and misses its one "yes") |

These are the figures AC-1809 and M-002 test, and they equal what the first draft reported for N1+N2. The script is
not in the repository — AC-1809 makes it a test. The 16 misses are mostly investment and trade stories with no figure
in the title, and four titles that name a company and no country.

**Computed on the full sample before the trim, and no longer reproducible from the public file:** over all 1,069
items of the seventeen feeds (727 judged, 342 not judged) the rule showed 90 "yes" and 6 "no", missed 31, and showed 0
of the 342; the sample's own keyword pre-check had 105 right, 130 wrong and 16 missed; a broader word list tried first
had 106 right, 39 wrong and 15 missed; a fallback to the outlet's home country was tried and rejected because it
showed foreign stories under a country. With The Times of Central Asia, 24.kg **and Trend** added to N1+N2 the rule
showed 83 right, 5 wrong and missed 26 — Kazakhstan 42, Uzbekistan 29, Kyrgyzstan 11, Azerbaijan 5, Armenia 1.

**The owner's feeds as decided (N1, N2 and N3 — without Trend).** Three counts exist, and they measure different
things, so they are shown side by side and not combined:

- **(a)** items the REQ-1809 rule shows (right or wrong), by the country the *title rule* assigns — N1+N2, recomputed
  in this session from the public file;
- **(b)** the same count computed before the trim with The Times of Central Asia, 24.kg **and Trend** added. Trend's
  share of it was never recorded apart and its titles are gone, so (b) without Trend is **not recomputable from the
  public file**; all that can be said is that it is not above (b) and not below (a);
- **(c)** items a person called fitting, by the country the *sample's title-and-summary match* assigned — a different
  assignment and a different judge from (a) and (b) — summed over the owner's feeds from the source check's table.

| Country | (a) rule-shown, N1+N2 | (b) rule-shown with the two new feeds and Trend | rule-shown with the two new feeds, without Trend | (c) a person's "fitting", the owner's feeds |
|---|---|---|---|---|
| Kazakhstan | 30 | 42 | not recomputable from the public file | 57 |
| Uzbekistan | 21 | 29 | not recomputable from the public file | 33 |
| Kyrgyzstan | 0 | 11 | not recomputable from the public file | 11 (The Times of Central Asia 8 over 29 days, 24.kg 3 over 4 days) |
| Armenia | 1 | 1 | 1 (Trend had no item assigned to Armenia) | 1 |
| Azerbaijan | 1 | 5 | not recomputable from the public file | 3 |

For Kyrgyzstan, (c) says the two new feeds carried 11 fitting items in the window, so the owner's page is no longer
expected to be empty; how many of them the rule shows is first seen on live (M-004). These are not thirty-day counts except for The Astana Times, The Times of Central Asia and the Central Bank of
Uzbekistan's releases; every other feed held one to thirteen days.

**What this test does not show — plainly:** the 92 % is measured on the very sample the rule was tuned on, so it is
the best case, not a forecast. No unseen month is tested before the build; the yes/no is one reader's, from titles;
only three feeds cover thirty days; and **the two feeds the owner added are in no automated test at all** — their
titles may not be in the repository — so their first measurement is the owner's reading on live (M-004). The owner
chose "only items that matter", so the rule prefers few wrong hits to few misses; the broad list is the alternative
if the owner would rather see more.

### Other risks

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| A central bank redesigns its page, or shows a second number near the label | A wrong policy rate read silently | REQ-1820: one label, one number in the expected form, a band and a 3-point limit against the last accepted value, which starts at the value the source check saw; refused reads store nothing; AC-1824's changed copies; a bad read met on live becomes a test case (M-003) |
| A real rate move larger than 3 percentage points | The true value is refused until the entry's starting value is changed | The run names it every day; the last value stays with its date and turns "stale" after 3 days; a pull request changes the starting value and the owner is told. The band 0.5–30 %, the 3-point limit and the 3 days were accepted by the owner on 2026-12-22 |
| The first read is held only to the value the source check saw on 2026-12-22, with no person looking | A bank that moved its rate by up to 3 points since then is read correctly; a wrong number within 3 points of the old one would pass | The shape check must also pass (one label, one number); AC-1824's changed copies; the page shows the date |
| The sites' rules for automated readers (`robots.txt`, a terms page) were not read for P1–P5; four of the five banks' terms were not found | A bank may object to a daily scripted read | One request a day per bank with the ordinary user agent; the plan's first task for step B2 reads each site's `robots.txt` and records it, and a bank that forbids it is left out and the owner told; four of five are owner only |
| Kazakhstan's terms speak of "official statistical information"; the base rate on a home page may not be what they mean | Sharing its policy rate with viewers would rest on a wide reading | It is owner only — the owner's decision of 2026-12-22; no such reading is relied on |
| The owner's decision to read The Times of Central Asia and 24.kg rests on the owner's reading of "personal use" | The outlets could object | Titles and links only, the owner alone, never a viewer, never the writer unless the terms read before step D allow it, never in the public repository; one line in the feed list removes a feed |
| A source's failure is a note, so nobody is emailed when a central bank's file or page disappears | A figure goes stale quietly | The page shows every figure's period and the "stale" badge; the run's last lines name unreachable sources; the failed run records stay. Decided by Claude (**hypothesis**) — the owner may prefer a red run after N days |
| Terms of four national banks and several outlets were not found | A viewer could be shown what must not be shared | They are owner only (S6–S9, P2–P5, N2) until the terms are read and recorded in `docs/domain/` |
| The World Bank's API timed out for about half of the requests from the owner's machine (not from the runner) | GDP growth or unemployment missing after a run | Annual data: a failed day changes nothing visible; REQ-1807 keeps the run green and names the source |
| Feeds hold only 1–13 days (except three) | With a two-hour feeds run nothing is lost, but the first weeks after step C are thin | Stated on the page by the 30-day window; no back-reading of older feed pages in this spec |
| Most analyses will cite an owner-only source | A viewer rarely sees an analysis | That is the owner's rule (REQ-1813); the owner can widen sharing source by source once terms are recorded |
| The AI states a cause that is not in any headline | A wrong explanation under the owner's name | The guard refuses a cause without a cited item (REQ-1811); recorded cases (M-003) |
| A title from a feed carries text meant to steer the writer | A manipulated analysis | The writer has one tool, reading the facts file, and a fixed answer shape; the guard still checks every number and item |
| The menu's "who sees it" marks are written in the list, not read from the database on each request | A mark could disagree with a source's sharing flag after the owner changes one | AC-1822's test fails on any disagreement; a wrong mark can only hide a tab or show an empty one — it never widens access, which the database decides (REQ-1818) |
| Five names in a 375 px bar: "Regulatory" is the longest | A name is cut or the buttons fall under 44 px | AC-1819 measures every box and name; the plan tightens spacing and type first and asks the owner before shortening any name |
| D-105 takes the viewer's Georgia key line down to two figures (CPI, GDP) | Georgia would fall under the three-figure rule for a viewer | REQ-1802 adds Geostat's unemployment as a fifth candidate, so a viewer has three (accepted by the owner on 2026-12-22). Both are part A3 and are built together, so the two-figure state never exists: A3 is postponed until the owner invites viewers, and until then the viewer's Georgia page is unchanged |
| Part A3 is postponed, so a viewer invited before it is built would meet the three empty National Bank tiles with their note | The page the owner asked to be rid of (D-105) is shown to a guest | No viewer is invited now (owner, 2026-12-22); A3 is built before the first viewer is invited, and the owner is reminded of it when they speak of inviting one; nothing a viewer may not see is shown in the meantime — the tiles are empty today |
| "5 minutes between runs" is read as five minutes from the end of one run to the start of the next | If the owner meant from start to start, the wait is a few minutes longer than meant | One number in one place; AC-1812 fixes the reading that is built |
| "Opening More data loads nothing new" makes the first load carry the charts | A slower first paint on a phone | The `e2e` gate's page budget is the limit; if it is exceeded the plan defers the charts' drawing, not their data |

## 9. Open questions

One, which the owner left open on 2026-12-22 ("stays open. The default holds, and you ask me before step D"); its
default is written into the spec, so it holds up no step before step D. The five others were answered by the owner
on 2026-12-22 and are written where each matter is decided (see "Change history").

1. **A feed whose terms cannot be found — may its titles be given to the writer?** (before step D) Default: no,
   until the owner says yes for that feed. The source check found no terms for The Astana Times, Kursiv Media and
   the Central Bank of Uzbekistan's feeds, and did not verify Azatutyun's; with the default and nothing more found,
   the analyses of Kazakhstan and Uzbekistan would be written from figures and few or no headlines. The owner is
   asked, feed by feed, when the task "each feed's terms on AI use" is recorded and before step D is built.

## 9a. Points the owner's order of 2026-12-26 does not settle — nothing is decided here

Each row is a place where the order's words meet this spec without deciding it. The "recommended reading" is
Claude's proposal; it holds only until the owner says otherwise, and an answer replaces the row. They are put to the
owner in the report.

| Point | What the order says, and what it leaves open | Recommended reading |
|---|---|---|
| The exchange rate of the five Emerging Markets countries | For Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan the exchange rate is one of the key figures (REQ-1804). The order puts "exchange rates in one card one third" in row 2 and says "A figure appears once on a page". Moved into that card, the rate would leave some of these countries with two key figures, and by the three-figure rule (REQ-1803) with no page at all. The order names Georgia's case only. | In these five countries the rate stays a key figure in row 1 and is not drawn a second time; the one-third place beside the main chart is taken by the next card of the country's data. |
| The pound follows the other two National Bank rates — the owner should know | The order puts the pound into Georgia's exchange-rate card. It is a figure of the National Bank of Georgia, a source that is not shared with viewers. | Written into REQ-1819 and AC-1823: the pound is treated exactly as GEL/USD and GEL/EUR are for a viewer, before and after part A3 — no new and no looser rule. Nothing to decide unless the owner wants it otherwise. |
| Three key figures | "Row 1: four key figures side by side." The Emerging Markets countries have three or four (REQ-1803, REQ-1806), and a viewer may see fewer than the owner. | A page shows the key figures it has, three or four, as equal cards filling the row — no empty fourth card ("No large empty areas"); the rule that a page needs at least three stands. |
| The main chart | "Row 2: the main chart two thirds." The order does not say which chart is a country's main one. | The country's entry names it. Georgia: as on the owner's drawing. Others: the policy rate together with inflation where both are stored, otherwise the first key figure's history. |
| No exchange rate | Row 2 has "exchange rates in one card one third". The United States has no exchange-rate series on its page; the three new economies' are their own spec's. | Where a country has no exchange rate, the third beside the main chart is taken by the next card of its data, so that no area stays empty; the main chart is not stretched to the full width. |
| Period and source beside a figure | "Sources go in one small line at the end of the page"; REQ-1805 shows each figure's period and frequency next to the value and its source in the credit line. | The period and frequency stay next to each value (the order keeps every "date"); the credit lines become the one small line of sources at the end — every source still named. |
| The other sections' tab rows | The order moves Economy's countries beside the page title. It does not say where the tabs of News, Markets, Regulatory and Portfolio stand. | They stay where they are, in the new look; only Economy's row moves. |

Settled, for information — no longer open: **"What is happening"** stays at the top when it is built (the owner's
word of 2026-12-25; the order does not speak against it) — REQ-1801. **The calendar line** "No calendar yet" stands
after the news and above the sources, because the order says "sources go in one small line at the end of the page"
— REQ-1801; today it stands below the sources.

## 10. Not verified

- The Generate run's real use of the subscription (§7 is an estimate); Claude Code's own overhead per call; the run's
  duration.
- For step B2: P3 and P5 from GitHub's runner; the `robots.txt` and any automated-use rule of the five banks' sites;
  that each page's label and number can be read without running the page's scripts (the source check saw the text in
  the answers it received, with curl and Python's standard library); how often each page's layout has changed.
- The US dollar value in the Central Bank of Azerbaijan's file (the entry was seen, the number was not read);
  `SL.UEM.TOTL.ZS` from the runner.
- Terms of the central banks of Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan, of The Astana Times, Kursiv Media
  and Azatutyun; bne IntelliNews on headline reuse. No terms page was read in full.
- Whether any feed's terms allow its titles to be given to an AI writer — the named task before step D.
- The sharing flags in the live database: REQ-1818 cites what the migrations on this branch set (every news and Radar
  source owner only; Geostat and FRED shareable), but the live rows were not read, and sources added by a migration
  that is not on this branch (the Radar repairs of 2026-12-22) were not seen. Reading them is the first task of A1.
- Lines 23 onward of `20261129000400_spec0004_prices_news_radar.sql` (the Fed's and the Bank of England's rows) and
  The Verge's row in the SPEC-0013 migration were not read line by line; each file's own comment says every source
  in it is owner only.
- That the menu can read the role without a database read beyond today's on every page: `web/lib/role.ts` asks it
  once per request and ADR-0104 records one role read on each page, but the header does not read it today; AC-1822
  is the check.
- That five names fit a 375 px bottom bar at 44 px — not measured; AC-1819 measures it.
- Quarterly GDP for any of the five; a machine-readable national source for monthly inflation or the policy rate.
- Runner reachability is one run on 2026-12-22. Request limits of the IMF, the World Bank and the national banks
  were not found or measured.
- News counts over thirty days for every feed except The Astana Times, The Times of Central Asia and the Central
  Bank of Uzbekistan's releases; the rule on any month other than the sample's; the rule on any title of The Times of
  Central Asia or 24.kg since the trim (§8).

## Page sketch

**The two sketches below are those of 2026-12-22 and are kept as the record.** They show the old menu order, the
countries as a row of tabs above the page, and the "More data" fold — all three replaced (REQ-1801, REQ-1803,
REQ-1815 as changed on 2026-12-25 and 2026-12-26). The page as it is to be built is the owner's order,
[design/OWNER-ORDER-2026-12-26.md](../../design/OWNER-ORDER-2026-12-26.md), and its drawing.

Phone (375 px), the owner, a country page after step D:

```
+-----------------------------------+
| [#] Market Intel        (o)  ...  |   logo = home ("Today"); theme; account
+-----------------------------------+
| Georgia  United States  [Emerging]|   the section's tabs, top of the page
| [Kazakhstan] Uzbekistan Kyrgyz. > |
+-----------------------------------+
| WHAT IS HAPPENING                 |
| (about 130 words; each event a    |
|  link to its headline)            |
| Written 22 Dec 2026, 14:05        |
| [ Generate ]  9 runs left today   |
+-----------------------------------+
| Inflation       | GDP growth      |
| 9.2%            | 6.5%            |
| Nov 2026, mthly | 2025, annual    |
+-----------------+-----------------+
| Tenge per USD   | Policy rate     |
| 463.77          | 15.75%          |
| 22 Dec, daily   | read 22 Dec 2026|
+-----------------------------------+
| IMPORTANT NEWS                    |
| - (headline, a link)              |
|   outlet - date                   |
+-----------------------------------+
| > More data                       |
+-----------------------------------+
| Sources: IMF - World Bank -       |
| National Bank of Kazakhstan       |
+===================================+
|Markets|Economy| News |Regul.|Portf|   fixed bottom bar, 44 px or more;
|       | [on]  |      |      |     |   names are whole on the real screen
+-----------------------------------+
|        (safe area, left free)     |
+-----------------------------------+
```

A viewer's phone bar on day one: `| Markets | Economy |` — two buttons, equal widths.

Computer (1440 px), the owner:

```
+--------------------------------------------------------------------------------+
| [#] Market Intel    Markets  [Economy]  News  Regulatory  Portfolio    (o) ... |
| Georgia    United States    [Emerging Markets]                                  |
| [Kazakhstan]   Uzbekistan   Kyrgyzstan   Armenia   Azerbaijan                   |
+--------------------------------------------------------------------------------+
| WHAT IS HAPPENING                         Written 22 Dec 2026, 14:05 [Generate] |
| About 130 words of plain English: what is happening and why it matters for the  |
| economy and financial stability. Numbers are the page's figures; each event is  |
| a link to its headline below.                                 9 runs left today |
+-------------------+-------------------+-------------------+--------------------+
| Inflation         | Real GDP growth   | Tenge per USD     | Policy rate        |
| 9.2%              | 6.5%              | 463.77            | 15.75%             |
| Nov 2026, monthly | 2025, annual      | 22 Dec 2026, daily| read 22 Dec 2026   |
+-------------------+-------------------+-------------------+--------------------+
| IMPORTANT NEWS                                                                  |
| (headline, a link)                                              outlet    date  |
| ... up to 8                                                                     |
+--------------------------------------------------------------------------------+
| > More data   (closed; inside: history charts, unemployment, IMF forecast       |
|                2026-2027 labelled "IMF forecast", "No calendar yet")            |
+--------------------------------------------------------------------------------+
| Sources: International Monetary Fund - The World Bank (CC BY 4.0) - NBK         |
+--------------------------------------------------------------------------------+
```

The home page, any width: no section is marked as current; the page's top reads "Today" and the date, then its
blocks and the quick links, as today.

The values in the sketches are examples of the layout: the inflation, growth, exchange-rate and policy-rate examples
are values the source check saw (9.24, 6.5, 463.77, 15.75); the "Written" time, the runs left and the dates beside
headlines are placeholders, and no outlet's headline is quoted.

## Change history

- 2026-12-26 — reopened after approval for the owner's order of that day (new design,
  [design/OWNER-ORDER-2026-12-26.md](../../design/OWNER-ORDER-2026-12-26.md)); only the menu order, the place of
  Economy's countries and the country template change, and the owner's page-order decision of 2026-12-25 — until now
  only in the deviations of [[PLAN-0005-menu-and-page-order]] — is written in with it: REQ-1801 (no "More data";
  four key figures, the main chart with the exchange rates beside it, the rest, news, sources), REQ-1802 (Georgia's
  key figures are policy rate, inflation, real GDP growth, unemployment; its exchange rates and the Pension Fund's
  cards; a figure once on a page), REQ-1803 (the countries beside the page title, with the Euro area, the United
  Kingdom and Japan before Emerging Markets), REQ-1815 and REQ-1816 (News, Markets, Economy, Regulatory, Portfolio;
  plain text items), AC-1801, AC-1802, AC-1804, AC-1817, AC-1819, and a note above the page sketch. The old text of
  each stays in its row in front of the dated mark. Nothing was deleted or renumbered; no address, source, access
  rule, news rule, guard or limit changed. §9a lists the points the order does not settle.
- 2026-12-26 — after one round of the spec reviewer (needs changes), settled from the order's own words and from
  what is built, not by a new decision of the owner: a viewer's Georgia page before and after part A3 said exactly
  (REQ-1802, AC-1802); the pound's rate added to REQ-1819 and AC-1823 beside GEL/USD and GEL/EUR, under the same
  rule; AC-1801 lists the only allowed differences against the record; AC-1802 names what is measured; the quick
  links' end attributed to SPEC-0023 REQ-2301, not to the order (REQ-1815, REQ-1816, AC-1818, AC-1821, which also
  carry the new menu order); "What is happening" and the calendar line settled (REQ-1801). §9a keeps seven points:
  the exchange rate of the five Emerging Markets countries, the pound (for information), three key figures, the main
  chart, no exchange rate, period and source beside a figure, the other sections' tab rows.
- 2026-12-22 — first version, from the owner's decisions of 2026-12-22 (D-103), the source check
  [[economy-central-asia-caucasus-sources]] and its sample; the news rule run over the sample in the same session.
- 2026-12-22 — after the spec review, round 1 (needs-changes): what each of the seven pages' analysis is built from
  (United States: figures only), with §7 sized for seven pages; the plain statement of what a viewer gets; REQ-1814
  no longer contradicts G6; SPEC-0017's REQ-1706, AC-1706 and AC-1709 and intent §5 questions 6–15 answered one by
  one; unverified cells marked and checked first; the rule run over the unjudged items (0 shown) and measured on the
  proposed feeds; statistics offices listed as considered, not proposed; one empty-news line; the rule runs in one
  place.
- 2026-12-22 — after the spec review, round 2: a country is shown to a reader only with three key figures that reader
  can see; Georgia's second news rule said plainly; step D's prerequisites; the "no country news stored" sentence in
  the guard; the ADRs the plan must record; the 92 % said to be on the tuning sample.

### Changes on 2026-12-22 (second round of the owner's decisions)

- **The menu is this spec's (step A):** five sections, no "Today" item, the logo as home, the tabs per section, a
  bottom bar on a phone, new addresses for News and the Radar with permanent redirects, what a viewer sees, one list
  that Companies can later be added to (REQ-1815–REQ-1818, AC-1817–AC-1822). The earlier "Navigation" decision (a
  tab order with Emerging Markets last) and the old sketches' header are removed.
- **D-105 decided:** a viewer's page shows nothing of a source that is not shareable (REQ-1819, AC-1823); Georgia's
  key line gets a fifth candidate.
- **The policy rate is its own step, B2,** read from the five central banks' pages with a shape check, a plausible
  range, a date and a stale mark (REQ-1820, AC-1824, AC-1825). The IMF's monthly policy-rate series (the first
  draft's S2) and the open question about reading HTML are removed; step B shows no policy rate.
- **News:** The Times of Central Asia and 24.kg are owner-only feeds for the owner's personal use (group N3); Trend
  stays out; the question about the feeds' terms is removed; "each feed's terms on AI use" is a named task before
  step D with a stored mark per feed.
- **The sample was trimmed (D-106):** AC-1809 and M-002 run on the public file of 648 items, recomputed in this
  session (49 of 53, 49 of 65, 0 of 230); the full-sample figures are marked as no longer reproducible; the Turkmen
  manat case is two synthetic titles; no third-party headline is quoted in this spec any more.
- **Generate:** 10 runs a day, one at a time, 5 minutes between runs, apart from the Digest (REQ-1812, AC-1812); the
  question about its limits is removed.
- **Georgia's page news** (Economy & finance and Banking only) is the owner's decision, no longer a hypothesis.
- **Intent lines** 47, 53/168, 176, 179 and 180 added to the table.
- **After the spec review of the rewrite (one round; these ten fixes were not re-reviewed):** step A is built in
  three parts, A1 the menu, A2 the page order, A3 D-105, with every criterion assigned to a part or step; the
  viewer's menu is stated from the migrations' sharing flags, cited by file and line (a viewer has Markets and
  Economy; no News section), and the live flags are A1's first task; REQ-1820's three numbers are marked as
  proposals and the owner's yes on the first read is replaced by a starting value in each bank's entry; Kazakhstan's
  policy rate is owner only by default; a feed whose terms are not found is withheld from the writer until the
  owner says yes; the news counts for the owner's feeds no longer give a range where none can be derived; Georgia's
  key line is four figures for the owner and three for a viewer; a reader with one Emerging Markets country gets no
  country row (AC-1826); the redirect cases for an unknown region and a signed-out visitor; the sixth-section test
  covers the current-section logic and the redirects' targets. §9 holds six questions, in the order to answer.

### Changes on 2026-12-22 (the owner's answers to the six open questions)

- **Azerbaijan's policy rate** is left out until step B2 — the owner's decision, no longer Claude's reading (§8
  "Policy rate").
- **Kazakhstan's policy rate** is owner only — decided, no longer a default (§3 P1, REQ-1820, §8).
- **The policy-rate reader's three numbers** — 0.5 % to 30 %, at most 3 percentage points, stale after 3 days — are
  accepted; the "proposal" marks are removed (REQ-1820, §8).
- **The new addresses** `/news/global`, `/news/ai`, `/news/georgia`, `/regulatory/radar` are accepted (REQ-1817).
- **A viewer's Georgia key line** (CPI, GDP, Geostat's unemployment) is accepted, and **part A3 is postponed**
  until the owner invites viewers: REQ-1819, AC-1823, the fifth candidate of REQ-1802 and the viewer clauses of
  AC-1801 and AC-1802 are marked as the postponed part; step A is A1 and A2; until A3 is built a viewer's Georgia
  page is unchanged. Nothing was deleted or renumbered. One risk row added (§8).
- **A feed whose terms cannot be found** stays open with its default, to be asked before step D. §9 holds this one
  question, renumbered 1; the references to the other five are replaced by the decisions.
