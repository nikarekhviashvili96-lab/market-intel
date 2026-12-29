---
id: PLAN-0008
type: plan
title: The home page "Today" — build plan for SPEC-0023 in two pull requests
status: in-progress
created: 2026-12-23
updated: 2026-12-26
spec: "[[SPEC-0023-today-home-page]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0104-cross-request-data-cache]]"
  - "[[ADR-0106-closes-in-one-answer]]"
  - "[[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]"
---

# PLAN-0008: The home page "Today"

Written together with the spec on the owner's word of 2026-12-23 ("first write a short spec and a plan and leave
both ready for my approval; do not build before I approve"). The spec is in `review`, not approved: this plan cannot
be approved before `/approve spec 0023`, and nothing of it is built before `/approve plan 0008`.

## 1. Approach

Two pull requests, as the owner said. **PR 1** rebuilds the page's frame and ships blocks 1, 2, 3, 5 and 7 with the
removals; **PR 2** adds blocks 4, 6, 8 and 9. Each passes every gate by itself and leaves a whole page on live: after
PR 1 the page has no gap where a later block will stand, because a block that is not there is simply not drawn
(REQ-2311).

Everything is read the way today's page reads: as the signed-in user through row-level security
([[ADR-0101-data-and-access-model]]), stored data through the role-keyed cache of
[[ADR-0104-cross-request-data-cache]] (`web/lib/cached.ts`), closes through the one-answer function of
[[ADR-0106-closes-in-one-answer]], the newsletter through `web/lib/issues.ts`
([[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]). Each block streams in behind its own skeleton, as
now. Every number is worked out in a pure function in `web/lib/` with a unit test written first; `web/app/page.tsx`
only places the blocks. No new package, no new scheduled job, no model call, no new workflow file. No architecture
decision is needed: nothing here is hard to reverse (see §5).

**Speed is measured first.** Today is not among the pages `web/e2e/speed.spec.ts` measures now (verified
2026-12-23), so T1 adds it and records the "before" numbers on the unchanged page before any other change.

**"Market mood" has a stop.** Its test on stored history could not be run while the documents were written (no
database access). It is the first task of PR 2 (T11) and ends with a stop for the owner's word; the block's task
(T12) starts only after a written yes. If the owner changes a part, the spec is reopened for that part first; if
the owner drops the block, T12 is struck with a dated line under the deviations and PR 2 ships without it.

**Migrations — verified against `supabase/migrations/` on 2026-12-23.**

| Migration | Needed? | Why | When |
|---|---|---|---|
| Register the pound's rate series `NBGGELGBP` if absent (one call of the existing `core.register_fx('GBP')`) | **Yes**, in PR 1 | No migration creates the row; it exists only if a pound-priced ticker was ever tracked, which was not checked on live. The call does nothing when the row exists. | T5 — the owner's yes when the task starts: merging applies it to the live database through the `migrate` workflow |
| Registry rows for PCE inflation (`PCEPI`) and the Federal Reserve's target rate | **Only if the owner answers yes to the spec's Q2**, in PR 2 | Neither is stored today | T14 — the owner's yes when the task starts |
| Anything for the mood, the chart, the movers, the calendar, the newsletter card | **No** | All read existing tables; the exchange calendar is a table in the code | — |
| The `show_on_today` column | **Not touched** | No delete of any kind; the column stays unused | — |

## 2. Steps that need the owner

**The owner's word of 2026-12-25:** the recommendation for the spec's Q1, Q2 and Q3; the working assumptions
accepted; **the approval of this plan is also the yes to its two small migrations** (the pound's series in T5, the
two US series in T14); "Market mood" is built only after the owner has seen its test. So T4 is built (the kept
calendar), T13 shows the cited headline's tone, T14 is built, and of the steps below only three remain.

| When | What | The exact words or action |
|---|---|---|
| Before anything | Approve the spec, then this plan | `/approve spec 0023`, then `/approve plan 0008` |
| Before T4 | The spec's Q1 — **answered 2026-12-25:** the kept calendar | — |
| Before T5 | The pound migration (a one-row write to the live registry when PR 1 merges) — **yes given with the plan's approval, 2026-12-25** | — |
| After T11 | Read the mood test's result; say build, change or drop. **T12 is not started before this word** | One sentence |
| Before T13 | The spec's Q3 — **answered 2026-12-25:** the tone of the headline each point cites | — |
| Before T14 | The spec's Q2 — **answered 2026-12-25:** add the two US series; the migration's yes is given with the plan's approval | — |
| After each pull request | A look at the live page on a computer and a phone | The owner's word |

A question that is not answered when its task comes up does not stop the rest: the task takes the spec's fallback
(no open/closed word; CPI and the effective rate under their true names; no tone beside a point), a dated line goes
under the deviations, and the build goes on.

## 3. Tasks

Every task writes its failing test first and commits only when the fast gates are green. One browser test run at a
time on the machine: a task's own file with `npm --prefix web run e2e -- NAME` (the package's own script, no
`npx`), the whole suite with `bash scripts/e2e.sh` before a pull request closes.

