---
id: SPEC-0021
type: spec
title: News → Investing — deals, banks and funds, markets and large companies from free outlets, moved out of Global
status: approved
created: 2026-12-22
updated: 2026-12-22
intent: "[[intent]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
related:
  - "[[investing-news-sources]]"
  - "[[news-and-radar-sources]]"
  - "[[SPEC-0004-prices-news-radar]]"
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[SPEC-0013-news-radar-redesign]]"
---

# SPEC-0021: News → Investing

## 1. Problem and goal

News → Global mixes two kinds of reading: the world economy (central banks, trade, geopolitics) and the stories an
investor follows — deals, banks and funds, market moves, large companies. The owner wants the second kind in a tab of
its own, "Investing" (owner, 2026-12-22): "Financial Times type stories: deals, M&A and IPOs; banks, private equity,
private credit and hedge funds; markets and why they move; large companies' main stories. Only free outlets whose
articles open without a subscription: no FT, Bloomberg or WSJ. No 'buy these stocks' articles and no ETF tips. Move
the Markets and Companies topics from Global to Investing, so that nothing appears twice; Global keeps the world
economy, central banks, trade and geopolitics." The tab is not yet in `intent.md`; §10 lists the lines intent 0.8 has
to change. It keeps G3, G4, G6, G8 and G9 true for the new tab. The source check, the terms and the rule's test on
real titles are in [[investing-news-sources]].

**"Nothing appears twice" across all tabs.** A Finnhub headline about AI shows today in the AI tab *and* in Global
(SPEC-0013 REQ-1308), and would show in the AI tab and Investing. The owner decided on 2026-12-22: "AI headlines
appear in the AI tab only." So the words hold across all tabs, not only between Global and Investing.

**What the owner asked for and what the agent proposes.** The owner asked for: the tab, its four subjects, free and
open outlets only, no tips, moving the Markets and Companies topics, nothing twice. Everything else below is marked
*(proposal)* with its default, and the owner may change each without changing the rest.

## 2. Users and scenarios

1. The owner opens News → Investing in the morning and reads, newest first, which company is being bought, which fund
   raised money and why the market fell — each a headline that opens on the publisher's site without a subscription.
2. The owner opens News → Global and finds central banks, trade and the world economy; no headline is in both tabs.
3. The owner taps the chip "Deals & IPOs" and sees only those; the count on each chip matches the list.
4. An invited viewer opens News: every source of Global and of Investing is owner-only, so they get no headline of
   either (§4.2).
5. A bad day: one outlet's feed answers an error for a day. The other outlets' headlines still arrive, the failed
   outlet is recorded as failed, and the page shows when it was last updated.
6. A bad day: a feed carries an advice piece on what to buy. It is stored, it is shown in no tab, and it is counted in
   the "left out" line.

## 3. Scope

- **In:** a fourth News tab, Investing; one rule that sends each stored Finnhub headline to Global, to Investing or
  to neither; six new feeds from free outlets, the rows 1–6 of §4.1 the owner said yes to on 2026-12-22 (rows 7 and
  8, TechCrunch — Venture and Crunchbase News, are not added: the owner said no); four kinds of story as chips; the rule
  that leaves advice out; one card per story where the link or the title is the same.
- **Out:** the menu itself — the five sections, News' place in it and hiding a tab that is empty for a viewer are
  SPEC-0018's step A, written in parallel (named without a link because it is a draft on another branch); any AI
  judging, summarising or scoring of the new feeds' headlines; article text, summaries or pictures from the new
  feeds; the Financial Times, Bloomberg, The Wall Street Journal and any outlet behind a subscription; company pages
  and the later "Companies" section; the Georgia tab; the Digest.
- **Depends on the new menu.** Under SPEC-0018's menu the tab is News → Investing, between Global and AI. If this is
  built first, Investing is one more entry in today's News switch on `/markets/news` (Global · Investing · AI ·
  Georgia, address `?region=investing`), and moves with the page when the menu arrives.
