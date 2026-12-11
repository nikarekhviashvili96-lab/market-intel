---
id: news-and-radar-sources
type: domain
title: Yahoo Finance prices, Finnhub news and regulators' feeds — endpoints, formats, terms
status: living
updated: 2026-11-29
related:
  - "[[SPEC-0004-prices-news-radar]]"
  - "[[georgia-sources]]"
---

# Yahoo Finance, Finnhub and regulators' feeds

Checked 2026-11-29 by fetching each address (HTTP 200 with items unless said otherwise). Re-verify before a source's
sharing flag changes or a feed is added.

## Yahoo Finance (prices)

- Read through the Python library `yfinance` 1.8.0 (unofficial; no API key). One `download` call for six tickers
  returned a frame with an adjusted `Close` column per ticker; 274 trading days for 400 calendar days; SPY's
  2026-11-27 close 728.32 equals FMP's adjusted close that day.
- Terms: <https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html> — no licence for redistribution; used for the
  owner's personal use only (owner, 2026-11-29, D-033). Source `yahoo` is not shareable.
- Yahoo may throttle shared cloud addresses (GitHub runners): secondary source — the owner's experience with the old
  dashboard, not measured here.
- Yahoo's search endpoint (the Watchlist's Add box), the `website` and `fundFamily` profile fields, and where ticker
  logos come from: [[logos]] (2026-12-11).

## Finnhub (News)

- `GET https://finnhub.io/api/v1/news?category=general&token=…` — a JSON list of `{category, datetime (unix s),
  headline, id, image, related, source, summary, url}` per Finnhub's API documentation
  (<https://finnhub.io/docs/api/market-news>). **Not yet verified against a live answer**: the key
  (`FINNHUB_API_KEY`) was not set on 2026-11-29.
- Terms: <https://finnhub.io/terms-of-service>; free tier, personal use. Source `finnhub` is not shareable.

## Regulators' feeds (Radar)

| Regulator | Feed | Format | Note |
|---|---|---|---|
| BIS | `https://www.bis.org/doclist/all_pressrels.rss`, `…/mgmtspeeches.rss`, `…/bis_fsi_publs.rss` | RSS 1.0 (RDF), `dc:date` | |
| FSB | `https://www.fsb.org/feed/` | RSS 2.0 | |
| ECB | `https://www.ecb.europa.eu/rss/press.html`, `…/rss/pub.html` | RSS 2.0 | the item category is always "Press"; the feed's own label is used |
| EBA | `https://www.eba.europa.eu/news-press/news/rss.xml` | RSS 2.0 | the site-wide `rss.xml` pins a 2024 item; not used |
| Fed | `https://www.federalreserve.gov/feeds/press_all.xml` | RSS 2.0, CDATA, byte-order mark | the item's `<category>` names the topic and is shown |
| Bank of England | `https://www.bankofengland.co.uk/rss/news`, `…/rss/publications` | RSS 2.0, dates end in "Z" | |

- **National Bank of Georgia: no feed.** `nbg.gov.ge/en/rss` and `/rss` answered 404, `/en/media/news/rss` 500, and
  the home page links no feed. Not on the Radar (no scraping, owner 2026-11-29).
- Terms pages (all answered 200): BIS <https://www.bis.org/about/terms-conditions>, FSB
  <https://www.fsb.org/terms_conditions/>, ECB <https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html>,
  EBA <https://www.eba.europa.eu/find-out-about-us/legal-notice>, Fed <https://www.federalreserve.gov/disclaimer.htm>,
  BoE <https://www.bankofengland.co.uk/legal>. Only title, link, category and date are stored, each item links back;
  every source owner-only until the owner decides otherwise (D-026).
