---
id: PLAN-0004
type: plan
title: Economy hub, phase 1 — build plan for SPEC-0017 (one Economy section, one country template, no new data)
status: done
created: 2026-12-21
updated: 2026-12-22
spec: "[[SPEC-0017-economy-hub-phase-1]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0104-cross-request-data-cache]]"
---

# PLAN-0004: Economy hub, phase 1

## 1. Approach

The work is a move, so it starts by writing down what is there. **T1 records the two old pages before anything is
touched** — every figure, chart, headline, note and link, as owner and as viewer, in the states the spec names — and
that record is the yardstick for everything after it (SPEC-0017 AC-1703, AC-1704). Then the new pages are built
**beside** the old ones: first the United States on the new template at its new address (T2), then Georgia with its
Pension Fund area and news (T3). Only when both new pages pass "nothing lost, nothing added" does the navigation
change (T4) and the old pages turn into redirects (T5). At every step the site works and one page can be opened and
compared.

No decision here needs a new ADR: the stack ([[ADR-0100-stack-and-hosting]]), who may read what
([[ADR-0101-data-and-access-model]]) and what is kept between requests ([[ADR-0104-cross-request-data-cache]]) stay as
they are. The list of countries is a list in the code for now; whether it should become a table is the stage-3
question intent §5 names, and it is asked when phase 2 adds countries, not here. No migration, no new series, no new
source, no install: if a task finds it needs one, it stops and the owner is told why (SPEC-0017 §3).

Everything is one pull request on one branch (`economy-hub-phase-1`), one task per commit.

**What the old pages show today** (read from the code on 2026-12-21; T1 checks the record against this list):

- `/markets/us-economy` — the page header ("US Economy" and its description line); four key figures: CPI
  year-on-year (CPIAUCSL), Fed funds rate (DFF), unemployment rate (UNRATE), payrolls monthly change (PAYEMS); the
  chart "Inflation vs the Fed funds rate" (CPI, core CPI, Fed funds; 10 years) with its caption; the chart "Payrolls
  and unemployment" (5 years) with its caption; the sources footer with the FRED notice. No news, no calendar, no
  stale badge.
- `/markets/georgia` — the page header ("Georgia" and its description line, which names the four news topics); the
  tiles "National Bank of Georgia" (policy rate, GEL/USD, GEL/EUR); the tiles "Geostat" (CPI, unemployment, GDP) with
  the chart "Inflation vs the policy rate"; the tiles "Pension Fund of Georgia" (net assets, the three portfolios'
  return this year, participants) with the chart "Unit price of each pension portfolio"; "Latest Georgia news" — the
  five newest headlines of the four topics, each with its topic, and the link "All Georgia news →"; the sources
  footer. Tiles carry a "stale" badge when late and "not available to viewers" for a viewer; the news block has two
  empty-state sentences (viewer / nothing loaded).
- Around them — the header's sections Markets and Portfolio (the logo leads to Today); the Markets tabs Overview, US
  Economy, Georgia, News, Radar, Digest; the Overview's blocks "US Economy" and "Georgia" and Today's quick links,
  which open the two pages; the redirects `/economy` → `/markets/us-economy` and `/georgia` → `/markets/georgia`.

## 2. Tasks

