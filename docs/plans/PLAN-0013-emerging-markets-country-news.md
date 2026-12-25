---
id: PLAN-0013
type: plan
title: Country news for the five countries and Georgia's two topics — build plan for SPEC-0018 step C
status: draft
created: 2026-12-25
updated: 2026-12-25
spec: "[[SPEC-0018-economy-emerging-markets]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0104-cross-request-data-cache]]"
  - "[[ADR-0110-one-guard-core-and-the-writers-boundary]]"
---

# PLAN-0013: country news (SPEC-0018 step C)

## 1. Approach

The existing feeds run also reads the 11 outlets of groups N1–N3, a title-only rule decides country and topic when an
item is stored, and the five country pages show the newest 8 passing items. Georgia's country page narrows to two
topics. Covers REQ-1808, REQ-1809; AC-1809, AC-1810; M-002, M-004; AC-1814 for the pages.

**Needs step B** (`PLAN-0010`, not merged when this was written: the five pages do not exist yet). **Does not need
B2** (`PLAN-0012`). It also builds on step A's page order (pull request #188, not yet on `main`).

**Storage:** the items go into the existing `markets.feed_items` as `kind='news'`, `region='em'`, with two new
columns. Its readers select by kind and region — the newsletter `radar` only, the Digest `global` and `ai`, the News
page by its regions' sources — so none of them sees these items. **No new ADR** (ADR-0101 covers access; the writer's
mark follows ADR-0110's pattern). No secret, key, install, AI call, workflow or schedule change.

## 2. Migration

The owner's approval of this plan is the yes to merge it on green. No other write to the live database by an agent.

| File | Adds to the live database, for good |
|---|---|
| `supabase/migrations/<build date>000100_spec0018_country_news.sql` | 11 sources (below); columns `markets.feed_items.countries text[]` (values `kz uz kg am az` only) and `topic_pass boolean`, empty for every existing and every non-country item; a check that `timesca` and `kg24` can never be marked shareable |

| Source id | Outlet (feeds: SPEC-0018 §3) | Group | Shareable |
|---|---|---|---|
| `eurasianet`, `rferl` | Eurasianet; RFE/RL English | N1 | yes |
| `astanatimes`, `kursiv`, `cbunews` (two feeds), `azatutyun`, `newsam`, `apaaz`, `bne` | The Astana Times; Kursiv Media; Central Bank of Uzbekistan; Azatutyun; News.am; APA; bne IntelliNews | N2 | no |
| `timesca`, `kg24` | The Times of Central Asia; 24.kg | N3 | no, never |

Trend, AzerNews, Kun.uz, Daryo, AKIpress and Armenpress are not read.

**Newsletter of 3 January.** The newsletter imports from `ingest/feeds.py` and reads stored items. **T2 and T4 touch
these, so PR 1 and PR 2 (T2, T4, T5) are merged before 1 January 2027 12:00 UTC or after the owner has seen the issue
of 3 January — never between.** If either is not merged by then, it waits; T1, T3 and T6–T7 can still be written on
their branches. No task touches `newsletter.yml`, the guard or the newsletter's own migrations.

## 3. Tasks

Commands below: `PY="$(bash scripts/venv_python.sh)"`. **No title of a `timesca`, `kg24` or left-out outlet is ever
written to a log, fixture or file**; all feed fixtures of this plan hold made-up titles.

### PR 1 — the rows (`em-news-migration`; under the 1–3 January rule)

- [ ] T1 — **Each feed read once.** One request per address (12) with the job's user agent; record, dated, in
  [[economy-central-asia-caucasus-sources]] (new section "Re-checked for PLAN-0013"): status, format, how the date is
  written — no titles. A feed that does not answer or is refused is left out of T2 and T4 and the owner is told.
  (REQ-1808) — verify: `bash .claude/hooks/py.sh tools/context_graph.py check docs/domain/economy-central-asia-caucasus-sources.md`
- [ ] T2 — **The migration** of §2. Failing test first: `tests/db/test_country_news.py` (CI) — the 11 sources and
  their flags; the two columns refuse another country code; `ingest_writer` inserts; a viewer reads only `eurasianet`
  and `rferl` rows; updating `timesca` to shareable is refused. Merged alone, so the columns exist before any code
  writes them. (REQ-1808, REQ-1814; AC-1810) — verify: CI `gates`; the `migrate` dry run. Review: one round, a second
  if needed (migration, access)

### PR 2 — the rule and the storing (`em-news-ingest`, after PR 1; under the rule)

- [ ] T3 — **The rule.** New `ingest/country_news.py`, pure: title → countries and topic, word lists exactly as
  REQ-1809; a central bank's own item belongs to its country and passes. It also holds the writer's mark: an empty set,
  so every feed is "no" until step D. Failing test first: `tests/test_country_news_rule.py` — AC-1809 on
  `docs/domain/economy-em-news-sample-2026-12-22.json` (at least 90 % and 70 %, none of the 230 unjudged shown, the
  Astana Times item to Uzbekistan only, the two made-up manat titles to no country); every feed has mark "no".
  (REQ-1808, REQ-1809; AC-1809, M-002) — verify: `"$PY" -m pytest -q tests/test_country_news_rule.py`
- [ ] T4 — **The feeds run stores them.** `ingest/feeds.py`: a registry `COUNTRY_FEEDS`; the date form "Dec 21, 2026"
  (Eurasianet) if T1 confirms the parser does not read it; **a separate insert statement** for these items with
  `countries` and `topic_pass` — the existing insert and every other source's rows are unchanged. Only items naming at
  least one of the five are stored (§4). A failing feed is a note; output holds source ids and counts only. Failing
  tests first: `tests/test_country_news_store.py` — stored columns (no summary anywhere); region `em`; an unassigned
  item not stored; a dead feed is a note; no title in the output; the existing statement's text unchanged. The existing
  feed tests stay as they are. (REQ-1808, REQ-1809; AC-1810) — verify:
  `"$PY" -m pytest -q tests/test_country_news_store.py tests/test_feeds_parse.py`
