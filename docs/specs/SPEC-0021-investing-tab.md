---
id: SPEC-0021
type: spec
title: News → Investing — deals, banks and funds, markets and large companies from free outlets, moved out of Global
status: draft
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
the Markets and Companies topics from Global to Investing, so that nothing appears twice." The tab is not yet in
`intent.md`; §10 lists the lines intent 0.8 has to change. It keeps G3, G4, G6, G8 and G9 true for the new tab. The
source check, the terms and the rule's test on real titles are in [[investing-news-sources]]; this spec only links
to them.

## 2. Users and scenarios

1. The owner opens News → Investing in the morning and reads, newest first, which company is being bought, which fund
   raised money and why the market fell — each a headline that opens on the publisher's site without a subscription.
2. The owner opens News → Global and finds central banks, trade and the world economy only; no headline is in both
   tabs.
3. The owner taps the chip "Deals & IPOs" and sees only those; the count on each chip matches the list.
4. An invited viewer opens News: every source of the Investing tab is owner-only, so they see no Investing headline.
5. A bad day: one outlet's feed answers an error for a day. The other outlets' headlines still arrive, the failed
   outlet is recorded as failed, and the page shows when it was last updated.
6. A bad day: a feed carries an advice piece ("what to buy now"). It is stored, but it is not shown in Investing nor
   in Global.

## 3. Scope

- **In:** a fourth News tab, Investing; the rule that sends each stored Finnhub headline to Global, to Investing or to
  neither; new feeds from free outlets, each proposed separately in §4.1; four kinds of story as chips; the rule that
  leaves advice out; one card per story where the link or the title is the same.
- **Out:** the menu itself — the five sections and News' place in it are SPEC-0018's step A, written in parallel
  (named without a link because it is a draft on another branch); any AI judging, summarising or scoring of the new feeds'
  headlines; article text, summaries or pictures from the new feeds; the Financial Times, Bloomberg, The Wall Street
  Journal and any outlet behind a subscription; company pages and the later "Companies" section; any change to the
  AI and Georgia tabs or to the Digest.
- **Depends on the new menu.** Under SPEC-0018's menu the tab is News → Investing, between Global and AI. If this is
  built first, Investing is one more entry in today's News switch on `/markets/news` (Global · Investing · AI ·
  Georgia, address `?region=investing`), and moves with the page when the menu arrives.
- **What moves out of Global.** Today Global is every stored Finnhub headline under four topics: Economy & policy,
  Markets, Companies, Other. After this spec Global shows two — **Economy & policy** and **Other** — and Investing
  takes (a) every headline whose topic today is **Markets** or **Companies**, and (b) the headlines today under
  Economy & policy or Other that name a deal, a bank or a fund (REQ-2102). No feed moves: Finnhub stays the source of
  Global; the new feeds feed Investing only.