- [x] T1 — **The "before" record.** Add to the browser tests' demo data (`web/e2e/fake-supabase.ts`) the states the spec names, as additions that leave every existing test as it is: a stale Pension Fund tile, a tile hidden from viewers, an empty Georgia news list. Write `web/e2e/economy-record.spec.ts`: it opens the two OLD pages as owner and as viewer in those states, collects every figure (label, value, note, badge), chart (title, caption, plotted series), headline with its topic, credit line and series link, and compares them with the committed file `web/tests/fixtures/economy-before.json`; a unit test `web/tests/economy-before.test.ts` checks that the record holds every block of the list in §1. The file is written once by this task from the old pages and never regenerated afterwards. The task also notes the old pages' cold database-read counts that `closes-calls.spec.ts` and `cache.spec.ts` assert today. (AC-1703; M-001) — verify: `npm --prefix web run test -- economy-before`; `bash scripts/e2e.sh`
- [x] T2 — **The template, with the United States on it.** New: the country entry type and the list of countries (`web/lib/economy/countries.ts`), the one page `web/app/economy/[country]/page.tsx` with the blocks in the spec's order (the intro's place empty, Indicators, More for this country, Calendar, News), and the United States entry. The page reads through the same cached readers as the old page. Failing tests first: `web/e2e/economy.spec.ts` "nothing lost" and "nothing added" for the United States against T1's record, "an empty block says so" ("No calendar yet", "No country news yet" with its link, no "More" area, no intro), and an unknown country answers "not found". The old page still exists. **The owner can see it:** `/economy/united-states` on the pull request's preview, beside `/markets/us-economy`. (REQ-1702, REQ-1703, REQ-1704, REQ-1705; AC-1703, AC-1704, AC-1706) — verify: `bash scripts/e2e.sh`
- [x] T3 — **Georgia on the same template.** The Georgia entry: the two indicator groups and their chart, the Pension Fund tiles (tile kinds that already exist: net assets, a portfolio's return this year, participants) and its chart as "More for this country", and the news (the stored Georgia sources, five headlines, the existing four-topic filter, the link to all Georgia news). Failing tests first: "nothing lost" and "nothing added" for Georgia in all four states of the record; `web/tests/economy-template.test.tsx` "one template for every country" — a third, test-only entry with indicators, news and a "More" group renders with no change to page code, and a search finds no country name in the template's files. (REQ-1703, REQ-1704, REQ-1705; AC-1703, AC-1704, AC-1705) — verify: `npm --prefix web run test -- economy-template`; `bash scripts/e2e.sh`
- [x] T4 — **Navigation.** The header gets Today, Markets, Economy, Portfolio (`web/lib/nav.ts`, `web/app/components/AppNav.tsx`) with the spec's rules for the current item; the Economy section gets its country tabs (`web/app/economy/layout.tsx`); Markets keeps four tabs; the Overview's two blocks and Today's quick links open the new addresses. Failing tests first: `economy.spec.ts` "four sections, also on a phone" (order; each item's box inside a 375 px screen; no sideways scroll; the current item on `/`, on a country page and on a series page) and "the links lead to Economy". If the four names do not fit at 375 px after spacing is tightened, the spec's default applies ("Today" by the logo alone at phone width) and a dated line says so under `## გადახრები`. **The owner can see it:** screenshots of the header at 375 px and 1440 px, light and dark, in the pull request. (REQ-1701, REQ-1706; AC-1701, AC-1708) — verify: `bash scripts/e2e.sh`
- [x] T5 — **The old addresses become redirects.** `web/next.config.ts`: `/markets/us-economy` → `/economy/united-states`, `/markets/georgia` and `/georgia` → `/economy/georgia`, permanent and in one step; `/economy` → `/economy/united-states`, temporary. The two old page folders are replaced by the redirects (their code now lives in the template and the entries); every existing browser test that opens an old address opens the new one with its assertions unchanged; `economy-record.spec.ts` of T1 is retired into `economy.spec.ts` (the record file stays). Failing tests first: `economy.spec.ts` "old addresses lead to the new pages in one step" (status of the first answer, no second redirect, `?x=1` kept, signed in and signed out); `web/tests/no-old-address.test.ts` (the search of `web/app`, `web/lib`, `web/e2e`, `web/tests`). Removing the two old page files is done with a commit that the owner's rule "no delete of any kind" allows only as part of this approved plan — see §5. (REQ-1702, REQ-1706; AC-1702, AC-1708; M-002) — verify: `npm --prefix web run test -- no-old-address`; `bash scripts/e2e.sh`
- [x] T6 — **Same access, same cost.** `economy.spec.ts` "who sees what" (signed out → login; no role → "no access"; a viewer gets no row of a source that is not shareable); `cache.spec.ts` on the new addresses in both orders of visits; `outside-calls.spec.ts` and `closes-calls.spec.ts` with the old pages' counts (noted in T1) as the limits; the page JavaScript budget unchanged; the brand mark's section keys follow the new section. (REQ-1707; AC-1707, AC-1709; M-003, M-004) — verify: `bash scripts/e2e.sh`; `bash .claude/hooks/py.sh tools/gates/gate.py`
- [x] T7 — **Show it and merge.** Screenshots of both country pages at 375 px and 1440 px, light and dark, beside the old pages' (taken in T1); the pull request's text lists what changed in SPEC-0002, SPEC-0012 and SPEC-0016 (SPEC-0017 §3) and what was not verified; the `verifier` subagent; merge on green (no migration in it). Then the owner's look on live, phone included: the four names in the header, Economy → United States and Georgia, an old bookmark. (every AC's "what you will see") — verify: `verifier` → `VERDICT: pass`; the owner's word

