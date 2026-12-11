---
id: todo
type: memory
title: დავალებები — რას ვაკეთებ ახლა, რა მოდის შემდეგ, რა გელოდება შენ
status: living
related:
  - "[[plan]]"
  - "[[progress]]"
  - "[[PROPOSALS]]"
---

# დავალებები (tasks/todo.md)

ეს არის აგენტის კონკრეტული სამუშაო სია — ის, რასაც ახლა ვაკეთებ და რასაც შემდეგ გავაკეთებ, ნაბიჯ-ნაბიჯ. [[plan]] დიდი რუკაა (ეტაპები), [[progress]] — სად ვართ, `docs/plans/PLAN-NNNN` — ერთი ფუნქციის დამტკიცებული გეგმა, [[PROPOSALS]] — იდეები, რომლებიც შენს „კის" ელოდება. აქ კი წერია ყოველი დავალება, რომელიც უკვე გადაწყვეტილია და შესასრულებელია. `<!-- auto -->` ბლოკი ყოველ სესიის დაწყებაზე და ყოველი compact-ის შემდეგ ავტომატურად ეწოდება აგენტს, რომ მეხსიერების შეკუმშვის შემდეგაც იცოდეს, რას აკეთებდა.

წესები (`tasks` gate — მანქანური შემოწმება — ამოწმებს 1-ს და 3-ს):

1. ყოველ დავალებას აქვს ნომერი `D-NNN`, რომელიც არასდროს მეორდება; ახალი ნომერი = ამ ფაილში ყველაზე დიდი + 1 (L-011).
2. ფორმა: `- [ ] D-NNN — რა (წყარო) — verify: როგორ გავიგებთ, რომ შესრულდა`. წყარო: შენი მოთხოვნა თარიღით, `PLAN-NNNN T3` ან `P-NNN`. ფუნქციის ამოცანის ტექსტი თავის PLAN-შია — აქ მხოლოდ ბმული და მდგომარეობა.
3. მონიშვნა `[x]` მხოლოდ ქვითრით: ხაზი მთავრდება `✓ YYYY-MM-DD · <commit | მფლობელი | ფაილი>`; commit-ის ნომერი ნამდვილად უნდა არსებობდეს.
4. სამზე მეტი ნაბიჯის სამუშაო ჯერ აქ იწერება; თუ დიდია ან ორაზროვანი — ჯერ შენ გაჩვენებ.
5. რასაც მხოლოდ შენ აკეთებ ან წყვეტ, დგას „შენ გელოდება"-ში, ზუსტი ბრძანებით ან კითხვით.
6. `/session-close` ამ ფაილს ასწორებს: დასრულებულს ქვემოთ გადაიტანს, 14 დღეზე ძველს წაშლის (ისტორია git-სა და ეპიზოდებშია).

<!-- auto: todo-now:start -->
## ახლა

- Stage 4/6 — Markets and Portfolio live; PR #49 (grid pass) and PR #51 (instant add, named watchlists, logos, News/Radar cards) merged and deployed; SPEC-0006 waits for `/approve spec 0006`.

## შემდეგი

- [ ] D-047 — News pictures: list which picture hosts the stored `image_url`s really use and add them to `web/lib/logos.ts` IMAGE_HOSTS (found 2026-12-08: the first list is a guess) — verify: News cards on live show pictures for the common publishers
- [ ] D-012 — PLAN-0001 close: tick T6 after D-020; tick T8 on the owner's word — verify: both ticked in PLAN-0001
- D-046 · D-039 · D-040 · D-017 · D-042 — see the queue
<!-- auto: todo-now:end -->

## რიგი

