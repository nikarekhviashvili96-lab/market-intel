---
id: radar-sources
type: domain
title: Radar institutions — feed addresses, terms, and the ones a script cannot read
status: living
updated: 2026-12-22
related:
  - "[[SPEC-0013-news-radar-redesign]]"
  - "[[news-and-radar-sources]]"
  - "[[ai-news-sources]]"
  - "[[logos]]"
---

# Radar institutions

Checked 2026-12-12 by fetching each address with the job's generic User-Agent (`market-intel/1.0 (personal
dashboard; RSS reader)`). The six first regulators (BIS, FSB, ECB, EBA, Fed, BoE): [[news-and-radar-sources]].
BCBS publishes through the BIS feed, so it has no button of its own. Every source below is owner-only
(`shareable = false`, D-026); only title, link, category and date are stored. Re-verify before a flag changes.

| Institution | Feed or API (what is kept) | Items on 2026-12-12 | Terms |
|---|---|---|---|
| SRB | `https://www.srb.europa.eu/en/rss` | 7 | https://www.srb.europa.eu/en/content/legal-notice |
| FDIC | GovDelivery topics `USFDIC_26` press releases, `USFDIC_28` speeches, `USFDIC_19` Financial Institution Letters (`https://public.govdelivery.com/topics/USFDIC_NN/feed.rss`) — fdic.gov itself answers 403 | 75 (66 after links seen twice) | https://www.fdic.gov/about/website-policies (403 to scripts) |
| World Bank | public search API `https://search.worldbank.org/api/v2/news` — press releases, statements and flagship reports only; no procurement or project documents | 30 | https://www.worldbank.org/ext/en/legal/terms-conditions |
| ADB | `https://feeds.feedburner.com/adb_news` (ADB's own FeedBurner feed; adb.org answers 403) | 20 | https://www.adb.org/terms-use (403 to scripts) |
| EIB | `https://www.eib.org/en/press/all/index.rss` and `…/infocentre/publications/index.rss` | 20 | https://www.eib.org/en/terms-of-use.htm |
| AIIB | `https://www.aiib.org/en/rss/aiib-news-rss.xml` (dates like "December 08, 2026") | 10 | https://www.aiib.org/en/terms-of-use/index.html |

Vacancies, tenders, procurement notices and job postings are dropped by one pattern (`_NOT_NEWS` in
`ingest/feeds.py`). The World Bank index lags: its newest press release on 2026-12-12 was dated 2026-08-19; a document
dated more than a day ahead is skipped.

## Added 2026-12-22 — FINMA and the ESRB

Checked 2026-12-22 (owner's decision of that day) by fetching each address once with the job's generic User-Agent;
every one answered 200. Both sources are owner-only (`shareable = false`, D-026); only title, link, category and date
are stored, and each item links to the institution's own page. The answers are saved as sent in
`tests/fixtures/radar/` (`feed_finma.xml`, `feed_esrb_press.xml`, `feed_esrb_pub.xml`, `feed_esrb_policy.xml`).

| Institution | Feed (what is kept) | Items on 2026-12-22 | Terms |
|---|---|---|---|
| FINMA (Swiss Financial Market Supervisory Authority) | `https://www.finma.ch/en/rss/news/` — the English "News" feed; each item's own `<category>` is kept ("Press release", "Addresses and specialist articles") | 50 in the feed, 24 kept, 2026-08-12 … 2026-12-04 | https://www.finma.ch/en/terms-and-conditions/ |
| ESRB (European Systemic Risk Board) | `https://www.esrb.europa.eu/rss/press.xml` (press releases and speeches, label "News"), `…/rss/pub.rss` ("Publication"), `…/rss/esrb_policy.rss` (opinions, warnings, recommendations and responses, "Policy") | 15 each, 45 links, none in two feeds; newest 2026-11-30, 2026-12-03 and 2026-12-14 | https://www.esrb.europa.eu/services/disclaimer/html/index.en.html |

**FINMA — terms** (section "Copyright", page dated September 2023): "Information on FINMA's website is accessible to
the public. Downloading or copying of texts, illustrations, photos or any other data does not entail any transfer of
rights on the content. […] Any reproduction requires the prior written consent of the copyright holder." Its RSS page
(<https://www.finma.ch/en/rss/>) offers the feed for exactly this use: "You can subscribe to an RSS feed either
directly through your web browser or by using an external application." Reading: the feed may be read by an
application; a title with a link to FINMA's own page, kept for the owner alone, is what a feed reader does. Nothing
of FINMA's text beyond the title may be shown to other people or reproduced (in a newsletter, for instance) without
FINMA's written consent — so the flag stays owner-only, and it may not change without that consent.

**FINMA — a summary for one private reader: unclear** (checked 2026-12-22 by a subagent, from the pages named here;
the owner confirmed the same day: owner only, title and link only in the Radar, and title and link only in the
newsletter until this is clear — D-115). This is a reading of published wording, not legal advice.
- FINMA's terms (`https://www.finma.ch/en/terms-and-conditions/`, read whole) say nothing about summaries, private
  use, text mining, AI or automated access; the only rule is "Any reproduction requires the prior written consent of
  the copyright holder", with no exception for private use. Its RSS page sets no terms of reuse.
- `https://www.finma.ch/robots.txt` (read whole) has one block for every agent, allows the site (`Allow: /`), blocks
  only search, error and register-search paths, and names no AI agent.
- The Swiss Copyright Act (SR 231.1; English text of the Fedlex file, status 1 January 2022, which says it has no
  legal force): Art. 5(1)(c) — copyright does not protect "decisions, minutes and reports issued by authorities and
  public administrations"; Art. 19(1)(a) — "Published works may be used for private use", meaning "any personal use
  of a work or use within a circle of persons closely connected to each other". Whether a press release is a
  "report" in the sense of Art. 5 the text does not say.
- So: not clearly allowed by FINMA's own terms, not clearly forbidden by the law. What would make it clear is a
  written question to FINMA (its Contact page gives `questions@finma.ch`). Not verified: a version of the law newer
  than 1 January 2022, any court ruling or FINMA practice, notices on the press releases' own pages.

**FINMA — what is not stored.** The English feed mixes in the Swiss sanction-list notices (categories "Financial
sanction" and "International sanction", 25 of the 50, German titles; FINMA has a separate feed for them,
`/en/rss/sanktionen/`): skipped by category. One speech of the 50 had a German title only: dropped by a short
pattern of German words (`_GERMAN_TITLE` in `ingest/feeds.py`), so the Radar stays English. A press release about an
enforcement proceeding against a named firm is stored like any other press release — the Radar has no filter for
such items at any institution (the Fed's enforcement actions are stored the same way).

**ESRB — terms** (section "Copyright"; the ECB maintains the site for the ESRB): "users of the ESRB's website may
make free use of the information obtained directly from it subject to the following conditions: When such information
is distributed or reproduced, it must appear accurately and the ESRB must be cited as the source. […] When linking to
the ESRB's website from business sites or for promotional purposes, the ESRB's website must be the sole element of
the browser's window (i.e. must not appear within another website's frame)." Exception: "any reproduction,
publication or reprint, in whole or in part, of documents that bear the name of their author(s) […] is permitted only
with the explicit prior written authorisation of the ESRB or the author(s)." Reading: titles and links with the ESRB
named as the source are allowed, and sharing could be allowed too; the flag still starts owner-only (D-026) until the
owner decides. Working papers and speeches bear their authors' names: their text is never copied.

**ESRB — the fourth feed is not read.** `…/rss/nat_policy.rss` answered 200 with 15 items and the parser reads it,
but it lists national authorities' notifications to the ESRB (buffer rates, borrower-based measures), not the ESRB's
own acts; its newest item on 2026-12-22 was dated 2026-07-02. The ESRB's opinion on such a measure arrives through
`esrb_policy.rss`.

## The ECB's publications feed — a bare ampersand (D-108, 2026-12-22)

`https://www.ecb.europa.eu/rss/pub.html` answered 200 with 15 items on 2026-12-22, but one item's `<description>`
held "R&D" with the ampersand unescaped (the working paper "Can growth stabilize debt? A fiscal theory perspective",
dated 2026-12-18 11:00 +0100), so the document was not well-formed XML and the parser refused it; because one source
is one run, the ECB's press feed was not stored either while this lasted. The parser now reads an "&" that begins no
reference as the character itself, only after the document as sent has failed to parse; any other fault still refuses
the feed (`_parse_xml` in `ingest/feeds.py`; the answer is saved as `tests/fixtures/radar/feed_ecb_pub.xml`). The
run logs of the `ingest` workflow (read 2026-12-22, all 233 runs since 2026-11-28) show the `ecb` source succeeding
96 times from 2026-11-29 15:51 UTC to 2026-12-18 10:05 UTC and failing 50 times in a row from 2026-12-18 12:05 UTC to
2026-12-22 06:05 UTC, each time with "the feed is not well-formed XML". On 2026-12-22 the publications feed held 15
items (2026-12-09 … 2026-12-21) and the press feed 15 (2026-12-02 … 2026-12-21): both reach back before the first
failed run, so every item missed in that period was still in the feeds; an older window was not looked for.

## Skipped — no feed a script can read

- **IMF** — every address, `robots.txt` included, answers 403 to a non-browser client; the job does not pretend to be
  a browser.
- **IADI** — `/en/feed/` answers a 403 WordPress error, `/feed/` returns a web page, and its REST API needs a login.
- **EBRD** — no RSS feed found; the news page is HTML only.

They are shown greyed with "no feed" so the grid says what is missing.

## Themes

Keyword rules in `web/lib/radar-theme.ts`, first match wins. On the 358 items of 2026-12-12 the share filed "Other"
went from 75.4 % (old rules) to 16.8 %.