Trace: REQ-1701 → T4 · REQ-1702 → T2, T5 · REQ-1703 → T2, T3 · REQ-1704 → T2, T3 · REQ-1705 → T2, T3 ·
REQ-1706 → T4, T5 · REQ-1707 → T6. AC-1701 → T4 · AC-1702 → T5 · AC-1703 → T1, T2, T3 · AC-1704 → T2, T3 ·
AC-1705 → T3 · AC-1706 → T2 · AC-1707 → T6 · AC-1708 → T4, T5 · AC-1709 → T6. M-001 → T1–T3 · M-002 → T5 ·
M-003, M-004 → T6.

## 3. Gates, tests and evals

- Must be green before the merge: `bash .claude/hooks/py.sh tools/gates/gate.py` (graph, json, toml, python, shell,
  eol, secrets, instructions, tasks, budget, lint, unit, e2e) and the pull request's CI `gates`.
- Added: unit and browser tests only — the tests named in §2. No new gate, so no new drill case. The page
  JavaScript budget of the `e2e` gate is not raised: if the template does not fit, that is a question to the owner.
- No install is needed as far as the code read shows; if one turns out to be needed, the task stops and asks first.
- One browser test run at a time on the owner's computer (P-014).

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]], stage I): Sonnet 5.5 writes the code, Opus 5.5 checks it, at most 2 rounds per task — only if `orchestration/config.toml` has `enabled = true`. Whether or not it is, the pull request gets the `critic-correctness` lens on T2–T3 (the "nothing lost, nothing added" comparison) and the `critic-security` lens on T5–T6 (redirects, who sees what) before it is merged; a background subagent stops at 90 minutes (P-013).

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| Something on an old page is lost in the move | T1's record, taken first and checked against the list in §1; both directions tested in T2 and T3 | `git revert` of the pull request: the old pages, tabs and redirects are back; no data was changed |
| The demo data lacks a state the live pages have | T1 adds the states the spec names before recording | — |
| Four names do not fit a phone header | T4 measures at 375 px; the spec's default is written down (the logo stands for Today at phone width) | `git revert` |
| A redirect loops or goes in two steps | T5 asserts the first answer's status and that no second redirect follows | `git revert` |
| An old address cached as "moved for good" by a browser | Wanted for the three old addresses; `/economy` is temporary on purpose, so it can become a page later | A later change can only add pages at the new addresses; the three permanent redirects are not meant to be undone |
| T5 removes the two old page files, while the session's rule is "no delete of any kind" | The removal is the plan's own step, in a commit, visible in the pull request and undone by a revert; it is done with the Edit/Write tools and `git add -u`, never with a delete command the settings ask about; if the commit cannot be made that way, the old page files stay as one-line re-exports of the redirect and a dated line under `## გადახრები` says so | `git revert` |
| The template grows a branch per country | T3's test-only third country and the search for country names | — |

