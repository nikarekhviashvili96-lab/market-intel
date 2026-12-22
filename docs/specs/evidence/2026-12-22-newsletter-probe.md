# Evidence for SPEC-0019 — what was requested and answered on 2026-12-22

Everything below was fetched or computed in one session on 2026-12-22, between about 05:50 and 06:05 UTC, from the
owner's own machine (not from a GitHub runner), with the ingest job's generic User-Agent
(`market-intel/1.0 (personal dashboard; RSS reader)`), the project's `.venv` (httpx, beautifulsoup4, lxml — nothing
installed) and the project's own feed parser (`ingest/feeds.py`). No database was read. A figure that is not in this
file was not measured.

Sections 1 to 6 are that first session and stand as written: where they say no PDF library is installed, that was
true then. Section 7 is a second session of the same day, after the owner approved `pypdf`.

## 1. What each Radar feed carried today

| Institution | Feed | Items | Oldest | Newest |
|---|---|---|---|---|
| BIS | press releases | 7 | 2026-11-10 | 2026-12-18 |
| BIS | speeches | 10 | 2026-10-14 | 2026-12-01 |
| BIS | publications | 20 | 2026-11-24 | 2026-12-21 |
| FSB | all | 10 | 2026-12-03 | 2026-12-15 |
| ECB | press | 15 | 2026-12-02 | 2026-12-21 |
| ECB | publications | answered 200 with 15 items, but the project's parser refused it: "not well-formed XML" (line 7, column 6522) | — | — |
| EBA | news | 10 | 2026-12-14 | 2026-12-21 |
| Federal Reserve | all press | 20 | 2026-11-12 | 2026-12-21 |
| Bank of England | news | 50 | 2026-09-21 | 2026-12-21 |
| Bank of England | publications | 50 | 2026-11-06 | 2026-12-18 |
| SRB | news (after the vacancy filter) | 7 | 2026-11-12 | 2026-12-15 |
| FDIC | press releases | 25 | 2026-09-30 | 2026-12-10 |
| FDIC | speeches | 25 | 2025-11-24 | 2026-12-15 |
| FDIC | Financial Institution Letters | 25 | 2026-08-28 | 2026-12-18 |
| ADB | news | 20 | 2026-12-07 | 2026-12-17 |
| EIB | press | 10 | 2026-12-18 | 2026-12-21 |
| EIB | publications | 9 | 2026-12-08 | 2026-12-17 |
| AIIB | news | 10 | 2026-11-12 | 2026-12-18 |
| World Bank | search API | first request answered 503; a later one answered 30 items | 2026-07-06 | 2026-09-21 |

323 items in all (without the World Bank). A feed is a short window: the EBA's reached back 8 days, the EIB press
feed 4 days, the FSB's 19 days, the ECB press feed 20 days. What a feed no longer carries can only come from the
database.

## 2. Can the source be read by a script? Three newest items per institution

"Page text" is the text of `<main>` or `<article>` (or the body) after scripts, styles, navigation, header and footer
are removed. "PDF has text" means text-drawing operators were found inside the file's compressed streams — proof that
the PDF is not a scan; it is **not** an extraction, because no PDF library is installed (`pypdf`, `PyPDF2`,
`pdfminer`, `fitz`, `pdfplumber`, `pypdfium2`: none can be imported in the `.venv`).