### PR 1 — the frame, blocks 1, 2, 3, 5, 7 and the removals (branch `today-pr1`, from `main`)

- [x] T1 — **The "before" record.** Add `/` to the pages of `web/e2e/speed.spec.ts`; on the unchanged page run it three times and write the medians, the spread and the database-call count of one request to `docs/perf/` as the "before" record; confirm on `main` that `/news/global`, `/regulatory/radar` and `/regulatory/newsletter` answer (the menu of PLAN-0005 is merged), else note that links use the addresses that exist until it is (REQ-2313; AC-2320, AC-2321) — verify: the record file with three runs; `npm --prefix web run e2e -- speed` with `SPEED=1`
- [x] T2 — **The three design rules.** Add them to `design/DESIGN.md` with "Today only for now"; a test in `web/e2e/typography.spec.ts` that Today's body text is 15 px and its tables 14 px and that one other page is unchanged, seen failing first; the styles scoped to Today (REQ-2315; AC-2323) — verify: `npm --prefix web run e2e -- typography`
- [x] T3 — **The frame, the head and the removals — the first thing the owner can open.** Rewrite `web/e2e/today.spec.ts` for the new order first; then the page in the owner's order with the blocks that exist so far, without the portfolio block, the quick links, the five tiles and the "Show on Today" tick on Portfolios (the column stays); the head with the date and the three cities' times from one pure function (unit test with fixed moments on both sides of a clock change); `web/e2e/cache.spec.ts` gets a new "ready" mark for Today (REQ-2301, REQ-2302, REQ-2311; AC-2301, AC-2303, AC-2319) — verify: `npm --prefix web run test -- today`; `npm --prefix web run e2e -- today`; open `/` locally: "Today", the date, three times, the digest and the Radar below
- [x] T4 — **The open/closed word (only if the owner chose the calendar in Q1).** Re-read the New York and London exchanges' own calendar pages and record hours, holidays and early closes with links and the reading date in a new `docs/domain/market-hours.md`; the table and the function "open, closed or no word" with one unit case per holiday and early close, a date past the table's end and a market without a table; a unit test that fails from 1 October of the table's last year until the next year is entered (REQ-2302; AC-2304) — verify: `npm --prefix web run test -- market-hours`. If the owner chose no word, or has not answered: the task is only a unit test that no such word is on the page, and a dated line under the deviations
- [x] T5 — **The pound's rate series (a migration: ask the owner's yes first).** One migration that calls `core.register_fx('GBP')`; a database test that the row exists afterwards and that a second run changes nothing; the sample data gets pound rows (REQ-2303, REQ-2312) — verify: `bash scripts/test.sh` with the database tests in CI; after the merge the `migrate` run lists exactly this migration, and the next daily run's log shows the series loaded
- [x] T6 — **Block 2, the lari cards.** Unit tests first: the rate in force today, the change against the rate before it, the three wordings and the amounts; then the cards with the year's line in a neutral ink, the source, the date and the link; a browser test that no element inside the cards has the up or down colour in either theme, a stale sample and a currency without rows (REQ-2303; AC-2305, AC-2306, AC-2307) — verify: `npm --prefix web run test -- lari`; `npm --prefix web run e2e -- today`
- [x] T7 — **Block 3, the main story.** Unit tests first for "which item is the cause" (Market read, then the sections in order, then none) and for the first two whole sentences of the Market read (a third sentence, a decimal number, an abbreviation, one sentence only); the picture looked up by the item's link in the stored news and shown through the image route only when its host is allowed; browser tests for the four cases (picture; no cited item; no stored picture; host not allowed) and for "no digest yet today"; the headline is the page's largest text below the title at both widths (at least 1.2 times any other block's); a sample row with markup in a title, a link that is not `https` and a picture on a host that is not allowed (REQ-2304, REQ-2301; AC-2302, AC-2308, AC-2309, AC-2324) — verify: `npm --prefix web run test -- today`; `npm --prefix web run e2e -- today`
- [x] T8 — **Block 5, the movers.** Unit tests first: the biggest rise and fall from stored closes (none positive, none negative, one ticker, no ticker, a ticker with a stale close left out), and the spec's §4.4 title rule (the name; the ticker in brackets, after a dollar sign, after an exchange's name; ON, ALL and IT standing bare; the fund issuer alone); then the block, read for the owner only, with the figures compared with the Watchlist page on the same sample data; the block's text holds nothing but the ticker, name, figures, date and the stored headline (REQ-2306; AC-2313, AC-2314, AC-2324) — verify: `npm --prefix web run test -- movers`; `npm --prefix web run e2e -- today`
- [x] T9 — **Block 7, the chart "How the markets compare".** Unit test first for rebasing each line to 100 on the first common day; the chart through the existing lazy chart loader with 1M, 3M and 1Y read once; a browser test that a period switch makes no database call and that a fund without closes is left out and named (REQ-2308; AC-2316) — verify: `npm --prefix web run test -- compare`; `npm --prefix web run e2e -- today`; `npm --prefix web run e2e -- js-budget`
- [x] T10 — **PR 1 closes.** The viewer and no-role cases, the accessibility scan at 375 px and 1440 px in both themes, the database-call and outside-call counts, the "after" speed record (three runs, the same tap: the link "Full digest") beside the "before" one; screenshots of the four combinations in the pull request; the correctness and security reviews against `REVIEW.md`, at most two rounds; the full gate; merge on green; the page checked on live signed out (it still asks for a login) (REQ-2311 to REQ-2314; AC-2319, AC-2320, AC-2321, AC-2322) — verify: `bash .claude/hooks/py.sh tools/gates/gate.py`; the pull request's `gates` check; the two records in `docs/perf/`

