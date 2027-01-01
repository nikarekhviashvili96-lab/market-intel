---
id: plan
type: roadmap
title: სამოქმედო გეგმა — ეტაპები, მიმდინარე ეტაპი, backlog
status: living
updated: 2026-10-11
related:
  - "[[intent]]"
  - "[[progress]]"
---

# სამოქმედო გეგმა (roadmap)

ეს არის პროექტის დიდი რუკა: რა ეტაპებად მივდივართ და სად ვართ ახლა. ეტაპები ძრავის სამუშაო ციკლია ([[ADR-0001-foundation-and-sdlc-loop]]); სად ხარ, ყოველი სესიის დასაწყისში და სტატუსის ზოლში ჩანს (🧭, [[ADR-0011-idea-first-stage-conductor]]). კონკრეტული ფუნქციის დეტალური გეგმა ცალკე ფაილია — `docs/plans/PLAN-NNNN-…` ([[docs/plans/README]]) — და მხოლოდ დამტკიცებულ სპეციფიკაციაზე დგება; აგენტის კონკრეტული დავალებები — [[todo]]. ქვემოთ, `auto` მარკერებს შორის ბლოკი ყოველ სესიის დაწყებაზე და ყოველი compact-ის შემდეგ ავტომატურად ეწოდება აგენტს, როგორც სამუშაო მეხსიერება — ამიტომ მოკლე და ზუსტი უნდა იყოს. აახლებს `/session-close`.

<!-- auto: current-phase:start -->
## Current stage: F4 — plan and build (Companies)

Goal: Companies with the ten companies before the freeze of 1 January 2027, 12:00 UTC; the automatic newsletter of 3 January protected; stage 3 after it.

