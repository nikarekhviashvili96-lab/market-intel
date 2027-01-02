---
id: specs-index
type: guide
title: სპეციფიკაციები — ინდექსი და წესები
---

# სპეციფიკაციები (specs)

სპეციფიკაცია აღწერს ერთ ფუნქციას ისე, რომ მისი შემოწმება მანქანურად შეიძლებოდეს: რა პრობლემას წყვეტს (რომელ მიზანს — G1, G2… [[intent]]-დან), რა შედის და რა არა, მოთხოვნები (REQ-NNN) და მიღების კრიტერიუმები (Given / When / Then), რომელთაგან თითოეული ასახელებს gate-ს ან eval-ს, რომელიც მას დაამტკიცებს.

**ცხოვრების ციკლი:** `/spec` ქმნის `SPEC-NNNN-slug.md`-ს სტატუსით `draft` → შევსების შემდეგ `review` → `spec-reviewer` subagent-ი ამოწმებს → მფლობელი: `/approve spec NNNN` (`approved`). დამტკიცება შესაძლებელია მხოლოდ მაშინ, როცა `intent.md` უკვე `accepted`-ია. გეგმა (`/feature-plan`) მხოლოდ დამტკიცებულ სპეციფიკაციაზე იწერება. შეცვლა: ჯერ ხელახლა გახსნა (მხოლოდ `status: draft`), მერე რედაქტირება და ხელახალი დამტკიცება; მთლიანად ახალი ვერსია — ახალი ფაილი ველით `supersedes`.

| სპეციფიკაცია | სათაური | სტატუსი |
|---|---|---|
| [[SPEC-0001-foundation-walking-skeleton]] | Foundation and walking skeleton — US 10Y from FRED to one chart, with auth, RLS and sharing rules | review |
| [[SPEC-0005-portfolio-and-watchlist]] | Portfolio section — Watchlist and Portfolios (holdings, P&L, time-weighted performance) | review |
| [[SPEC-0006-named-watchlists]] | Named watchlists — several Watchlist lists, a default "General" | draft |
| [[SPEC-0007-wm-analytics]] | WM Analytics — a blended benchmark and six risk tools for a portfolio | draft |
| [[SPEC-0008-ai-digest-and-news-sentiment]] | AI Digest and news sentiment — Claude writes the words, the engine every number | draft |
| [[SPEC-0009-per-asset-sentiment-and-positioning]] | What the market thinks — per-asset news tone and CFTC positioning | draft |
| [[SPEC-0010-multi-currency-and-positioning-fix]] | Any market, any currency — official FX to USD; and the positioning fix | draft |
| [[SPEC-0011-company-page]] | Company page (v4a) — price, chart, statistics, profile, financials, analysts, position, news | draft |
| [[SPEC-0012-georgia-section]] | Georgia section — Pension Fund of Georgia, Geostat unemployment and GDP, Georgia news by region | draft |
| [[SPEC-0014-analytics-batch2]] | Analytics Batch 2 — explaining returns and acting on them (real-history performance, attribution, exposures, IPS) | draft |
| [[SPEC-0015-sell-lots-and-entered-price]] | Sell lots and the entered price — realised P&L, withdrawals in TWR and MWR, lots at the price paid | draft |
| [[SPEC-0016-design-batch-warm-desk]] | Design batch — speed, the Warm Desk look, the Signal brand, a Home page, and navigation that works with Back | review |
| [[SPEC-0017-economy-hub-phase-1]] | Economy hub, phase 1 — one Economy section and one country template, with no new data | review |
| [[SPEC-0018-economy-emerging-markets]] | The site's menu (Markets, Economy, News, Regulatory, Portfolio; a bottom bar on a phone), the new country page order, and the Economy hub's Emerging Markets (Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan): key figures, the policy rate from the central banks' pages, filtered news, analysis on Generate, "More data" | draft |
| [[SPEC-0019-regulatory-newsletter]] | Regulatory Newsletter — a monthly issue written from the Radar's sources, a Generate button, shown at Regulatory → Newsletter | draft |
| [[SPEC-0020-weekly-letter]] | Weekly letter — a second kind of issue in the newsletter system, shown at Markets → Weekly (market figures from the database, the portfolio as two percentages, AI from the companies' own posts) | draft |
| [[SPEC-0021-investing-tab]] | News → Investing — deals, banks and funds, markets and large companies from free outlets, moved out of Global | draft |
| [[SPEC-0023-today-home-page]] | The home page "Today" — nine blocks from stored data: the date and three cities' times, the lari cards, one main story, "Market mood", the watchlist's movers, the digest's points, the comparison chart, rates and inflation, the newsletter and the Radar | review |
| [[SPEC-0022-newsletter-generate-period-and-skip]] | Generate newsletter — three period choices ("Since my last issue", "From - to", one past month) and the tick box "Skip what I already have"; amends SPEC-0019 REQ-1904 without reopening it | review |
| [[SPEC-0024-economy-euro-area-uk-japan]] | Economy — Euro area, United Kingdom and Japan on the one country template (the owner's pages) | review |
| [[SPEC-0025-research]] | Research — a report on one country and topic from the public web (Overview or Comparison with standards), owner only, at Regulatory → Research | review |
| [[SPEC-0026-companies-stage-1]] | Companies, stage 1 — a company's page (summary with no view on the price, Business, Quality and debt, Peers) and the Compare page, for US non-financial companies from SEC filings, with audit checks and five industry playbooks; owner only; documents only until the owner's approvals | draft |
| [[SPEC-0027-companies-stage-2-valuation]] | Companies, stage 2 — the valuation of ordinary US companies, made when the page is opened: the method recommended by the kind of company, the full working, Bear, Base and Bull beside today's price, what the price implies, sliders, a sensitivity table; code calculates every number; documents only until the owner's approvals | draft |
| [[SPEC-0028-companies-stage-3-other-banks-pdf]] | Companies, stage 3 — companies outside the SEC from their structured annual reports, banks with their own page and method, a public annual report uploaded as a PDF | draft |
| [[SPEC-0029-companies-page-of-the-views]] | Companies — the page of the views: from history, analysts' forecast, my judgement, side by side, never averaged | draft |