### PR 2 — blocks 4, 6, 8 and 9 (branch `today-pr2`, from `main` after PR 1)

- [ ] T11 — **"Market mood": the calculation and its test on stored history — then STOP for the owner.** Unit test first, `web/tests/mood.test.ts`: a hand-worked sample of the six series with every part's x, score and the average written into the test — with a date missing in one input series, a tie in a window and a FRED value one day behind SPY's — the missing-part cases and "fewer than three parts, no number" (AC-2310); then the pure function. Then the six reports of the spec's §4.3 from stored data only, read with the owner's own login and no secret in the agent's hands: an owner-only page that is linked from nowhere, opened by the owner on the pull request's preview if the preview reads the live database (not verified — checked here), otherwise one read-only query whose text this task writes for the owner to run in Supabase's SQL editor. The result is written in plain words into `docs/perf/` with the honest reading — including "it adds nothing to the VIX alone" if that is what the numbers say. **Stop: nothing of T12 is written before the owner's yes; the owner's word goes under the deviations** (REQ-2305; AC-2310, AC-2312; M-2304) — verify: `npm --prefix web run test -- mood`; the result file; the owner's word
- [ ] T12 — **Block 4, the mood block (only after the owner's yes to T11).** For the owner only (a viewer's page holds no trace of it). The number with its word, its date and the stale mark when that date is stale, "5 of 5 parts" or the missing ones by name, "How it is worked out" with each part's inputs, date and score, the sentence "our own yardstick, not a forecast"; a browser test with all parts and with one missing; beside the main story at 1440 px, under it at 375 px (REQ-2305, REQ-2301; AC-2311, AC-2302, AC-2319) — verify: `npm --prefix web run e2e -- today`
- [x] T13 — **Block 6, "From the digest".** The four points and "Watch next" word for word, compared with the Digest page in a browser test written first; the tone by the owner's answer to Q3, or none beside a point while it is open (REQ-2307; AC-2315) — verify: `npm --prefix web run e2e -- today`
- [x] T14 — **The two US series (only on the owner's yes to Q2; a migration).** First the facts: the series' pages on FRED re-read and their rows added to the table in `docs/domain/fred.md` with the sharing decision for each. Then one migration with the registry rows, a database test, and the daily job loading them (REQ-2309) — verify: `bash scripts/test.sh`; after the merge the `migrate` run and the next daily run's log
- [x] T15 — **Block 8, policy rates and inflation.** First the fact: the National Bank of Georgia's inflation target re-read from the bank's own page and recorded in `docs/domain/georgia-sources.md` with the link and the date, and the index it is defined on if a primary page names it (if none does, the record says so and the chart carries the spec's note). Browser test first for the labels, the notes and "no target line on a CPI line"; the step chart of the two rates and the two inflation charts over five years, each line named by its exact measure; with T14 done, PCE against 2 % and the target rate as steps; without it, CPI and the effective rate under their true names (REQ-2309; AC-2317) — verify: `npm --prefix web run e2e -- today`
- [x] T16 — **Block 9, the newsletter card and three Radar items.** Browser test first: the latest good issue's title, period and link for the owner, no card for anyone else or with no issue; the three newest Radar items with the Radar's own names and labels (REQ-2310, REQ-2311; AC-2318, AC-2319, AC-2324) — verify: `npm --prefix web run e2e -- today`
- [ ] T17 — **PR 2 closes.** As T10: the viewer and no-role cases for the four new blocks, the accessibility scan in the four combinations, the counts, the second "after" speed record against the same "before", screenshots, the reviews, the full gate, merge on green, then the `verifier` on the whole plan (REQ-2311 to REQ-2314; AC-2319 to AC-2322) — verify: `bash .claude/hooks/py.sh tools/gates/gate.py`; the pull request's `gates` check; `verifier` returns `VERDICT: pass`

### Trace

| Requirement | Acceptance criteria | Tasks |
|---|---|---|
| REQ-2301 the page, order, removals, one main element | AC-2301, AC-2302 | T3, T7, T12 |
| REQ-2302 the head | AC-2303, AC-2304 | T3, T4 |
| REQ-2303 lari cards | AC-2305, AC-2306, AC-2307 | T5, T6 |
| REQ-2304 main story | AC-2308, AC-2309 | T7 |
| REQ-2305 Market mood | AC-2310, AC-2311, AC-2312 | T11, T12 |
| REQ-2306 movers | AC-2313, AC-2314 | T8 |
| REQ-2307 From the digest | AC-2315 | T13 |
| REQ-2308 comparison chart | AC-2316 | T9 |
| REQ-2309 rates and inflation | AC-2317 | T14, T15 |
| REQ-2310 newsletter and Radar | AC-2318 | T16 |
| REQ-2311 access, empty, stale | AC-2307, AC-2309, AC-2319 | T3, T6, T7, T10, T12, T16, T17 |
| REQ-2312 no AI call, no outside call, no new source; outside text as data | AC-2320, AC-2324 | T5, T7, T8, T10, T16, T17 |
| REQ-2313 no slower | AC-2321 | T1, T10, T17 |
| REQ-2314 375 px, themes, accessible | AC-2322 | T10, T17 |
| REQ-2315 design rules | AC-2323 | T2 |

## 4. Gates, tests and evals

- Must be green before each merge: `bash .claude/hooks/py.sh tools/gates/gate.py` (graph, json, toml, python, shell,
  eol, secrets, instructions, tasks, budget, lint, unit, e2e) and the pull request's CI `gates`, which also runs the
  database tests and the drill; for T5 and T14 also the `migrate` dry run. Each pull request passes them by itself.
- Added: unit and browser tests only — `web/tests/mood.test.ts`, `web/tests/market-hours.test.ts`, new cases in
  `web/tests/today.test.ts`, `web/e2e/today.spec.ts` (rewritten for the new page), `web/e2e/typography.spec.ts`,
  `web/e2e/cache.spec.ts`, Today added to `web/e2e/speed.spec.ts`, and database tests for the two migrations. No new
  gate, so no new drill case.
- Never loosened to get green: the limit of 20 database calls for one request of `/`, the zero outside calls, the
  page script budget of `web/e2e/js-budget.ts`, and the accessibility scan. A limit that does not hold is a question
  to the owner, not a changed number.
- **The speed measurement.** Before: T1, three runs on the unchanged page. After: T10 and T17, three runs each, the
  same machine and the same settings (`SPEED=1`, the same stand-in delays as the before runs, written in the
  record). Pass: M-2301 of the spec. A pull request that is slower does not merge; the cause is found first.
- No level-2 eval: the page calls no model.

## 5. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]]) only if `orchestration/config.toml` has `enabled = true`.
Otherwise as in the last batches: each task in a fresh subagent with the 90-minute limit, the result checked by code,
the `critic-correctness` and `critic-security` lenses before each merge (at most two rounds), the `verifier` at the
end.

## 6. Risks and rollback

**Rollback, PR 1 and PR 2:** `git revert` of the pull request's merge commit — the page is the one before it. The
two migrations add registry rows only; a revert of the code leaves them in place, unused and harmless, and nothing is
deleted (a registered series the job keeps loading costs a few rows a day). The `show_on_today` column is not
touched, so a revert of PR 1 brings the portfolio block back with the owner's flag as it was.

| Risk | Mitigation | Rollback |
|---|---|---|
| The page is slower (a large picture, a chart, more reads) | T1's record first; the picture in a reserved box at the image route's fixed sizes; the chart through the lazy loader; series through the cache; T10 and T17 measure before merging | the pull request does not merge |
| More than 20 database calls for one request | Blocks share reads (one role read, one digest read, one closes answer for the chart, the movers and the mood); the test's limit stays | the pull request does not merge |
| A viewer receives owner-only data through a new block | Everything through row-level security and the role-keyed cache; AC-2319 searches the viewer's raw answer; the security review | revert of the merge commit |
| The mood misleads | T11's stop; the page's own sentence; the block can be dropped without touching the rest | T12 struck, or a revert of its commit |
| The hand-kept calendar is wrong or out of date | Copied from the exchanges' own pages into a domain file; no word past the table's end; the reminder test | the word is left out (one constant) |
| The pound's rows do not load after the migration | The card is left out until they do; the daily run's log is read after the merge | none needed |
| PR 2 waits for the owner's answers | Each question has a fallback in the spec; only T12 truly waits | none needed |
| The menu of PLAN-0005 is not merged when T1 starts | T1 checks; links use the addresses that exist; the old ones redirect after the menu merges | none needed |

## 7. What is not verified by this plan

- What the live database holds: the length of each stored history, whether `NBGGELGBP` exists, how many news items
  carry a picture, how often a stored title names a watchlist company.
- The look on the owner's own phone; live speed behind the login (the lab measures the production build against the
  stand-in database).
- Whether the pull request's preview reads the live database (T11 checks before relying on it).

## 8. Done when

Every task is ticked or struck by a dated line under the deviations with the owner's word; every gate is green;
`verifier` returns `VERDICT: pass`; the owner has seen both pull requests' result on live with their own eyes.

## გადახრები

(Deviations — the heading stays in Georgian: the guard allows edits of an approved plan under it. Added during
execution, old lines are never removed.)

- 2026-12-26 — Pull request #254 (branch `design-new-look-2`), Today's fix round after its review (commits 42db1ac and
  2bad2c1): the footer carries FRED's notice and terms and names Finnhub when what they belong to is on the reader's
  page; the main story's headline and text no longer wait for the picture's read; the comparison chart's fourth line
  has its own token, lighter in dark (3.64:1). The whole browser suite was run once on the joined branch: 234 passed,
  12 skipped, 2 failed and corrected (the Overview test followed the country template's key row; the new slow-picture
  test). Speed, measured once on the result (`docs/perf/2026-12-26-today-new-look.md`): all ten medians within their
  limits, the phone's warm largest paint 688 ms against 828; one of the three runs was not valid by the 25 % rule.
  The session of 11:41 is void. Undo: revert the two commits.
