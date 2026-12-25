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
| [[PLAN-0012-emerging-markets-policy-rate]] | The policy rate from the five central banks' own pages — build plan for SPEC-0018 step B2 | [[SPEC-0018-economy-emerging-markets]] | draft |
| [[PLAN-0013-emerging-markets-country-news]] | Country news for the five countries and Georgia's two topics — build plan for SPEC-0018 step C | [[SPEC-0018-economy-emerging-markets]] | draft |
