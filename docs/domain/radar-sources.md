---
id: radar-sources
type: domain
title: Radar institutions — feed addresses, terms, and the ones a script cannot read
status: living
updated: 2026-12-12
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

## Skipped — no feed a script can read

- **IMF** — every address, `robots.txt` included, answers 403 to a non-browser client; the job does not pretend to be
  a browser.
- **IADI** — `/en/feed/` answers a 403 WordPress error, `/feed/` returns a web page, and its REST API needs a login.
- **EBRD** — no RSS feed found; the news page is HTML only.

They are shown greyed with "no feed" so the grid says what is missing.

## Themes

Keyword rules in `web/lib/radar-theme.ts`, first match wins. On the 358 items of 2026-12-12 the share filed "Other"
went from 75.4 % (old rules) to 16.8 %.