- 2026-12-26 — Today's look and layout change by the owner's order of 2026-12-26 (`design/OWNER-ORDER-2026-12-26.md`), which
  replaces SPEC-0023 (REQ-2315) where they differ: "Every block is a card: card fill, 1 px line on all four sides, radius
  14, padding 20-22 px, no shadow." and "Page title 28/700, card title 16/600, big figure 30/600, body 14, meta 12.
  Headline of Today's main story 34/700." The tokens, the font and the shared components come first, in the pull request
  of branch `design-new-look-1` (task D-179); Today itself is rebuilt in the order's pull request 2.
- 2026-12-25 — PR 1: the pure functions of T4 and T6 to T9 were committed before T2 and T3, and the page that places
  all of their blocks came in one commit (T3), because every block edits the same page, browser test and stand-in
  data. Tests were written first. To undo one block: remove its component from `web/app/page.tsx`.
- 2026-12-25 — PR 1: only the browser test of the changed page and the speed test were run to green on the builder's
  machine; `typography` (T2), `js-budget` (T9), `cache`, `menu`, `economy`, `skeleton` and `nav-interaction` (changed
  for the new page) and the database test (T5) are left to CI. T2, T5, T9 and T10 stay unticked until CI is green.
- 2026-12-25 — T3: `menu.spec.ts` and `economy.spec.ts` also checked the quick links that this plan removes. The
  first now checks that they are gone, the second uses the menu's own tab. To undo: revert with the page.