- **What this changes in approved specs** (they are not edited; approving this spec approves these changes):
  - [[SPEC-0013-news-radar-redesign]] — REQ-1308 made AI the third region; News now has four, in the order Global,
    Investing, AI, Georgia. REQ-1309's "parser test on a saved real response": for the new feeds the saved response
    keeps the feed's real structure, with titles and links replaced by invented ones (REQ-2103).
  - [[SPEC-0004-prices-news-radar]] — REQ-406 (News = Finnhub general market news): Global shows the Finnhub
    headlines that are not Investing's; the topics Markets and Companies leave Global.
  - [[SPEC-0008-ai-digest-and-news-sentiment]] — unchanged: the Digest keeps reading Finnhub's stored headlines
    wherever they are shown; it never reads the new feeds (REQ-2108).

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2101 | **The tab.** News has a tab "Investing" between Global and AI. It lists headlines newest first with the same card (title, publisher, date, link to the publisher's site), the same 10-a-page pager, "Updated" line and donut as the other tabs. Its chips are four kinds — **Deals & IPOs**, **Banks & funds**, **Markets**, **Companies** — each with its count; every shown item has exactly one kind. It works at 375 px and 1440 px, light and dark. | G8 | must |
| REQ-2102 | **One tab per headline.** Each stored Finnhub headline is in exactly one of three places, decided from its title by rules tried in this order: deal words → Investing; bank and fund words → Investing; today's Economy & policy rule → Global; today's Markets rule → Investing; today's Companies rule → Investing; anything else → Global as "Other". A headline that goes to Investing and matches the left-out rule (REQ-2105) is shown in neither tab. Global's chips are Economy & policy and Other only. Nothing stored is changed or removed: the split is made when the page is drawn, as topics are today. | G9, G8 | must |
| REQ-2103 | **New feeds.** Each feed in §4.1 is read by the two-hourly feeds job and stored like every News item: the five facts only (title, link, publisher, category, date — SPEC-0004 REQ-404), one source record per outlet with its terms address, owner-only. A second run of the same answer stores nothing new (G3). Each feed has a parser test on a saved response that keeps the real structure with invented titles and links — no real headline enters the public repository. | G3, G9 | must |
| REQ-2104 | **What is shown (the four kinds).** Keyword rules on the title, no model; the word lists are in [[investing-news-sources]] and live in one file the site and its tests read. A *specialist* feed (its whole subject is deals, banks or funds) shows every item that is not left out; a *general* feed and Finnhub show an item only when a deal, bank-and-fund, Markets or Companies rule matches and the Economy & policy rule did not match first. "Central bank", "World Bank", "Bank of England" and "trade deal" are not bank or deal words. Semafor's feed is read for its category "Business" only. | G8 | must |
| REQ-2105 | **What is left out.** Not shown in Investing, from any feed: advice and tips on what to buy, sell or hold — stock picks, ETF tips, "how to" pieces, lists of stocks, "your portfolio" pieces; lifestyle and personal finance (the existing rule, D-041); events, awards and house notices; betting-market odds; staff moves. A left-out item stays stored. Under the list the owner sees one line with how many items of the last 7 days were left out. | G8 | must |
| REQ-2106 | **One card per story, as far as a rule can tell.** One stored item per link, as today. In Investing, when two items have the same title after lower-casing and removing punctuation and the publisher's name, only the older is shown. The same story under two different titles is shown twice; this spec does not try to detect it. | G3 | must |
| REQ-2107 | **Who sees what.** The owner sees everything. Every source of the tab — Finnhub and each new feed — is owner-only, so a viewer receives no Investing headline, by the database's rule and not by the page's (G9). Under SPEC-0018's menu a tab that is empty for a viewer is not shown to them; before that menu, a viewer sees for Investing what News shows a viewer today for an owner-only tab. | G9 | must |
| REQ-2108 | **Failure and AI.** A feed that fails does not stop the others or the job; it is recorded as failed and the tab shows the time of the newest successful run (G4). Opening the tab calls no outside service (G6). No headline of a new feed is given to an AI model — not to the Digest, its sentiment scores, the newsletter or the weekly — until that outlet's terms have been read for AI use and the owner has said yes. | G4, G6 | must |

### 4.1 The feeds proposed — approving this spec accepts each row; the owner may strike any

All were fetched on 2026-12-22 and answered from a GitHub runner the same day; all are owner-only. "Per week" is the
feed's item count divided by the days it covered. Terms are quoted in [[investing-news-sources]].

| # | Outlet — feed | Address | Per week (seen) | Articles open without a subscription | Terms as found | Seen by | Kind of feed |
|---|---|---|---|---|---|---|---|
| 1 | CNBC — Finance | `https://www.cnbc.com/id/10000664/device/rss/rss.html` | about 16 | yes, 2 of 2 | a "may not scrape, repackage … republish" sentence in the paid services' parts; nothing found on the free feeds | owner only | general |
| 2 | CNBC — Business News | `https://www.cnbc.com/id/10001147/device/rss/rss.html` | about 22 | yes, 2 of 2 | as row 1 | owner only | general |
| 3 | Semafor — category "Business" | `https://www.semafor.com/rss.xml` | about 22 | yes, 2 of 2 (short pieces) | terms not found | owner only | general |
| 4 | Private Equity Wire | `https://privateequitywire.com/feed/` | about 51 | yes, 2 of 2 (short pieces) | "strictly for personal purpose" | owner only | specialist |
| 5 | Hedgeweek | `https://hedgeweek.com/feed/` | about 54 | yes, 2 of 2 | "strictly for personal purpose" | owner only | specialist |
| 6 | Alternative Credit Investor | `https://alternativecreditinvestor.com/feed/` | about 21 | yes, 2 of 2 | terms not found | owner only | specialist |
| 7 | TechCrunch — Venture | `https://techcrunch.com/category/venture/feed/` | about 4 | yes, 2 of 2 | personal use; bars "robots, spiders, scrapers" | owner only | specialist |
| 8 | Crunchbase News | `https://news.crunchbase.com/feed/` | about 7 | yes, 2 of 2 | bars one who "crawls, scrapes or spiders"; bars model training | owner only | specialist |
| 9 | Banking Dive | `https://www.bankingdive.com/feeds/news/` | about 14 | 1 of 2 — the other answered 403 to the script | bars "robot, spider or other automatic device" | owner only | specialist |

Rows 7–9 are built only with the owner's explicit yes (§9, question 1). **Not proposed:** CNBC's "Investing" feed
(half of it is advice — the tips the owner does not want); CNBC's "Economy" feed (Global's subject); the BBC's and
The Guardian's business feeds (2 and 4 fitting items in 30, and their terms bar taking feed data without permission);
MarketWatch, Axios, Fortune, Business Insider, Nikkei Asia and Seeking Alpha (articles refused or flagged as not
free); Institutional Investor (its articles were not checked); Reuters, Yahoo Finance, Investopedia, Morningstar, AP,
Finextra, American Banker and PE Hub (no feed found).

