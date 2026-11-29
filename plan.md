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
## Current stage: F4 — plan and build (SPEC-0001, SPEC-0002, SPEC-0003)

Goal: [[PLAN-0001-foundation-walking-skeleton]] closed, [[SPEC-0002-overview-and-economy-us]] and [[SPEC-0003-georgia-and-etfs]] approved — breadth on the live site, engine frozen except the fast commit hook (owner, 2026-11-29).

- [ ] T6 schedule and stale rule — merged (PR #17); tick after the first scheduled run and the failure email (D-020; the 2026-11-29 schedule never fired)
- [ ] T8 browser checks with D-016 — merged (PR #23); the `e2e` gate PR #24 was closed by the owner (engine frozen) — tick on the owner's word
- [ ] SPEC-0002 — live (PR #26, #28, #29), chart bugs fixed (PR #33); waits for `/approve spec 0002` and the owner's look (D-025)
- [ ] SPEC-0003 — Economy (Georgia) built; ETFs wait for the owner's source decision (D-028); waits for `/approve spec 0003`
<!-- auto: current-phase:end -->

### F4 — done so far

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
- ETF prices — a free source with terms that allow the use; candidates Tiingo, Alpha Vantage, FMP, not verified (D-027)
- Georgia / NBG and News pages — the rest of v1 after SPEC-0002
- Stage 6: monthly check that the scheduled job is still enabled (GitHub disables it after 60 days without activity — [[github]])

## მფლობელის გადაწყვეტილებების მოლოდინში

- PLAN-0001 T1: yes to switch on the `lint` and `unit` gates; later owner steps in T3, T5, T7, T9
- წინადადებები → [[PROPOSALS]]
- ძრავის ADR-ები (`scope: engine`) შენგან დამტკიცებას არ ელოდება — [[docs/adr/README]]
