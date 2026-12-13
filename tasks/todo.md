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

- Stage 4/6 — fixes batch of 2026-12-13 merged: PR #94 (Brinson benchmark, D-073), PR #95 (GOOG logo, "—" cells, young tickers), PR #96 (Georgia runner feed probe), PR #97 (SPEC-0015 draft). Scheduled dispatches on time (D-070 done).

## შემდეგი

- D-074 — the owner: SPEC-0015's six questions and `/approve spec 0015`; then D-075 — an ADR for the sales table, then the plan
- D-066 · D-067 · D-073 — the owner's look on live; D-049 — the next prices run's log
- D-068 · D-047 — fund AUM on live, news picture hosts from live data
- D-058 · D-059 — the owner's look on live (non-USD ticker, add flow)
- D-050 · D-012 · D-053 · D-048 · D-046 · D-039 · D-040 · D-017 · D-042 — see the queue
<!-- auto: todo-now:end -->

## რიგი

- [ ] D-058 — v2.1 on live with real data: add BGEO.L (or another non-USD ticker), check that its NBG rate series downloads and the Watchlist / Portfolios / Analytics figures look right (owner, 2026-12-11; spec approved) — verify: a stored `NBGGEL<X>` series on live and the owner's word
- [ ] D-059 — Watchlist add flow on live (PR #75): type VWRA → VWRA.L suggested in USD; add it — row at once with price, USD, 1Y and "loading history"; logos after the next quote run (Vanguard V, Lion Finance lion) (owner, 2026-12-11) — verify: the owner's word; a stored `website` / `fund_family` for BGEO.L in `markets.quotes`
- [ ] D-047 — News pictures: list which picture hosts the stored `image_url`s really use and add them to `web/lib/logos.ts` IMAGE_HOSTS (found 2026-12-08: the first list is a guess) — verify: News cards on live show pictures for the common publishers — 2026-12-13: `edgecast-img.yahoo.net` added (PR #95); Finnhub's stored hosts need a live-database read
- [ ] D-012 — PLAN-0001 close: T6 ticked 2026-12-11; tick T8 on the owner's word — verify: both ticked in PLAN-0001
- [ ] D-066 — GOOG logo shows blank: find why (profile, Hunter picture, shape rule) and fix (owner, 2026-12-12) — verify: GOOG shows a logo or initials on Watchlist, Portfolios, Overview and the company page, never blank — 2026-12-13: cause Hunter's 16×16 white placeholder for abc.xyz; pictures under 32 px rejected, PR #95 (3070159); waits for the look on live
- [ ] D-067 — empty cells show "—" instead of being blank, on Watchlist / Portfolios tables (owner, 2026-12-12) — verify: an e2e check on a row with a missing value — 2026-12-13: `orDash` in Watchlist market cap and Portfolios latest date, unit-tested, PR #95; no e2e yet
- [ ] D-068 — AUM (total assets) for funds on the company page and where funds are listed (owner, 2026-12-12) — verify: VWRA.L shows AUM from Yahoo or "—" with the reason recorded — 2026-12-13: the company page already shows "Assets (AUM)"; Yahoo gives VWRA.L 90.75B, stocks none; not seen on live; no AUM column in the tables (needs a stored-quote column)
- [ ] D-071 — record sales (sell lots) so MWR, attribution and contributions are right after a sale; today a sold lot can only be deleted and vanishes from the history (SPEC-0014 known limit) (owner, 2026-12-12) — verify: a unit test with a buy, a partial sale and a full sale gives the hand-computed MWR, TWR and contributions; the Portfolios and Analytics tabs show the sale — 2026-12-13: specified in SPEC-0015 draft (PR #97)
- [ ] D-072 — Analytics starts each lot at the price the owner entered, not the buy date's close, so Analytics and Portfolios show the same returns (owner, 2026-12-12) — verify: a test where the entered price differs from that day's close: both tabs give the same return for the lot — 2026-12-13: specified in SPEC-0015 draft (PR #97)
- [ ] D-073 — label the Fama-French panel "US factors only" and flag non-US holdings there (owner, 2026-12-12) — verify: the panel shows the label and names each non-US holding (e2e on the demo portfolio) — 2026-12-13: built in PR #94 (535a104); e2e not run

- [ ] D-039 — Overview grid: tile sizes uneven — a layout pass (owner, 2026-11-29); built in PR #49 (91a3a12), screenshots at 375 and 1440 show every tile 176 px — verify: the owner's look on live
- [ ] D-040 — News page visually weak — a design pass (owner, 2026-11-29); built in PR #49 (91a3a12): categorised feed, Market Snapshot, donut — verify: the owner's look on live
- [ ] D-042 — C (replace the old dashboard) moved after v3 (owner, 2026-11-29) — verify: picked up after v3 ships
- [ ] D-045 — Named watchlists — several watchlists (e.g. MAG7 with all 7 tickers, other themed lists), switch via dropdown, create/rename/delete like Portfolios. New table → short SPEC (owner, 2026-11-29); built in PR #51 (f8aed6a), SPEC-0006 draft — verify: an approved SPEC for named watchlists
- [ ] D-046 — the owner's look on live at PR #51: Watchlist (lists, instant add, logos), News cards and chips, Radar themes and sorting (owner, 2026-12-08) — verify: the owner's word; also whether a ticker was removed between ingest runs 48114294128 and 48128537743 (32 → 31 series) — 2026-12-11: the public logs show 3 private tickers at 17:06 UTC and 2 at 18:18 UTC (one minute after PR #51 merged and its migration ran): one owner-only ticker stopped being tracked (it left every list and portfolio), not a job failure; the daily runs since track 26 private tickers. Which ticker it was, and whether GOOG is in General now, cannot be read from the public log and the agent has no live-database read — the owner's look at General
- [ ] D-048 — v3 WM Analytics: Portfolio → Analytics tab, blended benchmark, six panels, the Portfolios benchmark chart ([[SPEC-0007-wm-analytics]], owner, 2026-12-11) — verify: PR merged, gates green, the owner's look on live and `/approve spec 0007`
- [ ] D-050 — Analytics fixes (owner, 2026-12-11): 1Y showed nothing (a calendar year has ~251 returns < 252) → minimum 90 % of the window's trading days; no `?p=` → picker only; VaR USD on the included holdings — verify: PR merged, `web/tests/wm-analytics.test.ts` green, the owner's look at 1Y on live — 2026-12-13: all three fixes in code with tests (series.ts `minObservations`, page.tsx picker, VaR test); waits for the owner's look
- [ ] D-053 — sentiment gauges beyond VIX ([[sentiment-sources]], 2026-12-11): Cboe put/call is the only free, exchange-published one; AAII needs a membership; CNN's feed is undocumented; Cboe's terms read 2026-12-11: storing or showing its data needs Cboe's prior written consent, so put/call stays out of the digest — verify: the owner decides whether to request Cboe's consent
- [ ] D-049 — tickers with less than 10 years of Yahoo history (young listings) ask for 10 years in every daily run (seen in run 48599075925: 9 private tickers with window 2016-12-10) — harmless, a little slower; `needs_history` could accept the oldest Yahoo date (found 2026-12-11) — verify: a daily run asks those tickers for the recent window only — 2026-12-13: `run_start` treats stored history older than 13 months + 100 days as complete, PR #95; waits for the next prices run's log
- [ ] D-017 — eslint 9.39.5 is deprecated (npm warning, 2026-11-20) — move `web/` to a supported ESLint with a matching `eslint-config-next`, after the owner's yes to the install (owner, 2026-11-20) — verify: `npm --prefix web ci` prints no ESLint deprecation; `lint` gate green

## შენ გელოდება

- [ ] D-074 — answer SPEC-0015's six open questions (cost basis, proceeds, shorts, dividends, editing a sale, the form) and `/approve spec 0015` (owner, 2026-12-13) — verify: SPEC-0015's status reads approved
- [ ] D-075 — after D-074: an ADR for the sales table (touches ADR-0101 / ADR-0102), then the plan for SPEC-0015 (SPEC-0015 dependency, 2026-12-13) — verify: the ADR accepted and a PLAN draft
- [ ] D-076 — design batch of 2026-12-13 (design/BRIEF.md): SPEC-0016 written and reviewed; the owner: `/approve spec 0016`; then phases 0–6 (speed, foundation, navigation, Markets pages, Portfolio pages, Home, ride-along fixes), one PR each (owner, 2026-12-13) — verify: SPEC-0016 reads approved; each phase's PR merged on green with screenshots at 375 px and 1440 px in light and dark; the speed before/after table saved — 2026-12-13: approved (PR #103); owner's answers: name "Market Intel", first visit follows the device, charts in token colours with labels (max 5 + Other); the cache ADR is proposed in Phase 0 and the other phases do not wait for it
- [x] D-077 — design batch Phase 0, speed (SPEC-0016 REQ-1601 … REQ-1606): measure live before, fix what needs no cross-request cache, propose the cache ADR, measure after — verify: before/after tables in `docs/perf/`, the ADR `proposed`, PR merged on green — 2026-12-13: built on `design-p0-speed`; lab: first-load JS 209–404 → 142–181 KB gzip on every page, frame first with skeletons, Supabase calls per request almost unchanged (Portfolios 54, Analytics 60) so data arrives no sooner — that is ADR-0104's job (proposed, waits for the owner); Vercel Speed Insights added at the owner's request (the owner switches it on in Vercel). Open: authenticated live pages not measured (no login) until Speed Insights reports; Portfolios phone LCP 2.4 s misses the budget; Analytics and Factsheet measured 0.1–0.6 s slower after than before, cause not established; first request after idle on live took 5–7.7 s in 3 of 5 runs (cold start suspected, not proven); the JS-budget check runs in `npm run e2e` only, not in CI (the `e2e` gate is skipped in `tools/gates/gates.toml`, a harness file — the owner's yes needed); Watchlist and Portfolios call `warmYahooSession` on open, an outside call beyond SPEC-0011's exception (REQ-1605) — left as found; AC-1604's company fetch-count test not written ✓ 2026-12-13 · c0326e7
- [x] D-078 — design batch Phase 1, foundation (REQ-1611 … REQ-1615): tokens, fonts with Georgian fallbacks, theme switch, SignalMark, favicons and manifest — verify: unit test on SignalMark, style scan, PR merged on green ✓ 2026-12-13 · 075efd3
- [x] D-084 — design batch Phase 1b, fewer reads per request (owner, 2026-12-13; right after Phase 1, needs no cache ADR): batch the Supabase reads — one query per table for all tickers, not one per ticker (Overview 34, Portfolios 54, Analytics 60 calls today); find the cause of the Analytics and Factsheet slowdown measured in Phase 0 (LCP 1232 → 1748 ms, 1200 → 1484 ms); remove the Yahoo warm-up call on Watchlist and Portfolios page open unless it is needed (the ticker search already warms the session while the owner types); run the browser tests and the JS budget check in CI (owner's yes to the gate change, 2026-12-13) — verify: the speed script's calls-per-request column before/after, every number on screen unchanged (existing tests green), the `e2e` gate runs in the PR's CI, PR merged on green — result (branch `design-p1b-reads`, orchestrator-checked: lint clean, 504 unit, 46 browser tests, 56 screenshots): calls per request Overview 34→11, Watchlist 15→9, News 14→8, Georgia 22→16, Company 23→17, Portfolios 54→41, Analytics 60→49, Factsheet 60→55; lab speed not measurably changed by batching; the Analytics/Factsheet slowdown was measurement noise (A/B of 31bcb52 vs 0d427f0); Yahoo warm-up removed from both pages; `e2e` gate on in CI. Open: Portfolios/Analytics/Factsheet stay high (35–46k rows at 1000 per answer — needs a database function or a higher row cap, a proposal in `docs/perf/2026-12-13-reads-before-after.md`); not tried against the real data API; Company phone INP 264 ms unexplained; AC-1604 test skips the Analytics Exposures/Performance tabs; no drill case for `e2e`. Leftovers kept (no deletes tonight): `web/.tmp/`, session scratchpad. ✓ 2026-12-13 · 40e4920
- [ ] D-085 — design batch Phase 1c, the cross-request cache of ADR-0104 (owner, 2026-12-13: built as its own phase after `/approve adr 0104`; the orchestrator stops after Phase 1 is merged so the owner can approve; owner, 2026-12-13 evening: run it LAST in the batch, after Phase 6; it must work without the new secret — expiry by age only, the revalidate endpoint ships switched off until `REVALIDATE_TOKEN` exists; the secret step goes in the final report; the owner is away, never stop to ask — make the reasonable choice and record it here; for the whole night no delete command of any kind — temporary files go to the git-ignored `web/.tmp/` and stay, listed in the final report, every subagent told the same; also no `npx` / `npm exec` / installs — tools run through `npm run …` scripts only; other always-asking commands avoided per `.claude/settings.json`: `git merge/rebase/reset/restore/stash/config`, `git branch -d`, `git rm`, `git checkout -- path`, amend, any MCP tool, and a `git push` whose text contains `main`, `:`, `+` or `-f` — so branch names tonight carry none of those) — verify: ADR-0104 reads accepted; AC-1603 (a viewer never gets an owner's cached rows, both orders) and AC-1605 (refresh after ingest, fallback by age) tests green; the owner told exactly which secret to add and where; speed table before/after
- [x] D-079 — design batch Phase 2, navigation and interaction (REQ-1621 … REQ-1625): URL state by an inventory list, "← Back", pending states, 44 px targets, the pill-row rule — verify: e2e per listed control (Back, copied address), PR merged on green — result (branch `design-p2-nav`; the subagent ran out of memory before its browser run, the orchestrator finished it): 28 controls in `docs/perf/2026-12-13-url-state-inventory.md` (16 already in the address, 12 new), all 28 pass Back, copied address and nonsense value; Back link on company and factsheet; pending buttons; 44 px targets by one global phone rule; one PillRow for every pill and tab row; the Analytics tab row was squeezed to 81 px on a phone — fixed. 81 browser tests pass (35 new), lint clean, 514 unit. Open: no INP before/after table; pending state proven for Add lot only (others share the component); the asset-class select, What-if/Screen forms and Watchlist Add box are not on the pending button; the company range buttons stay a grid; portfolio pickers tested by copied address only (the test data has one portfolio); the tap test measures box size, not a hit test; the full browser suite now takes about 7 minutes. ✓ 2026-12-13 · d30f15f
- [ ] D-080 — design batch Phase 3, Markets pages restyled (REQ-1616 … REQ-1618, REQ-1632, REQ-1641 … REQ-1644) — verify: screenshots 375/1440 × light/dark per page, overflow e2e, PR merged on green — result (branch `design-p3-markets`, cheaper model, orchestrator-checked: lint clean, 573 unit, 91 browser tests, 56 screenshots viewed in part): Overview has collapsible US Economy and Georgia blocks (four figures each, state kept on the device, set before first paint); Radar: neutral theme icons, accent-tint active pill, "IFIs", two-letter tiles, IMF/IADI/EBRD last under More marked "no feed"; a colour scan test over the Markets files; News donuts at most five colours plus Other with labels; Georgian headline proven to render in Noto Georgian; flat cards, section titles, KPI tiles, sparkline restyled. Open: the restyle of company and series pages is only the shared parts; the analyst-rating colours kept; Radar has no donut to re-map; the keep-case rule is applied on Radar and tile titles, not site-wide; Overview reads 3 more windows per request for the Georgia block; the test data has no US series, so US figures were not judged by eye; the subagent ran one `rm` on its own scratch copy in `web/.tmp` against the no-delete rule.
- [ ] D-081 — design batch Phase 4, Portfolio pages restyled (REQ-1616 … REQ-1618) — verify: screenshots per page, overflow e2e, PR merged on green
- [ ] D-082 — design batch Phase 5, Home page "Today" (REQ-1631) — verify: e2e in both roles, with and without a digest, PR merged on green
- [ ] D-083 — design batch Phase 6, ride-along fixes (REQ-1651 … REQ-1654) — verify: runner probe log, parser/filter tests, `wm-classes` and Brinson tests, PR merged on green

- [ ] D-016 — in T8: y-axis ticks in round steps (0.25 / 0.5 / 1.0), 1D and 1Y change in bp next to the latest value, hover / tap tooltip with date and value (owner, 2026-11-20; PLAN-0001 deviations) — merged in PR #23 and live (`fc9383e`); left: the owner's look on the phone — verify: a failing test first for each, then green; the owner sees all three on the phone
- [ ] D-018 — revoke two Supabase access tokens (Account → Access Tokens): the old `market-intel-ci` and this session's CLI login token; the `SUPABASE_ACCESS_TOKEN` Actions secret is already deleted (2026-11-28, `gh secret list` shows three names) (owner, 2026-11-28) — verify: the Access Tokens page lists neither
- [ ] D-006 — Claude Code-ის გადატვირთვა: ქვედა ზოლზე „auto mode on" აღარ უნდა ჩანდეს; თუ ჩანს — `Shift+Tab` ან `claude --permission-mode default` — verify: ზოლზე default რეჟიმი

## დასრულებული

- [x] D-069 — 1TV's feed answers HTTP 403 to GitHub's runners (runs 48963726413, 48972078049) — the only government-leaning Georgia outlet with a feed, so the Georgia news line is one-sided until it returns (owner, 2026-12-12). Next fixes batch (owner, 2026-12-12): check several Georgian outlets with different editorial lines (e.g. Interpressnews, Imedi, Rustavi 2, Civil.ge — mind each robots.txt and terms) and include every one readable from GitHub — verify: a GitHub ingest run stores items from each included outlet; the skipped ones recorded with the reason in docs/domain/georgia-sources.md — 2026-12-13: PR #96 — runner probe run 49081951202: 1TV 403, the other four outlets fine; no government-leaning outlet has a readable feed; Alia (works, line described as xenophobic and anti-Western) kept as a probe-only candidate — the owner decides — owner's final decision 2026-12-13: no government-leaning outlet, no Alia; 1TV removed from the feeds ✓ 2026-12-13 · owner
- [x] D-070 — first Supabase-dispatched prices run (22:30 UTC = 02:30 Tbilisi) and digest run (03:30 UTC = 07:30 Tbilisi) start on time, and the GitHub backups skip them (owner, 2026-12-12) — verify: Actions list shows "ingest prices" ~22:30 and "digest" ~03:30 by workflow_dispatch, "ingest backup …" / "digest backup" skipped; the next ingest log's `scheduler:` lines show `accepted (204)` — prices run 49034630093 at 22:30:01 UTC, digest run 49061811628 at 03:30:01 UTC, backup run 49069090280 "already ran … skipped" ✓ 2026-12-13 · progress.md

- [x] D-060 — Batch Phase 1: logos at Add (owner, 2026-12-12) — PR #77, migration live in run 48946177295; ASML.AS stays on initials (Hunter gives a photo, FMP not used outside the US) ✓ 2026-12-12 · 150d378
- [x] D-061 — Batch Phase 2: company page `/company/<symbol>` (owner, 2026-12-12) — PR #78; SPEC-0011 draft; Finnhub company news waits for `FINNHUB_API_KEY` in Vercel ✓ 2026-12-12 · cc58d9c
- [x] D-062 — Batch Phase 3: Georgia section (owner, 2026-12-12) — PR #79, SPEC-0012 draft; migration live (run 48962358279); the fund's published returns not ingested (prose/PDF only), Civil.ge refused by its robots.txt ✓ 2026-12-12 · af56440
- [x] D-063 — Batch Phase 4: News & Radar redesign, AI tab, new institutions, paging, Supabase schedule (owner, 2026-12-12) — PR #82, SPEC-0013 draft, ADR-0103 proposed; Radar "Other" 75.4 % → 16.8 %; IMF, IADI, EBRD skipped; first dispatch run 48972078049 at 12:05:01 UTC green (prices and digest: D-070) ✓ 2026-12-12 · 8df38fb
- [x] D-064 — Analytics Batch 1: risk depth, layout, Monte Carlo (owner, 2026-12-12) — PR #80; 37 numbers re-derived in numpy, all match ✓ 2026-12-12 · da68d0c
- [x] D-065 — Analytics Batch 2: performance, attribution, exposures, IPS-lite, factsheet (owner, 2026-12-12) — PR #83, SPEC-0014 draft; ~50 numbers re-derived, all match ✓ 2026-12-12 · b0419fb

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
