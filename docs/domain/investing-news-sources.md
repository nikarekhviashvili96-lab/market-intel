---
id: investing-news-sources
type: domain
title: News → Investing — candidate free outlets, their feeds, open articles, terms, and the selection rule's test
status: living
updated: 2026-12-25
related:
  - "[[SPEC-0021-investing-tab]]"
  - "[[news-and-radar-sources]]"
  - "[[ai-news-sources]]"
  - "[[SPEC-0013-news-radar-redesign]]"
---

# News → Investing sources

Checked 2026-12-22, each address fetched once from the agent's machine with a generic User-Agent
(`Mozilla/5.0 (compatible; rss-reader/1.0)`), no key, no login. Only what answered is recorded. "Open article" means:
two article links of the feed were fetched (the newest and the middle one) and the page's own paragraphs were counted;
it does not prove that every article is open, nor that a browser sees the same. No real headline is recorded here or
anywhere in the repository (owner, 2026-12-22): the titles, the reader's judgements and the scripts stayed in the
session's working folder.

## What the project already stores that fits

Finnhub's general market news ([[news-and-radar-sources]]) — the only source of News → Global today
(`web/lib/news-regions.ts`). Each headline gets one topic from keyword rules tried in order, first match wins
(`web/lib/news-category.ts`): Economy & policy, then Markets, then Companies, else Other. Lifestyle and
personal-finance headlines are dropped before storing (`ingest/feeds.py`, `_LIFESTYLE`, D-041). Finnhub is owner-only
(`shareable = false`). Its stored headlines could not be read for this check (no database access, and the key is a
secret the agent does not read), so the split of Global was **not** tested on Finnhub's own titles.

Read in the code on 2026-12-25: the Digest's two queries for headlines read `kind = 'news' and region = 'global'`, and
for AI `region in ('ai', 'global')` (`ingest/digest_facts.py`, `SQL_NEWS`, `SQL_AI_NEWS`), so an item stored with
region `investing` is in neither. The feeds job's link check (`ingest/feeds.py`, `_link_ok`) takes `http://` and
`https://` links alike, for every feed. A link is stored once, under the source that brought it first.

## Feeds that answered

| Outlet — feed | Address that answered | Items in the feed | Days covered | Two articles fetched | GitHub runner (2026-12-22) |
|---|---|---|---|---|---|
| CNBC — Finance | `https://www.cnbc.com/id/10000664/device/rss/rss.html` | 30 | 13.5 | 200 and 200, text present (888 and 428 words), no paywall marker | 200, 30 items |
| CNBC — Business News | `https://www.cnbc.com/id/10001147/device/rss/rss.html` | 30 | 9.4 | 200 and 200, text present | 200, 30 items |
| CNBC — Investing | `https://www.cnbc.com/id/15839069/device/rss/rss.html` | 30 | 30.9 | 200 and 200, text present | not probed |
| CNBC — Economy | `https://www.cnbc.com/id/20910258/device/rss/rss.html` | 30 | 17.5 | 200 and 200, text present | not probed |
| Semafor — whole site, each item carries a category | `https://www.semafor.com/rss.xml` | 199, of them 30 in the category "Business" | 9.4 | 200 and 200, short pieces (127 and 120 words), no paywall marker | 200, 199 items |
| TechCrunch — Venture | `https://techcrunch.com/category/venture/feed/` | 20 | 33.0 | 200 and 200, text present | 200, 20 items |
| Crunchbase News | `https://news.crunchbase.com/feed/` | 10 | 10.0 | 200 and 200, text present | 200, 10 items |
| Private Equity Wire | `https://privateequitywire.com/feed/` (the `.co.uk` address redirects here) | 100 | 13.8 | 200 and 200, short pieces (147 and 139 words), no paywall marker | 200, 100 items |
| Hedgeweek | `https://hedgeweek.com/feed/` | 100 | 13.0 | 200 and 200, text present (358 and 231 words) | 200, 100 items |
| Alternative Credit Investor | `https://alternativecreditinvestor.com/feed/` | 10 | 3.3 | 200 and 200, text present | 200, 10 items |
| Banking Dive | `https://www.bankingdive.com/feeds/news/` | 10 | 5.0 | one 200 with text, **one 403**; the home page also answered 403 to the script | 200, 10 items |
| The Guardian — Business | `https://www.theguardian.com/uk/business/rss` | 39 | 7.7 | 200 and 200, page data says free to read | not probed |
| BBC News — Business | `https://feeds.bbci.co.uk/news/business/rss.xml` | 49 (a few pinned items are months old) | — | 200 and 200, text present | not probed |
| Institutional Investor | `https://www.institutionalinvestor.com/rss.xml` | 10 | not read | not fetched | not probed |

