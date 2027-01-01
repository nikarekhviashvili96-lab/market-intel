---
id: approvals
type: memory
title: დამტკიცებების ჟურნალი
status: living
---

# დამტკიცებების ჟურნალი (owner ledger)

მხოლოდ `tools/approve.py` წერს (მფლობელის `/approve`). აგენტს ამ ფაილის შეცვლა ეკრძალება, gate-ის LEDGER შემოწმება კი ითხოვს, რომ ყოველ დამტკიცებულ სტატუსს აქ ჰქონდეს ჩანაწერი.

| როდის | id | ცვლილება | ფაილი | შენიშვნა |
|---|---|---|---|---|
| 2026-11-14 14:50 +0400 | intent | draft → accepted | intent.md | — |
| 2026-11-15 11:14 +0400 | intent | draft → accepted | intent.md | — |
| 2026-11-15 11:14 +0400 | SPEC-0001 | review → approved | docs/specs/SPEC-0001-foundation-walking-skeleton.md | — |
| 2026-11-15 11:33 +0400 | ADR-0100 | proposed → accepted | docs/adr/ADR-0100-stack-and-hosting.md | — |
| 2026-11-15 11:33 +0400 | ADR-0101 | proposed → accepted | docs/adr/ADR-0101-data-and-access-model.md | — |
| 2026-11-15 11:40 +0400 | PLAN-0001 | draft → approved | docs/plans/PLAN-0001-foundation-walking-skeleton.md | — |
| 2026-11-29 15:29 +0400 | SPEC-0002 | review → approved | docs/specs/SPEC-0002-overview-and-economy-us.md | — |
| 2026-11-29 15:47 +0400 | SPEC-0003 | review → approved | docs/specs/SPEC-0003-georgia-and-etfs.md | — |
| 2026-11-29 20:54 +0400 | SPEC-0004 | draft → approved | docs/specs/SPEC-0004-prices-news-radar.md | — |
| 2026-11-29 23:30 +0400 | ADR-0102 | proposed → accepted | docs/adr/ADR-0102-portfolio-records-and-dispatch-token.md | — |
| 2026-11-29 23:31 +0400 | SPEC-0005 | review → approved | docs/specs/SPEC-0005-portfolio-and-watchlist.md | — |
| 2026-12-08 22:40 +0400 | SPEC-0006 | draft → approved | docs/specs/SPEC-0006-named-watchlists.md | — |
| 2026-12-11 10:01 +0400 | PLAN-0002 | draft → approved | docs/plans/PLAN-0002-georgia-and-etfs.md | — |
| 2026-12-11 19:12 +0400 | SPEC-0008 | draft → approved | docs/specs/SPEC-0008-ai-digest-and-news-sentiment.md | — |
| 2026-12-11 19:19 +0400 | SPEC-0009 | draft → approved | docs/specs/SPEC-0009-per-asset-sentiment-and-positioning.md | — |
| 2026-12-11 20:36 +0400 | SPEC-0010 | draft → approved | docs/specs/SPEC-0010-multi-currency-and-positioning-fix.md | — |
| 2026-12-12 16:41 +0400 | SPEC-0011 | draft → approved | docs/specs/SPEC-0011-company-page.md | — |
| 2026-12-12 16:48 +0400 | SPEC-0014 | draft → approved | docs/specs/SPEC-0014-analytics-batch2.md | — |
| 2026-12-12 17:02 +0400 | SPEC-0012 | draft → approved | docs/specs/SPEC-0012-georgia-section.md | — |
| 2026-12-12 17:09 +0400 | SPEC-0013 | draft → approved | docs/specs/SPEC-0013-news-radar-redesign.md | — |
| 2026-12-12 17:10 +0400 | SPEC-0007 | draft → approved | docs/specs/SPEC-0007-wm-analytics.md | — |
| 2026-12-12 17:24 +0400 | ADR-0103 | proposed → accepted | docs/adr/ADR-0103-scheduler-supabase-pg-cron.md | — |
| 2026-12-13 12:57 +0400 | SPEC-0015 | draft → approved | docs/specs/SPEC-0015-sell-lots-and-entered-price.md | — |
| 2026-12-13 13:35 +0400 | SPEC-0016 | review → approved | docs/specs/SPEC-0016-design-batch-warm-desk.md | — |
| 2026-12-13 18:34 +0400 | ADR-0104 | proposed → accepted | docs/adr/ADR-0104-cross-request-data-cache.md | — |
| 2026-12-16 06:31 +0400 | ADR-0105 | proposed → accepted | docs/adr/ADR-0105-sales-table-and-raw-close-storage.md | — |
| 2026-12-16 06:32 +0400 | SPEC-0015 | draft → approved | docs/specs/SPEC-0015-sell-lots-and-entered-price.md | — |
| 2026-12-20 17:37 +0400 | ADR-0106 | proposed → accepted | docs/adr/ADR-0106-closes-in-one-answer.md | — |
| 2026-12-20 18:25 +0400 | PLAN-0003 | draft → approved | docs/plans/PLAN-0003-sell-lots-and-entered-price.md | — |
| 2026-12-21 14:31 +0400 | intent | draft → accepted | intent.md | — |
| 2026-12-21 14:46 +0400 | SPEC-0017 | review → approved | docs/specs/SPEC-0017-economy-hub-phase-1.md | — |
| 2026-12-21 14:48 +0400 | PLAN-0004 | draft → approved | docs/plans/PLAN-0004-economy-hub-phase-1.md | — |
| 2026-12-22 13:01 +0400 | intent | draft → accepted | intent.md | — |
| 2026-12-22 13:03 +0400 | ADR-0107 | proposed → accepted | docs/adr/ADR-0107-percent-only-weekly-portfolio-return.md | — |
| 2026-12-22 13:09 +0400 | SPEC-0018 | draft → approved | docs/specs/SPEC-0018-economy-emerging-markets.md | — |
| 2026-12-22 13:09 +0400 | SPEC-0019 | draft → approved | docs/specs/SPEC-0019-regulatory-newsletter.md | — |
| 2026-12-22 13:10 +0400 | SPEC-0020 | draft → approved | docs/specs/SPEC-0020-weekly-letter.md | — |
| 2026-12-22 13:10 +0400 | SPEC-0021 | draft → approved | docs/specs/SPEC-0021-investing-tab.md | — |
| 2026-12-23 08:53 +0400 | PLAN-0005 | draft → approved | docs/plans/PLAN-0005-menu-and-page-order.md | — |
| 2026-12-23 08:56 +0400 | ADR-0108 | proposed → accepted | docs/adr/ADR-0108-issue-storage-one-set-of-tables-for-every-kind.md | — |
| 2026-12-23 08:57 +0400 | ADR-0109 | proposed → accepted | docs/adr/ADR-0109-one-newsletter-workflow-schedule-and-generate.md | — |
| 2026-12-23 08:57 +0400 | ADR-0110 | proposed → accepted | docs/adr/ADR-0110-one-guard-core-and-the-writers-boundary.md | — |
| 2026-12-23 08:57 +0400 | PLAN-0006 | draft → approved | docs/plans/PLAN-0006-regulatory-newsletter.md | — |
| 2026-12-25 11:15 +0400 | SPEC-0023 | review → approved | docs/specs/SPEC-0023-today-home-page.md | — |
| 2026-12-25 11:16 +0400 | PLAN-0008 | draft → approved | docs/plans/PLAN-0008-today-home-page.md | — |
| 2026-12-25 11:16 +0400 | SPEC-0022 | review → approved | docs/specs/SPEC-0022-newsletter-generate-period-and-skip.md | — |
| 2026-12-25 11:16 +0400 | ADR-0111 | proposed → accepted | docs/adr/ADR-0111-skip-tick-box-is-a-column-of-the-request-row.md | — |
| 2026-12-25 11:17 +0400 | PLAN-0007 | draft → approved | docs/plans/PLAN-0007-newsletter-generate.md | — |
| 2026-12-25 11:17 +0400 | PLAN-0009 | draft → approved | docs/plans/PLAN-0009-investing-tab.md | — |
| 2026-12-25 11:18 +0400 | ADR-0113 | proposed → accepted | docs/adr/ADR-0113-economy-sources-soft-failure-forecast-series-country-list.md | — |
| 2026-12-25 11:18 +0400 | PLAN-0010 | draft → approved | docs/plans/PLAN-0010-emerging-markets-figures.md | — |
| 2026-12-25 11:18 +0400 | PLAN-0011 | draft → approved | docs/plans/PLAN-0011-weekly-letter.md | — |
| 2026-12-25 11:19 +0400 | PLAN-0012 | draft → approved | docs/plans/PLAN-0012-emerging-markets-policy-rate.md | — |
| 2026-12-25 11:19 +0400 | PLAN-0013 | draft → approved | docs/plans/PLAN-0013-emerging-markets-country-news.md | — |
| 2026-12-25 11:19 +0400 | ADR-0114 | proposed → accepted | docs/adr/ADR-0114-country-analysis-storage-and-who-reads-it.md | — |
| 2026-12-25 11:20 +0400 | ADR-0115 | proposed → accepted | docs/adr/ADR-0115-country-analysis-workflow.md | — |
| 2026-12-25 11:20 +0400 | PLAN-0014 | draft → approved | docs/plans/PLAN-0014-emerging-markets-analysis.md | — |
| 2026-12-25 11:21 +0400 | SPEC-0024 | review → approved | docs/specs/SPEC-0024-economy-euro-area-uk-japan.md | — |
| 2026-12-25 11:22 +0400 | PLAN-0015 | draft → approved | docs/plans/PLAN-0015-economy-euro-area-uk-japan.md | — |
| 2026-12-25 11:26 +0400 | SPEC-0025 | review → approved | docs/specs/SPEC-0025-research.md | — |
| 2026-12-25 11:27 +0400 | ADR-0116 | proposed → accepted | docs/adr/ADR-0116-research-reads-the-web-behind-code.md | — |
| 2026-12-25 11:28 +0400 | PLAN-0016 | draft → approved | docs/plans/PLAN-0016-research.md | — |
| 2026-12-25 15:44 +0400 | ADR-0117 | proposed → accepted | docs/adr/ADR-0117-research-named-specialists-and-a-skeptical-reviewer.md | — |
| 2026-12-25 16:02 +0400 | SPEC-0025 | review → approved | docs/specs/SPEC-0025-research.md | — |
| 2026-12-25 16:06 +0400 | PLAN-0016 | draft → approved | docs/plans/PLAN-0016-research.md | — |
| 2026-12-26 15:36 +0400 | ADR-0118 | proposed → accepted | docs/adr/ADR-0118-research-uses-the-ingest-role-and-machine-made-keys.md | — |
| 2026-12-26 15:37 +0400 | SPEC-0025 | review → approved | docs/specs/SPEC-0025-research.md | — |
| 2026-12-26 15:40 +0400 | SPEC-0018 | review → approved | docs/specs/SPEC-0018-economy-emerging-markets.md | — |
| 2026-12-26 15:40 +0400 | SPEC-0023 | review → approved | docs/specs/SPEC-0023-today-home-page.md | — |
| 2026-12-26 15:42 +0400 | SPEC-0016 | review → approved | docs/specs/SPEC-0016-design-batch-warm-desk.md | — |
| 2026-12-27 16:42 +0400 | SPEC-0008 | draft → approved | docs/specs/SPEC-0008-ai-digest-and-news-sentiment.md | — |
| 2026-12-29 14:05 +0400 | intent | draft → accepted | intent.md | — |
| 2026-12-29 14:06 +0400 | ADR-0119 | proposed → accepted | docs/adr/ADR-0119-company-figures-one-store-for-three-ways-in.md | — |
| 2026-12-29 14:06 +0400 | SPEC-0026 | draft → approved | docs/specs/SPEC-0026-companies-stage-1.md | — |
| 2026-12-29 14:06 +0400 | PLAN-0017 | draft → approved | docs/plans/PLAN-0017-companies-stage-1.md | — |
| 2026-12-30 15:02 +0400 | SPEC-0027 | draft → approved | docs/specs/SPEC-0027-companies-stage-2-valuation.md | — |
| 2026-12-30 15:02 +0400 | ADR-0120 | proposed → accepted | docs/adr/ADR-0120-valuation-is-calculated-by-python-beside-the-site.md | — |
| 2026-12-30 15:03 +0400 | PLAN-0018 | draft → approved | docs/plans/PLAN-0018-companies-stage-2-valuation.md | — |
| 2027-01-01 11:18 +0400 | SPEC-0027 | draft → approved | docs/specs/SPEC-0027-companies-stage-2-valuation.md | — |
| 2027-01-01 14:33 +0400 | SPEC-0028 | draft → approved | docs/specs/SPEC-0028-companies-stage-3-other-banks-pdf.md | — |
| 2027-01-01 14:33 +0400 | ADR-0121 | proposed → accepted | docs/adr/ADR-0121-what-the-owner-may-confirm-on-a-company.md | — |
| 2027-01-01 14:34 +0400 | PLAN-0019 | draft → approved | docs/plans/PLAN-0019-companies-stage-3-other-banks-pdf.md | — |