- [ ] D-039 — Overview grid: tile sizes uneven — a layout pass (owner, 2026-11-29); built in PR #49 (91a3a12), screenshots at 375 and 1440 show every tile 176 px — verify: the owner's look on live
- [ ] D-040 — News page visually weak — a design pass (owner, 2026-11-29); built in PR #49 (91a3a12): categorised feed, Market Snapshot, donut — verify: the owner's look on live
- [ ] D-042 — C (replace the old dashboard) moved after v3 (owner, 2026-11-29) — verify: picked up after v3 ships
- [ ] D-045 — Named watchlists — several watchlists (e.g. MAG7 with all 7 tickers, other themed lists), switch via dropdown, create/rename/delete like Portfolios. New table → short SPEC (owner, 2026-11-29); built in PR #51 (f8aed6a), SPEC-0006 draft — verify: an approved SPEC for named watchlists
- [ ] D-046 — the owner's look on live at PR #51: Watchlist (lists, instant add, logos), News cards and chips, Radar themes and sorting (owner, 2026-12-08) — verify: the owner's word; also whether a ticker was removed between ingest runs 48114294128 and 48128537743 (32 → 31 series) — 2026-12-11: the public logs show 3 private tickers at 17:06 UTC and 2 at 18:18 UTC (one minute after PR #51 merged and its migration ran): one owner-only ticker stopped being tracked (it left every list and portfolio), not a job failure; the daily runs since track 26 private tickers. Which ticker it was, and whether GOOG is in General now, cannot be read from the public log and the agent has no live-database read — the owner's look at General
- [ ] D-048 — v3 WM Analytics: Portfolio → Analytics tab, blended benchmark, six panels, the Portfolios benchmark chart ([[SPEC-0007-wm-analytics]], owner, 2026-12-11) — verify: PR merged, gates green, the owner's look on live and `/approve spec 0007`
- [ ] D-049 — tickers with less than 10 years of Yahoo history (young listings) ask for 10 years in every daily run (seen in run 48599075925: 9 private tickers with window 2016-12-10) — harmless, a little slower; `needs_history` could accept the oldest Yahoo date (found 2026-12-11) — verify: a daily run asks those tickers for the recent window only
- [ ] D-017 — eslint 9.39.5 is deprecated (npm warning, 2026-11-20) — move `web/` to a supported ESLint with a matching `eslint-config-next`, after the owner's yes to the install (owner, 2026-11-20) — verify: `npm --prefix web ci` prints no ESLint deprecation; `lint` gate green

## შენ გელოდება


- [ ] D-033 — close PLAN-0002 (every task ticked): after the owner's `/approve plan 0002` the agent sets it `done` (owner, 2026-11-29) — verify: PLAN-0002 `done`
- [ ] D-016 — in T8: y-axis ticks in round steps (0.25 / 0.5 / 1.0), 1D and 1Y change in bp next to the latest value, hover / tap tooltip with date and value (owner, 2026-11-20; PLAN-0001 deviations) — merged in PR #23 and live (`fc9383e`); left: the owner's look on the phone — verify: a failing test first for each, then green; the owner sees all three on the phone
- [ ] D-018 — revoke two Supabase access tokens (Account → Access Tokens): the old `market-intel-ci` and this session's CLI login token; the `SUPABASE_ACCESS_TOKEN` Actions secret is already deleted (2026-11-28, `gh secret list` shows three names) (owner, 2026-11-28) — verify: the Access Tokens page lists neither
- [x] D-020 — PLAN-0001 T6 check: GitHub → Actions → ingest → Run workflow, tick "simulate_failure" → GitHub's failure email arrives; after 02:17 UTC the first scheduled run is on the Actions tab (owner, 2026-11-28). 2026-11-29: the 02:17 UTC schedule did not fire at all (no `schedule` run on record, workflow `active`), so no email could fire; look again after 2026-11-30 02:17 UTC. 2026-12-08: the schedule fires (first 46412390390, 11-30, green); scheduled runs 12-04…12-08 failed (Geostat 404, fixed in 91a3a12), so GitHub should have emailed the owner — verify: the email arrived; the scheduled run is green — 2026-12-11: five "Run failed: ingest" emails from GitHub in the owner's Gmail (12-04…12-08); scheduled runs 48330555095 (12-09) and 48599075925 (12-10) green ✓ 2026-12-11 · owner

- [ ] D-006 — Claude Code-ის გადატვირთვა: ქვედა ზოლზე „auto mode on" აღარ უნდა ჩანდეს; თუ ჩანს — `Shift+Tab` ან `claude --permission-mode default` — verify: ზოლზე default რეჟიმი

## დასრულებული

- [x] D-031 — scheduled ingest runs recorded: schedule fires; green 11-30/12-01/12-03, red 12-04…12-08 (Geostat 404), fixed and run 48114294128 green; no Vercel Cron needed ✓ 2026-12-08 · progress.md
- [x] D-041 — lifestyle filter for Finnhub general news, parser test drops a lifestyle item and keeps a markets item ✓ 2026-12-08 · 91a3a12
- [x] D-044 — `site.spec.ts` waits for /markets after login; `npx playwright test` 17/17 green ✓ 2026-12-08 · 91a3a12

- [x] D-043 — Portfolio section live: `portfolio` exposed, `GITHUB_DISPATCH_TOKEN` in Vercel, SPEC-0005 + ADR-0102 approved; live test passed ✓ 2026-11-29 · owner
- [x] D-038 — v2 Portfolio + Watchlist: SPEC-0005 built and merged (PR #45) ✓ 2026-11-29 · 1616c31
- [x] D-034 — design pass of the site: shadcn/ui, editorial theme, format fixes (PR #41) ✓ 2026-11-29 · a868d08

- [x] D-037 — `/approve spec 0004` ✓ 2026-11-29 · owner
- [x] D-036 — GitHub secret `FINNHUB_API_KEY` added; the ingest run 46286199415 stored 100 news items ✓ 2026-11-29 · owner
- [x] D-035 — ingest runs 46280723830 and 46286199415: six ETFs via yahoo, bis/fsb/ecb/eba/fed/boe and finnhub success, 0 failed ✓ 2026-11-29 · progress.md

- [x] D-032 — SPY only, no FMP upgrade; the five other ETFs removed from the registry and the job, their tiles gone; FMP history kept to 13 months ✓ 2026-11-29 · docs/domain/georgia-sources.md
- [x] D-026 — every non-shareable source (VIX, HICP, NBG, FMP) stays owner-only until the owner invites viewers ✓ 2026-11-29 · docs/domain/fred.md
- [x] D-025 — the owner looked and approved SPEC-0002 ✓ 2026-11-29 · aa9408e
- [x] D-029 — engine PR #32 merged by the owner ✓ 2026-11-29 · 549fb52
- [x] D-028 — ETF price source: FMP, owner-only (Stooq blocks scripts, Alpha Vantage free too short and unadjusted); the owner added `FMP_API_KEY` ✓ 2026-11-29 · docs/specs/SPEC-0003-georgia-and-etfs.md
- [x] D-030 — Georgia series loaded live (FX 3,050 days each, 90 decisions in the window, CPI 132 months) and a rerun added 0 (ingest runs 46250196833, 46250319957) ✓ 2026-11-29 · progress.md
- [x] D-027 — ETF price source checked: Tiingo's free plan forbids storage and display; recorded with sources and options ✓ 2026-11-29 · docs/domain/georgia-sources.md
- [x] D-024 — engine PR #27 merged by the owner ✓ 2026-11-28 · 1acfe19
- [x] D-023 — engine PR #24 (`e2e` gate): closed by the owner on purpose (engine frozen) ✓ 2026-11-28 · owner
- [x] D-013 — B4 = PLAN-0001 T9 — live at `https://market-intel-gold.vercel.app`; owner's phone check; demo PR #22 blocked; verifier `VERDICT: pass` ✓ 2026-11-28 · 9a27287
- [x] D-021 — PLAN-0001 T9 owner checks: phone login at the live address (owner: "phone ok"); the demonstration PR #22 made by the agent through the contents API (owner's instruction): `gates` red on four systems, merge blocked, closed ✓ 2026-11-28 · owner
- [x] D-019 — PLAN-0001 T7 owner steps — done by the agent through the Supabase CLI (owner's instruction); the owner set a password through the recovery email and saw `DGS10` 4.85 % on 2026-11-25 ✓ 2026-11-28 · owner
- [x] D-011 — B2b = PLAN-0001 T4 + T5 — PR #15 merged; CI ran 66 database tests; live run 46139471202 stored 2,499 dates, newest 2026-11-25 ✓ 2026-11-28 · cb536e0
- [x] D-010 — B2a = PLAN-0001 T3 — PR #14 merged; migrations over the pooler (PR #16); live probe run 46137876798: "insert ok, update refused, delete refused" ✓ 2026-11-28 · eb3786c
- [x] D-015 — the B2 checklist: project `idcribhmpkbjtjibqasm` (Frankfurt), `ingest_writer`, four Actions secrets (the FRED key kept, no rotation — owner) ✓ 2026-11-28 · owner
- [x] D-008 — B1 = PLAN-0001 T2 — PR #12 merged after green `gates`; the owner checked the page locally ✓ 2026-11-20 · 2756a3e
- [x] D-009 — push `chore/session-close-2026-11-15` and merge its PR (owner, 2026-11-15) — PR #6 merged ✓ 2026-11-15 · 0817545
- [x] D-014 — `gh auth login` in the browser (P-010, the owner's step) ✓ 2026-11-15 · owner

- [x] D-007 — PLAN-0001 T1 on `feat/t1-python-foundation` (PLAN-0001 T1) — PR #8 merged ✓ 2026-11-15 · 86d0e36

- [x] D-003 — intent §5 items for SPEC-0001 decided or verified in the spec and `docs/domain/`; the rest moved to SPEC-0002 ✓ 2026-11-15 · 705f148
- [x] D-004 — `/spec` → SPEC-0001, spec-reviewer two rounds, `/approve spec 0001` ✓ 2026-11-15 · 7700717
- [x] D-005 — PR `feat/intent` merged after green `gates` (PR #3) ✓ 2026-11-15 · c83e57f
- [x] D-001 — `/intent`: იდეა [[intent]]-ის §1-ში, ინტერვიუ, მშენებლის შემოწმება ✓ 2026-11-14 · 4856f3a
- [x] D-002 — მფლობელის იდეა და `/approve intent` ✓ 2026-11-14 · მფლობელი