- 2026-12-25 — T3: `lib/load-today.ts`, `marketTiles` and the action `setTodayPortfolio` are used by no page now. They
  stay, with their tests, because nothing is deleted without the owner's word.
- 2026-12-25 — T4: the London exchange's page lists only days still to come, so its table starts on 24 December 2026.
  It also lists 28 December 2027, which the specification's reading did not have. Undo: `web/lib/market-hours.ts`.
- 2026-12-25 — T7: a digest without a stored "Market read" (an older one) shows its headline and no text under it; a
  picture that fails to load disappears together with its caption. Undo: `web/app/page.tsx`, `StoryPicture.tsx`.
- 2026-12-25 — T8, T9: the closes are read through the site's cached series read (`cachedMany`), the Overview's own,
  not through the closes function named in §1: it gives the registry's stale limit in the same answer. One request
  makes 16 database calls with nothing cached, against 18 before. Undo: `MoversBlock` and `CompareBlock`.
- 2026-12-25 — PR 1, the review: one round: security OK 1 low, correctness OK 4 medium — fixed. Page tests were added for
  no ticker on any list, a missing rise or fall card and a stale fund under the chart (AC-2313, REQ-2311c).
- 2026-12-25 — T5: the migration is renumbered from `20261225000200` to `20261225000500_spec0023_pound_rate.sql`,
  because `000300` and `000400` reached the live database first and an older number arriving later is refused. Its content is unchanged.