**Not verified until live:** the header on the owner's own phone; that the hosting answers the redirects the way the
local test server does; the speed of the new pages on live (only read counts are tested).

## 6. Done when

Every task is ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has seen the result with their own eyes.

## გადახრები

(Deviations — the heading stays in Georgian: the guard allows edits of an approved plan under it. Added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)

- 2026-12-21 — T4, the header on a phone: the four names do not fit a 375 px header. Measured after the spacing was tightened (8 px beside each name, 4 px between the buttons, 8 px between the header's parts): Today, Markets, Economy and Portfolio need 295 px and the header has 239 px for them. So SPEC-0017 §9's default applies: below 640 px the item "Today" is not shown and the logo alone stands for it (it already leads to Today); Markets, Economy and Portfolio stay whole (233 px), and no name is shortened. From 640 px up all four are shown. `economy.spec.ts` "four sections, also on a phone" checks exactly this.
- 2026-12-21 — T4, two existing browser checks changed beyond an address, because the header and the Markets tabs changed: `nav-look.spec.ts` "navigation on a phone" skips a section item that is not shown at that width (the hidden "Today"), and its "a row wider than a phone scrolls inside itself" part reads the News topics' row instead of the Markets row, which with four tabs now fits a phone; `today.spec.ts` clicks the first of the header's two links to `/` (the logo), since the item "Today" is a second one. The header's Economy button opens `/economy`, which leads to the first country (REQ-1702), so the list of countries stays out of the browser's code.
- 2026-12-21 — T5, what the record guards from now on: the two old pages are gone, so the record (`web/tests/fixtures/economy-before.json`, untouched) is compared with the new pages only, and it guards text shapes — digits and dates are masked in it, because the demo data moves with the date. Exact values were compared old page against new page, side by side in the same run, while both existed (T2–T3; the full browser suite was green at commit e9823ec). `economy-record.spec.ts` is emptied to one comment line that says where its checks moved (no file is deleted but the two pages).
- 2026-12-21 — T5, how the two old page files were removed: with a plain delete of exactly `web/app/markets/us-economy/page.tsx` and `web/app/markets/georgia/page.tsx` and `git add -u web/app/markets`, as the owner allowed for this pull request (the one exception to "no delete"; §5 had named the Edit/Write tools). Their two now-empty folders are left on disk; git does not track empty folders. `no-old-address.test.ts` also lets the old addresses stand in `e2e/economy-record.ts` and `tests/economy-before.test.ts`, which read the record by its keys — the keys are the addresses the pages had.
- 2026-12-21 — AC-1702, an unknown country (known limit, decided): `/economy/france` shows the framework's "not found" page and reads nothing from the database, but the HTTP status of the answer is 200, not 404 — the page's frame streams before the address is looked at, and the build refuses `dynamicParams = false` under `cacheComponents`. "Answers not found" therefore holds for what the reader sees and for "no database read", not for the status code. `web/proxy.ts` is not changed for it.
- 2026-12-21 — T6: the brand mark's section keys (`us-economy`, `georgia` in `SignalMark.tsx`) stay as they are — they are internal names of the mark's cells, not addresses, and renaming them would change nothing a reader sees. The read-count limits (United States at most 5 cold and 1 warm, Georgia at most 16 and 1) are asserted in `closes-calls.spec.ts`, in the same run of pages in which T1 read the old pages' counts. "A viewer gets no row of a source that is not shareable" is checked on what the server answers (the page and its raw HTML hold none of the owner's headlines and no National Bank figure, in both orders of visits): the tests' stand-in database counts requests but keeps no log of the rows it returned.
- 2026-12-22 — T7 ticked and the plan set `done` on the owner's word (2026-12-22, D-100): the owner looked at the Economy section on live and found it good. **Not verified: the phone view** — the owner has not confirmed the header and the Economy pages on a phone. Small corrections may follow. Receipt: ✓ 2026-12-22 · owner. Next for this plan: the owner's `/approve live 0004` after the pilot.