- **What moves out of Global, and that Global shrinks.** Today Global is every stored Finnhub headline under four
  topics: Economy & policy, Markets, Companies, Other. After this spec Global shows two — **Economy & policy** and
  **Other**. Investing takes: (a) every headline whose topic today is **Markets** or **Companies** — the owner's
  words; (b) a headline today under Economy & policy that tells a market move — the owner's "markets and why they
  move"; (c) *(proposal)* a headline today under Economy & policy or Other that names a deal, a bank or a fund.
  No feed moves: Finnhub stays the source of Global; the new feeds feed Investing only. **Global loses more than it
  hands over:** a moved headline that matches the left-out rule (advice and the like, REQ-2105) is shown in neither
  tab. Such headlines show in Global today; after this spec they are only counted, in a line the owner sees under
  both lists. Nothing stored is changed or removed.
- **AI headlines** (owner, 2026-12-22: "AI headlines appear in the AI tab only"). A Finnhub headline that the AI
  rule matches shows in the AI tab only — it leaves Global too, and is not shown in Investing (REQ-2102).
- **What this changes in approved specs** (they are not edited; approving this spec approves these changes):
  - [[SPEC-0013-news-radar-redesign]] — REQ-1308 made AI the third region; News now has four, in the order Global,
    Investing, AI, Georgia. By the owner's decision of 2026-12-22, REQ-1308's Finnhub headlines about AI show in the
    AI tab only, no longer in Global as well. REQ-1309's "parser test on a saved real response": for the new feeds the saved
    response keeps the feed's real structure, with titles and links replaced by invented ones (REQ-2103).
  - [[SPEC-0004-prices-news-radar]] — REQ-406 (News = Finnhub general market news): Global shows the Finnhub
    headlines that REQ-2102 leaves it; the topics Markets and Companies leave Global.
  - [[SPEC-0008-ai-digest-and-news-sentiment]] — unchanged: the Digest keeps reading Finnhub's stored headlines
    wherever they are shown; it never reads the new feeds (REQ-2108).

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2101 | **The tab.** News has a tab "Investing" between Global and AI. It lists headlines newest first with the same card (title, publisher, date, link to the publisher's site), the same 10-a-page pager, "Updated" line and donut as the other tabs. *(Proposal)* its chips are four kinds — **Deals & IPOs**, **Banks & funds**, **Markets**, **Company news** — each with its count; every shown item has exactly one kind. The fourth chip is not called "Companies" because the owner's later sixth section has that name. It works at 375 px and 1440 px, light and dark. | G8 | must |
| REQ-2102 | **The one rule, and one tab per headline.** A title is judged by keyword rules tried in this one order, and the first that matches decides: **(1)** deal words → Investing, Deals & IPOs; **(2)** bank and fund words → Investing, Banks & funds; **(3)** on a specialist feed only: every remaining item → Investing, as Markets when today's Markets rule matches, otherwise as Banks & funds; **(4)** a market-move title — a market word (stocks, shares, an index, bonds, yields, a currency, oil, gold, "market") together with a move word (rises, falls, jumps, slumps, rally, sell-off, record high and the like) → Investing, Markets, also when it names a central bank; **(5)** today's Economy & policy rule → Global; **(6)** today's Markets rule → Investing, Markets; **(7)** today's Companies rule → Investing, Company news; **(8)** anything else → Global as "Other" for Finnhub, and not shown for a general new feed. Then: an item bound for Investing that matches the left-out rule (REQ-2105) is shown in neither tab. A Finnhub headline that the AI rule of SPEC-0013 REQ-1308 matches shows in the AI tab only, in neither Global nor Investing (owner, 2026-12-22). So each stored Finnhub headline is in exactly one of Global, Investing, the AI tab or left out, and Global's chips are Economy & policy and Other only. Steps 1 and 2 standing before step 5 is a *proposal* (default: as written; the other choice is that only today's Markets and Companies topics and step 4 move). The split is made when the page is drawn, as topics are today; nothing stored is changed. | G9, G8 | must |
| REQ-2103 | **New feeds.** Each of the six feeds the owner said yes to on 2026-12-22 (§4.1 rows 1–6) is read by the two-hourly feeds job and stored like every News item: the five facts only (title, link, publisher, category, date — SPEC-0004 REQ-404), one source record per outlet with its terms address, owner-only. A second run of the same answer stores nothing new (G3). Each feed has a parser test on a saved response that keeps the real structure with invented titles and links — no real headline enters the public repository. Semafor's feed is read for its category "Business" only. Rows 7 and 8 of §4.1 (TechCrunch — Venture, Crunchbase News) are not read: the owner said no on 2026-12-22. | G3, G9 | must |
| REQ-2104 | **The word lists.** The rule of REQ-2102 uses keyword lists only, no model; the lists are in [[investing-news-sources]] *(proposal: the exact words)* and live in one file the site and its tests read. "Central bank", "World Bank", "Bank of England" and "trade deal" are not bank or deal words. Which feed is *specialist* (its whole subject is deals, banks or funds) and which is *general* is the last column of §4.1; Finnhub is general. | G8 | must |
| REQ-2105 | **What is left out.** The owner's words: no "buy these stocks" articles and no ETF tips. *(Proposal: the exact sorts and words)* not shown in Investing, from any feed: advice and tips on what to buy, sell or hold — stock picks, ETF tips, "how to" pieces, lists of stocks, "your portfolio" pieces; lifestyle and personal finance (the existing rule, D-041); events, awards and house notices; betting-market odds; staff moves. A left-out item stays stored. *(Proposal)* under the list of Investing **and of Global** the owner sees one line with how many headlines of the last 7 days were left out. | G8 | must |
| REQ-2106 | **One card per story, as far as a rule can tell** *(proposal; the project does this for Georgia's news today)*. One stored item per link, as today. In Investing, when two items have the same title after lower-casing and removing punctuation and the publisher's name, only the older is shown. The same story under two different titles is shown twice; this spec does not try to detect it. | G3 | must |
| REQ-2107 | **Who sees what** (§4.2). The owner sees everything. Every source of Global and of Investing — Finnhub and each new feed — is owner-only, so a viewer receives no headline of either tab, by the database's rule and not by the page's (G9). For each tab the site can tell whether it is empty for the signed-in person; SPEC-0018's menu uses that to hide the tab. | G9 | must |
| REQ-2108 | **Failure and AI.** A feed that fails does not stop the others or the job; it is recorded as failed and the tab shows the time of the newest successful run (G4). Opening the tab calls no outside service (G6). No headline of a new feed is given to an AI model — not to the Digest, its sentiment scores, the newsletter or the weekly. | G4, G6 | must |

### 4.1 The feeds — what was seen, and what the terms say

All were fetched on 2026-12-22 and answered from a GitHub runner the same day. "Per week" is the feed's item count
divided by the days it covered. **The open-article check is thin:** two articles per feed, fetched by a script, read
by one reader; it does not show that every article opens, nor that an outlet does not meter a reader after a few.
No terms page read grants a right to reuse headlines. The owner's precedents of 2026-12-22 for country news are
applied: an outlet whose terms say personal use is taken as "owner-only headlines with a link, for my personal use",
and an outlet is "owner only where terms are not found". Every accepted row is: owner-only, title and link only,
never given to any AI model, never shown to a viewer. **The owner's decision of 2026-12-22, made with the words
quoted beside each row: "yes to rows 1 to 6, no to rows 7 and 8."**

**Accepted by the owner on 2026-12-22 (rows 1–6)** — rows 3 and 6 owner only, their terms not being found; rows 4
and 5 owner only, for personal use:

| # | Outlet — feed | Address | Per week (seen) | Two articles fetched | Terms, as read | Kind |
|---|---|---|---|---|---|---|
| 1 | CNBC — Finance | `https://www.cnbc.com/id/10000664/device/rss/rss.html` | about 16 | both opened, full text | <https://www.cnbc.com/terms/>. Found: "You may not scrape, repackage, reproduce, republish, recirculate", in the parts about streams, the Investing Club and CNBC Pro. Not found: any sentence about the free feeds or their headlines; CNBC lists the feeds for readers at <https://www.cnbc.com/rss-feeds/>. | general |
| 2 | CNBC — Business News | `https://www.cnbc.com/id/10001147/device/rss/rss.html` | about 22 | both opened, full text | as row 1 | general |
| 3 | Semafor — category "Business" | `https://www.semafor.com/rss.xml` | about 22 | both opened, short pieces | **terms not found** (three guessed addresses answered 404; the home page links none) | general |
| 4 | Private Equity Wire | `https://privateequitywire.com/feed/` | about 51 | both opened, short pieces | <https://privateequitywire.com/terms-conditions>: "use the Service strictly for personal purpose"; "shall not recompile, disassemble, copy, modify, distribute, transmit, display" | specialist |
| 5 | Hedgeweek | `https://hedgeweek.com/feed/` | about 54 | both opened, full text | <https://hedgeweek.com/terms-conditions>: the same publisher's same words — "strictly for personal purpose"; "shall not recompile, disassemble, copy, modify, distribute, transmit, display" | specialist |
| 6 | Alternative Credit Investor | `https://alternativecreditinvestor.com/feed/` | about 21 | both opened, full text | **terms not found** (two guessed addresses answered 404; the home page links none) | specialist |

**Not added — the owner said no on 2026-12-22 (rows 7 and 8)** — their terms bar automated tools:

| # | Outlet — feed | Address | Per week (seen) | Two articles fetched | Terms, as read | Kind |
|---|---|---|---|---|---|---|
| 7 | TechCrunch — Venture | `https://techcrunch.com/category/venture/feed/` | about 4 | both opened, full text | <https://techcrunch.com/terms-of-service/>: "solely for your personal noncommercial use"; forbids "“robots,” “spiders,” “scrapers,” or similar technologies, to monitor, extract data from, copy" | specialist |
| 8 | Crunchbase News | `https://news.crunchbase.com/feed/` | about 7 | both opened, full text | <https://about.crunchbase.com/terms-of-service/>: forbids one who "“Crawls,” “scrapes,” or “spiders” any page, data"; forbids training models on the content | specialist |

**Not proposed:** Banking Dive — one of its two articles answered 403, so it fails "articles open without a
subscription" as far as this check can tell, and its publisher's terms bar any "robot, spider or other automatic
device". CNBC's "Investing" feed — half of it is advice, the tips the owner does not want. CNBC's "Economy" feed —
Global's subject. The BBC's and The Guardian's business feeds — 2 and 4 fitting items in 30, and their terms bar
taking feed data without permission. MarketWatch, Axios, Fortune, Business Insider, Nikkei Asia and Seeking Alpha —
articles refused or flagged as not free. Institutional Investor — its articles were not checked. Reuters, Yahoo
Finance, Investopedia, Morningstar, AP, Finextra, American Banker and PE Hub — no feed found.

### 4.2 What a viewer sees

| | Global | Investing |
|---|---|---|
| **Today** | No headline: Finnhub is owner-only, the database returns the viewer no row, and the page shows its empty line, "No news has been loaded yet." (read in `web/app/markets/news/page.tsx`; not run as a viewer in this phase). | The tab does not exist. |
| **After this spec, before SPEC-0018's menu** | The same empty line; no "left out" count. | The tab is in the switch; opening it shows the same empty line, no chips, no donut, no "left out" count. |
| **After SPEC-0018's menu** | Both tabs are empty for a viewer, so by the owner's menu rule neither is shown to them. Hiding is the menu's job (SPEC-0018 step A); this spec supplies the answer "empty for this person" (REQ-2107). | as Global |

## 5. Acceptance criteria

All test data are invented headlines written for the tests; no real headline is in the repository.

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2101 | Given stored Investing items, when the owner opens the tab at 375 px and at 1440 px, light and dark, then the list, four chips with counts, the pager and the "Updated" line show, the page never scrolls sideways and has no accessibility violation. | You open News → Investing on your phone and see the headlines and four chips. | e2e: `web/e2e/news-radar.spec.ts` (gate `e2e`) |
| AC-2102 | Given a table of invented titles with at least two for each of the eight steps of REQ-2102 — among them a market move that names a central bank (→ Investing), a central-bank title with no market-move word (→ Global), and each "not a bank / not a deal" phrase of REQ-2104 — when the rule runs for Finnhub, for a general feed and for a specialist feed, then each title gets the tab and kind the table expects; in particular a specialist feed's title that matches no word is shown under Banks & funds, and a general feed's is not shown. The test proves the order of the steps, not that the words suit real news — that is M-001. | You tap a chip and the list holds only that kind. | unit: `web/tests/news-investing.test.ts` (gate `unit`) |
| AC-2103 | Given the same table as stored Finnhub headlines, when Global and Investing are drawn, then every headline is in exactly one of Global, Investing or left out, none is in two, and Global's chips are Economy & policy and Other only; and given a Finnhub headline the AI rule matches, then it is shown in the AI tab and in neither Global nor Investing. | You see no headline in both tabs. | unit as AC-2102; e2e as AC-2101 |
| AC-2104 | Given the saved response of each of the six accepted feeds (§4.1 rows 1–6), when the job parses and stores it twice, then only the five facts are stored, the second run adds no row, and the source is owner-only; and the job's feed list holds those six and neither TechCrunch nor Crunchbase. | Not visible on screen — a test proves it. | `tests/test_investing_feeds_parse.py` (gate `unit`); `tests/db/` source-flag test (CI) |
| AC-2105 | Given titles of each left-out sort of REQ-2105, some from Finnhub, when Global and Investing are drawn for the owner, then none is shown in either, each is still stored, and the line under both lists counts them. | You see "N left out as advice, events or notices in the last 7 days" under Investing and under Global. | unit as AC-2102; e2e as AC-2101 |
| AC-2106 | Given two items with one title from two feeds, and one link offered twice, when the tab is drawn, then one card shows for each. | You do not see the same title twice. | unit as AC-2102; `tests/test_investing_feeds_parse.py` |
| AC-2107 | Given a signed-in viewer, when they ask the database directly for News items, then 0 rows come from Finnhub or any new feed. | Not visible on screen — a test proves it. | `tests/db/` viewer test (CI, as G9's) |
| AC-2108 | Given a signed-in viewer before the new menu, when they open Global and Investing, then each shows the empty line and no headline, chip, donut or "left out" count. | Signed in as a viewer you see "No news has been loaded yet." on both. | e2e viewer case in `web/e2e/news-radar.spec.ts` |
| AC-2109 | Given a viewer and given the owner, when the site is asked whether Global and Investing are empty for that person, then it answers "empty" for the viewer and "not empty" for the owner with stored items. Hiding the tab with that answer is proven in SPEC-0018, not here. | Not visible on screen until the new menu — a test proves it. | unit: `web/tests/news-investing.test.ts` |
| AC-2110 | Given one feed answers an error, when the job runs, then the other feeds' items are stored, the failed one has a failed run record and the job does not fail; and given new-feed items are stored, when the Digest's input is built, then none of them is in the text given to the model. | The tab still shows the other outlets, with its "Updated" time. | `tests/test_investing_feeds_parse.py`; `tests/test_digest_facts.py` |
| AC-2111 | Given an old address of Global with a topic that has left it (`?c=Markets` or `?c=Companies`), when it is opened, then Global opens with all its headlines and no error. | An old bookmark still opens News. | unit as AC-2102; e2e as AC-2101 |

## 6. Success measures and evals

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-001 | Of the headlines shown in Investing during one week, the share the owner does **not** mark as wrong — in all, and for each of the six accepted feeds and Finnhub | at least 80 % in all; a feed under 80 % is struck or its rule changed | the owner reads one week and marks wrong items; the marks become invented-title test cases of the same shape | once after the build, before `/approve live`; again after any rule change |
| M-002 | Advice or tip headlines shown in Investing in that week | at most 2 in 100 shown | the same reading | the same |
| M-003 | Headlines shown in both Global and Investing | 0 | AC-2103 in the `unit` gate | every change |
| M-004 | Rule table (steps, kinds, left-out, not-a-bank phrases) passing | 100 % | AC-2102 and AC-2105 in the `unit` gate | every change |

**The agent's own test, and its weak spots** ([[investing-news-sources]]). 290 real titles from 12 feeds, judged yes
or no by one reader — the agent — from the title only; the rule's staff-move words were added after seeing the first
run, so every figure but the first is measured on the sample the rule was tuned on. This is a starting figure, not
M-001: only the owner's week decides.

| Set | Titles | Rightly shown | Rightly left out | Wrong hits | Misses | Shown that are right | Wanted that are shown |
|---|---|---|---|---|---|---|---|
| All 12 feeds fetched, first run, untuned | 290 | 127 | 109 | 39 | 15 | 77 % | 89 % |
| All 12 feeds fetched, final rule | 290 | 125 | 117 | 31 | 17 | 80 % | 88 % |
| **The 6 accepted feeds** (rows 1–6), final rule | 160 | 88 | 53 | 6 | 13 | 94 % | 87 % |
| The 6 accepted and the 2 the owner said no to (rows 7 and 8, not added) | 190 | 105 | 53 | 19 | 13 | 85 % | 89 % |

- **Feeds under the 80 % measure:** TechCrunch Venture (55 % of shown right) and Crunchbase News (60 %) — on a
  specialist feed everything is shown, and these two carry many interviews and forecasts; the owner said no to both
  on 2026-12-22, so neither is added. Of the accepted six none is
  under 80 % for what is shown (Hedgeweek is lowest, 83 %), but the two CNBC feeds miss much: only 62 % (Business
  News) and 70 % (Finance) of the wanted items are shown.
- **Kinds, on the six accepted feeds:** Deals & IPOs 27 of 29 wanted shown, 24 under the right chip; Banks & funds 38
  of 40, 26 under the right chip; **Markets 13 of 16, only 4 under the right chip; Company news 10 of 16, 6 under the
  right chip.** The two kinds the owner named last — markets and large companies' main stories — are the weak ones:
  a company's main story often has none of the listed words, and a market story about a bank or a fund lands under
  another chip.
- **The market-move step (REQ-2102 step 4)** changed no title's tab in this sample: its feeds hold almost no title
  where a market move and a central bank meet. Its effect is on Finnhub's headlines, which could not be read here —
  so that step is **not tested on real titles**.
- Of 15 titles the reader marked as tips or lifestyle, the rule left out 14.

No AI writes or judges anything here, so no eval set is needed.

## 7. Non-functional requirements

- **Speed and cost:** no new service and no AI call; six more feed requests every two hours; the page
  JavaScript budget of the `e2e` gate is not raised. Private Equity Wire and Hedgeweek carry about 50 items a week
  each: if they crowd the list, each is capped at its newest items per run, as Netgazeti is.
- **Security:** a feed is outside text — parsed as data with the existing limits (size, no entity expansion, https
  links only); a title is shown as text, never as markup. Viewer access is decided by the database (ADR-0101).
- **Accessibility and phone:** chips at least 44 px high on a phone; a kind's colour is never the only cue (G8).
- **Language:** English, en-US formats.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| No terms page read grants reuse of headlines; two say "strictly for personal purpose" and forbid to "copy … display"; two were not found | An outlet may object to its feed being read | The owner accepted rows 1–6 knowingly and said no to rows 7 and 8, whose terms bar automated tools (2026-12-22, §4.1); owner-only, title and link only, never to an AI, a few requests a day; an outlet is dropped by removing one list entry |
| The split of Global and the market-move step were not tested on Finnhub's own stored titles (no database access in this phase) | Global may be left thin, or with "Other" as its largest group | The plan's first task counts the split on stored titles, locally, and reports the counts only; M-001's week covers both tabs |
| Global shrinks: moved headlines that match the left-out rule are shown nowhere | The owner may miss something Global shows today | The count line under both lists (REQ-2105); nothing stored is removed, so a rule change brings them back |
| Keyword rules misjudge, most on Markets and Company news (§6) | Noise and gaps; a story under the wrong chip | The wrong items the owner marks become test cases; an AI filter only by a later spec, as intent §4 says for Georgia's filter |
| The open-article check is two scripted fetches per feed | An outlet may meter or refuse readers | M-001: a headline that does not open is marked wrong and the outlet is struck |
| A feed answers an error to GitHub's runners later | That outlet goes stale | G4: the others continue; the failed run is recorded |

## 9. Open questions

None remain. The owner answered both on 2026-12-22: AI headlines appear in the AI tab only (§3, REQ-2102), and the
feeds are yes to rows 1 to 6 and no to rows 7 and 8 (§4.1).

## 10. What intent 0.8 has to change (intent.md is not edited here)

- Line 32, quoted: "- **News** — ორი ნაკადი: Markets და Georgia. Georgia-ში მხოლოდ ეკონომიკა/ფინანსები (NBG, ბანკები,
  ლარი, ბიუჯეტი, ინფლაცია); რეკლამა, ძველი და არარელევანტური ამბები გაიფილტროს. ყოველ ამბავს ნამდვილი წყარო და
  თარიღი." — the line stays as approved; a new dated English line is added in §1: "**News has four tabs: Global,
  Investing, AI, Georgia.** Investing holds deals, M&A and IPOs; banks, private equity, private credit and hedge
  funds; markets and why they move; large companies' main stories — from free outlets whose articles open without a
  subscription, with no stock-picking and no ETF tips. Global keeps the world economy, central banks, trade and
  geopolitics. A headline appears in one tab only. — **owner**, 2026-12-22".
- Line 128, quoted: "- News — Markets: Finnhub. Georgia: პირდაპირი RSS ქართული ეკონომიკური გამოცემების ინგლისურენოვანი
  ვერსიებიდან და NBG-ის ინგლისურენოვანი პრეს-რელიზებიდან (ზუსტი სია და თითოს ToS — ეტაპ 2-ზე); Google News RSS —
  მხოლოდ თუ პირდაპირი წყარო არ არსებობს და ბმული ნამდვილ სტატიამდე იხსნება. ყოველ ამბავს წყაროდ ის გამოცემა აწერია,
  რომლის ბმულიც არის. (**მფლობელი (დაეთანხმა რეკომენდაციას)**, 2026-11-14)" — a new line is added under §5's
  sources: "News — Investing: Finnhub's headlines on markets and companies, and the free feeds the owner accepted in
  SPEC-0021 §4.1 (rows 1–6), each owner-only, title and link only, never given to an AI model; no FT, Bloomberg or WSJ. —
  **owner**, 2026-12-22".
- Line 176 ("1. **Phase 1 — what stays under Markets.** …") names News under Markets; the new menu changes it, and
  that line belongs to SPEC-0018's list, not to this spec.

## Change history

- 2026-12-22 — first version, from the owner's decisions of 2026-12-22 and the source check of the same day
  ([[investing-news-sources]]).
- 2026-12-22 — after one spec review (needs-changes): one rule order, stated once (REQ-2102); a market-move step
  before the Economy & policy rule, so "why the market moved" goes to Investing; what a viewer sees, state by state
  (§4.2) with criteria; terms and the thin article check stated in §4.1 with one yes or no per feed (§9.1); Banking
  Dive no longer proposed; TechCrunch and Crunchbase only on an explicit yes; AI headlines in two tabs named, with
  the default "AI tab only"; Global's shrinking said plainly, with the count line under Global too; the agent's
  proposals marked; the chip "Company news"; the test's weak spots and the totals on the proposed feeds in §6. These
  fixes were not reviewed again.
- 2026-12-22 — the owner's answers to §9, written in: AI headlines appear in the AI tab only (§1, §3, REQ-2102,
  AC-2103); feeds — yes to rows 1 to 6, no to rows 7 and 8, so TechCrunch — Venture and Crunchbase News are not
  added (§3, REQ-2103, §4.1, AC-2104, M-001, §6, §7, §8). §9 holds no open question; the per-feed table that was
  §9.1 is removed, its content being §4.1. Not reviewed again.