- [ ] Companies, stage 1 (PLAN-0017): the better choice of peers is live (#416, #419), 9 of 10 companies have new lists; open: the newest stored close on the page, and a price at once when a company is added (D-783 B)
- [ ] Companies, stage 2, valuation (PLAN-0018): the lab is live (#415 to #427), switched on for every company; the Valuation page waits in #432; then the small card in place of the old block, the fresh look at ten companies, typed single years on a branch
- [ ] Companies, stage 3 (PLAN-0019): documents wait for the owner, 2 January in the evening; the team of "Deep analysis" (D-775) still to be written in
- [ ] The cash river: on the company's page (#421) and in the lab as Money flow (#424, #427); it does not move by itself yet (D-783 C)
- [ ] Older open items of the batch of 25 to 27 December: the list below this block
<!-- auto: current-phase:end -->

### Open items of the batch of 25 to 27 December (moved here on 2026-12-31, as they were)

- [ ] Generate (PLAN-0007): #202–#204, #206 merged; owed — one Generate on live by the owner
- [ ] Today (PLAN-0008): #222 merged; #229's blocks came with the new design (#254); "Market mood" waits for the owner's look at its test
- [ ] The new design (owner's order of 2026-12-26): #249, #254, #258 merged and live; leftovers and the owner's look signed in
- [ ] Investing tab (PLAN-0009): #207, #208, #210, #212 merged; the owner's look
- [ ] Emerging Markets figures and pages (PLAN-0010, PLAN-0012 PR 1, PLAN-0013): #214, #217, #218, #228, #243 and Armenia's rate #265 merged; the owner's look signed in
- [ ] The Weekly (PLAN-0011): T1–T7 merged (#230, #227, #234); T8, the portfolio sentence, merged (#271); the workflow (T9) only after the issue of 3 January
- [ ] Emerging Markets analysis (PLAN-0014): #251 merged (migration, workflow, one Kazakhstan text stored); T7, the owner's block, merged (#270); T8's pictures merged (#275) except the United States page; the viewer rule waits for the owner
- [ ] Euro area, UK, Japan (PLAN-0015): figures #252 and pages #259 merged; the owner's look
- [ ] Research (PLAN-0016): T1–T6 and the workflow of T7 merged (#245, #246, #248, #253, #260, #264); the one probe (run 52025259792) failed 5 of 14 proofs; the repair (#273) and the PDF limits (#276) merged; the repaired probe (run 52081566114) passed 17 lines and failed one (`plugins`) — stopped, the next step is the owner's (D-699); no Overview, no T8
- [ ] Older items owed to the owner: the list under "open items carried" below; `/approve live 0002`, `/approve live 0004`

### F4 — open items carried from before 2026-12-26

Earlier goal: Markets, Portfolio + Watchlist, WM Analytics and the AI Digest live — SPEC-0002 … SPEC-0014 approved; [[SPEC-0015-sell-lots-and-entered-price]] built and merged; the Economy hub phase 1 ([[SPEC-0017-economy-hub-phase-1]]) merged, waiting for the owner's look. Engine frozen except the fast commit hook.

- [ ] v2.1 on live with a real non-USD ticker: its NBG rate series downloads (D-058)
- [ ] Watchlist add flow (PR #75): the owner's look on live — search, VWRA.L, logos (D-059)
- [ ] T8 browser checks with D-016 — all green (PR #49, #56); tick on the owner's word
- [ ] Grid/visual pass (PR #49) and PR #51 cards — the owner's look (D-039, D-040, D-046)
- [ ] WM Analytics — the owner's look at 1Y and at the new benchmark switch (PR #94) (D-048, D-050, D-073)
- [ ] Fixes of 2026-12-13 (PR #95): the owner's look at GOOG's logo and "—" cells; next prices run asks young tickers the recent window (D-066, D-067, D-049)
- [ ] News picture hosts from live data (D-047)
- [ ] Georgia news: Alia in or out — the owner decides (D-069)
- [ ] Sell lots and the entered price ([[PLAN-0003-sell-lots-and-entered-price]]): all pull requests merged and the database steps done with the owner on 2026-12-21 (#131–#133, #139, #141); owed — the owner ticks one portfolio "Show on Today", the re-check of D-097 on 2026-12-28, the Pension Fund decision (D-096)
- [ ] Design batch "Warm Desk" ([[SPEC-0016-design-batch-warm-desk]]): phases 0-6 merged; the cache of ADR-0104 complete (PR #118, #142); design drift — #135, #146 merged, #148 open, 18 rows wait for the owner's decision (D-101); the owner's look on live (D-076)
- [ ] Closes in one database answer ([[ADR-0106-closes-in-one-answer]]): decision, migration, probe and code merged 2026-12-20 (PR #123–#126); owed — the probe's viewer check (D-091) and the owner's look at the live portfolio pages
- [ ] Economy hub, phase 1 ([[SPEC-0017-economy-hub-phase-1]], [[PLAN-0004-economy-hub-phase-1]], both approved 2026-12-21): T1–T7 done, the plan is `done` (the owner's look on live, 2026-12-22; the phone view not verified); owed — D-102 (tests that catch a wrong number), then `/approve live 0004`. Order of the next phases (owner, 2026-12-22, D-103): Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan (an "Emerging Markets" entry) before the Euro area, United Kingdom and Japan

### F4 — done so far

- [x] Fixes batch 2026-12-13: Brinson benchmark (PR #94), UI/data fixes (PR #95), Georgia runner feed probe (PR #96), SPEC-0015 draft (PR #97); first Supabase prices and digest dispatches on time (D-070) (2026-12-13)

- [x] Batch 2026-12-12: logos at Add (PR #77), company page (PR #78), Georgia section (PR #79), News/Radar redesign + Supabase schedule (PR #82, #84), Analytics Batches 1 and 2 (PR #80, #83), feeds hotfix (PR #81) — all live; first dispatch `accepted (204)` (2026-12-12)

- [x] Watchlist add flow — ticker search, logos tied to the company, a full row at once — PR #75 (15f7b3b), migration live (2026-12-11)

- [x] Positioning from the percentile and per-asset tone (PR #71, d5073af); v2.1 any market, any currency (PR #72, 889ee3d), migration and EWU/EFA/EWJ backfill live (2026-12-11)
- [x] AI Digest (live; Market read, one per date, per-asset sentiment PR #66/#67): `/approve spec 0008` and `/approve spec 0009` by the owner (2026-12-11)

- [x] Market read, one digest per date, guard retry, faster Regenerate, CFTC positioning — PR #66 (f51c3dd), fix PR #67 (73df8c2), live run 48808573497 green (2026-12-11)

- [x] Digest page depth (Our read, risks, trends, archive) and Regenerate — PR #63 (09d83d3), fix PR #64 (93a0c09), live run 48786247393 green (2026-12-11)

- [x] AI Digest live (token set by the owner) and redesigned with market sentiment — PR #61 (f60392e), live run 48777540489 green (2026-12-11)

- [x] Analytics fixes PR #58 (f19a5de) and v6a AI Digest PR #59 (459451a), migration live (2026-12-11)
- [x] v3 WM Analytics — PR #56 (f2fc3d6), migration and benchmark backfill live (2026-12-11)
- [x] T6 schedule and stale rule — failure emails confirmed, scheduled runs green (D-020, 2026-12-11)
- [x] SPEC-0006 and PLAN-0002 approved (PR #53, #55)
- [x] SPEC-0004 — Markets section, Yahoo prices, News, Radar; approved and live (PR #42, #43, 2026-11-29)
- [x] Design pass — shadcn/ui, editorial theme, format fixes (PR #41, 2026-11-29)
- [x] SPEC-0003 — Economy (Georgia) live (PR #34); approved (PR #38, 2026-11-29)
- [x] SPEC-0002 — live (PR #26, #28, #29, #33); approved (PR #37, 2026-11-29)

- [x] T7 site through RLS — PR #17 + PR #19; the owner logged in and saw the live chart (2026-11-28)
- [x] B4 = T9 deploy and live proof — PR #20; `https://market-intel-gold.vercel.app`, owner's phone check, verifier pass (2026-11-28)
- [x] T1 Python foundation and gates (PR #8)
- [x] B1 = T2 fixture chart page (PR #12)
- [x] B2a = T3 live pooler proof (PR #14, #16)
- [x] B2b = T4 schema and access rules + T5 ingest (PR #15; first live write 2,499 dates)

### F3 — done

- [x] [[ADR-0100-stack-and-hosting]] and [[ADR-0101-data-and-access-model]] accepted (2026-11-15)
- [x] [[PLAN-0001-foundation-walking-skeleton]] approved (2026-11-15)

### F2 — done

- [x] [[intent]] §5 items: SPEC-0001's handled in the spec and `docs/domain/`; the rest go to SPEC-0002 (2026-11-15)
- [x] SPEC-0001 → spec-reviewer (2 rounds) → `/approve spec 0001` (2026-11-15)

### F1 — დასრულებული

- [x] ძრავა დაყენებულია: git, commit-ის შემოწმებები და ხელსაწყოები პირველ სესიაზე თავისით ეწყობა ([[ADR-0011-idea-first-stage-conductor]])
- [x] შენი იდეა — ჩაიწერა [[intent]]-ის §1-ში (2026-11-14)
- [x] `/intent`-ის ინტერვიუ, მერე `/approve intent` (2026-11-14, `bfb67d7`)

## ეტაპები

| ეტაპი | შინაარსი | დასრულების ნიშანი | სტატუსი |
|---|---|---|---|
| F1 | განზრახვა — შენი იდეა და `/intent`-ის ინტერვიუ ([[intent]]) | `/approve intent` | დასრულდა 2026-11-14 |
| F2 | სპეციფიკაცია — SPEC-0001: რა უნდა შეეძლოს პირველ ვერსიას, შემოწმებადი კრიტერიუმებით | spec-reviewer გავლილი → `/approve spec 0001` | done 2026-11-15 |
| F3 | არქიტექტურა — რით აშენდეს: სტეკი, მონაცემები, ჰოსტინგი (პროექტის ADR-ები, ADR-0100-დან) | პროექტის ADR accepted | done 2026-11-15 (ADR-0100, ADR-0101) |
| F4 | გეგმა და აშენება — PLAN-0001, კოდი, კარიბჭეები | ყველა gate მწვანე; verifier: pass; შედეგი ნანახია | current — PLAN-0001 |
| F5 | ჩვენება და პილოტი — ცოცხალი ტესტი, მეტრიკები, შემდეგი ფუნქცია | მეტრიკები მიღწეულია პილოტზე; შენი `/approve live N` | — |
| F6 | გაშვება და დაკვირვება — ცოცხალი შედეგი, საზომები (სპეციფიკაციის §6), ხარჯი, drift, უკუკავშირი → ახალი სპეციფიკაცია ([[ADR-0013-sdlc-loop-2026-upgrade]]) | დაკვირვების რიტმი დგას; ცოცხალი შეცდომა ტესტად ბრუნდება | — |

## Backlog

- ორკესტრაციის ჩართვა პირველ სპეციფიკაციაზე — P-001, [[PROPOSALS]]; II ეტაპი (Fable, GPT და სხვა მოდელები) — მფლობელის გადაწყვეტილებით, ახალი ADR-ით — [[ADR-0005-maker-checker-orchestration]]
- დონე 1 კარიბჭეები სტეკის ADR-თან ერთად — P-002
- GitHub remote + CI, რომ კარიბჭეები ღრუბელშიც გაეშვას — P-003 (remote და CI-ის ჩართვა გაკეთდა 2026-11-14; პირველი მწვანე PR ჯერ მოსალოდნელია)
- Georgia news ფილტრის სიზუსტე (ყოფილი G5) — roadmap v2, [[intent]] §4
- Stop hook-ის გაფართოება პროექტის ტესტებზე — ეტაპ 3–4-ზე, მფლობელის თანხმობით ([[intent]] §5)
- დისპეჩერის ჩართვა კალიბრაციის შემდეგ — P-004, [[ADR-0009-decision-model-dispatcher]]
- პირველი eval-ნაკრები — პირველი სპეციფიკაციის მიღების კრიტერიუმებიდან ([[evals/README]])
- SPEC-0002 — the remaining v1 pages (Overview, Economy US/Georgia, News), owner MFA, an email service only if viewers need self-service reset, page-speed target, old-dashboard replacement rule; remaining [[intent]] §5 items (GDP definition, series IDs, units, Yahoo/Alpha Vantage/NBG/Geostat/news-source terms)
- Overview grid: tile sizes uneven — a layout pass (owner, 2026-11-29)
- News page looks visually weak — a design pass (owner, 2026-11-29)
- News: filter lifestyle noise out of Finnhub general news (e.g. CNBC personal-life pieces) (owner, 2026-11-29)
- C — replace the old dashboard: moved after v3 (owner, 2026-11-29)
- Stage 6: monthly check that the scheduled job is still enabled (GitHub disables it after 60 days without activity — [[github]])

## მფლობელის გადაწყვეტილებების მოლოდინში

- PLAN-0001 T1: yes to switch on the `lint` and `unit` gates; later owner steps in T3, T5, T7, T9
- წინადადებები → [[PROPOSALS]]
- ძრავის ADR-ები (`scope: engine`) შენგან დამტკიცებას არ ელოდება — [[docs/adr/README]]