| Institution | Pages answered | Page text (characters) | PDFs linked from the page | PDF fetched: has text? | Note |
|---|---|---|---|---|---|
| Federal Reserve | 3 of 3: 200 | 1,686 · 1,830 · 2,627 | 1–2 on each | 2 of 2: yes (2 and 10 pages) | the page text includes the site's banner lines |
| EBA | 3 of 3: 200 | 3,156 · 4,349 · 5,132 | 1, 3 and 5 | 2 of 2: yes (5 and 62 pages) | on one page the first PDF link is a letter, not the main document |
| ECB | 2 of 2 pages: 200; the third item's link is itself a PDF (a speech) | 3,629 · 4,805 | 1 and 2 | 2 of 2: yes (8 and 23 pages) | on one press release the first PDF link belongs to another press release of the same day |
| BIS | 3 of 3: 200 | 1,436 · 2,172 · 2,411 | 0, 1 and 2 | 2 of 2: yes (8 and 56 pages) | the page is a short abstract; the substance is in the PDF |
| FSB | 2 of 2 pages: 200; the third item's link is itself a PDF | 6,925 · 8,770 | 1 and 2 | 1 of 1: yes (19 pages) | |
| Bank of England | 3 of 3: 200 | 1,750 · 1,959 · 8,573 | 0, 1 and 1 | 2 of 2: **not decided** — both files carry an encryption entry, so the check could not look inside | the two were staff working papers; the Financial Stability Report is an HTML page (not fetched) |
| SRB | 3 of 3: 200 | 4,531 · 4,698 · 19,617 | 3 on each | 2 of 2: yes (28 and 51 pages) | a speech page's first PDF link pointed at another institution's file |
| FDIC | 3 of 3: 200 (GovDelivery bulletins) | 1,151 · 1,238 · 1,753 | 0 | — | the bulletin is a short notice that links to fdic.gov; one fdic.gov letter page answered 200 with 2,876 characters and 1 PDF link (it answered 403 on 2026-12-12, [[radar-sources]]) |
| EIB | 3 of 3: 200 | 6,092 · 6,786 · 13,813 | 0 | — | |
| AIIB | 3 of 3: 200 | 5,776 · 6,505 · 7,489 | 4–6 on each | 1 of 1: yes (40 pages) | the first PDF link on every page is the same site-wide document, not the item's |
| ADB | **0 of 3: 403** | — | — | — | adb.org refuses a script, as recorded on 2026-12-12 |
| World Bank | **0 of 2: 404** | — | — | — | the two newest items of the API; the addresses the API gives answered "not found" to the script |

Sizes for the cost estimate: the 28 pages that were read hold 1,151 to 19,617 characters, 140,659 in all — about
5,000 on average.

## 3. FINMA and ESRB

- **FINMA** — `https://www.finma.ch/en/rss/news/` answered 200, `text/xml`, RSS 2.0, and the project's parser read
  **50 items, 2026-08-12 to 2026-12-14**. The newest item on the English feed had a German title (a sanctions notice,
  "Aktualisierte Sanktionsmeldung: …"); its page answered 200 with 1,434 characters of text.
  `https://www.finma.ch/en/rss/` is an HTML page about the feeds, not a feed.
- **ESRB** — `https://www.esrb.europa.eu/rss/press.html`, `/rss/pub.html` and `/rss/rss.html` answered 404. The feeds
  are listed on `https://www.esrb.europa.eu/home/html/rss.en.html`, and each answered 200 with 15 items that the
  project's parser read:
  - `https://www.esrb.europa.eu/rss/press.xml` — 2025-11-04 to 2026-11-30 (speeches and press; one item page read:
    200, 8,028 characters);
  - `https://www.esrb.europa.eu/rss/pub.rss` — 2026-02-12 to 2026-12-03 (the two newest links are PDFs; one fetched:
    200, a PDF of 7,985,192 bytes);
  - `https://www.esrb.europa.eu/rss/esrb_policy.rss` — 2025-09-14 to 2026-12-14 (the two newest links are PDFs; one
    fetched: 200, a PDF of 485,162 bytes);
  - `https://www.esrb.europa.eu/rss/nat_policy.rss` — 2026-01-05 to 2026-07-02 (not parsed with the project's parser;
    dates read from the answer).
- Not read: either institution's terms of use.

## 4. The institutions the Radar skips

- **IMF** — `https://www.imf.org/en/News/RSS` and `https://www.imf.org/en/News` both answered **403 "Access Denied"**.
  An IMF link the owner pastes will therefore not be readable by the same script.
- **IADI** — `https://www.iadi.org/en/feed/` answered 403 (a WordPress error); the home page answered 200; two article
  pages answered 200 but held 54 and 40 characters in `<main>`/`<article>` and 1,150 characters in the whole body of
  one of them — the article text was not found by the extraction.
- **EBRD** — `https://www.ebrd.com/news.html` answered 200 (redirected to `/home/news-and-events.html`); only one
  article-like link was found in the listing's HTML, and that page answered 200 with 9,936 characters of text. One
  page is not enough to call EBRD articles readable.

## 5. The topic counting and the importance rule, tried on real items

**This is not the test "on one real past month" the owner asked for.** It is a 30-day window of what the feeds
carried on one day, not a calendar month from the database, and the rules were tuned on these same items. It shows
how the rules behave and where they are weak; it does not prove them. The real test is SPEC-0019's M-003 on December
2026, at the first automatic run after 3 January 2027, on titles the owner labels.

