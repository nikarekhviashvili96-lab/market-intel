---
id: plans-index
type: guide
title: ფუნქციების გეგმები — ინდექსი და წესები
---

# ფუნქციების გეგმები (plans)

გეგმა ერთ დამტკიცებულ სპეციფიკაციას ამოცანებად შლის: ყოველი ამოცანა (`- [ ] T1 …`) ასახელებს, რომელ მოთხოვნას (REQ) და მიღების კრიტერიუმს ემსახურება და როგორ შემოწმდება; ცალკე წერია, რომელი gates უნდა იყოს მწვანე, როგორ დავბრუნდეთ უკან, და — თუ ორკესტრაცია ჩართულია — კოდის ციკლი (Sonnet 5.5 წერს, Opus 5.5 ამოწმებს, მაქს. 2 ბრუნი).

**ცხოვრების ციკლი:** `/feature-plan` ქმნის `PLAN-NNNN-slug.md`-ს (`draft`) → მფლობელი: `/approve plan NNNN` (`approved`) → აგენტი ასრულებს: `in-progress` → `done`. დამტკიცებულ გეგმაში აგენტს შეუძლია მხოლოდ ამოცანების მონიშვნა, სტატუსის წინ წაწევა და ჩანაწერის დამატება სექციაში `## გადახრები` (რა შეიცვალა შესრულებისას და რატომ). დანარჩენი ცვლილება = ხელახლა გახსნა და ხელახალი დამტკიცება.

პროექტის დიდი რუკა (ფაზები) ცალკეა: [[plan]].

| გეგმა | სათაური | სპეციფიკაცია | სტატუსი |
|---|---|---|---|
| [[PLAN-0001-foundation-walking-skeleton]] | Foundation and walking skeleton — build plan for SPEC-0001 | [[SPEC-0001-foundation-walking-skeleton]] | draft |
| [[PLAN-0002-georgia-and-etfs]] | Economy (Georgia) and ETF tiles — build plan for SPEC-0003 | [[SPEC-0003-georgia-and-etfs]] | draft |
| [[PLAN-0003-sell-lots-and-entered-price]] | Sell lots and the entered price — build plan for SPEC-0015, with the "Show on Today" flag | [[SPEC-0015-sell-lots-and-entered-price]] | approved |
| [[PLAN-0004-economy-hub-phase-1]] | Economy hub, phase 1 — build plan for SPEC-0017 (one Economy section, one country template, no new data) | [[SPEC-0017-economy-hub-phase-1]] | draft |
| [[PLAN-0005-menu-and-page-order]] | The new menu, then the new country page order — build plan for SPEC-0018 step A, parts A1 and A2 | [[SPEC-0018-economy-emerging-markets]] | draft |
| [[PLAN-0006-regulatory-newsletter]] | Regulatory Newsletter — build plan for SPEC-0019 (a real issue by hand on live by 30 December 2026, the first automatic issue on 3 January 2027) | [[SPEC-0019-regulatory-newsletter]] | draft |
| [[PLAN-0008-today-home-page]] | The home page "Today" — build plan for SPEC-0023 in two pull requests (blocks 1, 2, 3, 5, 7 and the removals; then 4, 6, 8, 9, with a stop for the owner after the "Market mood" test) | [[SPEC-0023-today-home-page]] | draft |
| [[PLAN-0007-newsletter-generate]] | Generate newsletter on the site — build plan for SPEC-0022 (three period choices, "Skip what I already have"); replaces PLAN-0006's task T15 | [[SPEC-0022-newsletter-generate-period-and-skip]] | draft |
| [[PLAN-0009-investing-tab]] | News → Investing — build plan for SPEC-0021 (the rule first, then the six feeds, then the tab) | [[SPEC-0021-investing-tab]] | in-progress |
| [[PLAN-0010-emerging-markets-figures]] | Emerging Markets pages with figures — build plan for SPEC-0018 step B (Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan); steps B2, C, D and part A3 are not planned in it (PLAN-0007 … PLAN-0009 are on other branches) | [[SPEC-0018-economy-emerging-markets]] | draft |
| [[PLAN-0011-weekly-letter]] | Weekly letter — build plan for SPEC-0020 (Markets → Weekly; three additive migrations; the workflow's part only after the issue of 3 January) | [[SPEC-0020-weekly-letter]] | draft |
| [[PLAN-0012-emerging-markets-policy-rate]] | The policy rate from the five central banks' own pages — build plan for SPEC-0018 step B2 | [[SPEC-0018-economy-emerging-markets]] | draft |
| [[PLAN-0013-emerging-markets-country-news]] | Country news for the five countries and Georgia's two topics — build plan for SPEC-0018 step C | [[SPEC-0018-economy-emerging-markets]] | in-progress |
| [[PLAN-0014-emerging-markets-analysis]] | "What is happening" with Generate — build plan for SPEC-0018 step D | [[SPEC-0018-economy-emerging-markets]] | draft |
| [[PLAN-0015-economy-euro-area-uk-japan]] | Economy — Euro area, United Kingdom and Japan: three country pages, 18 registry rows, two small readers | [[SPEC-0024-economy-euro-area-uk-japan]] | draft |
| [[PLAN-0016-research]] | Research — the check and the page reader first, then storage, the workflow, the site; Overview, then Comparison | [[SPEC-0025-research]] | draft |
| [[PLAN-0017-companies-stage-1]] | Companies, stage 1 — the sources proved first, then the tables, the reader and the checks, the measures, the pages, Compare; the agents' half last, after the owner's word on the methods | [[SPEC-0026-companies-stage-1]] | draft |
| [[PLAN-0018-companies-stage-2-valuation]] | Companies, stage 2 — the proofs first, the engine with its hand checks, the control calculations on three companies, then the page in slices: three values, sliders, the full working, the implied assumption and the sensitivity table, the checks beside, the ten companies | [[SPEC-0027-companies-stage-2-valuation]] | draft |
| [[PLAN-0019-companies-stage-3-other-banks-pdf]] | Companies, stage 3 — two proofs, what a company is, Other, the banks' measures, engine and page, Compare, the PDF way last | [[SPEC-0028-companies-stage-3-other-banks-pdf]] | draft |