## 5. Acceptance criteria

All test data are invented headlines written for the tests; no real headline is in the repository.

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2101 | Given stored Investing items, when the owner opens the tab at 375 px and at 1440 px, light and dark, then the list, four chips with counts, the pager and the "Updated" line show, the page never scrolls sideways and has no accessibility violation. | You open News → Investing on your phone and see the headlines and four chips. | e2e: `web/e2e/news-radar.spec.ts` (gate `e2e`) |
| AC-2102 | Given a set of Finnhub headlines with at least two for each branch of REQ-2102, when Global and Investing are drawn, then every headline is in exactly one of Global, Investing or left out, none is in two, and Global's chips are Economy & policy and Other only. | You see no headline in both tabs. | unit: `web/tests/news-investing.test.ts` (gate `unit`); e2e as AC-2101 |
| AC-2103 | Given each proposed feed's saved response, when the job parses and stores it twice, then only the five facts are stored, the second run adds no row, and the source is owner-only. | Not visible on screen — a test proves it. | `tests/test_investing_feeds_parse.py` (gate `unit`); `tests/db/` source-flag test (CI) |
| AC-2104 | Given a table of titles for each kind and for each "not a bank / not a deal" phrase of REQ-2104, when the rule runs, then each gets the expected kind or none; a specialist feed's item with no matching word is shown under Banks & funds, a general feed's is not shown. | You tap a chip and the list holds only that kind. | unit: `web/tests/news-investing.test.ts` |
| AC-2105 | Given titles of each left-out sort of REQ-2105, when the tab is drawn, then none is shown, each is still stored, and the line under the list counts them. | You see "N left out as advice, events or notices in the last 7 days" under the list. | unit as AC-2104; e2e as AC-2101 |
| AC-2106 | Given two items with one title from two feeds, and one link offered twice, when the tab is drawn, then one card shows for each. | You do not see the same title twice. | unit: `web/tests/news-investing.test.ts`; `tests/test_investing_feeds_parse.py` |
| AC-2107 | Given a signed-in viewer, when they ask the database directly for News items, then 0 rows come from Finnhub or any new feed; and the page shows them no Investing headline. | Signed in as a viewer you see no Investing headline. | `tests/db/` viewer test (CI, as G9's); e2e viewer case |
| AC-2108 | Given one feed answers an error, when the job runs, then the other feeds' items are stored, the failed one has a failed run record, and the job does not fail. | The tab still shows the other outlets, with its "Updated" time. | `tests/test_investing_feeds_parse.py` (a failing source) |
| AC-2109 | Given the Digest's input is built, when new-feed items are stored, then none of them is in the text given to the model. | Not visible on screen — a test proves it. | `tests/test_digest_facts.py` (a case with new-feed items) |
| AC-2110 | Given an old address of Global with a topic that has left it (`?c=Markets` or `?c=Companies`), when it is opened, then Global opens with all its headlines and no error. | An old bookmark still opens News. | unit: `web/tests/news-investing.test.ts`; e2e as AC-2101 |

## 6. Success measures and evals

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-001 | Of the headlines shown in Investing during one week, the share the owner does **not** mark as wrong | at least 80 % | the owner reads one week and marks wrong items; the marks become invented-title test cases of the same shape | once after the build, before `/approve live`; again after any rule change |
| M-002 | Advice or tip headlines shown in Investing in that week | at most 2 in 100 shown | the same reading | the same |
| M-003 | Headlines shown in both Global and Investing | 0 | AC-2102 in the `unit` gate | every change |
| M-004 | Rule tables (kinds, left-out, not-a-bank phrases) passing | 100 % | AC-2104 and AC-2105 in the `unit` gate | every change |

The agent's own test on 290 real titles (one reader, titles only; [[investing-news-sources]]): 77 % of shown items
right and 89 % of wanted items shown on the first run; 80 % and 88 % after one tuning step measured on the same
sample. That is a starting figure, not M-001: only the owner's week decides. No AI writes or judges anything here, so
no eval set is needed.

## 7. Non-functional requirements

- **Speed and cost:** no new service and no AI call; nine more feed requests every two hours; the page JavaScript
  budget of the `e2e` gate is not raised. Private Equity Wire and Hedgeweek carry about 50 items a week each: if they
  crowd the list, each is capped at its newest items per run, as Netgazeti is.
- **Security:** a feed is outside text — parsed as data with the existing limits (size, no entity expansion, https
  links only); a title is shown as text, never as markup. Viewer access is decided by the database (ADR-0101).
- **Accessibility and phone:** chips at least 44 px high on a phone; a kind's colour is never the only cue (G8).
- **Language:** English, en-US formats.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| The outlets' terms allow personal use and none grants reuse of headlines; three bar automated tools in general words | An outlet may object to its feed being read | Owner-only, title and link only, a few requests a day; rows 7–9 wait for the owner's explicit yes; an outlet is dropped by removing one list entry |
| The split of Global was not tested on Finnhub's own stored titles (no database access in this phase) | Global may be left thin, or with "Other" as its largest group | M-001's week covers both tabs; the plan's first task counts the split on stored titles, locally, and reports the counts only |
| Keyword rules misjudge: a specialist feed's interviews and round-ups are shown; a company story with none of the words is missed | Some noise, some gaps | The wrong items the owner marks become test cases; an AI filter only by a later spec, as intent §4 says for Georgia's filter |
| A market story that names the central bank stays in Global (the Economy rule is tried before Markets, as today) | "Why the market moved" is partly in Global | Kept as today so the owner's two topics move unchanged; §9 question 2 |
| Decided by Claude (**hypothesis**): staff moves, events and betting odds are left out, and the kind names are Deals & IPOs, Banks & funds, Markets, Companies | The owner may want appointments at large banks, or other names | Each is one line of a word list or a label |
| Assumption: the page's own "free" flag and two fetched articles show an outlet is open | An outlet may meter readers after a few articles | The owner's week (M-001) — a headline that does not open is marked wrong and the outlet is struck |
| An article or feed answers 403 to scripts later (Banking Dive did once) | That outlet goes stale | G4: the others continue; the failed run is recorded |

## 9. Open questions

1. **Three feeds whose terms bar automated tools in general words — TechCrunch Venture, Crunchbase News, Banking
   Dive.** A feed is published to be read by a program, and the project already reads outlets with such wording for
   the AI tab, owner-only. Default if not answered: the three are left out and the first build has rows 1–6.
2. **Where a market story that names the central bank goes.** Default: as today — Economy & policy wins, it stays in
   Global. The other choice: a title with a market-move word ("stocks fall", "yields jump") goes to Investing even
   when it names the Fed.
3. **Finnhub headlines about AI.** Today they show in the AI tab and in Global as well (SPEC-0013 REQ-1308). Default:
   unchanged — "nothing twice" is kept between Global and Investing, and the AI tab keeps its copy. The other
   choice: an AI headline shows in the AI tab only.

## 10. What intent 0.8 has to change (intent.md is not edited here)

- Line 32, quoted: "- **News** — ორი ნაკადი: Markets და Georgia. Georgia-ში მხოლოდ ეკონომიკა/ფინანსები (NBG, ბანკები,
  ლარი, ბიუჯეტი, ინფლაცია); რეკლამა, ძველი და არარელევანტური ამბები გაიფილტროს. ყოველ ამბავს ნამდვილი წყარო და
  თარიღი." — the line stays as approved; a new dated English line is added in §1: "**News has four tabs: Global,
  Investing, AI, Georgia.** Investing holds deals, M&A and IPOs; banks, private equity, private credit and hedge
  funds; markets and why they move; large companies' main stories — from free outlets whose articles open without a
  subscription, with no stock-picking and no ETF tips. Global keeps the world economy, central banks, trade and
  geopolitics. A headline is in one of the two only. — **owner**, 2026-12-22".