- 2026-12-25 — T10, the owner's decision (source: owner, 2026-12-25): "Today (#213): merge with the 12 ms miss. I accept the one line over the limit (computer, warm largest paint, 448 ms against 436). Record it as my decision in PLAN-0008's deviations, change no limit and no test, do not measure again. Bring the branch up to date and merge on green. The stop before "Market mood" stays."
  The measurement itself does not pass: 448 ms with a picture against the limit of 436 ms (468 ms without one), the
  other nine lines within their limits with a picture. No limit and no test was changed. T10's speed criterion (AC-2321) is met by the
  owner's acceptance, not by the measurement. Record: `docs/perf/2026-12-25-today-pr1.md`.
- 2026-12-25 — T2, T9 ticked: the full browser suite (204 tests) was green in CI on #213, head 0f9c4d6. T10's parts done:
  the viewer and no-role cases, the accessibility scan, the counts, the speed record, the screenshots, the reviews and
  that full gate. Its box stays open until the merge on green and the check of the live page, signed out. T5 stays
  open until the `migrate` run after the merge and the next daily run.
- 2026-12-25 — PR 2, T11: pull requests have no preview any more (`web/vercel.json` deploys only main), so the plan's
  second way is used: the owner runs one read-only query, `docs/perf/market-mood-test.sql`, in Supabase's SQL editor.
  The calculation (`web/lib/mood.ts`) and the query are built and tested on made-up prices only; there is no result
  yet, so no result file, and T11 stays unticked. **Stopped here:** no block, no place kept on the page, T12 not begun.
  T13 to T17 went on, as §2 says that only T12 waits.
- 2026-12-25 — T13: the four points are compared with the digest's card on the Overview, which shows the same short
  texts; the Digest page shows its longer ones under the same headings. "Watch next" is compared with the Digest page.
- 2026-12-25 — T14: one target series, the upper limit of the range (`DFEDTARU`), named so on the chart. Both new series
  sit on `fred-third-party`, for the owner alone until he decides otherwise. Migration `20261225001100`.
- 2026-12-25 — T15: the index of Georgia's target is on record (consumer prices, from the bank's own manual), so the
  chart carries no "not recorded" note. Until the first daily run after the merge the page shows the US CPI and the
  effective rate under their own names. A viewer sees one line of this block, Geostat's inflation with the target,
  because Geostat is the one shared source in it.
- 2026-12-25 — T15: the lari cards, the comparison chart and the rate charts share one read through `markets.closes`
  (ADR-0106): 16 database calls for one request, against 18 before the page. Undo: `storedSeries` in `web/app/page.tsx`.
- 2026-12-25 — T16: the Radar shows its three newest items whatever their day (§10 A10 of the specification), so the
  browser test of "today and yesterday" became one of the three newest. `publishedLately` is used by no page now and
  stays with its tests. The newsletter card has no skeleton: its label would name the owner's page to others.