The runner column is one report-only run with no secrets and no database on the never-merged branch
`probe-investing-sources` (workflow `investing-sources-probe`, run 50999618645, 2026-12-22 07:23 UTC).

## Answered, but not usable for this tab

| Outlet | What was seen |
|---|---|
| MarketWatch (Dow Jones) | `https://feeds.content.dowjones.io/public/rss/mw_topstories` answered with 10 items (under half a day); both articles answered **401**. Its "MarketPulse" feed's newest item was dated 2025. |
| Axios | `https://api.axios.com/feed/` answered with 100 items of every subject (no business category in the feed); both articles and the terms page answered **403** to the script. |
| Fortune | `https://fortune.com/feed/` answered with 10 items of every subject; both article pages carry the page-data flag "not accessible for free" although the text was in the page. Its finance-section feed addresses answered 404. |
| Business Insider | `https://feeds.businessinsider.com/custom/all` answered with 20 items, mostly technology, lifestyle and travel; both articles carry the flag "not accessible for free". |
| Nikkei Asia | `https://asia.nikkei.com/rss/feed/nar` answered with 50 items; both articles show about 70 words and the flag "not accessible for free" — a paywall. |
| Seeking Alpha | `https://seekingalpha.com/market_currents.xml` answered with 7 items; both articles and the terms page answered **403**. |

## No feed found at the addresses tried

Reuters (`/business/finance/rss` 401; the agency's feed address 404; the old `feeds.reuters.com` name does not
resolve) · Yahoo Finance (three addresses, 404) · Investopedia (two addresses, 404) · Morningstar (two addresses, 404) ·
AP (two addresses, 403) · Finextra (403) · American Banker (`/feed` returns a web page, not a feed) · PE Hub (`/feed/`
leads to a registration page). The Financial Times, Bloomberg and The Wall Street Journal were not tried (owner,
2026-12-22).

## Terms, as read on 2026-12-22

A few words are quoted from each page that answered. None of the pages read grants a right to republish headlines;
most allow personal, non-commercial use, and some bar automated tools in general words while the same outlet publishes
the feed for readers. Whether reading a public feed and showing its title with a link to one signed-in person is
within those words is the owner's decision, not a verified fact.

| Outlet | Terms address | What it says |
|---|---|---|
| CNBC | <https://www.cnbc.com/terms/> | "You may not scrape, repackage, reproduce, republish, recirculate" — seen in the parts about streams, the Investing Club and CNBC Pro; a sentence about the free feeds' headlines was not located. The page <https://www.cnbc.com/rss-feeds/> lists the feeds. |
| Semafor | terms not found | three guessed addresses answered 404 and the home page's HTML links none |
| TechCrunch | <https://techcrunch.com/terms-of-service/> | "solely for your personal noncommercial use"; forbids "“robots,” “spiders,” “scrapers,” or similar technologies, to monitor, extract data from, copy" |
| Crunchbase News | <https://about.crunchbase.com/terms-of-service/> (linked from the news site's footer) | forbids one who "“Crawls,” “scrapes,” or “spiders” any page, data"; forbids using the content to train models |
| Private Equity Wire | <https://privateequitywire.com/terms-conditions> | "use the Service strictly for personal purpose"; "shall not recompile, disassemble, copy, modify, distribute, transmit, display" |
| Hedgeweek | <https://hedgeweek.com/terms-conditions> | the same publisher's same words: "strictly for personal purpose" |
| Alternative Credit Investor | terms not found | two guessed addresses answered 404 and the home page links none |
| Banking Dive (Industry Dive) | <https://www.industrydive.com/terms-of-use> | may not use "any "deep link," "page scrape," "robot," "spider," or other automatic device, program, script" |
| The Guardian | <https://www.theguardian.com/help/terms-of-service> | "personal and non-commercial use only"; forbids use "for any machine learning ... and/or artificial intelligence-related purposes" and any "“robot”, “bot”, “spider”, “scraper”, “crawler”" |
| BBC | <https://www.bbc.co.uk/usingthebbc/terms/can-i-use-bbc-content/> | "You’re not allowed to pluck metadata from our content or RSS feeds. You can add the BBC News RSS feed to your website"; business use of the feeds needs permission |
| Dow Jones (MarketWatch) | <https://www.dowjones.com/terms-of-use/> | "individual, personal and non-commercial use only", content "made available through one of our RSS feeds" included; no "text or data mining" |
| Fortune | <https://fortune.com/terms-of-use/> | "only for your personal, non-commercial use"; no "spidering, screen scraping" |
| Business Insider | <https://www.businessinsider.com/terms> | "only for your own personal, non-commercial use"; "You may link to our homepage or other pages" |
| Institutional Investor | <https://www.institutionalinvestor.com/Terms-and-Conditions> | the list of forbidden acts includes "summarise", "harvest, scrape" |

