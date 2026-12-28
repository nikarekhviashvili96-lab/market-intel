---
id: PLAN-0007
type: plan
title: Generate newsletter on the site — build plan for SPEC-0022 (three period choices, "Skip what I already have") and for the parts of SPEC-0019 REQ-1904 and REQ-1914 that stay; it replaces PLAN-0006's task T15
status: in-progress
created: 2026-12-23
updated: 2026-12-25
spec: "[[SPEC-0022-newsletter-generate-period-and-skip]]"
adrs:
  - "[[ADR-0111-skip-tick-box-is-a-column-of-the-request-row]]"
  - "[[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]"
  - "[[ADR-0109-one-newsletter-workflow-schedule-and-generate]]"
  - "[[ADR-0110-one-guard-core-and-the-writers-boundary]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0007-ai-security-and-observability]]"
---

# PLAN-0007: Generate newsletter on the site

**A draft written ahead of its spec's approval**, at the owner's word of 2026-12-23 ("leave it ready for my
approval. Do not build Generate before I approve."). It cannot be approved before
[[SPEC-0022-newsletter-generate-period-and-skip]] is: the approval tool refuses a plan on a spec that is not
approved. If the spec changes at its review or approval, this plan is corrected before it is offered. **Nothing here
is built until the owner has approved the spec, the ADR and this plan.**

**It is written for the owner's answers of 2026-12-25 to the spec's three open questions** (§9 there): "already
have" means "an earlier issue considered it" (question 1, the recommendation); "Since my last issue" starts by the
items — the earliest day that holds an item no good issue has had — but never before the first day of the earliest
good issue, and never more than 92 days back (question 2, the middle answer); UTC days, 92 days, "little" = 1 to 4,
and the smaller rules listed under question 3 (the recommendations). **The owner's word of 2026-12-25 on this
plan:** approving it is also the yes to its one migration (T1, step 2 of §2), and the rule of §1 stays — merged
before 1 January 12:00 UTC, or after the issue of 3 January has been seen, never between.

## 1. Approach

The Generate button was task T15 of [[PLAN-0006-regulatory-newsletter]], planned with a "Last 30 days" period. The
owner's decision of 2026-12-23 changed the period and added the tick box, so T15 is built here instead, whole:
SPEC-0019's button, steps and limits (REQ-1904, REQ-1914, AC-1909) together with SPEC-0022's period and skip.
**This plan replaces PLAN-0006's T15 and nothing else of it.** PLAN-0006 is not edited now; when this plan is
approved, T1 appends one dated line under PLAN-0006's deviations heading saying that T15 is built by PLAN-0007, and
PLAN-0006's T17 (focus topics) and T18 (own links) then add their fields to the form this plan builds.

The order is the shortest path to something the owner can press: **the one new column → the job honours the skip →
the form and the server route** (the owner sees the form and can generate) **→ the "nothing new" ending of a run →
what the issue page says → the check on live.** One decision is an ADR, approved together with this plan:
[[ADR-0111-skip-tick-box-is-a-column-of-the-request-row]] — one additive column and one check; the workflow keeps
its four inputs.

**It must not disturb the first automatic issue (3 January 2027, 04:30 UTC).** PLAN-0006's T16 freezes
`newsletter.yml`, the guard, the reading and migrations from 1 January 12:00 UTC. So T1 (a migration), T2 (the job)
and T4 (the workflow) are merged **before 1 January 12:00 UTC or after the issue of 3 January has been seen — never
between**. If the approvals come later than 30 December, the whole plan starts after 3 January; nothing is squeezed
in. T3 (the site) touches none of the frozen parts, but it needs T1 and T2 on live, so it follows the same rule.

**Rules of the build**, as PLAN-0006's: no delete of any kind; no `npx`; no new install; no agent write to the live
database — a migration reaches live only by a merge to `main` with the owner's yes; no secret is ever printed;
pull-request branches are updated only with `gh pr update-branch`; each phase in a fresh subagent with a 90-minute
limit; one browser test run at a time on the owner's computer.

## 2. Steps that need the owner by hand — all of them, in order

No new secret, token or setting: Generate uses `GITHUB_DISPATCH_TOKEN` in Vercel, which the Digest's Regenerate
already uses (names only; no value was read).

| # | When | What | Exact place |
|---|---|---|---|
| 1 | First | The three open questions are answered (owner, 2026-12-25). Approve, in this order: `/approve spec 0022`, `/approve adr 0111`, `/approve plan 0007` | the Claude Code chat |
| 2 | With T1 | Nothing more to do: the owner's approval of this plan is the yes to merging the pull request that holds the one migration (owner, 2026-12-25). It adds the column `skip_covered` and one check to `markets.issue_requests` on live. It only adds; it has no down script. The merge keeps the rule of §1 (before 1 January 12:00 UTC or after the issue of 3 January is seen) | the pull request then shows "migrate" green |
| 3 | After T3 | Open Regulatory → Newsletter, press "Generate newsletter", look at the three choices and the count, and press Generate once with "Since my last issue". The period shown may start before the day of your last issue — it reaches back to the earliest Radar item that no issue has had — but never before the first day of your first issue (the hand run of 23 December took in its 30 days), and never more than 92 days. **This is a real run: it uses one of the day's 3 and writes one issue on live.** | the site |
| 4 | After T4, at least 30 minutes after step 3 | Open Generate again with the same choice and read the count line before pressing anything. If the Radar took in nothing since step 3 you should read "Nothing new: an earlier issue already had every Radar item of this period. No issue was started, and no run was used.", the button is not active, and "runs left today" shows the same number as after step 3 (one less than before step 3, because step 3 was a real run). If the Radar did take in items meanwhile (the feeds run every 2 hours) you will read "Only N new items …" instead: do not press, that is a correct answer too. Tell the agent what you saw | the site |
| 5 | After step 3 | Paste the read-only count query that PR-B's text gives into Supabase's SQL Editor and send the agent its one number: the items of the new issue that an earlier good issue already had. It must be 0. The agent has no access to the live database, so only you can run it | Supabase → SQL Editor |

## 3. Tasks

Every task writes its failing test first and is one commit; PR-A to PR-E are small pull requests, each green alone.

- [x] T1 — **The column for the tick, and the hand-over from PLAN-0006** (PR-A; needs the owner's yes, step 2; a migration — a step `git revert` cannot undo, so the question comes first). One migration that adds `skip_covered boolean not null default false` and the check "true only when `origin = 'generated'` and `created_by` is set" to `markets.issue_requests`; no policy, grant or trigger touched. Failing tests first, new cases in `tests/db/test_issue_access.py`: the owner stores a generated request with the tick; the job's role and a scheduled row are refused it; a row stored without the column reads false; viewer, no-role and anonymous read 0 rows; update and delete still refused. In the same pull request: one dated line appended under PLAN-0006's deviations heading — "T15 is built by PLAN-0007". (REQ-2204, REQ-2206; AC-2205 database part, AC-2210 database part; ADR-0111) — verify: CI `gates` and `migrate` dry run green and showing exactly one new migration; after the merge `migrate` green; `tests/db/test_access.py`, `test_digest_access.py`, `test_portfolio_access.py` unedited and green
- [x] T2 — **The job honours the skip, and checks the stored request again** (PR-B). The shared fixture `tests/fixtures/newsletter_new_items.json` (hand-made rows only; no title of a source marked "no", no real issue text). In `ingest/newsletter.py`: read the tick with the request; an item is already had when a good issue of the same kind holds its day in its period and the item's `as_of` is before that issue's request `created_at`; the same-title rule applied before the skip and across periods — an item is left out as a copy when a good issue of the kind summarised (`markets.issue_sources.used` for its `item_link`) an item of the same institution and title published on an earlier day, inside the period or at most 30 days before its first day, which needs the items of the period's institutions in those 30 days and their reading records to be read; an original that was only considered, or lies further back, makes no copy; already-had items and such copies taken out before `select`; a scheduled run never skips whatever the row says; the row checked again (first day not after last, last day not after today, at most 92 days) before any request is made; the counts "new that can be summarised" and "left out", and the tick, carried into the issue's body; the pull request's text gives the read-only count query of step 5. No change to `ingest/newsletter_guard.py`, the prompt or the schema; `ingest/newsletter_select.py` is called as it is. Failing tests first: `tests/test_newsletter_skip.py` (every row of AC-2204's fixture, for its three periods: considered items left out whatever the issue did with them, a scheduled issue's as a generated one's; the 16:00 item and the late-stored item stay; the copy of a summarised original is left out, inside the period and up to 30 days before it; the copy of a passed-over original and of one further back stay; the first and last second of the period; a refused issue and an issue of the weekly kind leave nothing out; tick off equals today's shortlist; a scheduled run never skips) and the cases "the stored request is checked again" and "never filled with old items" in `tests/test_newsletter_run.py`. (REQ-2203, REQ-2204, REQ-2205 "never filled", REQ-2206 job side; AC-2204 job side, AC-2205, AC-2208 job part, AC-2209; M-2201, M-2202) — verify: `"$(bash scripts/venv_python.sh)" -m pytest tests/test_newsletter_skip.py tests/test_newsletter_run.py tests/test_newsletter_guard.py tests/test_newsletter_select.py -q`; `git diff --stat main -- ingest/newsletter_guard.py ingest/newsletter_prompt.md ingest/newsletter_schema.json` empty
- [ ] T3 — **The form and the server route — the owner can press Generate** (PR-C; the first thing the owner sees). `web/lib/newsletter-period.ts` (the three choices resolved and checked on the server: exact patterns, real dates, not after today, at most 92 days, a month only from the list; the start of "Since my last issue" found from the items — the earliest day that holds a new item, searched from the later of today minus 91 and the first day of the earliest good issue of the kind to today, the same with the tick on or off; today alone when nothing is new on those days; the one line that names older items in no issue, counting only items published on or after the earliest issue's first day; the last 30 days when there is no good issue), `web/lib/newsletter-new-items.ts` (the new items, the left-out count and the count of items that can only be listed, by the same rule as the job, on the same fixture; with the tick off the plain count of the period's items; the list of sources that may not be given to the writer is not typed a second time — a test reads the job's table in `ingest/newsletter_terms.py` and fails when the site's list differs), `web/lib/newsletter-generate.ts` and `web/app/api/newsletter/generate/route.ts` (the owner checked first; the limits of REQ-1914 from the workflow's run list, as `web/lib/regenerate.ts` does for the Digest; "nothing new" refused before anything is stored or started; the request row inserted under the owner's session; the workflow started with the kind, `generated`, an empty period and the row's id), and the form on `/regulatory/newsletter`: three radio choices, two date fields, the month list with "partial", the ticked box, the period in words, the count line, the fixed sentences, the steps (Reading sources → Writing → Checking → Done) and "2 runs left today, both kinds". Failing tests first: `web/tests/newsletter-period.test.ts`, `web/tests/newsletter-new-items.test.ts`, `web/tests/newsletter-generate.test.ts` (every state of AC-1909; "a refused period starts nothing"; "nothing new starts nothing"; "little is said and still starts"; "only items that cannot be summarised"; "the tick off"; "who may ask"), and `web/e2e/newsletters.spec.ts` "the generate form" at 375 and 1440 px, light and dark; `outside-calls.spec.ts` gets the form's address and stays green. (REQ-2201, REQ-2202, REQ-2205 site side, REQ-2206 site side, REQ-2207, REQ-2208; SPEC-0019 REQ-1904 button and steps, REQ-1914; AC-2201, AC-2202, AC-2203, AC-2204 site side, AC-2206, AC-2210, AC-2211, AC-2213; AC-1909; M-2202 the start, M-2203, M-2204) — verify: the `web` unit tests; `bash scripts/e2e.sh`; `bash .claude/hooks/py.sh tools/gates/gate.py`; then the owner's step 3
- [ ] T4 — **A run that finds nothing new ends quietly** (PR-D; touches `newsletter.yml`, so the freeze rule of §1 applies). **Only for a run the owner started from the site** — origin "generated" and a request row with a creator: `prepare` stores the refused row with the fixed reason, writes no writer file, sets one output and ends without failure; the workflow skips the writer, check, retry and guard steps on that output, the way it already skips them on `steps.again.outputs.written`; the form shows the fixed sentence with "This run counted towards today's limit." A scheduled run, a backup and a hand start from GitHub's page with nothing to write from are not touched: they store a refused row and fail, as today, so GitHub still emails the owner when an automatic issue is missing. The `inputs:` block is not touched. Failing tests first: `tests/test_newsletter_run.py` "nothing new by the time the job runs" (tick on and tick off) and "a scheduled run and a hand start with nothing to write from still fail"; a new case in `tests/test_newsletter_workflow.py` that reads the step conditions; the existing cases of that file — among them "its inputs are the ones the scheduler's entry passes", "its name is built from the first three inputs only", "nothing from outside is put into a command" and "the writer reads the prepared files and can do nothing else" — and "nothing read is a refused issue and no writer file" in `tests/test_newsletter_run.py` stay unedited and green. (REQ-2205 job side; AC-2207, AC-2209 workflow part) — verify: pytest on both files; CI green; the owner's step 4
- [x] T5 — **The issue says what it did** (PR-E). In the shared issue frame `web/app/components/issues/`: the lines "Left out, because an earlier issue already had them: N items." and "Short issue: only N new items in this period.", each with its own words for one item, put by code from the stored body: the first absent when the number is 0 or the tick was off; the second shown for a generated issue chosen from 1 to 4 items, reading "only N items in this period" when the tick was off; neither on a scheduled issue or an issue stored before this plan; in `ingest/newsletter.py` `title`, a period of one day is titled with the one date. Failing tests first: `tests/test_newsletter_title.py` "one day" (the twelve months and the two existing range cases stay green, unedited), `web/e2e/newsletters.spec.ts` "the issue page" (the two lines, singular and plural, with the tick on and off; an issue with 0 left out and 20 new, a scheduled issue and an old issue without the counts show neither). (REQ-2207; AC-2212) — verify: pytest on the title file; `bash scripts/e2e.sh`
- [ ] T6 — **Focus-topic counts are counted after the skip** (no pull request of its own: one test case added to PLAN-0006's T17 when that task is built, on this plan's fixture). Until T17 exists the form shows no topic counts, so there is nothing to build here. (REQ-2203 last sentence) — verify: `web/tests/newsletter-topics.test.ts` "counts after the skip", in T17's pull request
- [ ] T7 — **The check on live** (no code; the owner's steps 3, 4 and 5). One generated issue with "Since my last issue"; then the form opened again, answering "Nothing new" (or "Only N new items" if the Radar took in items meanwhile) with the runs left unchanged by it; the owner's read-only count (step 5), written in this plan's deviations, of items in the new issue that an earlier good issue already had — it must be 0. The public log of the run is read line by line: counts only, no date of the request, no title. (AC-2206 on live; M-2201, M-2203) — verify: the run's log; the owner's word, recorded
- [ ] T8 — **Done.** The `verifier` subagent on every criterion AC-2201 to AC-2213 and AC-1909. — verify: `verifier` → `VERDICT: pass`

**Requirements → tasks.** REQ-2201 → T3 · REQ-2202 → T3 · REQ-2203 → T2, T3, T6 · REQ-2204 → T1, T2 · REQ-2205 → T2,
T3, T4 · REQ-2206 → T1, T2, T3 · REQ-2207 → T3, T5 · REQ-2208 → T3 · SPEC-0019 REQ-1904 (the button, the steps, the reference; a's
period replaced) → T3 · SPEC-0019 REQ-1904 b, c → stay PLAN-0006's T17, T18 · SPEC-0019 REQ-1914 → T3.

**Acceptance criteria → tasks.** AC-2201 → T3 · AC-2202 → T3 · AC-2203 → T3 · AC-2204 → T2, T3 · AC-2205 → T1, T2 ·
AC-2206 → T3, T7 · AC-2207 → T4 · AC-2208 → T2 · AC-2209 → T2, T4 · AC-2210 → T1, T3 · AC-2211 → T3 · AC-2212 → T5 ·
AC-2213 → T3 · AC-1909 → T3. REQ-2203's last sentence (the topic counts) has no criterion of its own in SPEC-0022: it
is proven by T6's one test case, inside SPEC-0019's AC-1902.

## 4. Gates, tests and evals

- Must be green before every merge: `bash .claude/hooks/py.sh tools/gates/gate.py` (graph, json, toml, python,
  shell, eol, secrets, instructions, tasks, budget, lint, unit, e2e) and the pull request's CI `gates`; for PR-A
  also `migrate`'s dry run. A red gate is fixed, never bypassed.
- Must stay green **unedited**: `tests/test_newsletter_guard.py`, `tests/test_digest_guard.py`,
  `tests/test_newsletter_select.py`, every existing case of `tests/test_newsletter_workflow.py` (T4 names four of
  them), `tests/db/test_newsletter_scheduler.py`, and the access tests named in T1.
- Added: unit, database and browser tests only — the files named in §3. No new gate, so no new drill case. No eval
  set: nothing the writer or the guard does changes. The page JavaScript budget of the `e2e` gate is not raised.
- No install. If a task finds it needs one, it stops and the owner is asked first.

## 5. Security review points

The `critic-security` lens reads PR-B, PR-C and PR-D before each is merged, and looks for exactly these:

1. **The dates are outside input.** Checked by an exact pattern and as real calendar dates on the server; stored as
   typed `date` values through the database client, never joined into a query text; checked again by the job; never
   in a command line, a workflow input, a run name or a log.
2. **Who may ask.** The route checks the owner before it reads the database or calls GitHub; a viewer, an account
   without a role and a signed-out request are refused first. The count is an owner-only answer too.
3. **The request row.** Inserted under the owner's own session, so the database's own rule decides; the server never
   uses a stronger key for it. The tick cannot be stored on a scheduled or creator-less row.
4. **The start of the workflow.** Only the kind, the fixed word `generated`, an empty period and the row's id leave
   the site; the id is checked as an id by the job. `GITHUB_DISPATCH_TOKEN` is read from the environment, never
   returned, logged or sent to the browser.
5. **The skip only removes.** No path lets the skip, the period or the count add a candidate, reach the writer's
   files, or change what the guard checks. The writer's allowed tools and denied folders in `newsletter.yml` are
   untouched.
6. **The public log.** New lines print fixed words and counts only.

## 6. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]], stage I): only if `orchestration/config.toml` has
`enabled = true`. Otherwise the review is the three critic lenses on PR-B and PR-C, the security lens on PR-D, and
`verifier` at the end.

## 7. Risks and rollback

**Rollback, with no delete.** A code pull request is undone by `git revert` and a new merge. The migration is never
reverted: the column stays, reads `false`, and is unused. The form is hidden by reverting PR-C; a hand start from
GitHub → Actions → newsletter → Run workflow stays as the way to generate, as today.

| Risk | Mitigation | Rollback |
|---|---|---|
| The migration or the job change disturbs the automatic issue of 3 January | Merged before 1 January 12:00 UTC or after the issue of the 3rd is seen, never between (§1); a scheduled run never reads the tick; the access and scheduler tests stay green unedited | Revert PR-B or PR-D; the column stays unused |
| Adding a column with a default to an append-only table fails on Supabase | T1 runs it on the test database and in `migrate`'s dry run before any merge | The pull request is not merged; ADR-0111's alternative is put to the owner |
| The site and the job count "new items" differently | One fixture, two tests, the same links (AC-2204); the job's own "nothing new" ending is the net under it | Fix the side that is wrong; until then the form's count is only a hint and the job decides |
| "Since my last issue" reaches back further than the owner expects | It never starts before the first day of the earliest good issue (the owner's answer of 2026-12-25; the hand run of 2026-12-23 took in its 30 days, so the first press starts no earlier than their first day) and never more than 92 days back; the form shows the pair of days and the counts before the press; AC-2202's states F and G hold the bound | Only the start function of T3 changes |
| A quiet ending hides a missing automatic issue | It exists only for a run the owner started from the site; a scheduled run, a backup and a hand start fail as today, and a test holds that (AC-2207 c, d) | Revert PR-D |
| PLAN-0006's T17 or T18 is built first and adds fields to a form that does not exist yet | They are milestone 3 of PLAN-0006, after 3 January; this plan's T3 comes before them, and each says so in its pull request | — |
| The approvals come too late for a build before the freeze | The whole plan starts after 3 January; the hand start stays | — |

**Not verified:** the live database (only migration files were read); the column on Supabase (see T1); how many
items a real period holds after the skip; that `GITHUB_DISPATCH_TOKEN` in Vercel still holds a valid value; the
rows of PLAN-0006's first real issue (its T12, written on 2026-12-23 by a hand start — read only as that plan's
record, not in the database), so where "Since my last issue" really starts on live is not known; every statement about files that do
not exist yet (`web/lib/newsletter-*.ts`, the route).

## 8. Done when

Every task is ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has generated one issue with
"Since my last issue" on live and has read "Nothing new" on the second press with the runs left unchanged.

## გადახრები

(Deviations — the heading stays in Georgian: the guard allows edits of an approved plan under it. Added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)

2026-12-25 — T4 (the quiet ending of a run that finds nothing new, PR-D) is **not built; it waits for a look by the orchestrating session**. Why: as written it changes `.github/workflows/newsletter.yml` (the steps that are skipped on a new output), and the builder's order was to stop at any task that does. What it means until then: when the count changes between the owner's press and the run, and nothing that can be summarised is left, the run ends as every empty run does today — stored as refused, the run red, GitHub's email sent. Nothing is lost, only the ending is loud. T5 does not depend on it and is built.

2026-12-25 — T2: the counts and the tick are stored in an issue's body under one new key, `chosen_from`, of a **generated** issue only (a start by hand from GitHub's page included, with the tick off). A scheduled issue's body has no new key, so the monthly issue is stored exactly as before; `tests/test_newsletter_scheduled_unchanged.py` holds a scheduled run to a recording made with the job of before this plan. Undo by: reverting PR-B.

2026-12-25 — T2: a stored request of origin "scheduled" that carries the tick is refused (AC-2209), and the skip itself also ignores the tick for a scheduled run (AC-2205). The spec asks for both; the first is what a run shows, the second is the net under it.

2026-12-25 — T2: two new items of one institution and one title are one in the list and in the count while the tick is on (AC-2204 h); with the tick off the count is the plain number of the period's items (REQ-2205). The site does the same.

2026-12-25 — T3, the limits: the 30-minute pause runs from the last **generated** run, not from a scheduled one. Why: REQ-1914 says a scheduled run does not count against the daily limit and leaves the pause open. While any run is going or waiting, a scheduled one included, nothing can be started. Undo by: `allowance` in `web/lib/newsletter-generate.ts`.

2026-12-25 — T3, a double press: GitHub lists a run some seconds after it was started, so two quick presses could both find the list empty. After storing its request the server looks for another request of the owner stored in the 60 seconds before it, and stands down if there is one. The second row stays stored and unused (the table is append-only). The cost: after a start that GitHub refused, the owner waits a minute before trying again. Undo by: `storeRequest` in the same file.

2026-12-25 — T3: the runs left today are read from GitHub when the Newsletter page opens, as the Digest page does (SPEC-0019 REQ-1901). Opening the form or changing a choice reads the project's own database only.

2026-12-25 — T3: the form lives in `web/app/components/GenerateNewsletter.tsx`, beside the digest's Regenerate button, not in `web/app/components/issues/`. Why: `web/tests/issues.test.tsx` holds that nothing in that folder, which shows stored issues, calls any address; the form calls the site's own route. That check is unchanged, and the form has a check of its own: one call, to `/api/newsletter/generate` alone. Undo by: moving the file back and giving the older check an exception.

2026-12-25 — T3: `web/lib/newsletter-new-items.ts` names the sources whose items **may** be summarised, not the forbidden ones, so a source missing from the list counts as "may not", as in the job. The test compares it with the job's table.

2026-12-25 — The review, one round: security OK with 2 low findings, correctness OK with 2 medium and 2 low — five fixed, one accepted as a limit (the next line). What changed: a press looks for a request of the last 60 seconds **before** it stores its own, as well as after, so a press that stands down leaves no row and does not start the minute again (this corrects the double-press line above: only a press made at the same moment still leaves an unused row); a page left open asks for the state once more when the pause ends; tests for the older-items line, for a run left with nothing new, and for the form's code.

2026-12-25 — T3, an accepted limit (review S1): two presses of the owner at truly the same moment, milliseconds apart, can both start a run, because the database stamps a row when its transaction begins and neither may see the other's row yet. Accepted because only the owner can press, the cost is one extra run of the day's three, and the workflow's `newsletter-writer` group still runs them one at a time. To harden later: the insert and the look-back in one database function under an advisory lock, which needs a migration.

2026-12-28 — boxes ticked after the fact, each with its proof on `main` (the owner's order of the day, D-730): T1 — #202 (e6321ba); T5 — #206 (d859dca). Left open: T3 (built, #204; one real Generate by the owner is owed), T4, T6 and T8 (after 3 January), T7 (the owner's check on live).

2026-12-25 — T4 stays not built until the owner has seen the issue of 3 January: decided by the orchestrating session for the owner. Why: it changes the newsletter's own workflow days before the first automatic issue. Undo by: building T4 earlier on the owner's word.
