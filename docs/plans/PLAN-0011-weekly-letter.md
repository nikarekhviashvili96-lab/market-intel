---
id: PLAN-0011
type: plan
title: Weekly letter — build plan for SPEC-0020 (Markets → Weekly, the kind "weekly" in the newsletter's system)
status: draft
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

**Protecting the issue of 3 January** (owner, 2026-12-25). Frozen parts: `.github/workflows/newsletter.yml`, the guard
(`ingest/newsletter_guard.py`, `newsletter_regulatory.py`, `newsletter.py`, and `digest_guard.py`, `digest_facts.py`
that it imports), the reading (`newsletter_sources.py`, `newsletter_pdf.py`, `newsletter_select.py`,
`newsletter_terms.py`), `ingest/newsletter_schedule.py` and every migration. Nothing that touches one is merged
between **1 January 2027 12:00 UTC** and the moment the owner has seen that issue.

- **Side A** (may merge before 1 January 12:00 UTC, or after): T1–T8. New files, two additive migrations, and two
  small edits outside the newsletter's own code (T1).
- **Side B** (only after the owner has seen the issue of 3 January): T9–T15. Everything that edits `newsletter.yml`
  or adds the scheduler's entry. **Claude's recommendation, taken on the owner's word of 2026-12-25:** the rule would
  allow these before 1 January, but the first automatic regulatory issue has never run, so its workflow file is left
  alone until it has. Price: no weekly letter can be written before that day; the first scheduled one is Saturday 9
  January. Undo: say "merge the Weekly's workflow before the freeze", and T9, T10 move to side A.
- **Not edited at all:** `ingest/newsletter.py`, `newsletter_guard.py`, `newsletter_regulatory.py`,
  `newsletter_sources.py`, `newsletter_pdf.py`, `newsletter_select.py`, `newsletter_terms.py`,
  `newsletter_schedule.py`, `digest_guard.py`.

**Proof that the regulatory issue behaves as before.** These stay green and **unedited**:
`tests/test_newsletter_guard.py`, `test_newsletter_run.py`, `test_newsletter_schedule.py`, `test_newsletter_select.py`,
`test_newsletter_sources.py`, `test_newsletter_pdf.py`, `test_newsletter_terms.py`, `test_newsletter_title.py`,
`test_newsletter_topics.py`, `test_newsletter_prompt.py`, `test_digest_guard.py`, `test_digest_facts.py`,
`tests/db/test_issue_access.py`, `test_newsletter_store.py`, `test_newsletter_slot.py`,
`test_newsletter_scheduler.py`, and the existing cases of `web/e2e/newsletters.spec.ts` (cases are only added).

**Existing tests that must change, and only these:** `tests/db/test_access.py` (the set of source ids gains three
names, T1); `tests/test_newsletter_workflow.py` (T9: it reads the file without the weekly jobs and lines; the list of
cron lines gains two; the run-name's first words and "nothing of an event is read" allow `github.event.schedule`, the
cron line of our own file). No assertion about the regulatory jobs, their steps, rights or writer changes.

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

| # | Migration | Adds to the live database for good | Task, side |
|---|---|---|---|
| M1 | `…_spec0020_ai_sources.sql` | 3 rows in `core.sources` (`googleai`, `mistral`, `nvidia`), all `shareable = false` | T1, A |
| M2 | `…_spec0020_weekly_returns.sql` | the empty table `portfolio.weekly_returns` (user id, week's Friday, portfolio %, benchmark %, computed at; one row per user and week), its owner-only rules, grants and refuse-change triggers | T7, A |
| M3 | `…_spec0020_newsletter_weekly_schedule.sql` | 1 scheduler entry `newsletter-weekly-0930-tbilisi`, `30 5 * * 6` (Saturdays 05:30 UTC). The function `scheduler.dispatch` is not changed | T10, B |

After that the product writes by itself: feed items from the three sources; each week one request, one issue with its
reading records and a scheduler log row; and one row of two percentages when the owner first opens a week's letter.
Nothing of this can be deleted.

### Steps that need the owner

| When | What |
|---|---|
| Now | `/approve plan 0011`. No new secret, token or setting (`CLAUDE_CODE_OAUTH_TOKEN`, `INGEST_DATABASE_URL`, `GITHUB_DISPATCH_TOKEN`, the Vault entry are the ones in use; values not read) |
| After 3 January | Say that you have seen the regulatory issue; side B starts |
| After T10 | Start the first weekly run by hand: GitHub → Actions → newsletter → Run workflow, kind `weekly`, origin `generated`, period and request empty. This writes on live |
| Same day | Open the letter; compare its figures with Markets → Overview; open every source link |
| Same day | Paste one read-only query (given by the agent) into Supabase's SQL Editor for the trial week's closes, and send the result |
| Then | Send corrections in one message; read the next letter |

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
| Finnhub headlines have no "may be given to the writer" mark in REQ-2011 | Yes, **title and publisher only** | Without it REQ-2005's "secondary source" never happens, and the Digest already gives these titles to its writer. Their publishers' terms were not read | One line in `ingest/weekly_terms.py` to `no` |
| May a Radar title from a source marked "no" (FINMA and others) be a cause? | No | [[ADR-0110-one-guard-core-and-the-writers-boundary]]: not even its title goes to the writer | One condition in `ingest/weekly_candidates.py` |
| Where the AI companies' marks live | A new `ingest/weekly_terms.py` | `newsletter_terms.py` is frozen and its test holds it to Radar sources only | Merge the two tables after 3 January |
| Generate's "Your own links" need the reading of pasted text, which is PLAN-0006's T18, not built | The Weekly's Generate comes first without the field; T12 adds it with T18 | One reading of links, not two | Build T12 before T11 |
| What the `period` input holds for a weekly start | The week's Friday, `YYYY-MM-DD`; empty means the last finished week | The four inputs stay as they are | A later migration of the entry |
| NVIDIA's non-AI posts in the Digest | The AI keyword rule is applied there too | Otherwise they would reach the Digest's AI headlines | Remove one filter in `digest_facts.py` |

## 3. Tasks

**Side A**

- [ ] T1 — **Three feeds on News → AI** (PR-1; migration M1). Failing tests first: recorded answers of the three feeds in `tests/test_radar_ai_feeds_parse.py`; `tests/db/test_weekly_sources.py` (three rows, not shareable, a viewer reads no item); `tests/db/test_access.py`'s id set; a web case that an NVIDIA title failing the rule is not on the tab. Then `ingest/feeds.py`, M1, `web/lib/menu.json`, the AI page's filter, the same filter in `ingest/digest_facts.py`, `docs/domain/ai-news-sources.md`. (REQ-2011; AC-2015) — verify: pytest on the feed test and `tests/test_digest_facts.py` (unedited); CI `gates`, `migrate`; after the next feeds run the owner sees the three on News → AI (the run's log: counts)
- [ ] T2 — **The week's facts by code** (PR-2): `ingest/weekly_facts.py`, the Digest's formatters imported, fixed list of public series, fixed reason texts, the synthetic fixture week. (REQ-2003, REQ-2008; AC-2002, AC-2007 facts, AC-2013 facts) — verify: `pytest tests/test_weekly_facts.py`
- [ ] T3 — **Candidates** (PR-2): `ingest/weekly_candidates.py`, `ingest/weekly_terms.py`; 20 Radar titles, 40 headlines, the customer-story rule, 4 per company, 8 in all, NVIDIA's keyword rule; a source marked "no" is never requested; reading by `newsletter_sources.read_sources` as it is. The owner's links are taken as a parameter. (REQ-2005, REQ-2006, REQ-2011 marks; AC-2008, AC-2017 caps) — verify: `pytest tests/test_weekly_ai.py tests/test_weekly_facts.py tests/test_newsletter_sources.py`
- [ ] T4 — **The Weekly's guard** (PR-3): `ingest/weekly_guard.py` on `newsletter_guard` as a kind plug-in, `ingest/weekly_words.json`, `ingest/weekly_render.py` (source lines). Its own wrapper gives the two word lists one retry then refusal, and refuses a second answer without "What is practical". Security review. (REQ-2005, REQ-2007, REQ-2002 limits; AC-2005, AC-2006, AC-2016, AC-2018 lines; M-001, M-002) — verify: `pytest tests/test_weekly_guard.py tests/test_weekly_render.py tests/test_newsletter_guard.py`
- [ ] T5 — **The run: prepare, guard, store** (PR-4): `ingest/weekly.py`, `ingest/weekly_prompt.md`, `ingest/weekly_schema.json`; title and week by code; facts and their hash stored; "no material" stored as refused; counts only in the log; nothing of the portfolio read. (REQ-2001, REQ-2002, REQ-2008; AC-2007, AC-2013) — verify: `pytest tests/test_weekly_run.py`; `tests/db/test_weekly_store.py` in CI
- [ ] T6 — **Markets → Weekly: tab, list, page, print** (PR-5): `web/app/markets/weekly/` and `[id]/`, `WeeklyIssueView.tsx`, `ISSUE_PLACES.weekly`, the owner-only tab; "No weekly letter yet"; a print stylesheet and "Save as PDF" (reused from PLAN-0006 T19 if that exists by then). The Today page's quick links gain "Weekly" for the owner, so its test is checked. (REQ-2001, REQ-2002; AC-2001, AC-2009, AC-2018; AC-2007 short issue) — verify: `web/e2e/newsletters.spec.ts` new cases "two kinds, two places", "who sees what", "the weekly issue page", "a short weekly issue", "print layout" (CI); pictures at 375 and 1440, light and dark
- [ ] T7 — **The table of weekly returns** (PR-6; migration M2). Failing test first: `tests/db/test_weekly_returns_access.py` (every role; no update or delete; no column beyond the five). Security review. (REQ-2004; AC-2004) — verify: CI `gates`, `migrate` dry run shows one new migration
- [ ] T8 — **The portfolio sentence** (PR-7, after T6 and T7): `web/lib/weekly-portfolio.ts` with the pages' own return functions, saved under the owner's session, shown on the page and in print; the two fixed lines. Security review. (REQ-2004; AC-2003, AC-2013 page) — verify: `web/tests/weekly-portfolio.test.ts`; e2e "the portfolio line"

**Side B — only after the owner has seen the issue of 3 January**

- [ ] T9 — **The weekly jobs of the workflow** (PR-8): in `newsletter.yml` kind `weekly`, two backups `30 7 * * 6` and `30 9 * * 6`, jobs `weekly-slot` and `weekly` (group `newsletter-writer`, the same writer limits, tools and denied list; 25 minutes); the old `slot` job gets one condition that skips weekly starts; `ingest/weekly_schedule.py` (writes once per week; the second question inside the group). Failing tests first: `tests/test_weekly_schedule.py`, `tests/test_weekly_workflow.py`, and the listed edits of `test_newsletter_workflow.py`. Security review; second round. (REQ-2001, REQ-2009; AC-2010, AC-2017 file) — verify: pytest on the two new files, `test_newsletter_workflow.py`, `test_newsletter_schedule.py`; CI
- [ ] T10 — **The Saturday entry** (PR-9, after T9 is on `main`; migration M3). Failing test first: `tests/db/test_weekly_scheduler.py`. (REQ-2009; AC-2017 entry) — verify: CI `gates`, `migrate`; `test_newsletter_scheduler.py` unedited
- [ ] T11 — **Generate at Markets → Weekly** (PR-10, after PLAN-0007): the last finished week or one from the list, "partial" from the data; the shared count of 3 a day, 30 minutes apart, over both kinds. (REQ-2009; AC-2010 button) — verify: `web/tests/newsletter-generate.test.ts` extended; e2e
- [ ] T12 — **Your own links** (PR-11, with PLAN-0006 T18): the field, pasted text, "Added by you", amounts and numbers checked against that text. Security review. (REQ-2006, REQ-2009; AC-2008 owner's link, AC-2016 pasted) — verify: `tests/test_weekly_ai.py`, `test_weekly_guard.py`, the Generate test
- [ ] T13 — **The first real letter and the trial week's figures** (no code; the owner's steps). The run is green, the log counts only; real use written under `## გადახრები`; above 120,000 the posts or the characters are lowered first; the trial's three SPY closes and two percentages beside the stored ones, differences stated. (AC-2011, AC-2014; M-001, M-004) — verify: the run's log; the owner's word
- [ ] T14 — **The owner's corrections** (REQ-2010; AC-2012; M-003): each recorded with what changed; the next letter written; the owner's word. — verify: this plan's deviations; `progress.md`
- [ ] T15 — **Done.** `verifier` on every criterion. — verify: `VERDICT: pass`

| Requirement | Tasks |
|---|---|
| REQ-2001 | T5, T6, T9 |
| REQ-2002 | T4, T5, T6 |
| REQ-2003 | T2 |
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
| AC-2014 | T13 |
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
corrections and seen them in the next one.

## გადახრები

(Deviations — the heading stays in Georgian: the guard allows edits of an approved plan under it. Added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)