**Period:** 2026-11-22 to 2026-12-21 (the default "last 30 days"). **Items:** the 200 of the 323 feed items dated
inside it; 191 after the same title twice within one institution is counted once (the FDIC sends one item through
several of its feeds). This is what the feeds carried today, **not** what the database holds: the World Bank and the
ECB publications feed are missing, and the EBA, EIB, ADB, FSB and ECB feeds do not reach back to 22 November.

By institution: Bank of England 48, BIS 27, FDIC 22, ADB 20, EIB 17, ECB 15, Federal Reserve 13, EBA 10, FSB 10,
SRB 5, AIIB 4.

### The rules as tried (title keywords; first match wins)

Focus topic → standard topic: Resolution, Recovery planning, Deposit insurance → 1; AI, Crypto and stablecoins,
Cyber and operational resilience, Payments and fintech → 4; Stress tests, Capital and Basel, Liquidity, Supervision →
2; Financial stability → 3. Topic 4's words are tried before topic 2's, and Financial stability before Supervision.

Left out unless very important: an enforcement action or sanction on a named person or firm; an academic paper (by
title words, or by the link's path such as `/working-paper/`); insurance; securities; AML; and a development bank's
project, loan or staff announcement (a money sign or words such as "loan", "approves", "appoints" in an ADB, EIB,
AIIB or World Bank title).

Points: kind of document — final rule, standard or policy statement 5; consultation or proposal 4; flagship report or
results 4; other report, guidance or statement 3; speech 1; statistics, minutes, appointments and other routine 0;
no kind word → by the stored category (Letter or Publication 3, Press release or News 2, Speech 1). Plus 3 for an
item in one of the four standard topics, minus 2 for none; plus 1 for topic 1; plus 3 for a focus topic the owner
picked; minus 4 for a left-out kind; minus 2 for a development bank's item outside the four topics.

### Suggestions the code would show (left-out kinds not counted)

Supervision (18) · Financial stability (16) · Capital and Basel (11) · Resolution (8) · Crypto and stablecoins (7) ·
AI (6) · Payments and fintech (5) · Cyber and operational resilience (2) · Deposit insurance (1). Stress tests,
Liquidity and Recovery planning: 0 after the left-out kinds (the one stress-test item was an insurance one).

Standard topics: Banking Supervision and Capital 31 · Fintech, AI and Cyber 21 · Financial Stability 16 · Recovery,
Resolution and Deposit Insurance 9 · none of the four 114. Left-out kinds: development bank's project or staff news
25, academic paper 8, enforcement on a named person or firm 3, insurance 2.

### The mapping, judged by reading all 191 titles

Of the 77 items given a topic, **7 are clearly wrong** (9 %): "FDIC Approves the Deposit Insurance Application for
Affirm Bank" (one firm's application, filed under Deposit insurance); "FDIC Issues CRA Examination Schedules"; two
"Supervisory Relief … Natural Disasters" letters; two Financial Policy Committee appointments (filed under Financial
stability); and the "Joint Statement of Supervisory Policy for Bank Secrecy Act Reporting" (AML, filed under
Supervision). Three more are doubtful (two BIS bulletins about AI firms' funding, filed under AI; the FDIC's
organisational changes, filed under Resolution).

Of the 114 given no topic, **4 are misses** — "The EBA proposes targeted enhancements to strengthen the efficiency of
EU authorities' cooperation", the Bank of England's response to the evaluation of its supervision of market
infrastructure, the FDIC's "Request for Information Regarding Information Technology Exams" and "FDIC Updates
Guidance Documents" — and one cannot be judged from its title at all ("Bank of England statement: Bank Sepah
International Plc"). One left-out kind was missed: "FDIC Publishes Enforcement Orders for October 2026".

**The first version of the rules was worse, and these rules were then tuned on the same items**, so the figures above
flatter them. The first version missed the period's one bank failure ("First-Citizens Bank & Trust Company …
Assumes Substantially All Deposits …", FDIC, 2026-11-28), read "The EBA consults on amendments …" as a final rule,
left out the DORA designation of critical providers because the title names ESMA, and missed "Agencies issue final
rules to modernize the regulatory capital framework" as a final rule because of the plural. A fair figure needs a
second period the rules have not seen.

### The ranking it produced (score ≥ 4, at most 3 per institution, at most 15)

| # | Star | Score | Institution | Date | Topic | Kind | Title |
|---|---|---|---|---|---|---|---|
| 1 | ★ | 9 | SRB | 2026-12-15 | 1 Resolution | final | SRB finalises operational guidance on liquidity and funding in resolution |
| 2 | ★ | 8 | Federal Reserve | 2026-12-21 | 2 Capital | final | Federal Reserve Board announces that its additional capital requirement for the largest and most complex banks will be maintained at 2026 levels … |
| 3 | ★ | 8 | EBA | 2026-12-15 | 1 Resolution | consultation | The EBA consults on amendments to RTS expanding the scope of the methodology for estimating P2R and CBR in MREL setting |
| 4 | ★ | 8 | Bank of England | 2026-12-15 | 4 Crypto | final | Final sterling-denominated systemic stablecoins policy statement and Code of Practice |
| 5 | ★ | 8 | Federal Reserve | 2026-12-10 | 2 Capital | final | Agencies issue final rules to modernize the regulatory capital framework and maintain the strength of the banking system |
| 6 | | 8 | Federal Reserve | 2026-12-01 | 4 Payments | final | Federal Reserve Board finalizes rule that will allow U.S. banks and credit unions to use intermediaries to transfer funds through the FedNow Service … |
| 7 | | 8 | SRB | 2026-11-26 | 1 Resolution | flagship | Crisis readiness and simplification at the heart of SRB's 2027 Work Programme |
| 8 | | 7 | ECB | 2026-12-21 | 2 Supervision | proposal | Eurosystem position paper outlines concrete proposals related to upcoming reform of EU prudential framework |
| 9 | | 7 | EBA | 2026-12-17 | 2 Supervision | proposal | The EBA proposes targeted simplifications to EU remuneration rules |
| 10 | | 7 | FSB | 2026-12-15 | 2 Supervision | consultation | Introductory remarks by Michelle W. Bowman at the FSB virtual outreach event on the consultation report for regulatory and supervisory modernisation |
| 11 | | 7 | FSB | 2026-12-15 | 3 Financial stability | flagship | Global Monitoring Report on Nonbank Financial Intermediation 2026 |
| 12 | | 7 | FSB | 2026-12-15 | 3 Financial stability | flagship | Global Monitoring Report on Nonbank Financial Intermediation 2026: Methodological note for report and dashboard |
| 13 | | 7 | Bank of England | 2026-11-26 | 3 Financial stability | flagship | Financial Stability Report - November 2026 |
| 14 | | 6 | EBA | 2026-12-21 | 2 Supervision | guidance | The EBA publishes a no-action letter on the transitional treatment of sovereign exposures issued in non-domestic currencies |
| 15 | | 6 | BIS | 2026-12-21 | 4 Crypto | publication | Stablecoin 101: a sectoral analysis across regulatory regimes |

Stars went to the items with 8 points or more, newest first, at most 5. Scores of all 191: one item with 9, six with
8, nine with 7, thirty-two with 6, twenty-one with 5.

### Where the rule is weak (seen in this list)

- **It reads titles, not substance.** Number 2 is an announcement that a requirement stays unchanged; the word
  pattern called it a final rule and it got a star.
- **One event takes several places.** The FSB's report and its methodological note are numbers 11 and 12, and number
  10 is a speech about a consultation, scored as the consultation.
- **Thirty-two items tie at 6 points**, and only the date orders them. Left below the line with 6 or fewer: the bank
  failure of 2026-11-28 (6), "Financial Stability in Focus: Outcomes of the FPC's review of the bank capital
  framework" (6), the Basel Committee's review of its cryptoasset standard (6) and the DORA designation of 19
  critical providers (5). A reader would probably put at least the first two above numbers 10, 12 and 14.
- **Titles alone cannot tell a paper from a policy document** unless the link says so.

So the code's score is fit to cut 191 items down to a shortlist, and not fit to choose the final 12 to 15 or the
stars alone.

## 6. When the Radar began to store items

- The Radar's table and feeds were added by commit `139d74a` (pull request 42, merged 2026-11-29 15:50 UTC). The first
  successful `ingest` run on that commit: **2026-11-29 15:51:15 UTC** (`gh run list --workflow=ingest.yml`), for BIS,
  FSB, ECB, EBA, the Federal Reserve and the Bank of England.
- SRB, FDIC, the World Bank, ADB, EIB and AIIB were added by commit `8df38fb` (pull request 82, merged 2026-12-12
  11:43 UTC). The first successful feeds run on that commit: **2026-12-12 12:05:01 UTC**.
- Nothing is ever removed: `markets.feed_items` refuses every update, delete and truncate
  (`supabase/migrations/20261129000400_spec0004_prices_news_radar.sql`), and the job stores every item a feed carries
  with no age limit (`ingest/feeds.py`, `SQL_INSERT` — a link already stored is skipped).
- Not verified (no database access): how many items are stored per institution and month, and how far back each feed
  reached on its first run. The query that answers it, read-only:

```sql
select source_id, to_char(date_trunc('month', published_at), 'YYYY-MM') as month,
       count(*) as items, min(published_at)::date as oldest, max(published_at)::date as newest
from markets.feed_items
where kind = 'radar'
group by 1, 2
order by 2, 1;
```

## 7. `pypdf`: licence, dependencies, and a test on the real PDFs (second session, about 07:20 UTC)

The owner approved the install on 2026-12-22 ("D-109: yes to pypdf. Check its licence and its dependencies, pin the
version, and test it on the real PDFs in your evidence file").

### What the primary sources say

- PyPI's record, `https://pypi.org/pypi/pypdf/json`: newest version **7.4.2**, uploaded **2026-12-19 09:25 UTC**
  (wheel `pypdf-7.4.2-py3-none-any.whl`, 441 kB, pure Python, not yanked); licence expression **BSD-3-Clause**;
  `requires_python` **>=3.10** (classifiers list 3.10 to 3.15). The six newest versions: 7.2.0 (2026-11-26), 7.3.0
  (12-06), 7.3.1 (12-08), 7.4.0 (12-14), 7.4.1 (12-17), 7.4.2 (12-19).
- Required packages: one, `typing_extensions>=4.0`, and only for Python below 3.11. On the project's Python 3.12
  (local 3.12.10; CI `python-version: "3.12"`) **nothing is required**. Optional extras, none taken: `crypto`
  (cryptography>=43), `cryptodome` (pycryptodome), `image` (pillow), `brotli`, `fonts` (fonttools), `rtl-text`
  (arabic-reshaper, python-bidi), `full`, and the developers' `dev` and `docs`.
- The licence file, `https://raw.githubusercontent.com/py-pdf/pypdf/7.4.2/LICENSE`: the three-clause BSD text
  ("Redistribution and use in source and binary forms, with or without modification, are permitted provided …"),
  copyright 2006–2008 Mathieu Fenniak and contributors.
- The install: a dry run first ("Would install pypdf-7.4.2" and nothing else), then
  `{venv_python} -m pip install pypdf==7.4.2` — "Successfully installed pypdf-7.4.2"; `pip check`: "No broken
  requirements found". The line `pypdf==7.4.2` is in `ingest/requirements.txt`, in the file's own format (exact
  versions, no hashes).

### The test

Each PDF named in §2 and §3 was fetched again with the job's User-Agent, and its text taken out page by page with
`pypdf.PdfReader(...).pages[i].extract_text()` by a script kept outside the repository. For the ESRB the two newest
PDF links of the publications feed and of the policy feed were taken. "Characters" is all pages, with runs of white
space made one space. "Title words on pages 1–2" is whether words of the document's own title or issuer, chosen
before the run, stand in the text of the first two pages. "Ordinary words" is the share of space-separated pieces
that are plain words — low where the file is tables or charts. Seconds are for the whole file, on the owner's
machine.

| Institution | Document | Size (bytes) | Pages | Characters | First 5 pages | First 10 pages | Title words on pages 1–2 | Ordinary words | Seconds | Failure |
|---|---|---|---|---|---|---|---|---|---|---|
| Federal Reserve | letter with the release of 2026-12-21 (`bcreg20261221a1.pdf`) | 244,869 | 2 | 4,571 | 4,571 | 4,571 | yes | 87 % | 0.09 | none |
| Federal Reserve | staff memo with the release of 2026-12-17 (`bcreg20261217a1.pdf`) | 262,640 | 10 | 17,607 | 9,311 | 17,607 | yes | 90 % | 0.17 | none |
| EBA | Opinion on the transitional treatment of Article 500a CRR | 187,158 | 5 | 13,815 | 13,815 | 13,815 | yes | 88 % | 0.08 | none |
| EBA | Risk Dashboard Q3 2026 | 3,593,900 | 46 | 171,454 | 7,218 | 14,138 | yes | 35 % | 2.36 | none — mostly tables; the first page's text also holds a stray line from an older report's template |
| ECB | Eurosystem position paper on reforms (`ecb.eurosystem_positionpaper_on_reforms202612.en.pdf`) | 201,900 | 8 | 23,902 | 17,006 | 23,902 | yes | 92 % | 0.23 | none |
| ECB | speech slides of 2026-12-21, the item's own link (`ecb.sp261221~52c73f342b.en.pdf`) | 1,502,899 | 23 | 31,748 | 5,094 | 11,391 | yes | 71 % | 0.73 | none |
| BIS | BIS Papers No 179, Stablecoin 101 | 815,100 | 56 | 199,882 | 11,335 | 30,530 | yes | 88 % | 1.73 | none |
| BIS | BIS Bulletin No 145 | 741,574 | 8 | 21,187 | 11,138 | 21,187 | yes | 88 % | 0.24 | none |
| FSB | Global Monitoring Report on NBFI 2026: Methodological note (`P151226-2.pdf`) | 598,973 | 19 | 44,174 | 8,744 | 21,594 | yes | 90 % | 0.34 | none |
| SRB | Operational guidance on liquidity and funding in resolution | 1,085,092 | 51 | 119,392 | 3,430 | 13,712 | yes | 93 % | 1.04 | none |
| SRB | MREL dashboard H1 2026 | 1,275,953 | 28 | 31,027 | 3,200 | 9,584 | yes | 60 % | 0.42 | none |
| AIIB | Climate Action Plan (the site-wide file every page links; dated September 2023) | 7,298,477 | 40 | 109,791 | 5,950 | 16,688 | yes | 93 % | 0.53 | none |
| Bank of England | Staff Working Paper No. 1,223 | 1,436,590 | 122 | 314,598 | 13,024 | 27,444 | yes | 77 % | 2.22 | none — the file is marked encrypted; it opened with the empty password |
| Bank of England | Staff Working Paper No. 1,222 | 4,785,262 | 48 | 75,881 | 9,759 | 20,968 | yes | 87 % | 1.19 | none — marked encrypted; opened with the empty password |
| ESRB | risk dashboard (`esrb.risk_dashboard_external_261203~36336b3265.en.pdf`) | 7,985,192 | 54 | 23,477 | 8,219 | 9,548 | yes | 79 % | 0.35 | none |
| ESRB | Working Paper 156 (`esrb.wp156.en.pdf`) | 1,389,406 | 65 | 184,840 | 12,554 | 28,020 | yes | 84 % | 1.06 | none |
| ESRB | response letter of 2026-12-14 (`ESRB.response261214~d639e733e8.en.pdf`) | 485,162 | 15 | 52,926 | 16,842 | 37,068 | yes | 93 % | 0.46 | none |
| ESRB | opinion of 2026-12-18 (`esrb.opinion261218~d36c4a2a1f.en.pdf`) | 234,768 | 3 | 6,828 | 6,828 | 6,828 | yes | 83 % | 0.06 | none |

**18 files, 18 read: no exception, no page without text, none a scan.** In all 1,447,100 characters; the middle
value is 37,961; 16 of the 18 are longer than 12,000 characters.

What this does and does not show:

- The page counts are `pypdf`'s. §2's counts came from a rough search for page marks in the raw bytes and differ for
  one file (the EBA dashboard: 62 there, 46 here).
- The two Bank of England files, "not decided" in §2, are readable: `is_encrypted` is true and `decrypt("")` returned
  1 (the user password is empty). No package beyond `pypdf` was needed. A file protected with an AES cipher would
  need the `crypto` extra, which is not installed; none of the 18 was such a file, so that refusal was not seen.
- "Readable" was judged by title words on the first pages and by the share of ordinary words — not by comparing
  figures with the document. Tables come out as runs of numbers without their column labels.
- Not tested: a scanned PDF, a PDF with a real password, a damaged file, `pypdf` on a Linux runner.
