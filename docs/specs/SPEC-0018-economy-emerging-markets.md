---
id: SPEC-0018
type: spec
title: Economy hub — Emerging Markets (Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan) and the new country page order
status: draft
created: 2026-12-22
updated: 2026-12-22
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0104-cross-request-data-cache]]"
related:
  - "[[SPEC-0017-economy-hub-phase-1]]"
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[SPEC-0002-overview-and-economy-us]]"
  - "[[SPEC-0012-georgia-section]]"
  - "[[economy-central-asia-caucasus-sources]]"
  - "[[news-and-radar-sources]]"
---

# SPEC-0018: Economy hub — Emerging Markets and the new country page order

## 1. Problem and goal

The Economy section has two countries, the United States and Georgia, each a page of tiles and charts
([[SPEC-0017-economy-hub-phase-1]]). On 2026-12-22 the owner decided what comes next and how a country page must
read (tasks/todo.md, D-103 — **owner**, 2026-12-22):

1. **Order.** Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan come BEFORE the Euro area, the United
   Kingdom and Japan.
2. **Navigation.** Georgia, United States, Euro area, United Kingdom, Japan, Emerging Markets. Emerging Markets has
   its own country filter inside: Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan. An entry appears only when
   it has a page; no empty entries.
3. **Page order.** "I do not want pages full of raw numbers. A country page reads from the top: (1) 'What is
   happening', a short AI analysis with a Generate button; (2) three or four key figures in one line; (3) important
   news; (4) everything else folded under 'More data'."
4. **The analysis** is written only when the owner presses Generate, never on a schedule. It is stored and shown with
   its date until the owner presses again.
5. **News on country pages:** only items that matter for the economy, financial stability, the financial sector or
   central banking.

