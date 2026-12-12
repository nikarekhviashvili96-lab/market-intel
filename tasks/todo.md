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

- Stage 4/6 — v2.1 any market, any currency live, SPEC-0010 approved; Watchlist add flow (search, logos, speed) live in PR #75. Waits for the owner to add tickers on live and look (D-058, D-059).

## შემდეგი

- [ ] D-058 — v2.1 on live with real data: add BGEO.L (or another non-USD ticker), check that its NBG rate series downloads and the Watchlist / Portfolios / Analytics figures look right (owner, 2026-12-11; spec approved) — verify: a stored `NBGGEL<X>` series on live and the owner's word
- [ ] D-059 — Watchlist add flow on live (PR #75): type VWRA → VWRA.L suggested in USD; add it — row at once with price, USD, 1Y and "loading history"; logos after the next quote run (Vanguard V, Lion Finance lion) (owner, 2026-12-11) — verify: the owner's word; a stored `website` / `fund_family` for BGEO.L in `markets.quotes`
- [ ] D-047 — News pictures: list which picture hosts the stored `image_url`s really use and add them to `web/lib/logos.ts` IMAGE_HOSTS (found 2026-12-08: the first list is a guess) — verify: News cards on live show pictures for the common publishers
- [ ] D-012 — PLAN-0001 close: T6 ticked 2026-12-11; tick T8 on the owner's word — verify: both ticked in PLAN-0001
- D-050 · D-053 · D-048 · D-049 · D-046 · D-039 · D-040 · D-017 · D-042 — see the queue
<!-- auto: todo-now:end -->

## რიგი

- Batch 2026-12-12 (owner's session brief, four phases in order, one PR each, merge on green): all four phases and both analytics batches merged; hotfix PR #81 (fad3cbf: one failed feed no longer stops the ingest run — a pre-existing `_settle` bug, run 48962420706) and PR #84 (a66ccc0: `scheduler.dispatch_log` records GitHub's real status, ADR-0103 3b). Next = D-070, then D-066 · D-067 · D-068
- [x] D-060 — Batch Phase 1: logos at Add — website / issuer / FMP-US / initials resolved in the Add request; backfill every tracked ticker without a logo (owner, 2026-12-12) — verify: PR merged, gates green, VWRA.L, BGEO.L, ASML.AS and a new ticker show one logo on Watchlist, Portfolios, Overview (the company page: D-061) — PR #77, migration live in run 48946177295; ASML.AS stays on initials (Hunter gives a photo, FMP not used outside the US) ✓ 2026-12-12 · 150d378
- [x] D-061 — Batch Phase 2: v4a company page `/company/<symbol>` — header, chart ranges, key stats, profile, financials, analysts, my position, news; Yahoo cached 15 min (owner, 2026-12-12) — verify: PR merged, one parser test per Yahoo module, screenshots BGEO.L / MSFT / VWRA.L at 375 and 1440 light and dark, coverage report — PR #78; SPEC-0011 draft; Finnhub company news waits for `FINNHUB_API_KEY` in Vercel ✓ 2026-12-12 · cc58d9c
- [x] D-064 — Analytics track Batch 1 (Portfolio Analytics), a second track in its own worktree and branch, one PR, rebase on main + gates before merge; must not touch News, Radar, Georgia, ingest feeds, Watchlist logos or the company page (owner, 2026-12-12) — risk depth, layout, Monte Carlo — verify: PR merged, gates green, two numbers per new metric re-derived independently by the orchestrator — PR #80; 37 numbers re-derived in numpy, all match ✓ 2026-12-12 · da68d0c
- [x] D-065 — Analytics track Batch 2 (Portfolio Analytics), same rules as D-064 (owner, 2026-12-12) — TWR/MWR, attribution, what-if, exposures, IPS-lite, factsheet — verify: as D-064 — PR #83, SPEC-0014 draft; ~50 numbers re-derived (Brinson sums to active return, XIRR, HHI, rebalancing, OLS/FF3, IPS states), all match; main merged in with both sides kept ✓ 2026-12-12 · b0419fb
- After both tracks (owner, 2026-12-12): D-066 · D-067 · D-068, then the open gaps (D-047, D-049, D-050, D-012)
- [ ] D-066 — GOOG logo shows blank: find why (profile, Hunter picture, shape rule) and fix (owner, 2026-12-12) — verify: GOOG shows a logo or initials on Watchlist, Portfolios, Overview and the company page, never blank
- [ ] D-067 — empty cells show "—" instead of being blank, on Watchlist / Portfolios tables (owner, 2026-12-12) — verify: an e2e check on a row with a missing value
- [ ] D-068 — AUM (total assets) for funds on the company page and where funds are listed (owner, 2026-12-12) — verify: VWRA.L shows AUM from Yahoo or "—" with the reason recorded
- [x] D-062 — Batch Phase 3: Georgia section — Pension Fund of Georgia series, Georgia news (region field), Georgia page (owner, 2026-12-12) — verify: PR merged, one parser test per new source, screenshots at 375 and 1440 — PR #79, SPEC-0012 draft; migration live (run 48962358279); fund's published returns not ingested (prose/PDF only), Civil.ge refused by its robots.txt ✓ 2026-12-12 · af56440
- [x] D-063 — Batch Phase 4: News & Radar redesign, AI news tab, new institutions, paging, Supabase-triggered schedule (owner, 2026-12-12) — verify: PR merged, parser test per new source, pager test, screenshots, first scheduled runs on time — PR #82, SPEC-0013 draft, ADR-0103 proposed; Radar "Other" 75.4 % → 16.8 %; IMF, IADI, EBRD skipped (403 / login / no feed); first Supabase dispatch on time: run 48972078049 "ingest feeds" at 12:05:01 UTC, green (prices and digest: D-070) ✓ 2026-12-12 · 8df38fb
- [ ] D-070 — first Supabase-dispatched prices run (22:30 UTC = 02:30 Tbilisi) and digest run (03:30 UTC = 07:30 Tbilisi) start on time, and the GitHub backups skip them (owner, 2026-12-12) — verify: Actions list shows "ingest prices" ~22:30 and "digest" ~03:30 by workflow_dispatch, "ingest backup …" / "digest backup" skipped; the next ingest log's `scheduler:` lines show `accepted (204)`
- [ ] D-069 — 1TV's feed answers HTTP 403 to GitHub's runners (runs 48963726413, 48972078049) — the only government-leaning Georgia outlet with a feed, so the Georgia news line is one-sided until it returns (owner, 2026-12-12) — verify: the owner names another outlet or accepts the gap; a run stores its items

- [ ] D-039 — Overview grid: tile sizes uneven — a layout pass (owner, 2026-11-29); built in PR #49 (91a3a12), screenshots at 375 and 1440 show every tile 176 px — verify: the owner's look on live
- [ ] D-040 — News page visually weak — a design pass (owner, 2026-11-29); built in PR #49 (91a3a12): categorised feed, Market Snapshot, donut — verify: the owner's look on live
- [ ] D-042 — C (replace the old dashboard) moved after v3 (owner, 2026-11-29) — verify: picked up after v3 ships
- [ ] D-045 — Named watchlists — several watchlists (e.g. MAG7 with all 7 tickers, other themed lists), switch via dropdown, create/rename/delete like Portfolios. New table → short SPEC (owner, 2026-11-29); built in PR #51 (f8aed6a), SPEC-0006 draft — verify: an approved SPEC for named watchlists
- [ ] D-046 — the owner's look on live at PR #51: Watchlist (lists, instant add, logos), News cards and chips, Radar themes and sorting (owner, 2026-12-08) — verify: the owner's word; also whether a ticker was removed between ingest runs 48114294128 and 48128537743 (32 → 31 series) — 2026-12-11: the public logs show 3 private tickers at 17:06 UTC and 2 at 18:18 UTC (one minute after PR #51 merged and its migration ran): one owner-only ticker stopped being tracked (it left every list and portfolio), not a job failure; the daily runs since track 26 private tickers. Which ticker it was, and whether GOOG is in General now, cannot be read from the public log and the agent has no live-database read — the owner's look at General
- [ ] D-048 — v3 WM Analytics: Portfolio → Analytics tab, blended benchmark, six panels, the Portfolios benchmark chart ([[SPEC-0007-wm-analytics]], owner, 2026-12-11) — verify: PR merged, gates green, the owner's look on live and `/approve spec 0007`
- [ ] D-050 — Analytics fixes (owner, 2026-12-11): 1Y showed nothing (a calendar year has ~251 returns < 252) → minimum 90 % of the window's trading days; no `?p=` → picker only; VaR USD on the included holdings — verify: PR merged, `web/tests/wm-analytics.test.ts` green, the owner's look at 1Y on live
- [ ] D-053 — sentiment gauges beyond VIX ([[sentiment-sources]], 2026-12-11): Cboe put/call is the only free, exchange-published one; AAII needs a membership; CNN's feed is undocumented; Cboe's terms read 2026-12-11: storing or showing its data needs Cboe's prior written consent, so put/call stays out of the digest — verify: the owner decides whether to request Cboe's consent
- [ ] D-049 — tickers with less than 10 years of Yahoo history (young listings) ask for 10 years in every daily run (seen in run 48599075925: 9 private tickers with window 2016-12-10) — harmless, a little slower; `needs_history` could accept the oldest Yahoo date (found 2026-12-11) — verify: a daily run asks those tickers for the recent window only
- [ ] D-017 — eslint 9.39.5 is deprecated (npm warning, 2026-11-20) — move `web/` to a supported ESLint with a matching `eslint-config-next`, after the owner's yes to the install (owner, 2026-11-20) — verify: `npm --prefix web ci` prints no ESLint deprecation; `lint` gate green

## შენ გელოდება


- [ ] D-016 — in T8: y-axis ticks in round steps (0.25 / 0.5 / 1.0), 1D and 1Y change in bp next to the latest value, hover / tap tooltip with date and value (owner, 2026-11-20; PLAN-0001 deviations) — merged in PR #23 and live (`fc9383e`); left: the owner's look on the phone — verify: a failing test first for each, then green; the owner sees all three on the phone
- [ ] D-018 — revoke two Supabase access tokens (Account → Access Tokens): the old `market-intel-ci` and this session's CLI login token; the `SUPABASE_ACCESS_TOKEN` Actions secret is already deleted (2026-11-28, `gh secret list` shows three names) (owner, 2026-11-28) — verify: the Access Tokens page lists neither
- [ ] D-006 — Claude Code-ის გადატვირთვა: ქვედა ზოლზე „auto mode on" აღარ უნდა ჩანდეს; თუ ჩანს — `Shift+Tab` ან `claude --permission-mode default` — verify: ზოლზე default რეჟიმი

## დასრულებული

- [x] D-057 — Positioning from the 3-year percentile and per-asset tone; v2.1 any market, any currency with official FX to USD (owner, 2026-12-11) ✓ 2026-12-11 · 889ee3d
- [x] D-051 — v6a AI Digest + news sentiment ([[SPEC-0008-ai-digest-and-news-sentiment]], owner, 2026-12-11): facts, guard, `digest.yml`, two owner-only tables, Overview card, archive, News chips and donut — verify: PR merged, gates green, one manual dispatch on live stores a good digest, `/approve spec 0008` — 2026-12-11: PR #59 and redesign PR #61 merged; live runs 48768995243 and 48777540489 stored good digests; waits for the owner's look at the real card and `/approve spec 0008` ✓ 2026-12-11 · 73234f4
- [x] D-056 — Market read, one digest per date, guard retry, Regenerate speed, per-asset sentiment (owner, 2026-12-11) ✓ 2026-12-11 · f51c3dd

- [x] D-055 — Digest page depth + Regenerate (owner, 2026-12-11): full digest, Our read, risks, trends, archive, owner-only Regenerate with cooldown and daily limit ✓ 2026-12-11 · 09d83d3

- [x] D-054 — Digest card redesign + market sentiment (owner, 2026-12-11): sections with `cause_id`, guard rules (cause, double sign, jargon), engine card numbers, sentiment box, light/dark ✓ 2026-12-11 · f60392e
- [x] D-052 — the secret `CLAUDE_CODE_OAUTH_TOKEN` set by the owner; `gh secret list` shows the name (11:00 UTC) ✓ 2026-12-11 · owner

- [x] D-020 — PLAN-0001 T6: five GitHub "Run failed: ingest" emails in the owner's Gmail (12-04…12-08); scheduled runs 48330555095 (12-09) and 48599075925 (12-10) green; T6 ticked ✓ 2026-12-11 · owner
- [x] D-033 — PLAN-0002 set `done` after the owner's `/approve plan 0002` (PR #55) ✓ 2026-12-11 · docs/plans/PLAN-0002-georgia-and-etfs.md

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