No page read allows sharing with others, so every source here is owner-only (`shareable = false`, D-026), like
Finnhub and the AI and Georgia outlets. No page read allows giving the headlines to an AI model; two forbid it
(The Guardian, Crunchbase).

## The selection rule and its test

**The rule** (keyword rules on the title, no model). The order of the steps is stated once, in
[[SPEC-0021-investing-tab]] REQ-2102; the lists below are the words of each step as tested, numbered as the test
script ran them (the left-out list first — which gives the same tab for every title as applying it last, as the spec
words it). The lists as the site uses them are in `web/lib/investing-news.json` (2026-12-25), written out from this
text — the test script itself was not kept, so the figures below were not measured again on that file:

1. *Left out* — advice and tips ("stock picks", "best ETFs", "stocks to buy / watch", "what to buy", "how to",
   "ways to play", "here's how / where / one …", "should you buy", "I'm buying", "shopping list", "3 dividend stocks",
   "analysts favor", "your portfolio / holdings / money", "what investors should do", "ETFs as"); the existing
   lifestyle list (D-041); events and house notices ("awards", "webinar", "podcast", "happy holidays"); betting-market
   odds ("prediction market", two such venues by name); staff moves ("hires", "appoints", "to exit / depart / join /
   leave", "is leaving", "moves to", "fellowship").
2. *Deals & IPOs* — M&A, merger, megadeal, acquisition, acquires, "to buy", "to acquire", buyout, takeover,
   take-private, bid, bidders, stake, IPO, "goes public", SPAC, deal (not "trade deal"), dealmaking, funding round,
   "raises $…", valuation, "valued at", "sale of", "exploring a sale", spin-off, restructuring, rescue.
3. *Banks & funds* — bank, banks (not "central bank", "World Bank", "food bank", "Bank of England / Japan / …"),
   bankers, banking, lender, lending, a short list of large banks and asset managers by name, private equity, private
   credit, private debt, direct lending, CLO, hedge fund, family office, asset manager, sovereign wealth, pension
   fund, venture capital, VC, fund, activist, short seller, prime brokerage, insurer, credit fund / deal / market.
4. On a *specialist* feed (Private Equity Wire, Hedgeweek, Alternative Credit Investor, Banking Dive, Crunchbase News,
   TechCrunch Venture) every remaining item is shown — as *Markets* when the existing Markets rule matches, else as
   *Banks & funds*.
   (Banking Dive was run as a specialist feed in the test; the spec does not propose it.)
5. On a *general* feed (CNBC, Semafor Business, Finnhub): first the *market-move* step, added after the spec review —
   a market word (stocks, shares, an index by name, futures, yields, Treasuries, bonds, dollar, yen, euro, pound,
   currency, oil, gold, bitcoin, crypto, "Wall Street", market, sector) together with a move word (rises, falls,
   jumps, slumps, surges, plunges, tumbles, drops, slides, sinks, soars, climbs, gains, rally, rebound, sell-off,
   rout, bear or bull market, correction, record high or low, losing or winning streak) → *Markets*; then the existing
   Economy & policy rule → not Investing (it stays in Global); then the existing *Markets* rule; then the existing
   *Companies* rule; anything else is not Investing.

**The sample.** 290 titles: the newest 30 of each feed (all of a feed with fewer), 12 feeds, fetched 2026-12-22.
286 distinct links and 286 distinct titles after normalising (the four repeats are one article in two CNBC feeds).

**The judgement** is one reader's — the agent's — from the title only, yes or no and a kind, written down before the
rule was run. It is not the owner's judgement, and a title alone often does not show whether a piece is news or
advice. The reader counted staff moves, events and betting-odds stories as "no".

**First run, before any tuning:** 127 rightly shown, 109 rightly left out, 39 wrong hits, 15 misses — of the items
shown 77 % were right, and 89 % of the wanted items were shown. **After one tuning step** (the staff-moves words were
added after seeing the wrong hits, so this second figure is measured on the sample the rule was tuned on and is
optimistic):

| Feed | Titles | Rightly shown | Rightly left out | Wrong hits | Misses | Shown that are right | Wanted that are shown |
|---|---|---|---|---|---|---|---|
| CNBC Finance | 30 | 7 | 19 | 1 | 3 | 88 % | 70 % |
| CNBC Business News | 30 | 10 | 14 | 0 | 6 | 100 % | 62 % |
| CNBC Investing | 30 | 9 | 16 | 3 | 2 | 75 % | 82 % |
| Semafor Business | 30 | 15 | 11 | 1 | 3 | 94 % | 83 % |
| TechCrunch Venture | 20 | 11 | 0 | 9 | 0 | 55 % | 100 % |
| Crunchbase News | 10 | 6 | 0 | 4 | 0 | 60 % | 100 % |
| Private Equity Wire | 30 | 29 | 0 | 0 | 1 | 100 % | 97 % |
| Hedgeweek | 30 | 20 | 6 | 4 | 0 | 83 % | 100 % |
| Alternative Credit Investor | 10 | 7 | 3 | 0 | 0 | 100 % | 100 % |
| Banking Dive | 10 | 5 | 2 | 3 | 0 | 62 % | 100 % |
| The Guardian Business | 30 | 4 | 22 | 2 | 2 | 67 % | 67 % |
| BBC Business | 30 | 2 | 24 | 4 | 0 | 33 % | 100 % |
| **All** | **290** | **125** | **117** | **31** | **17** | **80 %** | **88 %** |

| Kind (the reader's) | Wanted | Shown | Missed | Shown under the same kind |
|---|---|---|---|---|
| Deals & IPOs | 46 | 44 | 2 | 39 |
| Banks & funds | 50 | 48 | 2 | 34 |
| Markets | 23 | 18 | 5 | 6 |
| Companies | 23 | 15 | 8 | 9 |

**With the market-move step tried before the Economy & policy rule** (the final rule): the same 125 / 117 / 31 / 17
— no title of the sample changed tab; one title changed chip. The 12 feeds hold almost no title where a market move
and a central bank meet, so this step's effect, which is on Finnhub's headlines, is **not tested on real titles**.

**Totals by set of feeds, final rule** (the table above is all 12 feeds fetched, most of which are not proposed):

| Set | Titles | Rightly shown | Rightly left out | Wrong hits | Misses | Shown that are right | Wanted that are shown |
|---|---|---|---|---|---|---|---|
| The 6 accepted feeds (CNBC Finance, CNBC Business News, Semafor Business, Private Equity Wire, Hedgeweek, Alternative Credit Investor) | 160 | 88 | 53 | 6 | 13 | 94 % | 87 % |
| Those 6 and the 2 the owner said no to on 2026-12-22 (TechCrunch Venture, Crunchbase News) | 190 | 105 | 53 | 19 | 13 | 85 % | 89 % |

Kinds on the 6 accepted feeds (wanted / shown / shown under the same kind): Deals & IPOs 29 / 27 / 24; Banks & funds
40 / 38 / 26; Markets 16 / 13 / 4; Companies 16 / 10 / 6.

Of the 15 titles the reader marked as tips or lifestyle (13 of them in CNBC's Investing feed), the rule left out 14.

**Typical wrong hits** (described, not quoted): on the specialist feeds, interviews, opinion pieces, forecasts, event
invitations and a house weekly round-up are shown because everything from such a feed is shown; on the general feeds,
a policy or technology story that names a large company, or a crime or charity story that contains a market word
such as "shares" or "crypto"; one story about a product ban caught by "sale of". **Typical misses:** a large company's
main story whose title has none of the listed words (a forecast, a production plan, a succession, a restructuring of
a unit); a market story that also names the central bank, which the Economy rule keeps in Global; a licensing deal
whose title uses none of the deal words; market stories told through betting odds, left out with the other odds stories.

**What the numbers say about the feeds.** Half of CNBC's Investing feed is advice — it is the tips feed the owner does
not want. Two thirds of the BBC's and The Guardian's business feeds are UK consumer and general news; few items fit.
Private Equity Wire and Hedgeweek carry about 50 items a week each, several times more than any other feed here.
The same deal was reported by two or three of the feeds under different titles at least three times in the sample;
no rule here detects that.
