---
id: PLAN-0014
type: plan
title: "\"What is happening\" with Generate — build plan for SPEC-0018 step D"
status: draft
created: 2026-12-25
updated: 2026-12-25
spec: "[[SPEC-0018-economy-emerging-markets]]"
adrs:
  - "[[ADR-0114-country-analysis-storage-and-who-reads-it]]"
  - "[[ADR-0115-country-analysis-workflow]]"
  - "[[ADR-0110-one-guard-core-and-the-writers-boundary]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0007-ai-security-and-observability]]"
---

# PLAN-0014: the analysis "What is happening" (SPEC-0018 step D)

## 1. Approach

On each of the seven country pages the owner presses Generate; a workflow of its own builds the facts from the page's
stored figures and headlines, Claude writes about 130 words, a guard checks every number, date and event, and the page
shows the newest good text. Covers REQ-1810 to REQ-1814; AC-1811, AC-1812, AC-1813, AC-1815, AC-1816, AC-1814.

**Needs, none merged when this was written:** step A's page order; step B (`PLAN-0010`, the five pages);
step B2 (`PLAN-0012`, the policy rate — D works without it); step C (`PLAN-0013`, country news and Georgia's two
topics). PR 1 and PR 2 need B and C; PR 3 also needs A.

**The terms task the spec names is recorded** (section 5 of [[economy-central-asia-caucasus-sources]], 2026-12-25):
**only RFE/RL English and OC Media may be given to the writer.** What follows: on the five new countries the texts
will rest almost wholly on figures and say that little or no news was stored (RFE/RL showed no item under the rule in
the spec's sample); Georgia's can use OC Media's headlines.

**Decisions:** storage and access — ADR-0114; workflow — ADR-0115; one guard — already decided by ADR-0110; the
soft-failure class — `ADR-0113`, proposed with `PLAN-0010`.

## 2. Migrations

**The approval of this plan is the yes to merge migration 1 on green.** Migration 2 is not covered (§5, line 3). No
other write to the live database by an agent.

| File | Adds to the live database, for good |
|---|---|
| 1. `supabase/migrations/<build date>000100_spec0018_country_analysis.sql` | tables `markets.country_analyses` and `markets.country_analysis_facts`, append-only, read by the owner, written by the job. No source, series or existing row changed |
| 2. `supabase/migrations/<build date>000200_spec0018_country_analysis_viewer.sql` | one read rule: a viewer reads a text only when every source it rests on is shareable. Nothing else |

Then every press of Generate that passes the guard adds two rows that are never removed.

**The newsletter of 3 January.** No task edits `newsletter.yml`, `ingest/newsletter*.py`, `ingest/digest_guard.py`,
`ingest/digest_facts.py`, `ingest/feeds.py` or their migrations; guard functions are imported unchanged, and the
existing guard tests stay green unedited. So no task falls under the 1–3 January rule. A task that finds it must edit
one of these says so and is merged before 1 January 2027 12:00 UTC or after the owner has seen the issue, never
between. Also, as caution: from 1 January 12:00 UTC until the owner has seen the issue, nothing of this plan is merged
and the agent starts no analysis run (it shares the Claude subscription).

## 3. Tasks

Tests first, one task per commit, small pull requests each green alone. Full checks run in CI only; locally only the
task's own test files. One review round per pull request; a second for a high finding or for access rights,
migrations, secrets or a guard. No `npx`, no install without the owner's yes. A blocked task never stops the rest.
Commands below: `PY="$(bash scripts/venv_python.sh)"`.

### PR 1 — storage (`em-analysis-storage`)

- [ ] T1 — **Migration 1.** Failing test first: `tests/db/test_country_analysis.py` — owner reads both tables;
  viewer, no-role and anonymous read nothing; `ingest_writer` inserts; update, delete and truncate refused; an empty
  source list refused. (REQ-1813, REQ-1814; AC-1813 database part) — verify: CI `gates`; the `migrate` dry run

### PR 2 — the job (`em-analysis-job`)

- [ ] T2 — **The marks.** `ingest/country_news.py` (step C's empty set) gets `rferl` and `ocmedia`; a new
  `ingest/analysis_terms.py` names the figure sources withheld from the writer (§5, line 5: `fred`,
  `fred-third-party`). Failing test first: `tests/test_country_analysis_facts.py` "every feed has a dated line in the
  record and a mark; a feed without one is no"; step C's "every mark is no" assertion is changed here and the pull
  request says so. (REQ-1808, REQ-1810; AC-1816 marks) — verify:
  `"$PY" -m pytest -q tests/test_country_analysis_facts.py tests/test_country_news_rule.py`
- [ ] T3 — **The facts.** New `ingest/analysis_facts.py`: per country, the page's figures with period, frequency and
  source (the figure list read from the same place the page reads it) and at most 30 passing items of the last 30 days
  from feeds marked yes; Georgia only "Economy & finance" and "Banking"; United States no items; no call to the writer
  when the newest key figure is older than 18 months, or when no figure may be given. Failing tests first, same file,
  AC-1816's data. (REQ-1810; AC-1816) — verify: `"$PY" -m pytest -q tests/test_country_analysis_facts.py`
- [ ] T4 — **The guard.** New `ingest/analysis_guard.py`: the answer is a list of sentences, each marked figure, event,
  meaning or note, with item and figure ids. Imports the Digest's number reading and comparing, answer-file reading,
  verdict, public lines and feedback, and the newsletter's date check, unchanged. Refuses every case of AC-1811, a
  cause phrase with no item, and, for the United States, any event and a missing "no country news" sentence. Stores a
  good text with its `sources` (ADR-0114 decision 3); stores nothing else. Failing tests first:
  `tests/test_country_analysis_guard.py`, one recorded answer per rule, each seen failing. (REQ-1811, REQ-1813;
  AC-1811, M-003) — verify: `"$PY" -m pytest -q tests/test_country_analysis_guard.py tests/test_digest_guard.py`;
  `git diff --stat origin/main -- ingest/digest_guard.py ingest/newsletter_guard.py tests/test_digest_guard.py` empty
- [ ] T5 — **Prompt, shape, workflow.** `ingest/analysis_prompt.md`, `ingest/analysis_schema.json`,
  `.github/workflows/country-analysis.yml` as ADR-0115. Failing test first: `tests/test_country_analysis_workflow.py`
  (no `schedule`, the group, the one tool, nothing uploaded, the seven countries). (REQ-1812; AC-1812 workflow part,
  G6) — verify: `"$PY" -m pytest -q tests/test_country_analysis_workflow.py`. Review (guard: two rounds allowed),
  merge on green. **The owner sees:** nothing on the site yet; the workflow is listed under Actions

### PR 3 — the button and the block (`em-analysis-page`, after PR 2)

- [ ] T6 — **Generate.** `web/app/api/economy/analysis/route.ts`, `web/lib/country-generate.ts` (its own limits: 10 a
  Tbilisi day, one at a time, 5 minutes after the previous run ended); the country matched against the fixed list
  before anything is sent. Failing test first: `web/tests/country-generate.test.ts`, the seven states of AC-1812,
  403 for a viewer and 401 signed out before GitHub is called. (REQ-1812, REQ-1814; AC-1812) — verify:
  `npm --prefix web run test -- country-generate`
- [ ] T7 — **The block.** "What is happening" first on the page: the newest good text, its links, "Written …",
  "Figures have changed since this was written", the outlets' names with OC Media's licence line, and for the owner the
  button, runs left, reason and progress. Read uncached, one read per page, under the reader's rights; with no text a
  viewer gets no block. Failing tests first: `web/tests/economy-template.test.tsx`; demo rows in
  `web/e2e/fake-supabase.ts`; `web/e2e/economy.spec.ts` "who sees the analysis"; `web/e2e/closes-calls.spec.ts` rises
  by at most one per country page, written under `## გადახრები`; CI runs `outside-calls.spec.ts`; the page-JavaScript
  budget is not raised. (REQ-1810, REQ-1812 to REQ-1814; AC-1813, AC-1814) — verify:
  `cd web && npm run --silent e2e -- e2e/economy.spec.ts`
- [ ] T8 — **Show and merge.** Pictures of one new country page and the United States page, 375 and 1440 px, light and
  dark, once each. Review (access: two rounds allowed), merge on green. — verify: CI `gates` green; the owner's look

### After merge

- [ ] T9 — **One real Generate on live for Kazakhstan,** pressed by the owner (never 1 January 12:00 UTC to the look
  at the issue). The run is green and its log holds counts only; the text is 100–170 words; the real use (input,
  output, cache written and read, per attempt) is written under `## გადახრები` beside the estimate of §5 — the spec is
  frozen and is not edited, so AC-1815's "written into §7" is recorded here. (REQ-1810 to REQ-1812; AC-1815) —
  verify: the run's log; the owner's word
- [ ] T10 — **The viewer's rule** (only after the owner's word, §5 line 3): migration 2, its rows in
  `tests/db/test_country_analysis.py` first. (REQ-1813; AC-1813 viewer part) — verify: CI `gates`; `migrate` dry run.
  Two review rounds allowed

### Trace

| Requirement | Tasks |
|---|---|
| REQ-1810 | T2, T3, T5, T7, T9 |
| REQ-1811 | T4 |
| REQ-1812 | T5, T6, T7, T9 |
| REQ-1813 | T1, T4, T7, T10 |
| REQ-1814 | T1, T6, T7 |

| Criterion | Tasks |
|---|---|
| AC-1811 | T4 |
| AC-1812 | T5, T6 |
| AC-1813 | T1, T7, T10 (the database part for a viewer waits for §5 line 3) |
| AC-1814 (these pages) | T7 |
| AC-1815 | T9 |
| AC-1816 | T2, T3, T4 (the United States case) |

## 4. Choices where the spec leaves the "how" open

Each is Claude's recommendation, taken on the owner's word of 2026-12-25.

| Choice | Why | Undo |
|---|---|---|
| Refused texts are not stored | The spec keeps good ones; less to protect | a column and a later migration |
| An owner-only headline given to the writer makes the text owner only on every country, linked or not | The spec says so for Georgia; safer everywhere | one function in the guard; stored rows keep their list |
| Each sentence declares its kind, and code checks what the kind requires plus a list of cause phrases | Code cannot read meaning; this is checkable | the schema and the guard |
| Sonnet, at most one second attempt, 15 minutes | The Digest's model and limits | one line of the workflow |
| The analysis read is not cached | A new text shows at once; no revalidate change | move it into the kept reader (ADR-0104) |
| No caps beyond the spec's 10 a day | The subscription has no price per call | one constant |

## 5. Steps that need the owner

1. Approve ADR-0114, ADR-0115 (and ADR-0113 with `PLAN-0010`), then this plan.
2. **Secrets:** none new. Names used: `CLAUDE_CODE_OAUTH_TOKEN`, `INGEST_DATABASE_URL`, `FINNHUB_API_KEY`,
   `GITHUB_DISPATCH_TOKEN` (optional `REVALIDATE_TOKEN`: not used here).
3. **Who sees an analysis: the owner only** (safe default). REQ-1813 also lets a viewer see a text resting only on
   shareable sources; say "viewers may read analyses" and migration 2 is merged.
4. **Cost:** no money; the Claude subscription. **Estimate (hypothesis):** the spec's own content is 7,000 tokens in
   and 500 out per press; with Claude Code's overhead, taken from `PLAN-0006`'s first run (about 6,600 re-read tokens
   per writer step), about 30,000 tokens per press and 60,000 with a second attempt. A round of seven countries each
   week is about 30 presses, 1 million tokens a month; the ceiling of 10 a day is about 9 to 18 million a month.
   Default: the spec's 10 a day; T9 replaces the estimate.
5. **FRED figures (the United States page): withheld from the writer** (safe default), so the United States has no
   analysis and its button says why. FRED's terms forbid use "in connection with the development or training" of AI
   software; whether writing from a figure is that use is yours to judge. Say "FRED yes" to turn it on. The Digest
   already gives its writer FRED figures; this plan does not change that.
6. **Feed marks:** as recorded — yes: RFE/RL, OC Media; all others no. Any other "yes" is yours, feed by feed (the
   nearest: Kursiv Media; Eurasianet, whose terms page refused the reader and may be read in a browser).
7. **Reading feeds at all** (not this plan's build): APA forbids automated collection, and Google News' robots.txt
   does not allow the address used. Default: nothing changes until you say; say "drop it" for either.
8. Press Generate once (T9) and read the text; on later presses, check that each event matches its headline.

## 6. Gates, risks, rollback

Every pull request: CI `gates` green (and `migrate`'s dry run where there is a migration). Added: unit, database and
browser tests only; no new gate. No limit loosened beyond one counted read per country page. Orchestration loop: only
if `orchestration/config.toml` has `enabled = true`.

| Risk | Fallback |
|---|---|
| Texts are thin because only two feeds are "yes" | Said in the text; the owner may mark more; the figures and headlines on the page are unchanged |
| The writer states a cause no headline holds | The cause-phrase rule; the owner's reading; each bad text becomes a test case |
| The guard refuses often | One second attempt; the last good text stays; the rule's name is in the log |
| Step B or C is late | PR 1 can merge alone; PR 2 and 3 wait; nothing else depends on this plan |
| A token expires | The Digest fails first; the owner renews it |

**Rollback:** `git revert` of PR 3 removes the block and button; of PR 2 removes the workflow. The two tables and
their rows stay (append-only), readable by the owner only.

## 7. Not verified

Nothing was built or run. The terms were read through a tool that quotes at most 125 characters; four pages were not
read. Names from `PLAN-0010`, `PLAN-0012` and `PLAN-0013` are their words, not code, and none of `ingest/country_news.py`,
`ingest/analysis_*.py`, the workflow or the route exists yet. That the newsletter's date check can be imported as it is,
and that `ingest_writer` may read every row the facts need, are T3's and T4's to prove. Token figures are estimates.

## 8. Done when

Every task is ticked (T10 only if the owner says so); CI green; `verifier` → `VERDICT: pass`; the owner has read a
real analysis on live.

## გადახრები
