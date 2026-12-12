---
id: SPEC-0013
type: spec
title: News & Radar redesign — new institutions, theme tabs, News → AI, paging, and a schedule run from Supabase
status: approved
created: 2026-12-12
updated: 2026-12-12
intent: "[[intent]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0103-scheduler-supabase-pg-cron]]"
related:
  - "[[SPEC-0004-prices-news-radar]]"
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[radar-sources]]"
  - "[[ai-news-sources]]"
  - "[[news-and-radar-sources]]"
---

# SPEC-0013: News & Radar redesign

At the owner's instruction of 2026-12-12 (batch Phase 4). A short draft: it records what was built so the owner can
approve or change it. Sources, feed addresses, terms and skip reasons: [[radar-sources]] and [[ai-news-sources]]
(checked 2026-12-12). No model produces a number, a category or a theme; themes and topics are keyword rules.

## Data

- **REQ-1301 Radar sources.** Official feeds or public APIs only, each a `core.sources` row, owner-only
  (`shareable = false`, [[ADR-0101-data-and-access-model]]): SRB, FDIC (press releases, speeches, letters), World
  Bank (press releases, statements, flagship reports), ADB, EIB, AIIB. BCBS stays under BIS. IMF, IADI and EBRD have
  no feed a script can read; they are shown greyed with "no feed". Vacancies, tenders and procurement are dropped.
- **REQ-1308 AI news.** News gets a third region, AI (`?region=ai`): the AI labs' own feeds and the AI sections of
  three outlets, plus Finnhub headlines that match one shared keyword rule (`web/lib/ai-news.json`, read by both the
  site and the Python job).
- **REQ-1309** Each new source has a parser test on a saved real response.
- **REQ-1310 AI topics.** Models & labs · AI stocks & capex · AI in finance · Policy & regulation · Other, by keyword
  rules; a lab's own post that names no other topic counts as Models & labs.
- **REQ-1311 AI sentiment.** The morning digest scores up to 15 AI headlines with the existing per-headline sentiment
  scorer, in the same call; they are never a cause and never count in the market panel.

## Radar page

- **REQ-1302 Institutions.** "All" first, then card buttons (official logo, short name, count, tick when selected),
  multi-select, in groups: Standard setters · Central banks & supervisors · Resolution & deposit insurance · IFIs ·
  Other (collapsed under "More"). Three columns on a phone.
- **REQ-1304 Themes.** One row of tabs, "All themes" first, each with icon, colour and count, multi-select,
  sideways scroll on a phone; each card shows its theme tag in the same colour and icon. Colours: the dataviz
  reference palette, validated light and dark. "Other" stays well below half of the items.
- **REQ-1305 Slim bar.** Type, date range (7d / 30d / 90d / all), sort (newest / institution), "Clear all".
- **REQ-1306** Every filter is in the address; counts on each row are taken over the items that pass the other rows.

## Both pages

- **REQ-1314 Paging.** 10 a page, a numbered pager (← 1 2 3 … →), the page in the address with all filters; the
  counts and the donut use all matching items. Same on a phone.
- **REQ-1323 Updated.** "Updated <time> Tbilisi" from the newest successful run on News, Radar and Overview.

## Schedule ([[ADR-0103-scheduler-supabase-pg-cron]])

- **REQ-1320** Supabase pg_cron + pg_net start the GitHub workflows: feeds every 2 hours (at :05), prices and macro
  daily at 22:30 UTC, the digest daily at 03:30 UTC (07:30 Tbilisi) — the only scheduled digest. The token is the
  existing dispatch token ([[ADR-0102-portfolio-records-and-dispatch-token]]) in Supabase Vault; without it the jobs
  only log "skipped".
- **REQ-1321** A GitHub cron runs as a late backup and skips when the slot's dispatched run already happened.

## Acceptance

- **AC-1302–AC-1306** `web/e2e/news-radar.spec.ts`: Radar all / one institution / one theme, the slim bar, the
  pager, News Global and News → AI at 375 and 1440 px, light and dark, no sideways scroll, no axe violation.
- **AC-1309** `tests/test_radar_ai_feeds_parse.py` passes; **AC-1311** `tests/test_ai_news_sentiment.py`;
  **AC-1314** `web/tests/pager.test.ts`; **AC-1320** `tests/db/test_radar_ai_schedule.py` (CI) and
  `tests/test_schedule_backup.py`.

## Not in scope

arXiv; Anthropic and Meta AI (no feed); any AI-written category or theme; a new token.
