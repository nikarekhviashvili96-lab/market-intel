---
id: PLAN-0011
type: plan
title: Weekly letter — build plan for SPEC-0020 (Markets → Weekly, the kind "weekly" in the newsletter's system)
status: in-progress
created: 2026-12-25
updated: 2026-12-25
spec: "[[SPEC-0020-weekly-letter]]"
adrs:
  - "[[ADR-0107-percent-only-weekly-portfolio-return]]"
  - "[[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]"
  - "[[ADR-0109-one-newsletter-workflow-schedule-and-generate]]"
  - "[[ADR-0110-one-guard-core-and-the-writers-boundary]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0103-scheduler-supabase-pg-cron]]"
  - "[[ADR-0007-ai-security-and-observability]]"
---

# PLAN-0011: Weekly letter

## 1. Approach

The Weekly is the second kind in the system of [[PLAN-0006-regulatory-newsletter]]: the same three tables, the same
workflow file, the same writer route, the same reading step. No new ADR is needed. Its code is **new files beside the
regulatory ones** (`ingest/weekly_*.py`, `web/app/markets/weekly/`, `web/lib/weekly-*.ts`,
`web/app/components/issues/Weekly*.tsx`), and in `newsletter.yml` **new jobs beside the old ones**. None of these
exist yet.

**Protecting the issue of 3 January** (owner, 2026-12-25). Frozen parts: `.github/workflows/newsletter.yml`; the guard
(`ingest/newsletter_guard.py`, `newsletter_regulatory.py`, `newsletter.py`, and `digest_guard.py`, `digest_facts.py`
that it imports); the reading (`newsletter_sources.py`, `newsletter_pdf.py`, `newsletter_select.py`,
`newsletter_terms.py`, and `feeds.py`, which it imports and whose job stores what the newsletter reads);
`ingest/newsletter_schedule.py`; and every migration.

**The rule for every task marked "Frozen part: yes": merged before 1 January 2027 12:00 UTC, or after the owner has
seen the issue of 3 January, never between.** A task marked "no" that depends on a "yes" task cannot merge before it,
so it follows it.

| Task | Frozen part touched | When it may merge |
|---|---|---|
| T1 | yes: `feeds.py`, `digest_facts.py`, M1 | before 1 January 12:00 UTC, or after the issue is seen |
| T2 | no | any time |
| T3 | yes: `newsletter_sources.py` | before 1 January 12:00 UTC, or after the issue is seen |
| T4, T5 | no, but they use T3 | only once T3 is merged |
| T6 | no | after T5 |
| T7 | yes: M2 | before 1 January 12:00 UTC, or after the issue is seen |
| T8 | no, but it needs T6 and T7 | only once they are merged |
| T9, T10, T12, T16 | yes: `newsletter.yml`; M3; the reading; `newsletter.yml` | **only after the issue is seen** |
| T11 | no, but it starts T9's jobs | only after T9 |
| T13 – T15 | no code | after T16 and T10 |

**The workflow waits for the 3rd.** **Claude's recommendation, taken on the owner's word of 2026-12-25:** the rule
would allow T9 and T10 before 1 January, but the first automatic regulatory issue has never run, so its workflow file
is left alone until it has. Price: no weekly letter can be written before that day; the first scheduled one is
Saturday 9 January. Undo: say "merge the Weekly's workflow before the freeze", and T9, T10 and T16 follow the "before
or after" rule.

**The one frozen file of the reading** (T3). `newsletter_sources.py` asks `newsletter_terms` which source may be read
(`may_give_to_writer`, `covers`), and that table holds Radar sources only, so it would refuse every AI company. The
reading step therefore gets a terms parameter whose default is today's two `newsletter_terms` functions: the
regulatory path calls it exactly as today, and its tests stay green unedited. Fallback and undo: a separate
`ingest/weekly_sources.py` that touches no frozen file, at the price of duplicated reading code.

**Not edited at all:** `ingest/newsletter.py`, `newsletter_guard.py`, `newsletter_regulatory.py`,
`newsletter_pdf.py`, `newsletter_select.py`, `newsletter_terms.py`, `newsletter_schedule.py`, `digest_guard.py`.

**Proof that the regulatory issue behaves as before.** These stay green and **unedited**:
`tests/test_newsletter_guard.py`, `test_newsletter_run.py`, `test_newsletter_schedule.py`, `test_newsletter_select.py`,
`test_newsletter_sources.py`, `test_newsletter_pdf.py`, `test_newsletter_terms.py`, `test_newsletter_title.py`,
`test_newsletter_topics.py`, `test_newsletter_prompt.py`, `test_digest_guard.py`, `test_digest_facts.py`,
`tests/db/test_issue_access.py`, `test_newsletter_store.py`, `test_newsletter_slot.py`,
`test_newsletter_scheduler.py`, and the existing cases of `web/e2e/newsletters.spec.ts` (cases are only added).

**Existing tests that must change** (found by search on 2026-12-25; a further one found in the build is recorded
under deviations):

- T1: `tests/db/test_access.py`, the set of source ids a viewer reads gains three names. **A viewer will read three new
  rows of `core.sources` (names, terms addresses and sharing flags of the registry; no item).**
- T6, a new owner-only tab, adding "Weekly" after "Digest" in the owner's expected lists:
  `web/tests/menu-list.test.tsx` (about lines 73 and 274), `web/e2e/menu.spec.ts` (`TABS`, about line 172),
  `web/e2e/economy.spec.ts` (about line 214; and about line 227, the first four quick links),
  `web/e2e/today.spec.ts` (about lines 105 to 115). In `menu.spec.ts` "Weekly" also **leaves** `NOT_YET`, the owner's
  list of pages not built yet, and joins `hiddenIn` with `/markets/weekly`, so a viewer's answers are checked for it
  too. No viewer assertion is removed or weakened. The Today page is being rebuilt by PLAN-0008, which removes its
  quick links: the `today.spec.ts` and quick-link edits apply only if those links still exist when T6 is built.
- T9: `tests/test_newsletter_workflow.py`, listed in T9.

**Order.** The Weekly is built after Generate (PLAN-0007), which T11 extends.

**Rules of the build.** Tests first, each seen failing; one task, one commit; small pull requests, each green alone;
full checks run in CI only, locally only the task's own test files; one review round per pull request, a second only
for a high finding or for access rights, migrations, secrets or the newsletter's guard; no `npx`, no install, no
delete; no agent write to the live database; pictures only for a page whose look changed, one per width and theme;
pull-request branches are updated only with `gh pr update-branch`; each phase in a fresh subagent with a 90-minute
limit.

## 2. What the approval covers

### Migrations

**Approving this plan is the yes to merging these three on green** (owner, 2026-12-25). Each only adds; none has a
down script; what it adds stays for good. File names take the next free timestamp at build time.

| # | Migration | Adds to the live database for good | Task, when |
|---|---|---|---|
| M1 | `…_spec0020_ai_sources.sql` | 3 rows in `core.sources` (`googleai`, `mistral`, `nvidia`), all `shareable = false` | T1, before 1 January 12:00 UTC or after the issue |
| M2 | `…_spec0020_weekly_returns.sql` | the empty table `portfolio.weekly_returns` (user id, week's Friday, portfolio %, benchmark %, computed at; one row per user and week), its owner-only rules, grants and refuse-change triggers | T7, before 1 January 12:00 UTC or after the issue |
| M3 | `…_spec0020_newsletter_weekly_schedule.sql` | 1 scheduler entry `newsletter-weekly-0930-tbilisi`, `30 5 * * 6` (Saturdays 05:30 UTC). The function `scheduler.dispatch` is not changed | T10, only after the issue |

After that the product writes by itself: feed items from the three sources; each week one request, one issue with its
reading records and a scheduler log row; and one row of two percentages when the owner first opens a week's letter.
Nothing of this can be deleted.

### Steps that need the owner

| When | What |
|---|---|
| Now | `/approve plan 0011`. No new secret, token or setting (`CLAUDE_CODE_OAUTH_TOKEN`, `INGEST_DATABASE_URL`, `GITHUB_DISPATCH_TOKEN`, the Vault entry are the ones in use; values not read) |
| Answered by the owner, 2026-12-25: **yes** — "Finnhub headlines' titles and publisher names may go to the writer, marked "secondary source", as SPEC-0020 says and as the Digest already does." T3 therefore marks `finnhub` yes (titles and publisher names only), and every cause taken from them carries the mark "secondary source"; where this plan says `finnhub`: no (T3's list), read yes. The question as it was put: | **May Finnhub headlines' titles and publisher names be given to the writer? Default: no** (a source mark is yours, REQ-2011). With **no**: T3 marks `finnhub` no, no headline reaches the writer, the letter never has a "secondary source" cause and more moves are told without a cause. With **yes**: one line in `ingest/weekly_terms.py` (T3, or later by pull request); up to 40 titles with publisher names go to the writer, as the Digest's writer already gets them; the publishers' terms were not read |
| After 3 January | Say that you have seen the regulatory issue; T9, T10, T12 and T16 may start |
| After T16 | Start the facts-only run: the same Run workflow page, kind `weekly-facts`, period `2026-12-18`. It writes one request and one hidden record on live. It counts as a Generate start (REQ-1914): 1 of the day's 3, it starts the 30-minute pause and blocks Generate while it runs |
| After T10 | Start the first weekly run by hand: GitHub → Actions → newsletter → Run workflow, kind `weekly`, origin `generated`, period and request empty. This writes on live |
| Same day | Open the letter; compare its figures with Markets → Overview; open every source link |
| After the facts-only run | Paste one read-only query (given by the agent) into Supabase's SQL Editor to read that record's facts, and send the result |
| First three letters | Check the AI items and the causes (M-003, M-004); send corrections in one message; read the next letter |

**Cost.** No money: the Claude subscription. Estimate per weekly run, scaled from the first regulatory run (267,063
characters, 171,814 tokens counted once, 371,950 with cache re-reads): for the spec's usual 77,000 characters about
**50,000–60,000 tokens** counted once (about 100,000–120,000 with re-reads); 4 or 5 runs a month, about 250,000
counted once, plus any Generate run. The largest possible input could reach about 140,000, over the spec's threshold
of 120,000. **Claude's recommendation, taken on the owner's word of 2026-12-25:** the threshold counts each token once
(input, output, cache written), as the spec's estimate did. Undo: count re-reads too, then lower the posts per run.

**Who can see what.** No change for any existing thing. The new tab, its letters, the saved percentages and the three
new feeds are the owner's alone.

### Where the spec leaves a point open

Each is **Claude's recommendation, taken on the owner's word of 2026-12-25**.

| Point | Recommendation | Why | Undo |
|---|---|---|---|
| May a Radar title from a source marked "no" (FINMA and others) be a cause? | No | [[ADR-0110-one-guard-core-and-the-writers-boundary]]: not even its title goes to the writer | One condition in `ingest/weekly_candidates.py` |
| Where the AI companies' marks live | A new `ingest/weekly_terms.py` | `newsletter_terms.py` is frozen and its test holds it to Radar sources only | Merge the two tables after 3 January |
| Generate's "Your own links" need the reading of pasted text, which is PLAN-0006's T18, not built | The Weekly's Generate comes first without the field; T12 adds it with T18 | One reading of links, not two | Build T12 before T11 |
| What the `period` input holds for a weekly start | The week's Friday, `YYYY-MM-DD`; empty means the last finished week | The four inputs stay as they are | A later migration of the entry |
| NVIDIA's non-AI posts in the Digest | The AI keyword rule is applied there too | Otherwise they would reach the Digest's AI headlines | Remove one filter in `digest_facts.py` |

## 3. Tasks

**Before 1 January 12:00 UTC, or after the issue is seen** (each task under the rule of §1)

- [ ] T1 — **Three feeds on News → AI** (PR-1; migration M1; **frozen part: yes**, before 1 January 12:00 UTC or after the
  issue is seen). Failing tests first: recorded answers of the three feeds in `tests/test_radar_ai_feeds_parse.py`;
  `tests/db/test_weekly_sources.py` (three rows, not shareable, a viewer reads no item); `tests/db/test_access.py`'s id
  set; a web case that an NVIDIA title failing the rule is not on the tab. Then `ingest/feeds.py`, M1,
  `web/lib/menu.json`, `web/lib/news-regions.ts` (the sources, the description and the credit line),
  `web/lib/news-category.ts` (`AI_LABS` gains the three), the AI page's filter in `web/app/news/[region]/page.tsx`, the
  same filter in `ingest/digest_facts.py`, `docs/domain/ai-news-sources.md`. (REQ-2011; AC-2015) — verify: pytest on the
  feed test and `tests/test_digest_facts.py` (unedited); `web/tests/menu-list.test.tsx` (its case that the menu names
  the regions' sources, unedited); CI `gates`, `migrate`; after the next feeds run the owner sees the three on News → AI
- [x] T2 — **The week's facts by code** (PR-2; frozen part: no): `ingest/weekly_facts.py`, the Digest's formatters imported, fixed list of public series, fixed reason texts, the synthetic fixture week. (REQ-2003, REQ-2008; AC-2002, AC-2007 facts, AC-2013 facts) — verify: `pytest tests/test_weekly_facts.py`
- [x] T3 — **Candidates, and the reading step's terms parameter** (PR-2b; **frozen part: yes**,
  `ingest/newsletter_sources.py`: before 1 January 12:00 UTC or after the issue is seen). Failing tests first:
  `tests/test_weekly_ai.py`, among them "the reading step asks the terms it is given" (without the parameter an AI
  source is refused; with `weekly_terms` it is read, and only on its own site). Then the parameter, default
  `newsletter_terms`, passed to the request check, the document choice and the reader; `ingest/weekly_terms.py` (the
  five companies with their sites; `finnhub`: no); `ingest/weekly_candidates.py`: 20 Radar titles, up to 40 headlines
  only from a source marked yes, the customer-story rule, 4 per company, 8 in all, NVIDIA's keyword rule; the owner's
  links as a parameter. Security review, second round (the reading of the newsletter). (REQ-2005, REQ-2006, REQ-2011
  marks; AC-2008; AC-2017 caps, the headline cap tested with the mark turned on) — verify:
  `pytest tests/test_weekly_ai.py tests/test_newsletter_sources.py tests/test_newsletter_pdf.py tests/test_newsletter_terms.py tests/test_newsletter_run.py`, the last four unedited
- [x] T4 — **The Weekly's guard** (PR-3; frozen part: no; after T3): `ingest/weekly_guard.py` on `newsletter_guard` as a kind plug-in, `ingest/weekly_words.json`, `ingest/weekly_render.py` (source lines). Its own wrapper gives the two word lists one retry then refusal, and refuses a second answer without "What is practical". Security review. (REQ-2005, REQ-2007, REQ-2002 limits; AC-2005, AC-2006, AC-2016, AC-2018 lines; M-001, M-002) — verify: `pytest tests/test_weekly_guard.py tests/test_weekly_render.py tests/test_newsletter_guard.py`
- [ ] T5 — **The run: prepare, guard, store** (PR-4; frozen part: no; after T3): `ingest/weekly.py`, `ingest/weekly_prompt.md`, `ingest/weekly_schema.json`; title and week by code; facts and their hash stored; "no material" stored as refused; counts only in the log; nothing of the portfolio read. (REQ-2001, REQ-2002, REQ-2008; AC-2007, AC-2013) — verify: `pytest tests/test_weekly_run.py`; `tests/db/test_weekly_store.py` in CI
- [x] T6 — **Markets → Weekly: tab, list, page, print** (PR-5; frozen part: no): `web/app/markets/weekly/` and `[id]/`, `WeeklyIssueView.tsx`, `ISSUE_PLACES.weekly`, the owner-only tab; "No weekly letter yet"; a print stylesheet and "Save as PDF" (reused from PLAN-0006 T19 if that exists by then). The tab's tests change as listed in §1. (REQ-2001, REQ-2002; AC-2001, AC-2009, AC-2018; AC-2007 short issue) — verify: `web/e2e/newsletters.spec.ts` new cases "two kinds, two places", "who sees what", "the weekly issue page", "a short weekly issue", "print layout" (CI); pictures at 375 and 1440, light and dark
- [ ] T7 — **The table of weekly returns** (PR-6; migration M2; **frozen part: yes**, before 1 January 12:00 UTC or after the issue is seen). Failing test first: `tests/db/test_weekly_returns_access.py` (every role; no update or delete; no column beyond the five). Security review. (REQ-2004; AC-2004) — verify: CI `gates`, `migrate` dry run shows one new migration
- [x] T8 — **The portfolio sentence** (PR-7, after T6 and T7; frozen part: no): `web/lib/weekly-portfolio.ts` with the pages' own return functions; the portfolio is read only through `ownerOnly()` (`web/lib/cached.ts`; REVIEW.md's invariant, ADR-0104); saved under the owner's session, shown on the page and in print; the two fixed lines. Security review. (REQ-2004; AC-2003, AC-2013 page) — verify: `web/tests/weekly-portfolio.test.ts`; e2e "the portfolio line"

**Only after the owner has seen the issue of 3 January**

- [ ] T9 — **The weekly jobs of the workflow** (PR-8; **frozen part: yes, only after the issue is seen**): in
  `newsletter.yml` kind `weekly`, two backups `30 7 * * 6` and `30 9 * * 6`, jobs `weekly-slot` and `weekly` (group
  `newsletter-writer`, the same writer limits, tools and denied list; 25 minutes); the old `slot` job gets one
  condition that skips starts of a weekly kind (`weekly`, `weekly-facts`); `ingest/weekly_schedule.py` (writes once per week; the second question inside the
  group). Failing tests first: `tests/test_weekly_schedule.py`, `tests/test_weekly_workflow.py`, and these changes of
  `tests/test_newsletter_workflow.py`. Its splitting helper learns where each job ends, and the job-specific
  assertions stay as they are. **Every whole-file check stays on the whole file**, with the new expected values, so it
  covers the weekly jobs too:

  | Check | Change |
  |---|---|
  | cron lines | the list and the count grow from 2 to 4 |
  | `concurrency:` | count 1 to 2, both `newsletter-writer`, neither cancels |
  | `permissions:` blocks | count 2 to 3 (the second `actions: read`); no `write`, no `id-token` |
  | secrets | the same set of three names; uses of `INGEST_DATABASE_URL` 4 to 8, and 9 when T16 adds its facts step; each named per step |
  | `github.token` | count 1 to 2, both in a slot step |
  | job names | `slot`, `write`, `weekly-slot`, `weekly` |
  | run name | starts with the backup of either kind |
  | `github.event.` | nothing but `github.event.schedule`, the cron line of our own file |
  | steps skipped when written | counted per job |
  | pinned actions, no artifact upload, no REVALIDATE or `vars.`, nothing from outside in a command, the writer's tools and denied folders | unchanged in value; the writer checks also run over the weekly writers |

  None is loosened for the regulatory kind: its jobs' steps, rights, secrets and writer are asserted as today.
  `test_weekly_workflow.py` also asserts, on the `weekly` job and on T16's facts path, the stop when GitHub's debug log
  is on as the first step, and the final removal of the writer's files (today those two tests read the `write` job
  only).
  Security review, second round. (REQ-2001, REQ-2009; AC-2010, AC-2017 file) — verify: pytest on the two new files,
  `test_newsletter_workflow.py`, `test_newsletter_schedule.py` (unedited); CI
- [ ] T16 — **Facts only, no writer call** (PR-8b, after T9; **frozen part: yes, only after the issue is seen**): the
  kind input of `newsletter.yml` gains `weekly-facts` (no fifth input), which runs the `weekly` job's facts step and
  skips the writer and the guard. `ingest/weekly.py facts` stores, through the job's role, one request and one record
  with `status = rejected`, reason "facts only, no writer", the facts and their hash, and every series without a value
  named; the page shows no rejected record, so only the owner can read it (SQL Editor). The public log prints counts
  only. The stored kind is `weekly` and the origin `generated`; the run ends green although the record it stores is
  `rejected`. The start counts against the shared Generate limit (REQ-1914: 1 of the day's 3, the 30-minute pause, no
  Generate while it runs). The facts step is a new step, so `INGEST_DATABASE_URL` is used once more. No migration.
  Failing tests first: `tests/test_weekly_run.py` "facts only" (no writer file, no model, counts
  only) and the workflow test (the writer steps are skipped). (REQ-2003; AC-2014) — verify: pytest on both; CI
- [ ] T10 — **The Saturday entry** (PR-9, after T9 is on `main`; migration M3; **frozen part: yes, only after the issue is seen**). Failing test first: `tests/db/test_weekly_scheduler.py`. (REQ-2009; AC-2017 entry) — verify: CI `gates`, `migrate`; `test_newsletter_scheduler.py` unedited
- [ ] T11 — **Generate at Markets → Weekly** (PR-10, after PLAN-0007 and T9; frozen part: no): the last finished week or one from the list, "partial" from the data; the shared count of 3 a day, 30 minutes apart, over both kinds. (REQ-2009; AC-2010 button) — verify: `web/tests/newsletter-generate.test.ts` extended; e2e
- [ ] T12 — **Your own links** (PR-11, with PLAN-0006 T18; **frozen part: yes, only after the issue is seen**): the field, pasted text, "Added by you", amounts and numbers checked against that text. Security review. (REQ-2006, REQ-2009; AC-2008 owner's link, AC-2016 pasted) — verify: `tests/test_weekly_ai.py`, `test_weekly_guard.py`, the Generate test
- [ ] T13 — **The first real letter and the trial week's figures** (no code; the owner's steps). First the facts-only run
  of T16 with period `2026-12-18`; the three SPY closes, the two percentages and every series without a value are
  written under `## გადახრები` beside the trial's, differences stated, nothing corrected by hand. Then the first letter:
  the run is green, the log counts only, real use recorded; above 120,000 the posts or the characters are lowered
  first. (AC-2011, AC-2014; M-001) — verify: the two runs' logs; the owner's word
- [ ] T14 — **The owner's corrections, and the first three letters' checks** (REQ-2010; AC-2012): each correction recorded
  with what changed, the next letter written. On each of the **first three** real letters the owner checks the AI items
  (M-003: at most 1 bad item over the three) and the causes (M-004: none that its source does not say, none citing a
  headline where a primary source supported it). A failed measure changes the rule or the sources and is measured on
  the next three. — verify: this plan's deviations; `progress.md`
- [ ] T15 — **Done.** `verifier` on every criterion. — verify: `VERDICT: pass`

| Requirement | Tasks |
|---|---|
| REQ-2001 | T5, T6, T9 |
| REQ-2002 | T4, T5, T6 |
| REQ-2003 | T2, T16 |
| REQ-2004 | T7, T8 |
| REQ-2005 | T3, T4 |
| REQ-2006 | T3, T12 |
| REQ-2007 | T4 |
| REQ-2008 | T2, T5 |
| REQ-2009 | T9, T10, T11, T12 |
| REQ-2010 | T14 |
| REQ-2011 | T1, T3 |

| Criterion | Tasks |
|---|---|
| AC-2001 | T5, T6, T9 |
| AC-2002 | T2 |
| AC-2003 | T8 |
| AC-2004 | T7, T2 |
| AC-2005, AC-2006 | T4 |
| AC-2007 | T2, T5, T6 |
| AC-2008 | T3, T12 |
| AC-2009 | T6 |
| AC-2010 | T9, T11 |
| AC-2011 | T13 |
| AC-2012 | T14 |
| AC-2013 | T2, T5, T8 |
| AC-2014 | T16, T13 |
| AC-2015 | T1 |
| AC-2016 | T4, T12 |
| AC-2017 | T3, T9, T10 |
| AC-2018 | T4, T6 |

## 4. Gates, tests and evals

- Must be green before every merge: CI `gates`; `migrate`'s dry run for T1, T7, T10. A red gate is fixed, never
  bypassed.
- Added: the unit, database and browser tests named above. No new gate, so no new drill case. The page JavaScript
  budget is not raised.
- Evals: recorded writer answers in `test_weekly_guard.py`, one good and one per broken rule; on live the guard on
  every run and the owner's checks (M-003, M-004). Fixtures are hand-made or public; no real issue, pasted text or
  title of a source marked "no" is committed.

## 5. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]]) only if `orchestration/config.toml` has `enabled = true`;
otherwise the reviews named in §3 and `verifier`.

## 6. Risks and rollback

**Rollback, with no delete.** Code: `git revert` and a new merge. M1: the rows stay; reverting T1 stops the
collecting. M2: the table stays, closed and unused. M3: the entry cannot be removed; a later migration the owner
approves makes it idle, and until then, with T9 reverted, GitHub or the workflow refuses the kind.

| Risk | Mitigation |
|---|---|
| The weekly edit of the shared workflow breaks the regulatory run of 3 February | New jobs only; the old tests; a failed run emails the owner and the backups retry |
| Reverting T9 while the Saturday entry exists gives a failed start every week | Revert only with an M3 follow-up, or leave the jobs and fix forward |
| With M3 merged and no good letter yet, a bad letter costs three writer runs on a Saturday | T10 merges after T9's tests; T13 comes at once |
| A new feed or filter changes the Digest | `test_digest_facts.py` unedited; the filter touches NVIDIA's items only |
| FRED's Friday values are not in by Saturday 05:30 UTC | "Not in this issue" names them |
| The guard refuses good letters on a word | One retry; the lists are data; the owner's corrections |

**Not verified:** anything in the live database; that `newsletter_guard`'s item checks fit a weekly AI item without
any edit (if not, T4 writes its own check in `weekly_guard.py`, it does not edit the guard); that the new feeds and
posts answer GitHub's runners; when FRED posts Friday's values; all token figures; that the pages' return functions
can be called for one week as they are; how the Today page's test reacts to a new tab.

## 7. Done when

Every task is ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has read a real letter, sent
corrections and seen them in the next one, and M-003 and M-004 have been judged on the first three real letters.

## Changes

2026-12-25 — one review round (needs-changes, 1 critical, 4 high, 2 medium, 1 low), all fixed, not reviewed again;
second round (allowed: a critical finding, and the newsletter's reading): verdict ok, one medium and three low, fixed.

## გადახრები

2026-12-25 — T7, after the independent review: `portfolio.weekly_returns.user_id` is no foreign key any more. No row of
the table can be deleted, so the key would have stopped the owner's account from ever being removed; `markets.issues`
leaves it out for the same reason, and ADR-0107 asks only for the column. The rows of a removed account stay (an id, two
percentages, a time); erasing them needs a migration.
2026-12-25 — T2: built (`ingest/weekly_facts.py`); 19 tests, seen failing first. Three points the spec leaves open, each
one line to change. (1) "Lowest (highest) close since" is said only when the earlier date is at least 30 days before the
week; "since last Tuesday" would say nothing. (2) A series is also left out, and named, when it has no value for the
last trading day of the week before: an older close would make the move longer than a week. (3) The monthly figures
are read as they were known when the week ended (`markets.observations` by its storing time, as the Digest's own
question for releases), so that a letter for a past week holds no figure published later.
2026-12-25 — T2, after the independent review: a monthly figure is told in the week it was first stored; one restated
later in the month was told again as released. And `closes_are_stored` says whether the week's last trading day is in
the stored closes (REQ-2003): false when the funds have closes of the week and none of its Friday; on the Fridays New
York is closed (`docs/domain/market-hours.md`, up to 2028) the Thursday's count. A week without any close stays the thin
week of AC-2007. T5's run must ask it and stop with a fixed reason; that part is not built yet.
2026-12-25 — T3, after the independent review: "How <a name> …" is not a customer story when the title has every word
capitalised ("How Robots Learn to Walk"): there a capital marks no name. A customer story written in that style now
passes. No title of the saved feeds and of the trial week changes (1 720 titles of five companies).
2026-12-25 — T3: built. `finnhub` is marked yes on the owner's answer in §2 (titles and publisher names only; no page of
a headline is ever asked). The customer-story rule is the title's form alone, as the spec has it: it takes out six of
the trial week's 22 OpenAI titles, not the four that are customer stories in another form ("PerfectTed is making AI
…"), and it also takes out DeepMind's "How Gemini 4 is helping scientists …", which has the same form. M-003 decides.
The owner's links are in the candidates, marked "Added by you", but the reading step refuses them until T12 gives
them their own rule: their sites' terms are in no table.
2026-12-25 — T4, after the independent review: the spec's starting list of money words is longer now. Added: the signs ₹
and ₽; the codes CNY, RMB, INR, RUB; yen, yuan, renminbi, franc(s), rupee(s), rouble(s); and after a number trillion(s),
the plurals, mn, mln, mio, b, bln, tn, trn. "Nvidia reached 5 trillion" with a title that says "$5 trillion" passed
before. Undo: take the words out of `ingest/weekly_words.json`.
2026-12-25 — T4, after the independent review: a figure of the market part is now taken only from the facts' value texts,
not from their dates and names; a series' name stands with its digits only as a name ("S&P 500", "the 10-year yield", not
"a 10-year low"); "points" is right only for the VIX's move, or as the cited title says it. The newest stored day, not
the week's Friday, is the known date (on a holiday nothing closed on the Friday).
2026-12-25 — T4: the week's first and last day may be written together after the word "week" ("in the week of December 12
to 18"); neither is a known date by itself. Chosen over only forbidding it in the instructions, because a wrong date
refuses the letter at once, without a second try, and the writer is given the range.
2026-12-25 — T4: in an AI item a product's name with a dot ("llama.cpp", "Node.js") is no web address when it stands in
that item's own post, outside an address, and its ending is one of a fixed few that no web address has. Endings that are
both (".py", ".ai", ".zip") are still refused.
2026-12-25 — T4: the portfolio rule now covers the AI items too ("never kept, whatever else is wrong"); REQ-2007 names
Part one only, so this is stricter than the spec. Price: a company's "the portfolio of models" refuses the letter at
once; the writer is told to avoid the word. Undo: leave the `ai` part out of that check in `ingest/weekly_guard.py`.
2026-12-25 — T4, for the owner, not changed. (1) A figure without its sign passes with the wrong direction ("SPY fell
3.13%" when it rose), as in the Digest's guard. (2) "The 10-year yield gained 11 bp" is refused as money after one retry:
REQ-2007 excepts only "%" after "gained" or "lost". Proposed: except bp and points there too; it needs the owner's word,
because it changes the spec's rule.
2026-12-25 — T5: two runs for one week store two letters. "Once per week" is T9's (`ingest/weekly_schedule.py`), as
planned; nothing in T5 checks it.
2026-12-25 — T5: the run now asks `closes_are_stored` and stops before it reads a post when the closes of the week's last
trading day are missing: a refused record with a fixed reason, exit 1, no writer. The later starts of the same Saturday
(T9's backups) can then write the letter.
2026-12-25 — T4: built. The word lists start as REQ-2007 gives them, with one exception made by code: a count the facts
write themselves ("+119k" of payrolls) is no amount of money, or a letter could never tell the payrolls. Three points
the spec leaves open: (1) a market paragraph that cites nothing may not name an outside event either (the Digest's own
list: "Fed", "tariffs", "election" …), as the Digest's guard has it; (2) an empty part for which there is material gets
one retry and is then refused; (3) when the writer writes about the portfolio, the refused record keeps the fixed
reason only, not the answer, so that nothing it invented is stored. The guard uses some inner functions of
`newsletter_guard.py` and `newsletter_regulatory.py`, which are not edited; after 3 January they can get public names.
2026-12-25 — T5: built; its box is ticked when CI has run `tests/db/test_weekly_store.py`. No letter was written: the
two commands ran only in tests. `ingest/weekly.py` repeats about 60 lines of `ingest/newsletter.py` (the retry, the
refusal), because that file may not be edited now; the two can share them after 3 January. A request with the owner's
links is refused with a fixed sentence until T12.
2026-12-25 — T4 and T5, the security review: 2 high and 2 medium findings, all four fixed, each with a test that failed
first. The money list now also stops "a 5-million fine" and a currency's code glued to its figure ("EUR2.3bn"); causal
wording is searched in the text without accents; a sentence about the portfolio is never kept, whatever else is wrong.
2026-12-25 — T4, second review: a span of time written with a digit ("a 10-year high", "in 10 years") is refused in the
market part unless it is a series' own name or stands in the cited title; it passed before in a week with a 10 bp move.
2026-12-25 — T4, second review: a maturity is now also read as a name before "US government" and before jumped, dropped,
declined, eased and edged. Only the past forms: "10-year drops" could be a claim about ten years.
2026-12-25 — T2, second review: `docs/domain/market-hours.md` is not on this branch; it came to main with PLAN-0008
(#222), so no second copy is written here. The closed Fridays in `ingest/weekly_facts.py` were compared with the New York
Stock Exchange's own page (nyse.com/markets/hours-calendars, read 2026-12-25 through a page-to-text tool) and with that
file: the same nine days for 2026–2028. The code is unchanged.
2026-12-25 — T6: Today's quick links were removed on main (PLAN-0008), so `today.spec.ts` and the quick-link lines of
`economy.spec.ts` are not edited, as §1 says. "Print / Save as PDF" is the factsheet's button, reused. An AI item's
source stands before "What is practical", because AC-2009 wants every item to end with that line. "Could not be read" is
an open list, not the regulatory page's closed box, because a closed box would be missing from the print. Until T8 the
page has no portfolio section. The new browser cases carry the plan's names after "the letter".
2026-12-25 — T7 (built on its own branch, pull request 227): a week is saved from the day after its Friday, not on the
Friday, whose closes may not be stored yet. (What this note first said about deleting an account was put right by the
review: see the T7 line on the foreign key.)

(Deviations — the heading stays in Georgian: the guard allows edits of an approved plan under it. Added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)

2026-12-25 — T1: built; its box is ticked when CI's database tests and the migration's dry run have run. A further
existing test had to change (§1 asks for a line): `tests/test_feeds_run_unchanged.py`, the record of what the feeds
job stores and prints. The three new sources are left out of the comparison, as Investing's are; the record itself is
not touched, so every source from before is still held to the same rows and the same log lines.
2026-12-25 — T6, print form only: the longest letter took three A4 pages on CI's Linux and two on Windows. On paper the
text is now 9.6 pt (it was 8.4 pt, a scaled-down screen) with a line height of 1.35, smaller headings and gaps and 12 mm
margins; a source runs on after its text instead of taking its own line, and "Could not be read" stands in two columns.
Measured on Windows: two pages, the text ends about 68 % down the second; in a much wider font (Verdana) still two, where
the old form took three. The screen, the test and the regulatory newsletter's print are unchanged.
2026-12-25 — T1: the tests of the three feeds use their answers as fetched on 2026-12-25. The Google and Mistral
addresses of the spec both send on to a new address on the same site; the job follows that.
2026-12-25 — T1, after the independent review: the three feeds are read as outlets (`AI_OUTLETS` in `ingest/feeds.py`),
not beside the older AI sources: asked after every other source is stored, from their own site alone at every redirect,
unpacked, with a size and a time limit; any failure is a note and the run ends green. Their rows are the same News rows
of region `ai`. This adds at most 75 seconds to a feeds run, after everything else is stored.
2026-12-25 — T1: the exclusion list of the recording test `tests/test_feeds_run_unchanged.py` gained three ids
(`googleai`, `mistral`, `nvidia`): the record was made before these sources existed, so they are in neither of its
parts, as the country outlets are. The record itself is not touched and no source it holds is left out. The order lists
in `test_investing_feeds_parse.py`, `test_investing_feeds_hostile.py`, `test_google_news_store.py` and
`test_country_news_store.py` name the new last group.
2026-12-25 — T1: the Digest's own rule for its AI headlines is as it was. A first version kept NVIDIA's posts that fail
the AI keyword rule from the Digest; the specification does not ask for that (REQ-2011: "its items pass the stored AI
keyword rule before they are candidates", the Weekly's; §5: "SPEC-0008 — nothing changes"), so it was taken back. What
changes for the Digest is its input: posts of the three companies are now among the AI headlines it scores. On the feeds
saved on 2026-12-25 that is up to 20 of Google's, 20 of Mistral's and 18 of NVIDIA's, less by its own day limit; all 18
of NVIDIA's pass the keyword rule (their titles name NVIDIA), so with or without the filter the rows are the same.
2026-12-27 — T8: built (`web/lib/weekly-portfolio.ts`, the letter's page and its print); its box is ticked when CI has
run the unit and the browser tests and the security review is done. No migration, nothing of the job, the workflow, the
guard, the reading or a stored letter is touched. The figures come from the Portfolios page's own functions (the book's
time-weighted steps, the blended benchmark's line); the sentence is one fixed template; no model is involved. Readings
taken where the spec leaves a point open, each with its undo (all in `web/lib/weekly-portfolio.ts` unless said):
(1) The benchmark is blended at the weights the Portfolios page shows on the day the week is first opened, as that page
does, not at the weights of the week's Friday. Undo: build the composition from the book's values on the Friday in
`weeklyReturns`. (2) "A close at the end of the week" is a close of the holding's own on the week's last New York
trading day or after it, up to the Friday (the table of `web/lib/market-hours.ts`; the Thursday when the Friday is
closed); the same for the Friday before. A holding that trades elsewhere and had a holiday that day counts as without a
close. Undo: widen the days in `hasClose`. (3) No figures, and the "closes missing" line, also when a holding of the
week cannot be valued at all (no close, no exchange rate, "adjusted basis unavailable": its share is unknown), when a
fund of the blended benchmark has no close at either end, and when the flagged portfolio held nothing in the week. The
spec names two fixed lines only, so there is no third. Undo: one condition each in `weeklyReturns`. (4) The two figures
are saved rounded to two decimals, so the row holds exactly what the sentence shows; the difference is the subtraction
of those two. Undo: drop `round2` in `weeklyPortfolioSection`. (5) The percent format is the site's own (`signedPct`:
"+1.23%", a true minus); the Digest's Python formatter was not compared with it. (6) The list at Markets → Weekly saves
the week of the newest letter only and shows no figure; an older letter's week is saved when that letter is opened.
Undo: the one line in `web/app/markets/weekly/page.tsx`. (7) When the row cannot be saved, or anything of the portfolio
cannot be read, the section is left out and the letter is shown without it (a fixed line in the server's log, no
figure): an unsaved figure is never shown. (8) A week is computed only from the day after its Friday (the table's own
rule). (9) With no "The week in the markets" text, Part one is shown with the portfolio section alone (REQ-2008).
One existing browser case changed: "the letter's page" now expects the second heading and the fixed line under it,
because every letter the owner opens has the section; no check was loosened. Not done: pictures in `docs/screens`, and
no browser test was run on this machine (CI runs them).
- 2026-12-27 — **T8 ticked after its text was checked against the merged code** (owner's order; pull request 271, commit b56835d, CI green, security review: no finding). A read-only check found every clause of the task in the code: the pages' own return functions (`web/lib/weekly-portfolio.ts`), the portfolio read only through `ownerOnly()`, the save under the owner's session, the sentence on the page and in print, the two fixed lines, the unit tests and the e2e test "the portfolio line". **One detail differs from REQ-2004's "in the Digest's percent format":** a negative figure is written with the site's minus sign "−" (`web/lib/money-format.ts`), while the Digest's own text uses the plain hyphen "-" (`ingest/digest_facts.py`); the two were not made the same. Undo or change: one function in `weekly-portfolio.ts`.

2026-12-27 — T9: built on the branch `weekly-t9-jobs` and **not merged: it waits for the owner's word after the issue of
3 January** (owner, 2026-12-27); its box is not ticked. `ingest/weekly_schedule.py` asks the regulatory kind's question
for the kind "weekly" and a week named by its Friday (`ingest/newsletter_schedule.py` is imported, not edited); in
`newsletter.yml` the jobs `weekly-slot` and `weekly` stand after the old two, and a test compares them with the old two
line by line. Readings where the text leaves a point open, each with its undo: (1) which kind a backup is, is read from
the cron line that fired (`github.event.schedule`, compared with the two Saturday entries); the old `slot` job skips a
Saturday backup too, not only a dispatch of a weekly kind, or the monthly writer would start every Saturday. (2) The
kind `weekly-facts` is named in the old slot's condition, as T9 says, but no job takes it until T16. (3) The weekly
writer may read the same eleven file names as the regulatory one ("the same tools"), though a letter needs three. Undo:
shorten the list in the `weekly` job. (4) The step that reads the instructions has the id `letter`, not `prompt`, so that
`tests/test_newsletter_prompt.py` stays unedited. (5) Every step name of the two new jobs begins with "Weekly:", so that
the site's reading of a run's steps (`web/tests/newsletter-generate.test.ts`, unedited) sees the old job only; T11 reads
the new names. Two further existing tests had to change (§1 asks for a line), because they count what the whole file
holds: `tests/test_model_prompts_hold_no_file_mention.py` (the file now has two writer jobs; each is held to every
assertion by itself, with `ingest/weekly_prompt.md` as the second fixed file) and one line of
`tests/test_country_analysis_workflow.py` (the newsletter's file has two debug stops; both must carry the one condition).
Nothing was loosened for the regulatory kind. Not run: any workflow, any model, any database.
2026-12-27 — T16: built on the branch `weekly-t16-facts`, stacked on `weekly-t9-jobs`, and **not merged: it waits for the
owner's word after the issue of 3 January** (owner, 2026-12-27); its box is not ticked. The kind input has the third
word `weekly-facts`; `weekly-slot` takes it; in the `weekly` job one new step runs `ingest/weekly.py facts`, and the six
steps of a letter (reading, instructions, two writers, two checks) each carry the condition that skips them. Readings
where the text leaves a point open, each with its undo: (1) a facts-only start must have the origin "generated", no
request of the site, and the kind `weekly-facts`; anything else stops before the database is asked and stores nothing.
Marked "scheduled" it already fails in `weekly-slot`. (2) The run does not stop when the week's last closes are missing,
as a letter's run does: it stores what the database holds and the log says "the week counts as finished: no". Undo:
one check in `facts()`. (3) The record's `usage` is `{"facts_only": true}` and it has no reading record and an empty
shortlist. (4) A fault after the request was stored is stored as `rejected` with the reason "The facts-only run
stopped: …", and the run fails. (5) When no fund has a close at both ends of the week, a letter's facts leave the whole
section out (T2); a facts-only record asks `weekly_facts.build` with `whole_section_or_none=False` and keeps every series
with a value and names every one without (the default, and so a letter's facts, are unchanged). (6) The kind's description on
the Run workflow page names the new word. Existing tests changed: `tests/test_newsletter_workflow.py`, the count of
`INGEST_DATABASE_URL` uses 8 to 9 (T9's table); `tests/test_weekly_workflow.py` (T9's own, on the stack): the `weekly`
job is still compared with the regulatory one line by line, after the one step and the one condition are taken out and
counted. One database case was added to `tests/db/test_weekly_store.py`; it was not run on this machine. Not run: any
workflow, any model, any database.
2026-12-27 — T11: built on the branch `weekly-t11-generate`, stacked on `weekly-t16-facts`, and **not merged: it waits for
the owner's word after the issue of 3 January** (owner, 2026-12-27); its box is not ticked. "Generate weekly letter"
stands above the list at Markets → Weekly and follows the regulatory newsletter's Generate: its own route
(`web/app/api/weekly/generate/route.ts`), whose kind is the route's own word, the same stored request, the same four
workflow inputs (the kind `weekly`, no date) and the one count of `web/lib/newsletter-generate.ts` over both kinds — a
facts-only start counts in it too. Readings where the text leaves a point open, each with its undo: (1) the list holds
the 26 weeks before the last finished one (`MAX_WEEKS` in `web/lib/weekly-generate.ts`) in which at least one fund has
a close at both ends and at least one post of an AI company's own feed is stored. (2) "Partial" is: fewer than six
funds have a close on the last trading day at both ends of the week, or no post is stored from a source the writer
may be given (a week with OpenAI's posts only is listed, and partial); the form says which. (3) Two weeks are refused
before anything is stored or started, so no run of the day's three is used: one whose last trading day's closes are
not stored (the run itself would stop there), and one with no fund at both ends and no such post (the run would stop
with "no material"). Undo: the two lines in `sayWeek`. (4) The job's six funds, its companies, their marks and its
closed Fridays are written a second time in `web/lib/weekly-generate.ts`; a test reads the job's two files and fails
when they differ. (5) A facts-only step is shown as "Reading sources". (6) The form has no "Your own links" (T12).
(7) The empty page keeps "No weekly letter yet" (REQ-2001); the sentence about 9 January that main got in #281 does
not fit once the button is there and gives way to it when this branch is brought up to date. (8) The form sends the
Friday it showed with a press, and the server refuses when "the last finished week" has meanwhile become another
one; the Friday is compared and never stored. (9) The closes are read 60 days before the oldest listed week for that
week's earlier end; the job itself looks back 800 days. The workflow file is not touched by this task. One existing
test file changed, `web/tests/newsletter-generate.test.ts`: its stand-in database learned one more filter word and the
weekly cases were added after the old ones; no old case was edited. Not run: any workflow, any model, any database;
the browser case was written and not run on this machine.
2026-12-27 — T10: built on the branch `weekly-t10-b`, stacked on T11's branch, and **not merged and applied nowhere: it waits for the owner's word after the issue of 3 January** (owner, 2026-12-27, whose order to build it now on a branch stands in for the task's "after T9 is on `main`"); its box is not ticked. Migration M3 is the file `20261227002400_spec0020_newsletter_weekly_schedule.sql`: one scheduler entry, `newsletter-weekly-0930-tbilisi`, `30 5 * * 6`; `scheduler.dispatch` and the monthly entry are not touched. Readings where the text leaves a point open, each with its undo: (1) the entry passes the week, named by its Friday and worked out when it fires (REQ-2009 "with the kind "weekly" and the week"), by the same rule as the job's `last_finished_week`; undo: an empty `period`, for which the job works the week out itself. (2) If a migration with a later timestamp reaches `main` before this one, the file takes a new, later name in the pull request before it merges. (3) The empty Weekly page says "The first letter comes on Saturday 9 January 2027." — the second sentence of #281 went with Generate on the page; this replaces point (7) of T11's line above. `tests/db/test_weekly_scheduler.py` is new and was not run on this machine (no local database; CI runs it); `tests/db/test_newsletter_scheduler.py` is unedited. Not run: any workflow, any model, any database.
2026-12-28 — D-732, "My own dates" (owner's order of this day; **it changes SPEC-0020 REQ-2009**, which offers the last finished week or a past week only): built on the branch `weekly-own-dates`, stacked on T10's, and **not merged: it waits for the owner's word**. Generate at Markets → Weekly has a third choice with From and To: 3 to 31 days, To not later than the last day with a stored close of any of the six funds; the browser, the route and the job each check it. The figures, the news and the posts are of exactly these days (`ingest/weekly_facts.py` `OwnDates`, read where a `Week` is read); the letter is titled "Letter — December 9 – 18, 2026". No column, key or migration: the two days stand in the request's and the letter's own `period_start` and `period_end`, the origin is `generated`, and the Saturday question asks for `scheduled` letters only, so such a letter is never taken for one. What the order does not say and was chosen, each with its undo: (1) dates that are exactly Saturday to Friday of a week that is over make that week's letter, with the week's title, as if chosen from the list, still `generated`; undo: the first test in `_stored_period` and `week` in `readOwnChoice`. (2) The guard gives one retry and then refuses such a letter when its market part holds the word "week" or its AI part "this week" or "the week"; undo: `_no_week`. (3) Its writer gets a second fixed file, `ingest/weekly_own_dates.md`, after the first; for every other start the instructions are byte for byte as before. Two tests had to learn the three new lines of the `weekly` job: `tests/test_weekly_workflow.py` (it takes exactly these out before its line-by-line comparison) and `tests/test_model_prompts_hold_no_file_mention.py` (the second fixed file is held to every assertion). (4) Under "Your portfolio against its benchmark" stands one fixed line, "No figures for these dates: …", because ADR-0107 saves one pair a week; and the list saves the newest week's figures even when a letter over own dates is newer; undo: `isOwnPeriod` in the two pages. (5) A period with no trading day in it has no fund figures and is marked partial. (6) The caps on headlines and posts (40, 20 and 8, newest first) are a week's, so a long period leans to its last days. Undo of the whole: revert the branch's commits; stored letters stay readable. Not run: any workflow, any model, any database.