- 2026-12-25 — T15, correction after the review of PR 2: the line above saying that a viewer sees one line of this
  block was wrong. The effective rate (`DFF`) and the US CPI (`CPIAUCSL`) sit on the shared source `fred`, so a viewer
  would have got three charts. Decided for the owner (he is away; the safer option): on Today a viewer sees only
  Georgia's inflation in this block, and the bank's rate and the US lines are drawn for the owner alone, by a role
  check in code beside the database's own rules. No sharing mark changes. Undo: `FOR_A_VIEWER` in
  `web/lib/policy-rates.ts` with the viewer test's expectation.
- 2026-12-25 — T16, after the review: a Radar title whose stored address is not whole https is plain text (AC-2324). The
  card is shared, so the same holds on the Radar page, the News pages and a country page's news. T16 is unticked until
  this is green in CI. Items published at the same moment now stand by their address, on Today and on the Radar alike.
- 2026-12-25 — T13, after the review: the specification gives no words for a block 6 whose digest is not from today, so
  it uses the main story's own: "No digest yet today. The latest one is shown." with the digest's date (AC-2309).
- 2026-12-25 — PR 2, the review: one round: security OK 1 medium 1 low, correctness 1 high 2 medium — fixed. The test of
  the mood query now checks every line of the answer except its wording; how the owner runs and reads it:
  `docs/perf/market-mood-test.md`.
- 2026-12-25 — T17, speed: not settled, T17 stays open. Six runs were tried and two are valid (processor under 25 %
  before and after); three are needed. No limit and no test was changed. Record: `docs/perf/2026-12-25-today-pr2.md`.
- 2026-12-26 — T17, speed: a third valid run was taken and the page **does not pass**. Two of ten medians are over: the
  phone's first byte (152 ms, limit 151) and the phone's warm largest paint (1,140 ms, limit 828). The cause is not
  established. No limit and no test was changed; T17 stays open for the owner's decision. Same record.
- 2026-12-26 — the owner's order of that day ("New design for the whole site", task D-180): Today is rebuilt in the new
  layout on the branch `design-new-look-2-today`, and the work of pull request #229 (T11, T13 to T16) is carried into it
  instead of being merged by itself: the date as the title with the three cities' times, row 1 the main story (headline
  34/700) and the lari as one card of three rows, row 2 the movers and the comparison chart, row 3 new from regulators
  in two columns, then From the digest, policy rates and inflation, the newsletter, and one small line of sources built
  for the reader. The migration of T14 is renumbered from `20261225001100` to `20261226002000`. Open points of SPEC-0023
  section 10a, each settled by its recommended reading: "The word Today" (the title a reader sees is the date; "Today"
  stays the page's first heading for a screen reader); "New from regulators" (row 3 is the Radar's items, the newsletter
  card follows); "The comparison chart's four lines" (the order's three line colours, the fourth an allocation
  colour); "Where Market mood stands" (nothing built or placed); "Measure speed once" (one session of three runs, no
  search for a cause). T17, speed, measured once on the result: nine lines of ten within their limit, the phone's warm
  largest paint 872 ms against 828 (over by 44 ms), taken while another builder ran browser tests, so no run is valid by
  the 25 % processor rule; no limit and no test was changed, T17 stays open for the owner's word. Record:
  `docs/perf/2026-12-26-today-new-look.md`.