- Line 128, quoted: "- News — Markets: Finnhub. Georgia: პირდაპირი RSS ქართული ეკონომიკური გამოცემების ინგლისურენოვანი
  ვერსიებიდან და NBG-ის ინგლისურენოვანი პრეს-რელიზებიდან (ზუსტი სია და თითოს ToS — ეტაპ 2-ზე); Google News RSS —
  მხოლოდ თუ პირდაპირი წყარო არ არსებობს და ბმული ნამდვილ სტატიამდე იხსნება. ყოველ ამბავს წყაროდ ის გამოცემა აწერია,
  რომლის ბმულიც არის. (**მფლობელი (დაეთანხმა რეკომენდაციას)**, 2026-11-14)" — a new line is added under §5's
  sources: "News — Investing: Finnhub's headlines on markets and companies, and the free feeds listed in SPEC-0021
  §4.1, each owner-only, title and link only; no FT, Bloomberg or WSJ. — **owner**, 2026-12-22".
- Line 176 ("1. **Phase 1 — what stays under Markets.** …") names News under Markets; the new menu changes it, and
  that line belongs to SPEC-0018's list, not to this spec.

## Change history

- 2026-12-22 — first version, from the owner's decisions of 2026-12-22 and the source check of the same day
  ([[investing-news-sources]]). Not yet reviewed.