This spec turns those decisions into one country template for seven countries. It serves G10 (one template), G11
(every number in the AI text equals a stored number) and keeps G1, G2, G4, G6, G8 and G9 true. Every fact about a
source in it comes from the source check of 2026-12-22, [[economy-central-asia-caucasus-sources]] ("the source
check" below), and its 1,069 real news items,
[economy-em-news-sample-2026-12-22.json](../domain/economy-em-news-sample-2026-12-22.json) ("the sample"). Nothing
here was taken from memory; what the source check did not verify is listed in §10.

The work is too big to show at once, so it is split into four steps, each built and shown on its own (§3).

## 2. Users and scenarios

1. The owner opens Economy on a phone: the tabs read Georgia · United States · Emerging Markets. Emerging Markets
   opens on Kazakhstan, with a second row to switch to Uzbekistan, Kyrgyzstan, Armenia or Azerbaijan.
2. On Kazakhstan the owner reads, from the top: a short text "What is happening" with the date it was written; one
   line of three figures (inflation, real GDP growth, tenge per US dollar), each with its period; the important
   headlines of the last weeks; and a closed "More data" line. No wall of numbers.
3. The owner presses Generate on Uzbekistan. A few minutes later the text is replaced by a new one of about 130
   words; every number in it is one of the page's stored figures and every event in it links to its headline.
4. An invited viewer opens Armenia: three key figures whose sources may be shared are there (inflation, policy rate,
   growth; the exchange rate is owner only and is left out); the AI text is shown only if every source it cites may
   be shared, otherwise the block is simply absent. No Generate button. The viewer's country row has no Uzbekistan
   and no Kyrgyzstan: with the exchange rate hidden they would have two figures, too few for a page.
5. A bad day: the Central Bank of Azerbaijan's file does not answer. The run's log names that source, Azerbaijan's
   exchange rate keeps its last value with its date, and the four other countries are updated as usual.
6. A thin month: Armenia has one stored headline. The news block shows that one; the analysis says in a sentence
   that little news was stored, and is shorter rather than padded.
7. The owner opens United States or Georgia: the same order as every other country, and everything the page showed
   before is still there, under "More data".

## 3. Scope

### Steps (each separately built, tested and shown)

| Step | What the owner sees | New sources | Needs |
|---|---|---|---|
| **A — the new page order on the two existing pages** | United States and Georgia read: key figures in one line, news, "More data" holding every block shown today; the tabs read Georgia · United States | none | nothing new |
| **B — Emerging Markets pages with figures** | the tab "Emerging Markets" with its country filter; five pages with key figures and "More data" | IMF, World Bank, five national banks (§3 "Sources this spec proposes") | step A |
| **C — country news with the filter** | "Important news" on the five pages, filtered to the four topics | the news feeds of §3 | step B |
| **D — "What is happening" with Generate** | the analysis block and the owner's Generate button on all seven pages; what each page's analysis is built from is fixed in REQ-1810 (the five new countries: figures and filtered country news; Georgia: figures and the Georgia headlines its page already shows; United States: figures only) | none (the owner's Claude subscription, as the Digest) | steps A–C; the per-feed mark "may be given to the writer" stored in step C; each feed's terms on AI use read and recorded in `docs/domain/` (the five new countries' feeds and Georgia's); the ADRs listed under "Decisions the plan must record" |

**The owner sees step A first on live.** Reason for the order: the owner's first complaint is the shape of the page
("pages full of raw numbers"), step A fixes it with no new source and no risk, and building the five new pages on
the old shape first would mean laying them out twice. Step B follows at once and brings Kazakhstan, Uzbekistan and
Kyrgyzstan — the countries the owner cares most about — with Armenia and Azerbaijan in the same step, because a
country is an entry of data and not page code (G10). News comes before the analysis because the analysis must link
every event to a stored news item (step D needs step C). Until step D the "What is happening" block is absent. A
page with no country news to show has one line, the same on every page and in every step: "No country news in the
last 30 days" (from step A it replaces the United States page's "No country news yet", whose link to Markets → News
stays).

**What a viewer gets, said plainly.** With the feeds proposed below, an invited viewer sees almost no country news —
the two shareable feeds showed no item under the rule in the sample — and will practically never see an analysis,
because nearly every analysis cites an owner-only headline or an owner-only exchange rate. Viewers see the shareable
figures. This changes only when the owner widens sharing source by source, after its terms are read and recorded.

### In

- The page order of D-103 for every country; "More data"; the key-figure line.
- Navigation: Georgia, United States, Emerging Markets (Euro area, United Kingdom and Japan join in their own spec,
  in the owner's order, when they have pages).
- Five countries: Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan.
- Country news for the five, by an allowlist of feeds and a rule written here and tested on the sample.
- The analysis "What is happening", its guard, its storage and the owner's Generate.
- A source of this spec that cannot be reached no longer turns the daily run red and never stops another country.

### Out

- Euro area, United Kingdom, Japan (their own spec, after this one — D-103, decision 1).
- Core inflation and a 10-year yield for the five countries (dropped by the owner on 2026-12-22, per the source
  check); a release calendar's data; a page comparing countries; quarterly GDP (none found — §10).
- Reading a figure out of an HTML page (the policy rates of Kazakhstan, Uzbekistan, Kyrgyzstan) — a separate
  proposal, §9 question 1.
- Any analysis written on a schedule (D-103, decision 4). Any AI call when a page is opened (G6).
- Storing an outlet's summary or text: only title, link, outlet, date, as the News and the Radar do today
  ([[news-and-radar-sources]]).
- News for the United States page beyond what it shows today; a change to the News page, the Radar or the Digest.
- The Pension Fund of Georgia's failing series (D-096): they wait for the owner's own decision and are not changed
  here.

### Sources this spec proposes

Intent names only the IMF and the World Bank for these countries (intent.md line 53 and line 168). **Each row below
is a separate proposal; approving this spec accepts the rows as written, and the owner can strike any row.** Every
cell is from the source check (sections 2.1–2.5, 3); "runner" is GitHub's machine in run 50985048359 of 2026-12-22,
one run at one moment.

| # | Source | Address | What it gives | Terms as found | Runner | Proposed sharing with viewers |
|---|---|---|---|---|---|---|
| S1 | IMF SDMX data service — `CPI` | `https://api.imf.org/external/sdmx/2.1/data/CPI/KAZ+UZB+KGZ+ARM+AZE.CPI._T..M` | headline inflation, year on year, monthly, all five | IMF terms: may "publish, distribute, and use Data" with attribution; commercial reuse needs permission | 200 | yes (attribution shown) |
| S2 | IMF SDMX — `MFS_IR`, series `MFS166_RT_PT_A_PT` | `https://api.imf.org/external/sdmx/2.1/data/MFS_IR/KAZ+UZB+KGZ+ARM+AZE..M` | "Monetary policy-related, Rate", monthly — current for Armenia and Azerbaijan only | as S1 | 200 | yes |
| S3 | IMF SDMX — `WEO` (October 2026 edition) | `https://api.imf.org/external/sdmx/2.1/data/WEO/KAZ+UZB+KGZ+ARM+AZE.NGDP_RPCH+PCPIPCH+PCPIEPCH+LUR.A` | annual actuals and projections to 2031, with the flag `LATEST_ACTUAL_ANNUAL_DATA` that says which years are actual | as S1 | 200 | yes |
| S4 | World Bank API | `https://api.worldbank.org/v2/country/KAZ;UZB;KGZ;ARM;AZE/indicator/<CODE>?format=json` | annual actuals: GDP growth `NY.GDP.MKTP.KD.ZG`, unemployment `SL.UEM.TOTL.ZS` (2025 for all five) | CC BY 4.0, attribution to The World Bank Group | 200 for `NY.GDP.MKTP.KD.ZG` and `FP.CPI.TOTL.ZG`; **`SL.UEM.TOTL.ZS` was not probed from the runner — not verified** (it answered from the owner's machine, where about half of the requests to this host timed out) | yes |
| S5 | National Bank of Kazakhstan | `https://nationalbank.kz/rss/rates_all.xml`, by date `https://nationalbank.kz/rss/get_rates.cfm?fdate=DD.MM.YYYY` | tenge per US dollar, daily | may be used "freely, free of charge … with reference to the source" | 200 | yes |
| S6 | Central Bank of Uzbekistan | `https://cbu.uz/en/arkhiv-kursov-valyut/json/USD/YYYY-MM-DD/` | soum per US dollar, daily | **terms not found** (a copyright line only) | 200 | no — owner only until terms are read |
| S7 | National Bank of the Kyrgyz Republic | `https://www.nbkr.kg/XML/daily.xml` | som per US dollar, daily (windows-1251, decimal comma) | **terms not found** | 200 | no — owner only |
| S8 | Central Bank of Armenia | `POST https://api.cba.am/exchangerates.asmx`, SOAP action `http://www.cba.am/ExchangeRatesLatestByISO` | dram per US dollar, daily | **terms not found** ("All Rights Reserved") | 200 | no — owner only |
| S9 | Central Bank of Azerbaijan | `https://www.cbar.az/currencies/DD.MM.YYYY.xml` | manat per US dollar, daily — **not verified: a `USD` entry is present, its value was not read in the check** | **terms not found** ("All rights reserved") | 200 | no — owner only |

**Checked first, or left out.** Three cells above rest on something the source check did not see: the US dollar
value in S9's file, S4's unemployment series from the runner, and whether S2's series is Armenia's headline policy
rate (only Azerbaijan's value was seen to equal the bank's page). Reading each is the plan's first task; a figure that
fails its check is left out of the page (REQ-1806) and the owner is told.

Considered and **not proposed** — each national source the source check looked at (its sections 2.5, 2.6):

| Source | Address seen | Why it is not proposed |
|---|---|---|
| Kazakhstan — Bureau of National Statistics | `https://stat.gov.kz/en/`, `https://stat.gov.kz/en/open-data/` | HTML and a script-driven page only; no machine-readable series address found (its terms would allow use with a reference) |
| Uzbekistan — Statistics agency | `https://stat.uz/en/`, `https://siat.stat.uz/` | HTML only; `https://api.siat.stat.uz/sdmx/json/1` answered 404 (terms: CC BY 4.0 with a link) |
| Kyrgyzstan — National Statistical Committee | `https://stat.gov.kg/en/opendata/` | HTML pages, no file address read; terms are CC BY-NC-SA 4.0 (non-commercial) |
| Armenia — Armstat | `https://armstat.am/en/` | HTML only; `https://armstatbank.am/api/v1/en/ArmStatBank/` failed on its TLS certificate |
| Azerbaijan — State Statistical Committee | `https://www.stat.gov.az/menu/6/opendata/` | HTML only; terms not found |
| National Bank of Kazakhstan — policy rate | `https://nationalbank.kz/en` (home page) | the rate is page text only; its "Open Data Repository" `https://data.nationalbank.kz/` did not answer (§9 question 1) |
| Central Bank of Uzbekistan — policy rate | `https://cbu.uz/en/monetary-policy/refinancing-rate/`; open-data file `https://cbu.uz/upload/open_data/0008/4-009-0008_eng.json` | page text only; the open-data file is stale (newest row "from 26.03.2024") and disagrees with the home page |
| National Bank of the Kyrgyz Republic — policy rate | `https://www.nbkr.kg/index1.jsp?item=123&lang=ENG` | an HTML table only |
| Central Bank of Armenia — policy rate | `https://www.cba.am/en/` | page text only; the IMF series S2 is used instead, behind by about three months |
| Central Bank of Azerbaijan — policy rate | `https://www.cbar.az/home?language=en` | page text only; the IMF series S2 is used instead |

The IMF DataMapper that intent names is **not** proposed: it answers HTTP 403 to a browser-like user agent and carries
no actual/projection flag; the SDMX route gives the same World Economic Outlook with the flag (source check 2.1). No
key and no registration is needed by any row.

News feeds (source check 4.1, 4.2). Only title, link, outlet and date are stored; every headline links to the outlet.

| Group | Feeds | Why | Shown to |
|---|---|---|---|
| **N1 — proposed, shareable** | Eurasianet (`https://eurasianet.org/rss`, CC BY-ND 4.0, reuse with credit and a link); RFE/RL English (`https://www.rferl.org/api/`, reuse of text welcomed with credit and a link) | the terms allow reuse outright | owner and viewers |
| **N2 — proposed, owner only** | The Astana Times (`https://astanatimes.com/feed/`, terms not found); Kursiv Media English (`https://kz.kursiv.media/en/feed/`, terms not found); Central Bank of Uzbekistan releases and news (`https://cbu.uz/en/press_center/releases/rss/`, `…/news/rss/`, terms not found); Azatutyun (`https://www.azatutyun.am/api/`, terms not verified for this site); News.am English (`https://news.am/eng/rss/`, "not … without proper attribution"); APA English (`https://en.apa.az/rss`, asks for a link); bne IntelliNews (`https://www.intellinews.com/feed`, nothing found on headline reuse) | terms not found, or they ask only for attribution; treated as the existing Google News source is — owner only until the terms are recorded | owner |
| **N3 — left out for their terms; the owner may move one to N2** | The Times of Central Asia ("personal, non-commercial use"; no reproduction or distribution without written permission); 24.kg ("personal use only … may not be distributed without the written permission"); Trend (personal, non-commercial use; reprinting needs written permission) | the terms allow personal use and forbid distribution; whether an owner-only linked headline is "personal use" is the owner's reading (§9 question 2) | nobody |
| **N4 — left out** | AzerNews (no use "in … news aggregators, or datasets" and no automated copying without written permission); Kun.uz (use only with written consent); Daryo (copying only with written permission); AKIpress (republication prohibited without a written agreement); Armenpress (no working feed; reproduction needs written permission) | the terms forbid it or ask for written permission | nobody |

The other four central banks publish their press releases as HTML lists with no feed (source check 4.2); they are not
read. Civil.ge stays Georgia's (intent §5 question 11).

"Shareable" above is about showing a headline to a viewer. **Giving a title to the AI writer is a second use, and the
terms were not read for it**: the source check records that RFE/RL's terms prohibit "sale and AI training" and that
Eurasianet's licence is BY-ND (no adapted versions). The default of this spec (§9 question 2): a feed whose terms
forbid AI use is shown as news but its items are not given to the writer — today that is RFE/RL and, until its own
terms are read, Azatutyun; every other proposed feed's titles may be given to the writer, and the text links each
event to the outlet's own page.

### What this changes in approved specs

They are not edited; this list is the record, and approving this spec approves these changes.

- [[SPEC-0017-economy-hub-phase-1]] — REQ-1703's block order (intro, Indicators, More for this country, Calendar,
  News) becomes: What is happening, key figures, Important news, More data (which holds Indicators with their charts,
  More for this country and Calendar). REQ-1702: the tab order becomes Georgia, United States, then Emerging Markets;
  `/economy` leads to the first tab, Georgia (it led to the United States). REQ-1704/AC-1703/AC-1704: nothing shown
  today is lost, but most of it sits under "More data"; the allowed additions grow by the "More data" line and, from
  step D, the analysis block. REQ-1705: "No calendar yet" moves under "More data", and the United States line "No
  country news yet" becomes "No country news in the last 30 days". REQ-1706: the Overview's two blocks and Today's
  quick links stay and list Georgia first, then United States; from step B Today's links also list Emerging Markets.
  AC-1706: its clause "no intro paragraph is shown on either page" holds until step D and ends there. AC-1709: the
  outside-call rule stays; the limits on database reads stay for step A, and from steps C and D a country page may
  make one more read for its country news and one for its analysis — the new limits are recorded in the plan; the
  page JavaScript budget is not raised.
- [[SPEC-0002-overview-and-economy-us]], [[SPEC-0012-georgia-section]] — the two pages' content is unchanged; its
  order on the page changes as above.
- [[SPEC-0008-ai-digest-and-news-sentiment]] — unchanged. The Digest's Regenerate keeps its own limits; the guard's
  number check is reused, not copied (intent §5 "One guard, not two"; how is an ADR at the plan).

- [[SPEC-0012-georgia-section]] REQ-1206 (and SPEC-0017 REQ-1704's "five latest Georgia headlines of the four
  topics") — from step C the Georgia country page shows two of the four topics, "Economy & finance" and "Banking";
  the rule itself and News → Georgia are unchanged.

### Decisions the plan must record before building (ADRs)

A deliverable of the plan, not built or decided here; each is an ADR with status proposed for the owner, and where it
changes an accepted ADR it is a new ADR that supersedes it, never an edit:

1. **The soft-failure class in the daily run** — which sources' failures are notes, the exit code, and what the owner
   is told (REQ-1807); before step B.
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
| 48 | "**One country template.** Every country page is the same page with the same four blocks: indicators, calendar, news, and an intro paragraph." | the page reads: "What is happening", three or four key figures, important news, "More data" | "…the same page in the same order: 'What is happening' (an AI analysis), three or four key figures in one line, important news, and everything else folded under 'More data'." |
| 49 | "**The intro paragraph.** 3–5 sentences of plain English, written by AI from numbers the code fetched and checked by a guard before it is shown, the way the Digest works." | about 120 to 150 words, built from the stored figures **and the stored news items**, written only when the owner presses Generate | "**What is happening.** About 120–150 words of plain English, written by AI only when the owner presses Generate, from the country's stored figures and stored news items, checked by a guard before it is shown; stored and shown with its date." |
| 52–53 | "2. **Euro area, United Kingdom, Japan** — from FRED." / "3. **Armenia, Azerbaijan, Kazakhstan, Uzbekistan, Kyrgyzstan** — …" | the five countries come before the Euro area, the United Kingdom and Japan | swap the two phases |
| 53 (line 168 says the same in §5: "the IMF DataMapper / the World Bank API for indicators; English-language news from an allowlist of outlets (Eurasianet, bne IntelliNews, Civil.ge and similar)") | "indicators from the IMF DataMapper / the World Bank API (annual or quarterly is enough), plus English-language news by an allowlist of outlets (Eurasianet, bne IntelliNews, Civil.ge and similar)" | prefer a monthly or daily official national figure; the DataMapper is replaced by the IMF's SDMX service; five national banks are added (S5–S9) | "indicators from the IMF's data service, the World Bank API and the national banks listed in SPEC-0018 (a monthly or daily official figure is preferred over an annual one); news by the allowlist of SPEC-0018" |
| 73 (G10) | "…rendered by the same page code with the same four blocks…" | as line 48 | "…with the same blocks in the same order…" |
| 74 (G11) | "…a refused or missing paragraph leaves the block out — an unchecked text is never shown…" | the block also holds the owner's Generate button, and a refused new text leaves the last good one in place | add: "the owner still sees the Generate button and the last good text; a refused text is never shown" |

Not contradictions, noted so nothing is hidden: line 47 ("one section, 'Economy' … next to Markets") holds. §5
question 13 (line 188) leaves the order of work open, so decision 1 contradicts only lines 52–53. G6 (line 69) is not
stretched: a page calls no outside service; the Generate state is read by the site's own server (REQ-1814), as the
Digest page's Regenerate state is today.

§5 questions 6–15 (lines 181–190) are open questions with Claude's recommendation, not accepted decisions. What this
spec does with each one it touches:

- **6 (common indicator list)** — set aside: the owner's four key figures of 2026-12-22 replace the longer list; core
  inflation and a 10-year yield are out. "A missing one is left out with no empty tile" is followed.
- **7 (when rewritten, model, cost)** — set aside by the owner's decision 4: written only on Generate, never "when a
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
| REQ-1801 | **One page order for every country (step A).** Every country page reads from the top: (1) "What is happening" (from step D; absent before); (2) the key figures — three or four, in one line on a computer and at most two rows on a phone; (3) "Important news"; (4) "More data", closed when the page opens, which holds every other block. Below it, always visible, the sources and credit lines. The page is still one template drawn from one entry of data per country; the page code names no country and has no branch on one. Which stored figures are the key figures is part of the entry. | G10 | must |
| REQ-1802 | **Nothing lost on the two existing pages (step A).** United States and Georgia keep every figure, chart, caption, headline, note, "stale" badge, viewer note, credit line and series link they show today. Key figures — United States: the four it shows today (CPI year on year, Fed funds rate, unemployment rate, payrolls monthly change); Georgia: policy rate, CPI, GDP, GEL/USD. Everything else, including the charts, the Pension Fund's tiles and "No calendar yet", is under "More data". Opening "More data" loads nothing new. Step A adds no figure, no source and no AI text. | G10, G1, G2 | must |
| REQ-1803 | **Navigation (steps A, B).** The Economy tabs are, in this order, those of Georgia, United States, Euro area, United Kingdom, Japan, Emerging Markets that have a page: after step A "Georgia · United States", after step B "Georgia · United States · Emerging Markets". Inside Emerging Markets a second row lists Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan in that order; a country is listed for a reader only when at least three of its key figures are stored **and visible to that reader** — the owner's "three or four key figures" is counted on what the reader can see. With the sharing proposed in §3 the owner sees all five; a viewer sees Kazakhstan (inflation, growth, exchange rate), Armenia and Azerbaijan (inflation, policy rate, growth) and does not see Uzbekistan or Kyrgyzstan, whose exchange rate is owner only and which would have two figures: for a viewer they are absent from the row and their addresses answer "not found", until the owner shares a third figure. The Emerging Markets tab is shown to a reader who has at least one country in it. Addresses: `/economy/kazakhstan`, `/economy/uzbekistan`, `/economy/kyrgyzstan`, `/economy/armenia`, `/economy/azerbaijan`; `/economy/emerging-markets` leads to the first listed country and `/economy` to the first tab, both with a temporary redirect. At 375 px nothing is cut off and the page does not scroll sideways. | G8, G10 | must |
| REQ-1804 | **Figures of the five countries (step B).** Stored by the daily run from the sources S1–S9, each as a registry row with its source, unit and frequency (G2), append-only (intent §5 principle 2). Key figures, where stored: headline inflation (S1, monthly), policy rate (S2, monthly — only where its latest period is at most 12 months old), real GDP growth (S4, annual actual), national currency per US dollar (S5–S9, daily). A monthly or daily official figure is preferred over an annual one where §3 lists a reachable source whose terms allow it. Under "More data": unemployment (S4, labelled "modelled ILO estimate"), the IMF's projections of GDP growth and inflation for the next two years, and a chart of each key figure's history. | G1, G2 | must |
| REQ-1805 | **Period, frequency, forecast.** Every figure on a country page shows its period and frequency next to the value ("Nov 2026, monthly"; "2025, annual"; "22 Dec 2026, daily") and its source in the credit line. An IMF value for a year after the flag `LATEST_ACTUAL_ANNUAL_DATA` of its country and indicator is stored apart from actuals and is shown only with the label "IMF forecast"; it is never a key figure and never drawn as an actual. | G1 | must |
| REQ-1806 | **A missing figure is left out.** A key figure that is not stored, or that a viewer may not see, is not drawn: no empty tile, no dash. The line then has three figures; it never has fewer, because a page with fewer than three figures visible to the reader is not shown to that reader (REQ-1803). No policy rate is shown for Kazakhstan, Uzbekistan or Kyrgyzstan (no current machine-readable source — §8). A stored figure older than the registry's stale rule keeps its place with the "stale" badge and its period (G4). | G4, G10 | must |
| REQ-1807 | **One unreachable source does not stop the others, and is named (step B).** Each source of S1–S9 is fetched on its own, with one wait limit per host (after one failed connection the same host is not asked again in that run). A failure stores nothing from that source, writes its failed run record as today, and prints one line naming the source and the kind of error. It is a note, not a job failure: the run ends green if nothing else failed, so the other countries' figures and the Digest are not held up. The run's last lines count "economy sources: N ok, M unreachable" and name them. Today any failed series that is not a price or a feed makes `python -m ingest` exit 1 (`ingest/__main__.py`: the series joins `failed` unless its error starts with `fmp.PLAN_LIMIT` or `prices.SOFT_FAIL`; the last line returns 1 when `failed` is not empty) and so turns the whole `ingest.yml` prices run red; the change is one more "soft" class for the sources of this spec, and no change to `.github/workflows/ingest.yml` beyond passing nothing new (no key is needed). | G4 | must |
| REQ-1808 | **Country news: feeds and storage (step C).** The feeds of groups N1 and N2 are read in the existing feeds run. Stored per item: title, link, outlet, date — no summary, no text — and the result of REQ-1809's rule: the countries the item belongs to and whether it passes the topic rule. The rule runs in one place only, the feeds run, when the item is stored; the page reads the stored result and applies no rule of its own. N1 is shareable; N2 is owner only. Each feed also carries a mark "may be given to the writer" (§3; §9 question 2). A feed that fails is a note, as feeds are today. | G4, G9 | must |
| REQ-1809 | **Country news: the rule (step C).** An item is shown on a country's page when it is assigned to that country and passes the topic rule, both read from the **title only**, by code, with whole-word, case-insensitive matches. **Country:** Kazakhstan — kazakh…, astana, almaty, tenge, tokayev, aifc, samruk; Uzbekistan — uzbek…, tashkent, mirziyoyev, samarkand; Kyrgyzstan — kyrgyz…, bishkek, japarov; Armenia — armenia, armenian(s), yerevan, pashinyan; Azerbaijan — azerbaijan…, azeri, baku, aliyev, socar, sofaz; every item of a central bank's own feed belongs to its country. An item may belong to several countries; an item naming none belongs to none (no fallback to the outlet's home country). Not used, because they matched wrongly in the sample: manat, dram, som, soum, osh, cba, cbu, nbk, kase, and anything in a summary. **Topic — passes when the title has a strong word:** central bank, national bank, base rate, policy rate, refinancing rate, key rate, interest rate(s), inflation, GDP, growth forecast, economic growth, tax, taxes, taxation, public debt, debt, eurobond(s), bond(s), rating(s), S&P, Fitch, Moody's, bank(s), banking, banker, loan(s), lending, microcredit, payment(s), fintech, capital market(s), stock market, stock exchange, IPO, exchange rate(s), tenge, currency, IMF, World Bank, EBRD, ADB, EDB, IFC, state fund, venture fund, Samruk-Kazyna, SOFAZ, pension savings, pension fund, financial, finance, financing, poverty, subsid…, dividend(s), duties, WTO, liquidity, securities, SEC; **or a weak word together with a figure** (a percentage, a dollar amount, or a number with million/billion): invest, invests, invested, investing, investment(s), investor(s), trade, export(s), import(s), economy, economic, budget…, revenue(s), surplus, deficit, reserves, output, growth. Every item of a central bank's own feed passes. The newest 8 passing items of the last 30 days are shown, newest first, each with outlet and date; with none, the block shows the one line "No country news in the last 30 days". **Georgia is the one country with a second rule, said plainly:** its headlines are in English and Georgian and are sorted by SPEC-0012's keyword rule with Georgian word stems (REQ-1206: Economy & finance, Banking, Politics, Business, Other), which the English-only rule above cannot replace and was never tested on. In step A Georgia's block is unchanged (the four topics the owner chose on 2026-12-20, so nothing is lost). From step C the Georgia **country page** shows only the headlines that rule sorts into "Economy & finance" or "Banking" — the owner's decision 5 applied with Georgia's own, tested rule — while News → Georgia keeps all four topics; the empty line is the same one. The United States has no stored country news (its entry has no news list; the stored Global news is general market news from Finnhub, not assigned to a country) and shows the one line. | G10 | must |
| REQ-1810 | **The analysis: what it is (step D).** "What is happening" is plain English, about 120 to 150 words, saying what is happening in the country and why it matters for the economy and financial stability. It is built only from the facts of that one page: the country's stored figures shown on the page (each given to the writer with its period, frequency and source) and the stored news items of the last 30 days that the page's own news block draws from (title, outlet, date, at most 30), leaving out items of a feed not marked "may be given to the writer". Per page: **the five new countries** — their figures and the items stored for the country that pass REQ-1809; **Georgia** — its stored figures and the Georgia headlines its country page shows from step C ("Economy & finance" and "Banking" by SPEC-0012's rule), from those of its five news sources that carry the mark "may be given to the writer" — the mark covers Georgia's feeds too, their terms on AI use are recorded before step D like every other feed's, and a headline of an owner-only source (Google News) given to the writer makes the text owner only (REQ-1813); **United States** — its stored figures only: no country news is stored for it, so its analysis reports no event and says in one sentence that no country news is stored. It computes no number (intent §5 principle 4). It names the period of every figure it cites. When fewer than three news items are given, it says in one sentence that little or no news was stored, and may be shorter; it never fills the space. When the newest of a country's key figures is older than 18 months, no analysis is written and Generate says why (intent §5 question 15). | G11 | must |
| REQ-1811 | **The analysis: the guard (step D).** A text is stored as good only if: every number in it equals a number among the facts it was given — the same digits, unit and sign — checked by the Digest's guard code, not a copy; every date in it is among the facts; every sentence that reports an event names the news item it comes from, and that item is among the facts, so the page can link it; no cause or outside event is stated without such an item; a forecast value appears only with the words "IMF forecast"; when fewer than three items were given, the "little news" sentence is present; when no item was given, the sentence saying that no country news is stored is present and the text reports no event. Length outside 100–170 words is a format problem: one second attempt in the same run. A refused text is never shown; the last good text stays. The public log shows counts and the rule that failed, never a word of the text. | G11 | must |
| REQ-1812 | **Generate (step D).** Owner only, a button in the "What is happening" block of each country. It starts one GitHub workflow for that one country through the site's existing dispatch token (ADR-0102), as the Digest's Regenerate does; the workflow refreshes the country feeds if they are older than 30 minutes, builds the facts from the database, runs the writer through the owner's Claude subscription — the same route as the Digest, no API key — then the guard, and stores the result. Nothing starts it on a schedule. Limits — Regenerate's own cooldown and daily limit, as the owner asked: at most **6 runs in a Tbilisi day** and **15 minutes between two runs**, over all countries together, and never while a run is going. They are read from this workflow's own list of runs on GitHub, as Regenerate's are from its own, so they hold however a run was started; by default the count is this workflow's alone and does not use up the Digest's six (§9 question 3 holds the alternatives: one count shared with the Digest; or more runs a day with a cooldown per country). The button shows the runs left today, the reason when it cannot start, and the run's progress. All Generate buttons of the site draw on the one Claude subscription (§7). | G6, G9 | must |
| REQ-1813 | **The analysis: storage and who sees it (step D).** Every good text is kept (nothing is overwritten), with the country, the time it was written, the model, the facts it was given, and the list of sources it cites — the sources of every figure it names and of every news item it links. The page shows the newest good one with "Written 22 Dec 2026, 14:05" and, when a figure it cites has a newer stored value, the note "Figures have changed since this was written". The owner sees it always. A viewer sees it only when every source in its list may be shared, decided on the server; otherwise the block is absent for the viewer, with no note. With no good text yet, the owner sees one line and the button; a viewer sees nothing. | G9, G11 | must |
| REQ-1814 | **Same access, same rules.** Signed-in people only; the viewer rules of ADR-0101 hold for every new figure and item (a viewer never receives a row of a source that is not shareable). Opening a country page calls no outside service (G6), for the owner as for a viewer. The Generate state (runs left, a run's progress) is asked by the owner's page from the site's own server only; the site's server reads the workflow's run list on GitHub, exactly as it does for the Digest's Regenerate today, and only on the owner's request — never while a page is drawn. All text is English, en-US formats. | G6, G9 | must |

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-1801 | Given the record of the two pages taken for SPEC-0017 (`web/tests/fixtures/economy-before.json`, four states), When United States and Georgia are opened after step A and "More data" is opened, Then every recorded item is on the page with the same text and value; the only additions are the "More data" line and the block headings; and the only changed text is the United States line "No country news yet", now "No country news in the last 30 days" with the same link. (REQ-1802) | You open Georgia, open "More data" and find every chart and tile you had. | e2e `web/e2e/economy.spec.ts` "nothing lost in the new order" |
| AC-1802 | Given each country entry, When its page is opened at 1440 px and 375 px, Then the blocks come in the order key figures, Important news, More data (and from step D "What is happening" first); the key line has three or four figures for the owner and for a viewer alike (demo data includes an owner-only figure), in one row at 1440 px and at most two rows at 375 px; "More data" is closed; no sideways scroll. (REQ-1801) | On your phone you see the figures and the news without scrolling past charts. | e2e `economy.spec.ts` "one order for every country"; screenshots 375 and 1440 px, light and dark |
| AC-1803 | Given the country list with a test-only entry, When the pages are built, Then all are drawn by the same page file, and a search of the template's code finds no country name. (REQ-1801) | Not visible on screen — a test proves it. | unit `web/tests/economy-template.test.tsx` |
| AC-1804 | Given demo data where Kyrgyzstan has two key figures stored and the others three or more, When Economy is opened, Then the tabs are Georgia, United States, Emerging Markets in that order with no entry for the Euro area, the United Kingdom or Japan; the country row lists the four countries and not Kyrgyzstan; `/economy/kyrgyzstan` and `/economy/france` answer "not found"; `/economy` and `/economy/emerging-markets` redirect temporarily to Georgia and Kazakhstan; and given Uzbekistan with three key figures stored of which one is owner only, Then the owner's row lists Uzbekistan and its page has three figures, while the viewer's row does not list it, `/economy/uzbekistan` answers the viewer "not found", and every page a viewer can open has at least three key figures. (REQ-1803, REQ-1806) | You see only entries that have a page; your guest sees only countries with three figures they may see. | e2e `economy.spec.ts` "an entry only when it has a page" |
| AC-1805 | Given recorded answers of S1–S9 (fixtures taken once from the real addresses), When the job runs on them, Then each figure is stored with the period, frequency, unit and source of the answer; the Kyrgyz decimal comma and the Armenian SOAP answer are read correctly; a second run adds no duplicate. (REQ-1804) | Not visible on screen — a test proves it. | unit `tests/test_economy_sources.py`, one case per source |
| AC-1806 | Given the recorded World Economic Outlook answer, When the job runs, Then every year after `LATEST_ACTUAL_ANNUAL_DATA` is stored as a forecast, and on the page a forecast carries the label "IMF forecast", is never in the key line and is never on an actual's chart line; every figure on the five pages shows a period and a frequency. (REQ-1805) | Under "More data" you read "IMF forecast 2027" next to the projected growth. | unit `tests/test_economy_sources.py` "actual or forecast"; e2e `economy.spec.ts` "every figure has its period" |
| AC-1807 | Given demo data with no policy rate for Kazakhstan and an owner-only exchange rate for Armenia, When the owner and a viewer open the pages, Then Kazakhstan's key line has three figures and no empty tile; the viewer's Armenia line lacks the exchange rate and the viewer's page holds none of that source's values. (REQ-1806, REQ-1814) | Kazakhstan shows inflation, growth and the tenge — no blank box. | e2e `economy.spec.ts` "a missing figure is left out", "who sees what" |
| AC-1808 | Given a run where one source of S1–S9 cannot connect and one answers garbage, When the job runs, Then the other sources' figures are stored, the two failures are recorded as failed runs, the output names both sources, the host that could not connect is asked once, and the command exits 0; the same failure of a FRED series still exits 1. (REQ-1807) | In the run's log you read "economy sources: 7 ok, 2 unreachable: …". | unit `tests/test_ingest_main.py` "an economy source's failure is a note" |
| AC-1809 | Given the sample's 1,069 items as a fixture, When the rule of REQ-1809 runs, Then, on the items of the proposed feeds N1+N2 that a person judged: at least 90 % of the shown items are "yes" and at least 70 % of the "yes" items are shown (today 49 of 53 and 49 of 65; over all seventeen feeds 90 of 96 and 90 of 121); none of the 342 items the person did not judge is shown; the headline from The Times of Central Asia about a Turkmen manat banknote is assigned to no country; "EDB Plans to Invest at Least $500 Million in Uzbekistan in 2027" is assigned to Uzbekistan only; no item is assigned by a summary. (REQ-1809) | Not visible on screen — a test proves it. | unit `tests/test_country_news_rule.py` on the sample as fixture (the rule lives in one place, the feeds run — REQ-1808) |
| AC-1810 | Given stored items of an N1 feed and an N2 feed, When owner and viewer open a country, Then the owner sees both, the viewer only N1's; each headline shows outlet and date and links to the outlet; no summary is stored in any row; a country with no passing item says "No country news in the last 30 days"; and given Georgia demo headlines of all four topics, Then from step C the Georgia country page lists only those sorted into "Economy & finance" or "Banking", News → Georgia still lists all four, and Georgia's empty line is the same text. (REQ-1808, REQ-1809) | You click a headline and land on the outlet's page. | e2e `economy.spec.ts` "country news"; database test (CI) on the stored columns |
| AC-1811 | Given recorded writer answers — a good one; one with a number not in the facts; one with a wrong unit; an event with no news item; an unknown item; a forecast without "IMF forecast"; a date not in the facts; two given items and no "little news" sentence; 220 words — When the guard runs, Then only the first is stored as good, each other is refused with its rule named (the last gets one second attempt), and the Digest's own guard tests pass unchanged. (REQ-1810, REQ-1811) | Not visible on screen — a test proves it. | unit `tests/test_country_analysis_guard.py`; the existing `tests/test_digest_guard.py` |
| AC-1812 | Given the workflow's run list in each state — none today; 6 today; the same country 10 minutes ago; another country 10 minutes ago (one cooldown for all countries); one running; and 6 runs of the Digest's Regenerate today with none of this workflow — When the owner's Generate is requested, Then it starts in the first and the last state only; the others answer with the reason and the next allowed time and call nothing; a viewer gets 403 and a signed-out request 401 before GitHub is called; the workflow file has no schedule. (REQ-1812) | Under the button you read "5 runs left today". | unit `web/tests/country-generate.test.ts` (as `regenerate.test.ts`); unit test that the workflow has no `schedule` trigger |
| AC-1813 | Given a stored good text citing only shareable sources and one citing an owner-only source, When owner and viewer open the two countries, Then the owner sees both with "Written …" dates; the viewer sees the first and gets no byte of the second; after a newer value of a cited figure is stored, the note "Figures have changed since this was written" appears; a refused run leaves the earlier text in place. (REQ-1813) | You see the date under the text; your guest sees it only where allowed. | e2e `economy.spec.ts` "who sees the analysis"; database test (CI) on the viewer's read |
| AC-1814 | Given demo data and a cold start, When each of the seven pages is opened by a viewer and by the owner, Then no outside address is called except, for the owner, the Generate state; a signed-out visitor is sent to the login page. (REQ-1814) | Not visible on screen — a test proves it. | e2e `outside-calls.spec.ts` |
| AC-1815 | Given one real Generate on live for Kazakhstan after step D, When the run ends, Then it is green, its log shows counts only, the page shows a text of 100–170 words whose numbers are the page's figures and whose events link to headlines, and the run's real use is written into this spec's §7 in place of the estimate. (REQ-1810–1812) | You press Generate and read the result a few minutes later. | by hand, once, recorded in the plan (a live run cannot be a gate) |
| AC-1816 | Given demo data for Kazakhstan (figures; news of a feed that may be given to the writer and of one that may not), Georgia (figures and Georgia headlines) and the United States (figures, no country news), and a country whose newest key figure is 19 months old, When the facts for a Generate run are built, Then Kazakhstan's hold its page's figures with period, frequency and source and only the passing items of the allowed feed; Georgia's hold its figures and the headlines its page's news block draws from; the United States' hold figures and no news item, and a good United States text must contain the "no country news" sentence and no event; for the old country no writer call is made and the reason is returned. (REQ-1810) | On United States the text speaks of the figures and says no country news is stored. | unit `tests/test_country_analysis_facts.py`; a recorded United States case in `tests/test_country_analysis_guard.py` |

## 6. Success measures and evals

The owner was not asked "how will we know it works?" in the chat (the batch runs without questions); these are
Claude's proposal (**hypothesis**), approved or changed with the spec.

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-001 | Items of the "before" record still on United States and Georgia | 100 % | e2e AC-1801, `e2e` gate | Every change |
| M-002 | Country news rule on the judged items of the proposed feeds (N1+N2) in the sample: share of shown items a person called "yes"; share of "yes" items shown | at least 90 % (today 49 of 53); at least 70 % (today 49 of 65) | unit AC-1809, `unit` gate; the fixture is the sample file | Every change |
| M-003 | Recorded bad analyses the guard lets through | 0 of the recorded cases (AC-1811); a case is added for every bad text met on live | unit `tests/test_country_analysis_guard.py`; later the `evals-grounding` gate | Every change |
| M-004 | Country news on a month the rule was not tuned on: the owner marks wrong and missing headlines on Kazakhstan, Uzbekistan and Kyrgyzstan | at most 1 wrong in 10 shown; the owner names no more than 2 missed stories per country | by hand, the owner's reading, written into `progress.md` | Once, four weeks after step C is live |

## 7. Non-functional requirements

- **Use of the Claude subscription per press (no API key).** One press is one writer call and at most one second
  attempt. What we send per call, estimated: instructions about 900 words ≈ 1,200 tokens; the answer's fixed shape ≈
  400; the facts — about 12 figures × 45 tokens ≈ 540, and at most 30 news items × 40 tokens (a title of about 18
  words, its id, outlet and date) ≈ 1,200 — together ≈ **3,400 tokens in**. The writer reads the facts file in a
  second step, which sends the conversation again: ≈ **7,000 tokens in** per call. Out: 150 words ≈ 200 tokens plus the
  item ids and the shape ≈ **500 tokens out**. With a second attempt: ≈ **15,000 in, 1,000 out** at most. The United
  States page sends no news (≈ 2,200 tokens, ≈ 4,400 in per call); Georgia's is sized like a new country's (its page
  draws from the newest Georgia headlines; at most 30 are given). One round of all **seven pages**: 6 × 7,000 + 4,400 ≈
  **46,000 tokens in and 3,500 out**, at most about 100,000 in and 7,000 out if every page needs its second attempt.
  With the default limit of 6 presses a day a full round of seven takes two days; a day is capped at 12 calls ≈
  90,000 tokens in. **Not verified:** the fixed overhead Claude Code itself adds to each call, and how the subscription counts
  steps; the Digest's real use per run is not recorded in the repository either. AC-1815 replaces this estimate with
  a measured run.
- **Cost:** no new paid service; no key; no registration with any source.
- **Speed:** a country page reads only the database; "More data" opens without a new load; the page JavaScript
  budget of the `e2e` gate is not raised. A Generate run is expected to take a few minutes, as Regenerate does (not
  measured).
- **Daily run:** S1–S4 are four requests for all five countries together; S5–S9 one request each. Each has a wait
  limit, so the nine sources add at most a few minutes on their worst day (the plan sets the limit; the probe used
  25 s per address).
- **Security:** the country in a Generate request is matched against the fixed list on the server before anything is
  sent; only its address name travels to the public workflow. Titles from feeds are data for the writer, never
  instructions: the writer's only tool reads the prepared facts file, as in the Digest. The dispatch token is used as
  ADR-0102 allows and is never returned to the browser.
- **Accessibility and phone:** "More data" and the country row work by keyboard and are at least 44 px high on a
  phone; light and dark themes (G8).
- **Attribution:** every source's credit line is visible without opening "More data" — "Source: International
  Monetary Fund, <database>", "The World Bank (CC BY 4.0)", the national bank's name, and each outlet beside its
  headline.

## 8. Risks and assumptions

### Country by figure

Every cell is from the source check (its sections 1, 2.1–2.5, 4.3) as seen on 2026-12-22. "News a month" is not a
thirty-day count except where said.

| Country | Headline inflation | Policy rate | Real GDP growth | Exchange rate per US dollar | Unemployment (under "More data") | News items fitting the topics in the sample (a person's reading) | Shown by this spec's rule and feeds N1+N2 |
|---|---|---|---|---|---|---|---|
| Kazakhstan | IMF `CPI`, monthly, latest 2026-11 | **empty — no machine-readable source found**: the IMF series has no Kazakhstan rows; the National Bank shows it in HTML only | World Bank, annual, latest 2025; IMF WEO latest actual 2024, projections 2026–2031 | National Bank of Kazakhstan XML, daily, latest 2026-12-22 | World Bank modelled estimate, annual, 2025 (IMF WEO latest actual 2024) | 58 (The Astana Times 38 and The Times of Central Asia 15 over 30 days; others 1–13 days) | 30 |
| Uzbekistan | IMF `CPI`, monthly, latest 2026-09 | **empty — no current source**: the IMF series stops at 2025-08; the Central Bank's open-data file is stale (2024-03); current value in HTML only | World Bank, annual, 2025; IMF WEO latest actual 2025, projections 2026–2031 | Central Bank of Uzbekistan JSON, daily, latest 2026-12-22 | World Bank, annual, 2025 (IMF WEO actual 2025) | 43 (20 the Central Bank's own releases over 26 days; The Times of Central Asia 11 over 29 days) | 21 |
| Kyrgyzstan | IMF `CPI`, monthly, latest 2026-06 (six months old) | **empty — no current source**: the IMF series stops at 2024-11; the National Bank publishes an HTML table only | World Bank, annual, 2025; IMF WEO latest actual 2025, projections 2026–2031 | National Bank of the Kyrgyz Republic XML, daily, latest 2026-12-22 | World Bank, annual, 2025 (IMF WEO actual 2024) | 16 (The Times of Central Asia 8 over 29 days; 24.kg 3, Trend 3, AKIpress 2 over 1–4 days) | **0** — all four feeds that carried its news are in N3 or N4 |
| Armenia | IMF `CPI`, monthly, latest 2026-09 | IMF `MFS_IR`, monthly, latest 2026-09 — **not verified as the bank's headline policy rate** (the Central Bank's page already shows a newer value, HTML only) | World Bank, annual, 2025; IMF WEO latest actual 2025, projections 2026–2031 | Central Bank of Armenia SOAP XML, daily, latest 2026-12-21 | World Bank, annual, 2025 — runner not verified (IMF WEO actual 2024) | 1 (its feeds hold 2 days; Armenpress has no feed) | 1 |
| Azerbaijan | IMF `CPI`, monthly, latest 2026-09 | IMF `MFS_IR`, monthly, latest 2026-10 | World Bank, annual, 2025; IMF WEO latest actual 2024, projections 2026–2031 | Central Bank of Azerbaijan XML, daily, file dated 2026-12-22 — **the US dollar value was not read: not verified** | World Bank, annual, 2025 — runner not verified (IMF WEO actual 2025) | 8 (its feeds hold 2 days) | 1 |

The unemployment cells of Kazakhstan, Uzbekistan and Kyrgyzstan carry the same "runner not verified" mark as the
other two: `SL.UEM.TOTL.ZS` was seen from the owner's machine only. Azerbaijan's policy-rate value was seen to equal
the bank's page (6.5). The three unverified cells are checked in the plan's first task, and a figure that fails is
left out (§3).

GDP growth is taken from the World Bank because it has 2025 for all five, while the IMF's latest actual year is 2024
for Kazakhstan and Azerbaijan; the IMF's World Economic Outlook supplies the forecasts only. The frequency is annual
everywhere — no quarterly series was found.

**Which country looks thin.** Kyrgyzstan is the thinnest: three key figures, one of them six months old (inflation,
2026-06), no policy rate, and **no news at all** unless the owner moves The Times of Central Asia or 24.kg from N3 to
N2 (§9 question 2). Armenia is thin on news (one item in two days of its feeds, and no feed reaches back a month) but
has all four key figures, with a policy rate three months behind the Central Bank's own page. Kazakhstan and
Uzbekistan have three key figures each (no policy rate) and the most news. Azerbaijan has four figures and little
news, because AzerNews and Trend are left out for their terms.

**Policy rate of Kazakhstan, Uzbekistan and Kyrgyzstan.** No current machine-readable source was found: the current
values exist only as text in HTML pages (15.75 %, 14 % and 12.00 % were seen there on 2026-12-22). This spec leaves
the figure out for those three (REQ-1806), and does not show the IMF's old values (2025-08 and 2024-11) as key
figures. Reading the HTML pages is a separate proposal with its own risk (§9 question 1).

### The news rule, tested on the sample

The figures were computed on 2026-12-22 on the full sample before the titles of N3/N4 outlets were removed from the
public file; they cannot be recomputed from the public file for those outlets (owner's decision D-106: the file now
holds 648 items and, for the seven N3/N4 outlets, counts only).

The rule of REQ-1809 was run by script over all 1,069 items (titles only — the sample holds no summaries) and compared
with the yes/no a person gave to the 727 items that had a country in the sample. The remaining 342 were never judged
by that person. The title rule uses a few country words the sample's match did not (samruk, sofaz), so it could have
assigned some of them; the script counted them separately: **the rule assigns a country to, and shows, 0 of the 342**
— so there was no title for Claude to judge, and the figures below need no correction for them. (With the rejected
home-country fallback it would have shown 13 of them. Claude's own reading of those 13 titles — Claude's judgement,
not the sample's: 6 are foreign stories, such as a Trend headline about Iran's export inflation under Azerbaijan and "China
forecasts record GDP in 2026" under Armenia; 3 would fit — "S&P maintains Freedom Holding Corp. ratings", an AKIpress
headline about a gold company's dividends, "Almost $1.9M in bets against Freedom placed before SEC
lawsuit expire worthless"; 4 do not fit or cannot be told from the title. That is why the fallback is rejected, and
it is the price: such stories without a country word in the title are missed.)

| Rule | Shown and "yes" | Wrong hits (shown, "no") | Misses ("yes", not shown) | Not shown and "no" |
|---|---|---|---|---|
| The sample's own keyword pre-check (source check 4.3) | 105 | 130 | 16 | 476 |
| A broader list tried first in this session (the weak words of REQ-1809 count without a figure; pension, credit, money and deposits are added) | 106 | 39 | 15 | 567 |
| **REQ-1809 (strong word, or weak word with a figure)** | **90** | **6** | **31** | **600** |

- **Wrong hits (6):** a headline from AKIpress about a pension agreement between Kyrgyzstan and Uzbekistan;
  a headline from Trend about a forecast for Caspian port container traffic; "Kazakhstan Joins World Bank's Water
  Initiative, Targets $8.4 Billion in Investment"; "Kazakhstan Tourism Investment Jumps 68% …"; "Tokayev, Putin Focus
  on AI Cooperation as Bilateral Trade Nears $30 Billion"; "Kazakhstan Handles 84% of China-Central Asia Freight as
  Regional Trade Nearly Triples".
- **Misses (31):** 27 by the topic words — mostly investment and trade stories without a figure in the title
  ("Kazakhstan Seeks Higher-Quality Investment Through Stronger OECD Ties", a headline from The Times of Central Asia
  about Kyrgyzstan's construction boom, "Azerbaijani oil trades at around $97 per barrel", "Kazakhstan, Uzbekistan taking steps
  to defend against Chinese e-commerce encroachment"); 4 because the title names no country and the sample had
  assigned them by the summary's dateline ("Freedom Holding Denies SEC Fraud Charges, Vows to Defend Itself in
  Court", "Bank CenterCredit Expands Access to International Financing").
- **Country assignment:** the sample's summary match put 291 of 291 The Astana Times items in Kazakhstan; the title
  rule puts 214 there. The two named traps are fixed: the Turkmen manat item gets no country; the EDB item gets
  Uzbekistan only. A fallback to the outlet's home country was tried and rejected: it shows foreign stories such as
  "China forecasts record GDP in 2026" (News.am) under Armenia.
- **On the proposed feeds only — what the product will show (REQ-1809's rule):** N1 alone shows 0 items in the
  sample (and misses its one "yes"); **N1+N2 show 49 right, 4 wrong, 16 missed** — 92 % of the shown are "yes" and
  75 % of the "yes" are shown; by country Kazakhstan 30, Uzbekistan 21, Armenia 1, Azerbaijan 1, Kyrgyzstan 0. M-002
  and AC-1809 use this subset; with N3 added, 83 right, 5 wrong, 26
  missed — Kazakhstan 42, Uzbekistan 29, Kyrgyzstan 11, Azerbaijan 5, Armenia 1.
- **What this test does not show — plainly:** the 94 % (and the 92 % on the proposed feeds) is measured on the very
  sample the rule was tuned on, so it is the best case, not a forecast. **No unseen month is tested before the
  build**; the yes/no is one reader's, from titles; only three feeds cover thirty days. M-004 — the owner's reading
  four weeks after step C is live — is the first real test. The owner chose "only items that matter", so the rule prefers few wrong hits to few misses;
  the broad list is the alternative if the owner would rather see more.

### Other risks

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| A source's failure is now a note, so nobody is emailed when a central bank's file disappears | A figure goes stale quietly | The page shows every figure's period and the "stale" badge; the run's last lines name unreachable sources; the failed run records stay. Decided by Claude (**hypothesis**) — the owner may prefer a red run after N days |
| The IMF series `MFS166_RT_PT_A_PT` may not be each bank's headline policy rate (only Azerbaijan's value was seen to equal the bank's page) | Armenia's "policy rate" could be another rate | The label reads "Policy rate (IMF: monetary policy-related rate)" with its period; the plan compares Armenia's series with the Central Bank's page for three dates before it is shown, and leaves it out if they differ |
| Armenia's IMF policy rate is three months behind (6.75 for 2026-09; the bank's page showed 7.25 on 2026-12-22) | The key line shows an out-of-date rate | The period is shown next to the value; the analysis must name the period (REQ-1810); a news item about the change, when stored, is the current word |
| Terms of four national banks and several outlets were not found | A viewer could be shown what must not be shared | They are owner only (S6–S9, N2) until the terms are read and recorded in `docs/domain/` |
| The World Bank's API timed out for about half of the requests from the owner's machine (not from the runner) | GDP growth or unemployment missing after a run | Annual data: a failed day changes nothing visible; REQ-1807 keeps the run green and names the source |
| Feeds hold only 1–13 days (except three) | With a two-hour feeds run nothing is lost, but the first weeks after step C are thin | Stated on the page by the 30-day window; no back-reading of older feed pages in this spec |
| Most analyses will cite an owner-only source (an N2 headline, or S6–S9) | A viewer rarely sees an analysis | That is the owner's rule (REQ-1813); the owner can widen sharing source by source once terms are recorded |
| The AI states a cause that is not in any headline | A wrong explanation under the owner's name | The guard refuses a cause without a cited item (REQ-1811); recorded cases (M-003) |
| A title from a feed carries text meant to steer the writer | A manipulated analysis | The writer has one tool, reading the facts file, and a fixed answer shape; the guard still checks every number and item |
| The default limits (6 a day, 15 minutes, one cooldown for all countries) do not let the owner refresh all seven pages in one day | A full round takes two days | That is Regenerate's own limit, as the owner asked; §9 question 3 offers more runs a day with a cooldown per country — that variant needs the run list to tell which country a run was for (the run's name would carry it, as `ingest.yml` run names carry their part), and if that cannot be read reliably the limit stays one cooldown for all countries (AC-1812 tests that default) |
| Decided by Claude (**hypothesis**): from step C the Georgia country page shows two of Georgia's four topics (Economy & finance, Banking), dropping Politics and Business there, to follow the owner's decision 5 with Georgia's own tested rule | The owner chose the four topics for Georgia's pages on 2026-12-20 and may want Politics kept on the country page | One value in Georgia's entry; the alternative is to leave Georgia's block as it is, which the owner can say at approval. News → Georgia is untouched either way |
| Decided by Claude (**hypothesis**): `/economy` opens on Georgia, the first tab of the owner's order (SPEC-0017 opened it on the United States) | A bookmark of `/economy` lands on another country than before | A temporary redirect, changed in one line if the owner prefers the United States |
| "Opening More data loads nothing new" makes the first load carry the charts | A slower first paint on a phone | The `e2e` gate's page budget is the limit; if it is exceeded the plan defers the charts' drawing, not their data |

## 9. Open questions

1. **A policy rate for Kazakhstan, Uzbekistan and Kyrgyzstan read from HTML.** The current values are on
   `https://nationalbank.kz/en`, `https://cbu.uz/en/monetary-policy/refinancing-rate/` and
   `https://www.nbkr.kg/index1.jsp?item=123&lang=ENG` as page text. Reading them by script would fill the weakest
   cell for the three countries the owner cares most about, but a page's layout changes without notice, a wrong
   number could be read silently, and no terms were found for two of the three banks. **Recommended default: leave
   the figure out now** (three key figures for those countries); if the owner wants it, it is a separate small spec
   with a check that refuses a value outside a plausible range and a "stale" rule of a few days.
2. **What the feeds' terms allow — two parts.** (a) *The Times of Central Asia, 24.kg and Trend (group N3).* Their
   terms allow "personal, non-commercial use" and forbid reproduction or distribution without written permission.
   Without them Kyrgyzstan has no news and Uzbekistan and Kazakhstan lose about a third. **Recommended default: leave
   them out**, and the owner writes to The Times of Central Asia and 24.kg for permission (one short email each); the
   alternative is to treat an owner-only headline with a link as personal use and move them to N2. (b) *Titles as
   input to the AI writer.* No feed's terms were read for this use; the source check records only that RFE/RL
   prohibits "sale and AI training" and that Eurasianet is BY-ND. **Recommended default: a feed whose terms forbid AI
   use is shown as news but not given to the writer** — RFE/RL and, until its terms are read, Azatutyun; the others
   are given, and each feed's terms are read for AI use and recorded in `docs/domain/` before step D is built, a feed
   being withheld from the writer if its terms forbid it.
3. **Generate's limits.** The owner asked for Regenerate's cooldown and daily limit. **Recommended default, written
   in REQ-1812: the same numbers — 6 runs a Tbilisi day, 15 minutes between two runs, one cooldown for all countries —
   counted on this workflow's own runs, separate from the Digest's six.** Alternatives: (i) one count shared with the
   Digest (a round of country analyses would then use up the day's Digest regenerations); (ii) 10 runs a day with a
   30-minute cooldown per country instead of 15 minutes for all, so that all seven pages can be refreshed in one day
   — with the default a full round takes two days.

## 10. Not verified

- The Generate run's real use of the subscription (§7 is an estimate); Claude Code's own overhead per call; the run's
  duration.
- Whether `MFS166_RT_PT_A_PT` is Armenia's headline policy rate (source check, "Not verified").
- The US dollar value in the Central Bank of Azerbaijan's file (the entry was seen, the number was not read).
- Terms of the central banks of Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan, of The Astana Times, Kursiv Media
  and Azatutyun; bne IntelliNews on headline reuse. No terms page was read in full.
- Whether any feed's terms allow its titles to be given to an AI writer (§9 question 2b); `SL.UEM.TOTL.ZS` from the
  runner.
- Quarterly GDP for any of the five; a machine-readable national source for monthly inflation or the policy rate.
- Runner reachability is one run on 2026-12-22. Request limits of the IMF, the World Bank and the national banks
  were not found or measured.
- News counts over thirty days for every feed except The Astana Times, The Times of Central Asia and the Central
  Bank of Uzbekistan's releases; the rule on any month other than the sample's.
- The news rule's test was run by a script in this session over the sample file; the script is not in the
  repository — AC-1809 makes it a test.

## Page sketch

Phone (375 px):

```
+-----------------------------------+
| Today  Markets  [Economy]  Portf. |
| Georgia  United States  [Emerging]|
| [Kazakhstan] Uzbekistan Kyrgyz. > |
+-----------------------------------+
| WHAT IS HAPPENING                 |
| Inflation eased to ... in Nov     |
| 2026 while the National Bank      |
| kept ... (about 130 words, each   |
| event a link to its headline)     |
| Written 22 Dec 2026, 14:05        |
| [ Generate ]  5 runs left today   |
+-----------------------------------+
| Inflation       | GDP growth      |
| 9.2%            | 6.5%            |
| Nov 2026, mthly | 2025, annual    |
+-----------------+-----------------+
| Tenge per USD                     |
| 463.77   22 Dec 2026, daily       |
+-----------------------------------+
| IMPORTANT NEWS                    |
| - Kazakhstan Keeps Base Rate ...  |
|   The Astana Times - 4 Dec        |
| - Fitch Upgrades Banking ...      |
|   The Astana Times - 2 Dec        |
+-----------------------------------+
| > More data                       |
+-----------------------------------+
| Sources: IMF - World Bank -       |
| National Bank of Kazakhstan       |
+-----------------------------------+
```

Computer (1440 px):

```
+--------------------------------------------------------------------------------+
| Signal      Today    Markets    [Economy]    Portfolio                          |
| Georgia    United States    [Emerging Markets]                                  |
| [Kazakhstan]   Uzbekistan   Kyrgyzstan   Armenia   Azerbaijan                   |
+--------------------------------------------------------------------------------+
| WHAT IS HAPPENING                         Written 22 Dec 2026, 14:05 [Generate] |
| About 130 words of plain English: what is happening and why it matters for the  |
| economy and financial stability. Numbers are the page's figures; each event is  |
| a link to its headline below.                                 5 runs left today |
+--------------------------+--------------------------+--------------------------+
| Inflation                | Real GDP growth          | Tenge per US dollar      |
| 9.2%                     | 6.5%                     | 463.77                   |
| Nov 2026, monthly        | 2025, annual             | 22 Dec 2026, daily       |
+--------------------------+--------------------------+--------------------------+
| IMPORTANT NEWS                                                                  |
| Kazakhstan Keeps Base Rate at 15.75% as Inflation ...   The Astana Times  4 Dec |
| Fitch Upgrades Kazakhstan's Banking Sector Outlook ...  The Astana Times  2 Dec |
| ... up to 8                                                                     |
+--------------------------------------------------------------------------------+
| > More data   (closed; inside: history charts, unemployment, IMF forecast       |
|                2026-2027 labelled "IMF forecast", "No calendar yet")            |
+--------------------------------------------------------------------------------+
| Sources: International Monetary Fund - The World Bank (CC BY 4.0) - NBK         |
+--------------------------------------------------------------------------------+
```

The values in the sketches are examples of the layout: the inflation, growth and exchange-rate examples are values
the source check saw (9.24, 6.5, 463.77), the news titles are from the sample, and the dates beside the titles, the
"Written" time and the runs left are placeholders.

## Change history

- 2026-12-22 — first version, from the owner's decisions of 2026-12-22 (D-103), the source check
  [[economy-central-asia-caucasus-sources]] and its sample; the news rule run over the sample in the same session.
- 2026-12-22 — after the spec review, round 1 (needs-changes): what each of the seven pages' analysis is built from
  (United States: figures only), with §7 sized for seven pages; Generate's default limits are Regenerate's own (6 a
  day, 15 minutes), the alternatives in §9; the AI-use terms question and the plain statement of what a viewer gets;
  REQ-1814 no longer contradicts G6; SPEC-0017's REQ-1706, AC-1706 and AC-1709 and intent §5 questions 6–15 answered
  one by one; unverified cells marked and checked first; the rule run over the 342 unjudged items (0 shown) and
  measured on the proposed feeds; statistics offices and policy-rate pages listed as considered, not proposed; one
  empty-news line; the rule runs in one place.
- 2026-12-22 — after the spec review, round 2 (the last; these fixes were not re-reviewed): a country is shown to a
  reader only with three key figures that reader can see (a viewer does not see Uzbekistan or Kyrgyzstan); Georgia's
  second news rule said plainly, narrowed to two topics on the country page from step C; step D's prerequisites; the
  "no country news stored" sentence in the guard; the ADRs the plan must record; the 94 % said to be on the tuning
  sample.