- [ ] T5 — **Show it and merge PR 2.** One review round; CI green; merge (inside the dates of §2). **The owner sees:**
  the next feeds run's log lists each of the 11 sources with "items added"; the agent records in `tasks/todo.md` which
  stored nothing or failed, and adds the sources line to it. — verify: the run's log lines

### PR 3 — the pages (`em-news-page`, after PR 2 and step B's pages)

- [ ] T6 — **Country news on the five pages.** The entry's news may name a country code; the page reads `region='em'`,
  that code, `topic_pass`, last 30 days, newest 8, through the kept reader (by role, ADR-0104); each headline shows
  outlet and date and links out; the credit line names only the outlets shown; with none, "No country news in the last
  30 days". The page applies no rule. Failing tests first: `web/tests/economy-template.test.tsx`;
  `web/e2e/fake-supabase.ts` gets made-up items of an N1, an N2 and an N3 source; `web/e2e/economy.spec.ts` "country
  news" (owner all three, viewer N1 only, nothing of N2/N3 in the viewer's raw answer). (REQ-1808, REQ-1809; AC-1810)
  — verify: `npm --prefix web run test -- economy-template`; `cd web && npm run --silent e2e -- e2e/economy.spec.ts`
- [ ] T7 — **Georgia: two topics.** Its entry says which topics its country page shows ("Economy & finance",
  "Banking"); News → Georgia unchanged; the page's description text says two topics; 30-day window, 5 shown, more read
  so that five can be found. The assertion on Georgia's recorded headlines in the "nothing lost" test changes as
  AC-1810 requires — named in the pull request; the record file is not edited. (REQ-1809; AC-1810) — verify:
  `cd web && npm run --silent e2e -- e2e/economy.spec.ts`
- [ ] T8 — **Cost, access, show, merge.** `web/e2e/closes-calls.spec.ts`: at most one more read per country page,
  written under `## გადახრები`; CI runs `outside-calls.spec.ts` and the page-JavaScript budget (not raised). Pictures
  of one new country page and Georgia, 375 and 1440 px, light and dark, once each. One review round (viewer's answer:
  a second if needed). (REQ-1808; AC-1810, AC-1814) — verify: CI `gates` green; the owner's look

### Trace

| Requirement | Tasks |
|---|---|
| REQ-1808 | T1, T2, T3 (writer mark), T4, T6 |
| REQ-1809 | T3, T4, T6, T7 |

| Criterion | Tasks |
|---|---|
| AC-1809, M-002 | T3 |
| AC-1810 | T2, T4, T6, T7 |
| AC-1814 (these pages) | T8 |
| M-004 | the owner, four weeks after live (§5) |

## 4. Choices where the spec leaves the "how" open

Each is Claude's recommendation, taken on the owner's word of 2026-12-25.

| Choice | Why | Undo |
|---|---|---|
| Store only items that name one of the five (the topic result is stored for both) | Stored rows can never be removed, the free database is small, and no page or step uses the others | remove one filter; earlier unassigned items are not recovered beyond what the feed still holds |
| The database itself refuses to share `timesca` and `kg24` | "Never shared with a viewer" should not rest on one flag | a migration drops the check (only with the outlet's written permission) |
| A source id of its own for the Uzbek bank's news (`cbunews`, not step B's `cbu`) | Sharing its rates later must not share its news | the id is for ever; the flags are independent |
| The writer's mark is a set in code, empty | ADR-0110's pattern; step D fills it | step D's change |
| Georgia's block also keeps 30 days | The same empty line says "in the last 30 days" | one field of the entry |

## 5. Gates, risks, rollback

Full checks run in CI only; locally only the task's own test files. Tests first, one task per commit, small pull
requests, one review round each (a second only for a high finding or for access rights, migrations or secrets). No
`npx`, no install without the owner's yes. No new gate, no limit loosened beyond T8's one read.

| Risk | Fallback (a blocked task does not stop the rest) |
|---|---|
| A feed is refused to the runner or changes | Left out or a note; the others ship |
| PR 1 or PR 2 misses 1 January 12:00 UTC | Waits until the owner has seen the issue of 3 January |
| Step B's pages are late | PR 1 and PR 2 still ship and collect items; PR 3 waits |
| Azatutyun's or bne's items do not parse | That source only is left out, owner told |
| Thin pages: viewers see almost nothing, Armenia and Azerbaijan little | Stated by the spec; the empty line |
| The rule shows a wrong headline | M-004: the owner marks them; the word list changes by pull request; stored items keep their old result |

**Rollback:** `git revert` of PR 3 restores the empty line and Georgia's four topics; of PR 2 stops the reading. The 11
source rows, two columns and stored items stay for good (append-only).

**Steps that need the owner:** approve the plan; look at the live pages; four weeks after live, mark wrong and missing
headlines on Kazakhstan, Uzbekistan and Kyrgyzstan (M-004).

## 6. Not verified

Nothing was run or requested for this plan. The feeds were last seen on 2026-12-22
([[economy-central-asia-caucasus-sources]]); several terms were not found. The rule's figures are on the public sample
(N1 and N2 only): The Times of Central Asia and 24.kg have never been measured. How fast the table grows was not
measured. Names from `PLAN-0010` are that plan's words, not code.

## 7. Done when

Every task is ticked; CI green; `verifier` → `VERDICT: pass`; the owner has seen the live pages.

## გადახრები