- 2026-12-26 — **the owner's order "New design for the whole site" changes what this plan built and what PR 2 will build** ([the order, word for word](../../design/OWNER-ORDER-2026-12-26.md); "This message is my approval; it replaces the rules of design/DESIGN.md, SPEC-0016, SPEC-0018 (menu order) and SPEC-0023 (REQ-2315) where they differ. Record it there and in the plans that rely on them."). The page: "TODAY (computer) - Title: the date; the three cities' times on the right. - Row 1: main story two thirds, the lari one third, as three rows (name, change in words, small line, rate). - Row 2: watchlist's movers one third, how the markets compare two thirds. - Row 3: new from regulators, two columns. The blocks of the second pull request follow in the same card style." The look: "Headline of Today's main story 34/700", "body 14, meta 12", every block a card — so the three "Today only" rules of T1 (REQ-2315) end. This plan's PR 2 (#229): "Work on #229 joins this one: stop looking for the cause of its slow line, rebuild it in this layout and measure speed once on the result. "Market mood" still waits." So PR 2 is not finished as its own pull request: its blocks are rebuilt inside the order's pull request 2, and T17's second speed record is taken once, there; the stop before "Market mood" (T11, T12) stays. The order is built in its three pull requests — 1 the tokens, the shared components, the font and the menu order; 2 Today and the country template; 3 every other page (tasks D-179, D-180 and D-181 in `tasks/todo.md`). SPEC-0023 was reopened the same day (REQ-2301, REQ-2302, REQ-2303, REQ-2310, REQ-2313, REQ-2314, REQ-2315 and their criteria; the points the order leaves open are in its §10a) and waits for the owner's approval. No box of this plan is ticked or unticked by this line.
- 2026-12-27 (night, D-713; the owner's order: "Open boxes … Check each against the code. Tick only what is really there, with its proof") — **T5, T10, T14 and T16 ticked after a read-only check against `main`.** T5: migration `20261225000500_spec0023_pound_rate.sql` (#222), `tests/db/test_pound_rate.py`, the daily run of 26 December stored the pound's rate. T10: #222 merged on green; the viewer, no-role, scan and count cases are in `web/e2e/today.spec.ts`; pictures in `docs/screens/today/`; the 12 ms miss of the speed record stands on the owner's acceptance above, not on a measurement; the page signed out on live was checked on 2026-12-27 at about 22:45 Tbilisi (it sends to the login and shows no Today block). T14: migration `20261226002000_spec0023_us_target_series.sql` (#254), `tests/db/test_us_target_series.py`, both series stored by the daily run of 26 December. T16: the newsletter card and the three Radar items with their tests in `web/e2e/today.spec.ts` (#254). **Left open:** T11 (the owner runs the query of `docs/perf/market-mood-test.sql` and says the word), T12 (nothing is written before that word), T17 (it asks for the verifier on the whole plan, which cannot pass before "Market mood" is decided).
- 2026-12-28 — **"Magnificent 7" takes the place of the watchlist's movers, first part, the prices: a deviation from [[SPEC-0023-today-home-page]] REQ-2306 by the owner's order of 2026-12-28** (D-740 in [[todo]], word for word; its point 5: "add them to the daily run with their history for one month at least, independent of my watchlists … If that needs a migration that only adds, this is my yes to it"). *What was built:* the migration `20261228000100_spec0023_magnificent_seven.sql`, a registry row for each of the seven as the site writes it for a US share, for the owner alone, `on conflict do nothing`; and `ALWAYS_FETCHED` in `ingest/__main__.py`: the daily run counts the seven as tracked, so each gets its 10 years at its first run and stays fetched when it leaves a watchlist. Nothing is written to `portfolio`; every page asks for tickers by name, so they turn up nowhere by themselves. *The public log, stricter (review of #331):* a private ticker gets no line of its own any more, only its share of the totals and an unnamed line when it fails, because the lines stood in the order of the alphabet and could have shown which of the seven were held before; how many there were in all can still be read from the change of the totals once. *Tests:* `tests/test_magnificent_seven.py`, `tests/db/test_magnificent_seven.py`. The movers' block stays on Today until the second part, the new block. Undo: revert the pull request; the seven unused rows harm nothing.
- 2026-12-28 — **"Magnificent 7" takes the place of the watchlist's movers, second part, the block: a deviation from [[SPEC-0023-today-home-page]] REQ-2306 (with AC-2313 and AC-2314) by the owner's order of 2026-12-28** (D-740; "replace it with "Magnificent 7" … The movers' block and its headline leave Today. Remove code that nothing else uses. This changes SPEC-0023 REQ-2306: write it as my dated deviation"). *What Today shows now, beside "How the markets compare":* one card of seven rows — Apple, Microsoft, Alphabet, Amazon, Meta, Nvidia, Tesla — each with the logo, the short name, the ticker, a line of the last month, the last stored close and the day's change; the whole row is one link to the company's page; the biggest rise stands on top. The head says the day of the close once and the average change of the seven. *Older and missing prices:* a close of an earlier day that is still in date by the registry's rule (two business days) says its day in its row, does not count in the average ("Average of 6") and stands under the day's changes; a later one, or none stored, is "—". With no close of any of the seven stored there is no card. *Who sees it:* the owner alone, as before; for anyone else nothing is read. The prices come from the store, whatever the watchlists hold. *Gone:* the two movers, their headlines, and the read of the last days' headlines that only they used. *Code:* `web/lib/magnificent-seven.ts`, `web/app/components/MagnificentSeven.tsx`; *tests:* `web/tests/magnificent-seven.test.ts`, `web/tests/magnificent-seven-card.test.tsx`, `web/e2e/today.spec.ts` (both cards end level at 1024, 1280 and 1440 px); *pictures:* `docs/screens/today-magnificent-7/`. Undo: revert the block's commit; the first part, the prices, can stay.
