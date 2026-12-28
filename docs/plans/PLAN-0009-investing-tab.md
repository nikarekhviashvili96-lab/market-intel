---
id: PLAN-0009
type: plan
title: News → Investing — build plan for SPEC-0021 (the rule first, then the six feeds, then the tab)
status: in-progress
created: 2026-12-23
updated: 2026-12-25
spec: "[[SPEC-0021-investing-tab]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0103-scheduler-supabase-pg-cron]]"
  - "[[ADR-0104-cross-request-data-cache]]"
related:
  - "[[investing-news-sources]]"
  - "[[PLAN-0005-menu-and-page-order]]"
---

# PLAN-0009: News → Investing

## 1. Approach

[[SPEC-0021-investing-tab]] is built as **four small pull requests, in this order**. Each passes every gate by
itself, and nothing changes on screen until the last one:

- **PR 1 — the rule** (branch `investing-rule`, T1–T3). The word lists in one file, the rule that sends a title to
  Global, Investing, the AI tab or "left out", and its table test. No page reads it yet. The count of how the rule
  splits the Finnhub headlines is taken after the tab is live (T3; owner, 2026-12-25).
- **PR 2 — the source records** (branch `investing-sources`, T4). One migration that registers the five outlets,
  owner-only. It is its own pull request because it must be on the live database **before** the job reads the feeds
  (see "Why the migration goes first" below).
- **PR 3 — the six feeds** (branch `investing-feeds`, T5–T6). The two-hourly job reads and stores them; they are
  shown nowhere yet.
- **PR 4 — the tab** (branch `investing-tab`, T7–T10). News → Investing at `/news/investing`, Global with two
  topics, AI headlines in the AI tab only, the "left out" line, one card per title, and what a viewer sees.

After PR 4 the owner reads the tab for one week (M-001, M-002) before `/approve live 0009`.

**This plan is written against the menu of pull request #176** (branch `menu-a1-2`, head `b8ec111`, open and
mergeable when this was written; `main` was at `a3696a1`). There News is a section with one address per tab
(`/news/global`, `/news/ai`, `/news/georgia`), the tab row comes from `web/lib/menu.json`, and the page is
`web/app/news/[region]/page.tsx`. **PR 4 starts only after #176 is on `main`.** If #176 is not merged, PRs 1–3 can
still be built (they touch nothing the menu touches) and PR 4 waits; this plan does not build the spec's fallback
(`/markets/news?region=investing`) unless the owner asks for it.

**No new ADR is needed.** The stack ([[ADR-0100-stack-and-hosting]]), who may read what
([[ADR-0101-data-and-access-model]]), the two-hourly schedule ([[ADR-0103-scheduler-supabase-pg-cron]]) and what is
kept between requests ([[ADR-0104-cross-request-data-cache]]) stay as they are. **No install, no new secret, no new
service, no AI call, no new workflow.** One migration (PR 2). If a task finds it needs anything else of this kind,
it stops and the owner is told why.

What the code looks like (read on 2026-12-23 at `main` `a3696a1`, and at `menu-a1-2` `b8ec111` where named), so that
the tasks name real files:

- **The job.** `ingest/feeds.py` holds three lists of feeds — `FEEDS` (the Radar), `GEORGIA_FEEDS`, `AI_FEEDS` —
  each `source id → (publisher, feeds)`; `run_all` reads every source at the same time and stores each as its own
  run through `store(conn, source_id, kind, load, now, region)`. A source that fails is recorded as failed and the
  others go on. `Feed` already has what the new feeds need: `only` (keep one category — Semafor's "Business"),
  `newest` (a cap per run, as Netgazeti's 10) and `lifestyle`. One row per link (`on conflict (link) do nothing`),
  and `unique()` keeps one item per link inside a run. A feed that declares XML entities or is larger than 5 MB is
  refused. `_link_ok` accepts `http://` and `https://` links — the spec's "https links only" is **not** what the code
  does today (T5).
- **The table.** `markets.feed_items.region` takes any lower-case word of 2–20 letters
  (`20261216000100_spec0012_georgia_section.sql`), so the value `investing` needs no change. `source_id` must exist
  in `core.sources` — and so must the `source_id` of a run record in `core.job_runs`
  (`20261128000200_core_and_markets.sql`). A viewer reads an item only when its source is `shareable`
  (`feed_items_read_app`, `20261129000400_spec0004_prices_news_radar.sql`).
- **The Digest** reads `kind = 'news' and region = 'global'`, and for AI `region in ('ai', 'global')`
  (`ingest/digest_facts.py`, `SQL_NEWS`, `SQL_AI_NEWS`). The newsletter reads `kind = 'radar'` only
  (`ingest/newsletter.py`, `SQL_ITEMS`). So an item stored with region `investing` reaches no AI model **by these
  queries** — not by a database rule: the AI's database role may read every feed item (`feed_items_read_ai`). T6
  adds the test that holds the queries to it.
- **The page** (`web/app/news/[region]/page.tsx` on `menu-a1-2`; `web/app/markets/news/page.tsx` on `main`). Global
  reads the 200 newest Finnhub items; the AI tab reads its own sources and the 600 newest Finnhub items and keeps
  those `isAiHeadline` matches (`web/lib/ai-news.ts`, word list `web/lib/ai-news.json`, shared with
  `ingest/ai_news.py`). Topics come from `web/lib/news-category.ts` (`CATEGORIES`: Economy & policy, Markets,
  Companies, in that order, else Other); regions from `web/lib/news-regions.ts`. A chip that is not in the list
  (`?c=…`) already falls back to all headlines. Reads go through `cachedFeed` (`web/lib/cached.ts`), kept per role
  and per parameters.
- **The menu** (`menu-a1-2`). A tab is one entry of `web/lib/menu.json` with `sees`, `why` and its `sources`;
  `menuOf` / `seesTab` (`web/lib/menu-list.ts`) answer what a role sees; `tests/db/test_menu_marks.py` (CI database)
  fails when a mark disagrees with the sources' sharing flags or names a source that is not registered.
- **Elsewhere Finnhub's headlines show:** the Overview's eight "Latest headlines" (`web/app/markets/page.tsx`, with
  an "All news" link to `/news/global`). The spec does not mention it — open question Q5.
- **Tests that exist:** `web/e2e/news-radar.spec.ts` (the Radar, Global and AI at 375 and 1440 px, light and dark,
  with the accessibility scan), `web/e2e/fake-supabase.ts` (sample data; it can answer as owner, viewer or no role),
  `tests/test_feeds_parse.py`, `tests/test_radar_ai_feeds_parse.py` (one parser test per feed on a saved answer),
  `tests/test_digest_facts.py`, `tests/db/test_radar_ai_schedule.py` (sources registered owner-only).

**Why the migration goes first.** If the job reads a feed whose source is not registered, the insert fails and so
does the run record that should say "failed" (both point at `core.sources`) — that second failure is not caught in
`ingest/feeds.py` `store`, so it could stop the whole feeds run. PR 2 is merged, the `migrate` workflow is seen
green, and only then PR 3 is merged.

Choices this plan makes where the spec leaves the "how" open are marked **hypothesis** in the task that makes them;
each is checked by that task's test and can be changed without changing what the owner sees. The questions that were put
to the owner, and the answers of 2026-12-25, are in §8.

**The newsletter of 3 January comes first** (owner, 2026-12-25). Nothing may touch `newsletter.yml`, the newsletter's
guard, its reading or its migrations between 1 January 2027 12:00 UTC and the moment the owner has seen the automatic
issue of 3 January. This plan changes none of them. The newsletter's reading does import from `ingest/feeds.py` and
reads what that job stores, so no pull request of this plan that changes that file (T2's lifestyle list, T5) is merged
inside that window.

## 2. Steps that need the owner by hand

| # | When | Where, exactly | What |
|---|---|---|---|
| H1 | — | — | **Skipped (owner, 2026-12-25): no CSV export.** The plan's fallback is used: the counts are read after the tab is live (T3, H4). |
| H2 | after PR 2 is merged | GitHub → Actions → `migrate` | Nothing to click: the workflow starts by itself on the merge. The agent reads its result; the owner is told if it is not green. The one write to the live database is the migration named below: five new rows in the list of sources, nothing changed or removed. |
| H3 | a day after PR 3 is merged | nothing to do | The agent reports from the job's public log which of the five outlets stored items and which failed. Nothing is visible on the site yet. |
| H4 | after PR 4 is merged and deployed | the live site, on a computer and on a phone | News reads **Global · Investing · AI · Georgia**. Investing shows headlines newest first, four chips with counts (Deals & IPOs, Banks & funds, Markets, Company news), the pager, "Updated … Tbilisi", and under the list "N left out as advice, events or notices in the last 7 days". Global shows only Economy & policy and Other, and the same kind of line. No headline is in both. An old bookmark `/markets/news?c=Markets` opens Global with all its headlines. Also send the agent the numbers on the chips of Global and of Investing (the fallback for H1, T3). |
| H5 | the week after H4 | the live site, then a message to the agent | M-001 and M-002: read Investing (and Global) for one week and send the agent the headlines that are wrong — in the wrong tab, under the wrong chip, advice that slipped through, or a link that asks for a subscription. A plain list in a message is enough (Q8). The agent turns each into an invented-title test case and counts the shares per feed. |
| H6 | when M-001 and M-002 are met | Claude Code | `/approve live 0009` |

**Migrations of this plan** (all of them; the owner's approval of this plan is the yes to merge them on green):

- `supabase/migrations/20261225000100_spec0021_investing_sources.sql` (T4; if `main` holds a later number on the build
  day, the next free number with the same name) — five rows in `core.sources`, merged through the `migrate` workflow.

## 3. Tasks

One task, one commit; the test is written first and seen failing. `gate` below means
`bash .claude/hooks/py.sh tools/gates/gate.py` exits 0.

### PR 1 — the rule (branch `investing-rule`, from `main`)

- [x] T1 — **Correct the domain fact** [[investing-news-sources]] (D-114): its two places that say TechCrunch
  Venture and Crunchbase News "wait for the owner's yes" say instead that the owner said no on 2026-12-22, and "the
  6 proposed feeds" become "the 6 accepted feeds"; add the dated facts this plan read in the code (the Digest's two
  queries; `_link_ok`). No code. (REQ-2103) — verify:
  `bash .claude/hooks/py.sh tools/context_graph.py check docs/domain/investing-news-sources.md`
- [x] T2 — **The word lists and the rule.** Test first: `web/tests/news-investing.test.ts` holds one table of
  **invented** titles — at least two for each of the eight steps of REQ-2102, run for Finnhub, for a general feed
  and for a specialist feed; a market move that names a central bank (→ Investing, Markets); a central-bank title
  with no move word (→ Global); "central bank", "World Bank", "Bank of England" and "trade deal" (not bank or deal
  words); each left-out sort of REQ-2105; a title the AI rule matches (→ the AI tab only). It asserts for every title
  exactly one of: Global with its topic, Investing with its kind, AI, left out, not shown; that no title is in two;
  and that Global's topics are Economy & policy and Other only. Then the code: `web/lib/investing-news.json` (the
  lists of [[investing-news-sources]] and, per source id, `specialist` or `general`) and `web/lib/news-investing.ts`
  (`placeOf(title, sourceId)`, reusing `CATEGORIES` of `web/lib/news-category.ts` for steps 5–7 and `isAiHeadline`).
  Also here, as pure functions with their cases in the same test file: `oneCardPerTitle` (REQ-2106: same title
  after lower-casing and removing punctuation and the publisher's name → the older stays) and the count of left-out
  items of the last 7 days. **Hypothesis:** the lifestyle words (D-041) move into this JSON and `ingest/feeds.py`
  builds `_LIFESTYLE` from it, the way `ingest/ai_news.py` reads `web/lib/ai-news.json` — one list, two readers; the
  existing `tests/test_feeds_parse.py` lifestyle case and a new one-line check that both languages compile the same
  fragments guard it. If a fragment does not behave the same in both languages, the list is copied instead and a
  test compares the two copies. Nothing on screen changes: no page imports the module yet. (REQ-2102, REQ-2104,
  REQ-2105, REQ-2106; AC-2102, AC-2103, AC-2105, AC-2106, AC-2111 unit parts; M-003, M-004) — verify:
  `bash scripts/test.sh`, then gate
- [ ] T3 — **The count of the split, read after the tab is live** (the spec's §8, second risk; the owner skipped the
  CSV export on 2026-12-25). **It does not hold up PR 2, 3 or 4.** After H4 the counts are read from the chips of
  Global and Investing and written, **counts only**, into this plan's deviations and into
  [[investing-news-sources]], with the date of the oldest headline the pager reaches (how many days the newest 600
  Finnhub items cover). **The owner sees:** those counts with one plain sentence on whether Global is left thin. If
  Global is left with under a third of the headlines it had, as far as the chips and the "left out" line show, or
  "Other" is its largest group, the agent says so and asks (the spec's proposal has a second choice: only today's
  Markets and Companies topics and the market-move step move; reverting PR 4 brings back today's Global). No real
  headline enters the repository. (REQ-2102; M-001's ground) — verify: the counts are in the two documents

### PR 2 — the source records (branch `investing-sources`, from `main` after PR 1)

- [x] T4 — **One migration, five rows.** Test first: `tests/db/test_investing_sources.py` (CI database) — the five
  ids are in `core.sources` with `shareable = false`; an item stored for one of them with region `investing` is
  read by the owner and **not** by a signed-in viewer; a viewer asking for News items directly gets 0 rows from
  Finnhub or any of the five. Then `supabase/migrations/20261225000100_spec0021_investing_sources.sql` (the next
  free number is checked on `main` on the day): `insert into core.sources` for **`cnbc`** (CNBC — its two feeds are
  one outlet, one record), **`semafor`**, **`pewire`** (Private Equity Wire), **`hedgeweek`**, **`altcredit`**
  (Alternative Credit Investor), each with its terms address (Q6 for the two whose terms were not found), `false`,
  a `sharing_basis` that says "owner-only; title and link only; never given to an AI model (SPEC-0021 §4.1, owner
  2026-12-22)", and the date. No table, column, rule or grant changes. **This is the plan's one step that
  `git revert` does not undo on live:** merging it runs the `migrate` workflow, which adds the rows to the live
  database; the owner's approval of this plan is the yes to merge it on green (H2). (REQ-2103, REQ-2107; AC-2104 source
  part, AC-2107) — verify: gate; in CI the database tests are run, not skipped; after the merge the `migrate` run is
  green

### PR 3 — the six feeds (branch `investing-feeds`, from `main` after PR 2's `migrate` run is green)

- [x] T5 — **The feed list and one parser test per feed.** First the saved answers: each of the six feeds is
  fetched once from the agent's machine (as on 2026-12-22), and a copy with the **real structure and invented titles
  and links** is saved as `tests/fixtures/investing/feed_<name>.xml`; the real answer stays in the session's working
  folder. Test first: `tests/test_investing_feeds_parse.py` — each fixture parses to items with the five facts
  only; Semafor keeps its "Business" items and drops the rest; one link offered by both CNBC feeds is one item; a
  second parse-and-store of the same answer adds nothing (with the test's stand-in for the database, as
  `tests/test_google_news_store.py` does); the list holds exactly the six addresses of SPEC-0021 §4.1 rows 1–6 and
  no TechCrunch or Crunchbase address; an `http://` link is not kept for these feeds. Then the code:
  `INVESTING_FEEDS` in `ingest/feeds.py` and one more entry in `run_all`'s loop, stored as News with region
  `investing`. The left-out rule is **not** applied here: a left-out item stays stored and is counted by the site
  (REQ-2105), so these feeds do not set `lifestyle`. **Hypothesis:** Private Equity Wire and Hedgeweek are capped
  at their 10 newest items per run from the start (Q4). (REQ-2103, REQ-2106; AC-2104, AC-2106 link part) — verify:
  `bash scripts/test.sh`, then gate
- [x] T6 — **A failed feed stops nothing, and no AI reads these items.** Tests first, in
  `tests/test_investing_feeds_parse.py`: with one feed answering an error, `run_all` stores the others, returns a
  failed run for that source and does not raise; and in `tests/test_digest_facts.py`: given stored items of region
  `investing`, the text built for the model holds none of them, and every query of `ingest/` that reads News names
  the regions it reads (a new query without a region fails the test). No code is expected beyond the tests; if one
  fails, the fix is in this task. After the merge the agent reads the next feeds run's public log (H3). (REQ-2108;
  AC-2110) — verify: `bash scripts/test.sh`, then gate; the first run's log lines for the five sources

### PR 4 — the tab (branch `investing-tab`, from `main` after #176 and PR 3 are merged)

- [x] T7 — **The tab, for the owner.** Test first: `web/e2e/news-radar.spec.ts` gains "News → Investing" at 375 and
  1440 px, light and dark, on new invented sample items in `web/e2e/fake-supabase.ts` (the five sources and Finnhub
  titles of every kind): the tab stands between Global and AI; the list, four chips whose counts match the list,
  the pager, "Updated … Tbilisi"; a tap on "Deals & IPOs" shows only those; no sideways scroll; no accessibility
  violation. Then the code: `investing` in `Region` and `REGIONS` (`web/lib/news-regions.ts`, with its description
  and credit line), one entry in `web/lib/menu.json`
  (`/news/investing`, "Investing", `sees: owner`, `why: sources`, the five sources and `finnhub`), and in the page a
  loader that joins the five sources' items with the Finnhub headlines the rule sends to Investing, newest first,
  one card per link and per title. Chips are 44 px high on a phone as the other tabs' are; the four kinds take the
  four colours Georgia's four topics already use (`design/DESIGN.md`, "Allocation"), each named in the legend.
  **Hypothesis:** Global, Investing and the AI tab all read the same 600 newest Finnhub items — the very read the AI
  tab makes today, so the three tabs share one kept answer and the split cannot disagree between them; T3's count,
  after the tab is live, says whether 600 is enough. The right-hand column shows "Headlines by outlet" (Q2) and the donut by kind; sentiment
  as on the other tabs (Q3). (REQ-2101, REQ-2102, REQ-2106; AC-2101, AC-2106) — verify: `bash scripts/e2e.sh` (one
  browser run at a time), then gate; the screenshots `news-investing-*` under `web/test-results/screens`
- [x] T8 — **Global after the split, and the AI tab alone for AI.** Tests first: in the same e2e file, Global's
  chips are All, Economy & policy and Other only; no sample title is in both Global and Investing; the Finnhub
  sample headline the AI rule matches is in the AI tab and in neither of the two; `/news/global?c=Markets` and
  `?c=Companies` open Global with all its headlines; `web/tests/no-old-address.test.ts` and the menu's tests
  (`web/tests/menu-list.test.tsx`, `web/e2e/menu.spec.ts`) are updated for the fourth tab. Then the code: Global
  shows what the rule leaves it; its description says what it holds now. (REQ-2102; AC-2103, AC-2111; M-003) —
  verify: `bash scripts/e2e.sh`, then gate
- [x] T9 — **The "left out" line.** Test first (e2e, and the unit case of T2): with sample titles of each left-out
  sort, some from Finnhub, none is shown in either tab, and under both lists the owner reads "N left out as advice,
  events or notices in the last 7 days" with the right N. Then the code. **Hypothesis:** the same one number under
  both lists (Q7). (REQ-2105; AC-2105; M-002's ground) — verify: `bash scripts/e2e.sh`, then gate
- [x] T10 — **What a viewer sees, and "empty for this person".** Tests first: e2e as a viewer — `/news/global` and
  `/news/investing` opened by address each show "No news has been loaded yet." and no headline, chip, donut or
  "left out" line, and the viewer's menu shows neither tab; unit (`web/tests/news-investing.test.ts`) —
  `seesTab("/news/investing", …)` and `seesTab("/news/global", …)` answer false for a viewer and true for the owner;
  `tests/db/test_menu_marks.py` passes with the new entry (it names every source of the tab, and all are
  owner-only). The code is expected to be the "left out" line's and the donut's absence for an empty list; hiding
  the tab is the menu's own code from #176. (REQ-2107; AC-2108, AC-2109) — verify: `bash scripts/e2e.sh`, then gate

### Trace

| Requirement | Tasks | Acceptance criteria → where proven |
|---|---|---|
| REQ-2101 the tab | T7 | AC-2101 → T7 (e2e) |
| REQ-2102 the one rule | T2, T3, T7, T8 | AC-2102 → T2 (unit); AC-2103 → T2 (unit), T8 (e2e); AC-2111 → T2 (unit), T8 (e2e) |
| REQ-2103 new feeds | T1, T4, T5 | AC-2104 → T5 (parser), T4 (CI database) |
| REQ-2104 the word lists | T2 | AC-2102 → T2 |
| REQ-2105 what is left out | T2, T5, T9 | AC-2105 → T2 (unit), T9 (e2e) |
| REQ-2106 one card per story | T2, T5, T7 | AC-2106 → T2 (title), T5 (link), T7 |
| REQ-2107 who sees what | T4, T10 | AC-2107 → T4 (CI database); AC-2108 → T10 (e2e); AC-2109 → T10 (unit) |
| REQ-2108 failure and AI | T6 | AC-2110 → T6 |
| M-001, M-002 | H5 (the owner's week) | measured after the build, before `/approve live 0009` |
| M-003, M-004 | T2, T8 | the `unit` gate on every change |

## 4. Access: nothing is loosened

- Every new source is registered `shareable = false`; a viewer's rows are decided by the database's existing rule
  (`feed_items_read_app`), which this plan does not touch. T4's database test asks as a viewer.
- The menu entry only draws the menu. Its mark (`owner`, because of its sources) is held to the sharing flags by
  `tests/db/test_menu_marks.py`.
- No headline of a new feed goes to an AI model: they are stored under a region the Digest's queries do not read,
  the newsletter reads the Radar only, and T6's test fails a News query that names no region. The weekly letter
  (SPEC-0020) is not built yet; its plan must keep to the same rule.
- No secret is added. The six feeds are public addresses read without a key.
- A feed is outside text: parsed as data with the existing limits; a title is shown as text by the existing card.

## 5. Gates, tests and evals

- **Must be green on every pull request:** all enabled gates of `tools/gates/gates.toml` — `graph`, `json`, `toml`,
  `python`, `shell`, `eol`, `secrets`, `instructions`, `tasks`, `budget`, `drill`, `lint`, `unit`, `e2e` — and the CI
  run of `.github/workflows/gates.yml`, where the database tests (`tests/db/`) run against CI's own database.
- **Added tests** (no new gate, so no new drill): `web/tests/news-investing.test.ts`,
  `tests/test_investing_feeds_parse.py`, `tests/db/test_investing_sources.py`, cases in
  `tests/test_digest_facts.py`, `web/e2e/news-radar.spec.ts` and the menu's tests. Each is seen failing before its
  code; for the rule's table, one step's order is swapped on purpose once to see the test go red.
- **Not raised:** the page JavaScript budget of the `e2e` gate; the word lists are read on the server only, as
  `web/lib/menu.json` is (T7 checks the budget test still passes without a change).
- **No eval:** no AI writes or judges anything here (SPEC-0021 §6).
- Only one browser test run at a time (the owner's rule).

## 6. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]], stage I): only if `orchestration/config.toml` has
`enabled = true`; otherwise each pull request gets a correctness review, PR 2 and PR 4 also a security review
(access), and the `verifier` before "done".

## 7. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| The rule leaves Global thin, or "Other" becomes its largest group (never tried on Finnhub's titles) | T3 counts after the tab is live; an ask-the-owner threshold is written in T3 | `git revert` of PR 4 brings back today's Global |
| #176 is not merged, or its menu changes before PR 4 | PR 4 starts only after #176 is on `main`; its files are read again on that day | PRs 1–3 are independent of the menu |
| The feeds job meets an unregistered source and stops | The migration is its own pull request, seen green on live before PR 3 is merged | `git revert` of PR 3 removes the feeds from the list; the five rows stay and harm nothing |
| The five source rows on live cannot be taken back by `git revert` | They are additive and read by nothing until PR 3 | They stay; a later migration could mark them, never needed for safety |
| A feed's real answer differs from what `parse_feed` reads (not fetched for this plan) | T5 starts by fetching each once and writing its parser test | That feed is left out of the list and the owner is told |
| Private Equity Wire and Hedgeweek crowd the list (about 50 items a week each) | A cap per run from the start (Q4) | Change one number |
| The lifestyle list moved into the shared file changes what Finnhub's job drops | The existing lifestyle test and the two-language check (T2) | Keep the Python list as it is and copy the words (T2's fallback) |
| An item is stored already under another region (one link, one row): a Finnhub item whose link a CNBC feed also gives stays Finnhub's | The rule judges Finnhub's item by its title, so it can still reach Investing | none needed |
| The "left out" line counts only what the page read | T3 reports, after the tab is live, how many days 600 Finnhub headlines cover; under 7, the read is bounded by date instead (a small follow-up change to T7's read) | — |
| Keyword rules misjudge, most on Markets and Company news (SPEC-0021 §6) | H5: the owner's wrong items become test cases | Rule changes are one file and its table |
| An outlet objects, or stops answering GitHub's runners | Owner-only, title and link, a few requests a day; a failed feed is recorded and the rest go on | Remove one entry of `INVESTING_FEEDS`; stored items stay, shown or not by the region's source list |
| `docs/plans/README.md` is edited by several open plan branches (PLAN-0007, 0008, 0010) | One row each | Resolve by keeping every row |

**Whole-plan rollback:** revert PR 4 (the site is as today), then PR 3 (the job reads no new feed). Stored items
and the five source rows stay; nothing stored is ever changed or removed by this plan.

**What cannot be verified without the owner:** the split on real Finnhub titles (seen only after the tab is live); that the `migrate` run
reached live (its result is public, the database is not); the tab on a real phone (H4); whether the headlines suit
the owner and open without a subscription (H5, M-001, M-002).

## 8. The questions put to the owner — answered on 2026-12-25

The owner's words: "PLAN-0009 as written, with your recommended answers. Skip my CSV export (Q1): use the plan's
fallback, the counts after the tab is live." The answers:

- Q1 — **No export**; the counts are read after the tab is live (T3).
- Q2 — "Headlines by outlet" in the right-hand column.
- Q3 — Sentiment chip and donut exactly as on the other tabs.
- Q4 — 10 newest per run each for Private Equity Wire and Hedgeweek.
- Q5 — The Overview's "Latest headlines" stay as they are.
- Q6 — The outlet's home page as the terms address, with "terms not found on 2026-12-22; owner-only by the owner's
  decision of that day".
- Q7 — The same one "left out" number under both lists.
- Q8 — Wrong headlines are sent as a plain list in a message.
- Q9 — PR 4 waits for the menu (#176).

The questions as they were offered:

| # | Question | Recommendation and why |
|---|---|---|
| Q1 | Will you export the stored Finnhub titles once (H1), so the split is counted before the tab is shown? | **Yes.** It is the only way to see, before Global changes, whether Global is left thin. The file stays on your computer, outside the project; only counts are written down. If no: the counts are read from the chips after the tab is live, and a thin Global is undone by reverting PR 4. |
| Q2 | What stands in Investing's right-hand column — Global has the Market Snapshot, AI and Georgia have "Headlines by outlet"? | **"Headlines by outlet".** The tab has many outlets, and that card already names an outlet whose last update failed (scenario 5). |
| Q3 | Should Investing's cards carry the Digest's sentiment chip where the Digest has judged that Finnhub headline, and the donut offer "Sentiment"? | **Yes, exactly as the other tabs** — no new code. The new feeds' headlines never carry it, because no AI reads them. |
| Q4 | A cap for Private Equity Wire and Hedgeweek — the spec says "if they crowd the list" and gives no number. | **10 newest per run each, from the start** (Netgazeti's number). Their feeds hold 100 items each, so without a cap the first run alone stores 200 and fills the tab. Ten every two hours is far above their about 7 a day, so nothing is missed. |
| Q5 | The Overview's eight "Latest headlines" are Finnhub's newest of every kind. Leave them as they are? | **Leave them.** The spec is about the News tabs; the Overview is a glance at everything. The cost: a headline there may be one that News now shows under Investing, or leaves out as advice. Its "All news" link keeps opening Global. |
| Q6 | The source record needs a terms address; for Semafor and Alternative Credit Investor none was found. | **Store the outlet's home page address, and say in the record "terms not found on 2026-12-22; owner-only by the owner's decision of that day".** It states what was seen and invents nothing. |
| Q7 | The "left out" line under Global and under Investing — one number, or one per tab? | **The same one number under both** (every headline left out in the last 7 days). Every left-out headline was bound for Investing, so one number is the true one, and "Global lost these too" is said in the same line. |
| Q8 | How do you mark the wrong headlines during your week (M-001)? The spec builds no marking button. | **A plain list in a message** — the title's first words and what is wrong. A button would be a new feature and a new spec. |
| Q9 | PR 4 waits for the menu (#176). If the menu is late, build the tab on the old News page instead? | **No, wait.** Building on the old page means building the address twice and redirecting it later. PRs 1–3 lose no time meanwhile. |

Not a question, a note: the spec's criterion AC-2108 speaks of a viewer "before the new menu". With the menu
already there, the viewer does not see the tab at all; T10 tests the same empty page by opening the address
directly, and tests that the menu hides it.

## 9. Done when

Every task is ticked; every gate is green on `main` after PR 4; the `migrate` run of PR 2 is green; `verifier` →
`VERDICT: pass`; the owner has seen the tab on a computer and on a phone (H4). `done` → `live` only after the
owner's week (H5: M-001 at least 80 % in all and per feed, M-002 at most 2 in 100) and `/approve live 0009`.

## გადახრები

(Deviations — the heading stays in Georgian: the guard allows edits of an approved plan under it. Added during
execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)

- 2026-12-25 — Branches: PR 1 is `investing-plan-0009`; PRs 2, 3 and 4 are `investing-sources`, `investing-feeds` and
  `investing-tab`, each made from the one before and not from `main` after a merge, so that all four can be built in
  one sitting. They merge in this order only. Undo: nothing to undo.
- 2026-12-25 — A ticked box of T2 and later means: the task's own test files, the type check and the linter passed on
  the agent's machine. The full test script and the full gate were not run there (two builders share it); each pull
  request's CI run is that check, and it must be green before the merge.
- 2026-12-25 — T5: Investing's feeds are stored after every other source of the run (last, not one more entry of the
  loop), so that nothing about them can stop the Radar's rows from being stored; one order check in
  `tests/test_google_news_store.py` was reworded for it. `tests/test_feeds_run_unchanged.py` compares the rows and log
  lines of every earlier source with a record made before `ingest/feeds.py` was changed. Undo: move one line.
- 2026-12-25 — T5: "https links only" is a mark of the new feeds alone (`Feed.https_only`); the other sources' link
  check is as it was. Undo: remove the mark.
- 2026-12-25 — T5, a risk the plan's table does not name: one link is stored once, under the source that brings it
  first. When CNBC's own feed brings an article before Finnhub does, Finnhub's row for the same link is never stored, so
  that headline does not reach Global, the AI tab or the Digest. Inside one run Finnhub is stored first, so this can
  happen only between runs; how often is not known (no database access). Undo: remove `cnbc` from `INVESTING_FEEDS`.
- 2026-12-25 — T7 to T10 are one commit: the split of Global and Investing is one read of the page, so a commit with
  only one half of it would show headlines twice. Undo: revert that commit.
- 2026-12-25 — T8 and T10 stay open until PR 4's CI run is green: `web/e2e/menu.spec.ts` and
  `tests/db/test_menu_marks.py` were not run on the agent's machine; `web/e2e/news-radar.spec.ts` was, 8 of 8 green.
- 2026-12-25 — T9: the line also stands when nothing was left out ("0 left out …"), so that the owner can tell "none"
  from "not counted". Global and Investing each show their newest 200 headlines, as every News tab does, so a chip's
  number stops there; T3's count must say so. Undo: one condition, and `NEWS_LIMIT` in the page.
- 2026-12-25 — T8: Global's page reads Investing's feeds too, for the shared "left out" number only (Q7); its menu entry
  names Finnhub alone, whose headlines are all it shows. Undo: count per tab.
- 2026-12-25 — T8: the phone check "a row wider than the screen scrolls inside itself" (`web/e2e/nav-look.spec.ts`) read
  Global's topic chips. Global has three chips after the split and they fit a phone (297 px in a window of 343), so the
  check now reads Investing's five chips (553 px), the same row component. Nothing it asks for is loosened, and the look
  of the rows is unchanged. Undo: one address in the check.
- 2026-12-25 — T10, the review: with an empty list, News → Investing names no outlet: no credit line, no outlets card and no
  "Last update failed for: …" (a viewer who typed the address could read the outlets' names there). Undo: one condition in
  the page.
- 2026-12-25 — T3, added by the review: the outlets' own week can pass the 200 newest items the page reads of them (by the
  spec's figures about 186 a week with CNBC's two feeds, about 148 with the four that are read), so the "left out" number can miss the oldest days of a busy week.
  The count says how many days those 200 reach.
- 2026-12-25 — For the owner, how REQ-2106 works as it is worded: of two equal titles the **older** stays, so a headline an
  outlet uses again every day ("Markets wrap") shows its first copy and hides the newer ones.
- 2026-12-25 — The review (security and correctness, one round; both asked for changes) is answered in the lines below and
  in the later pull requests. PR 3's part: any error of reading one feed is that source's failed run, never the job's; an
  item whose date Python cannot place is not kept.
- 2026-12-25 — T5, the review: **CNBC's own feed is not read** (decided for the owner). A link is one row, under the
  source that stores it first, across runs too: a CNBC article stored here before Finnhub gives it would be missing from
  Global, the AI tab, the Overview and the Digest. Its row in `core.sources` stays, unused. CNBC's headlines still come
  through Finnhub. The way back: put `cnbc` into `INVESTING_FEEDS`, on the owner's word or once one link can be held by
  two sources (D-141). The other four could meet the same only if Finnhub carried the outlet itself; not known.
- 2026-12-25 — T5, the review: Investing's outlets are asked only after every earlier source is **stored**, 60 seconds and
  5 MB at most each, 75 seconds at most together. An outlet's item is kept only when its link is https on the outlet's own
  site, and a redirect is followed only there. An item dated more than a day ahead is refused, not moved to today: it
  would stand first for years, or carry a date nobody gave; it comes in on its day if the feed still has it. The number
  dropped is in the source's log line. This replaces `Feed.https_only`. A feed that is not UTF-8 text is refused.
- 2026-12-25 — T5, the review: how the **older** feeds are fetched is not changed before the owner has seen the issue of 3
  January; that they have no total time limit and are read whole before the size check is D-142. One line of the shared
  parser is changed: a file full of unclosed CDATA openings, refused before as now, took minutes to refuse.
- 2026-12-25 — The review's second round (the feeds run; approved, five points, all taken). An error nobody expected in an
  **older** source no longer stops the others, but the job still ends **red** after every source is stored and printed, with
  the error's type, file and line in the log; the same in an Investing outlet is a quiet failed run. This replaces "never
  the job's" of the first round. When the database is lost in the outlets' part, the earlier sources' lines are still
  printed. The outlets are asked for an unpacked answer and a packed one is refused. The repair of a bare "&" is again
  exactly as before the first round, without the minutes it took on a file of CDATA openings. T4 is ticked: #208 is merged,
  its CI green. Undo: revert the commit.
- 2026-12-25 — T6 stays open: its tests pass, and its last check is the first live feeds run's log after the merge.
- 2026-12-25 — T4: the migration's number is `20261225000300`, not `20261225000100`: that number and
  `20261225000200` belong to the work on Generate and Today of the same day, and an older number that arrives after a
  newer one is refused. So this pull request merges after those two migrations are on `main`; should this one land
  first, theirs would need a higher number. Undo: nothing to undo.
- 2026-12-25 — T4: its database tests run only in CI (no local database on the agent's machine), so they were not seen
  red first; the box is ticked when PR 2's CI run is green.
- 2026-12-25 — T2: the plan's fallback is used for the lifestyle words. They are copied into
  `web/lib/investing-news.json` and `tests/test_investing_lifestyle_copy.py` fails when the two copies differ;
  `ingest/feeds.py` is not touched, so PR 1 is free of the newsletter's freeze and T5 stays the only change of that
  file. Undo: let `feeds.py` build `_LIFESTYLE` from the JSON and remove the test.
- 2026-12-25 — T2: the domain fact describes the word lists but the script that held them was not kept, so the lists
  were written out again from it (among them the banks and managers named: about fifteen). The shares measured on
  2026-12-22 were not measured again on them; M-001's week is the check. Undo: edit the JSON, one entry a word.
- 2026-12-25 — T2, the review: the approved note's staff-move words ("to exit / depart / join / leave", "is leaving",
  "moves to") threw out real news ("Blackstone to exit hotel chain …", "Fed expected to leave rates unchanged"). They now
  count only beside a role (chief, CEO, partner, director …) and never for rates left as they are. The price: a staff move
  that names no role is shown. The shares of 2026-12-22 were not measured again; M-001's week is the check. Undo: put the
  three entries back into `left_out` in `web/lib/investing-news.json`.
- 2026-12-25 — T2: where the spec is silent, a new feed's title that step 5 sends "to Global" is shown nowhere, because
  Global holds Finnhub's headlines only (SPEC-0021 §3); and a title that Global or the AI tab already shows from
  Finnhub is not shown again under Investing from another feed ("nothing appears twice"). Undo: two conditions in
  `web/lib/news-investing.ts`.
- 2026-12-27 (night, D-713; the owner's order: "Open boxes … Tick only what is really there, with its proof") —
  **T6, T8 and T10 ticked after a read-only check against `main`.** T6: `tests/test_investing_feeds_parse.py`
  (`test_one_failed_feed_stops_no_other`), `tests/test_digest_facts.py` (no Investing headline reaches the model; every
  news query names its regions), #210, and the first feeds run after the merge (51782233432) read four outlets — four,
  not five: CNBC's own feed is not read, by the decision recorded above. T8: `web/e2e/news-radar.spec.ts` (each headline
  in one tab; Global's chips), the menu tests name the fourth tab, green on #212. T10: the viewer's case in
  `web/e2e/news-radar.spec.ts` and `seesTab` in `web/tests/news-investing.test.ts`. **Left open:** T3 — the owner
  sends the numbers on the chips of Global and Investing (the agent has no login).
- 2026-12-28 — **the owner's order of that day on news pictures (D-739) changes what the News lists and the country
  pages show.** Every item has a picture: its own, unless three stories of its publisher share the address, else a
  photo of our library for its topic ([[news-photos]]); never initials or a publisher's logo in its place. SPEC-0021's
  topic "Other" of Global ends: a title shows one of eight topics (`web/lib/news-topic.ts`) or no badge, and the chips
  follow the same names; which tab a headline stands in does not change. Georgia's Politics knows the OSCE and the like,
  and the word "deal" alone is no longer Business. A title is shown without its publisher's name at the end; an item
  whose address or label says it is an advertisement is not shown. Nothing stored changes. Undo: revert the commits of
  branch `news-topic-photos`. The same order changes Today too ([[PLAN-0008-today-home-page]], SPEC-0023 REQ-2304's
  "a headline alone, never a stand-in"): the main story always has a picture, the cited item's own unless three stories
  of its publisher share it, else the large photo of our library for its topic, without a title or a publisher under it
  and with a credit where the licence asks for one. The six photos of a topic are taken in turn by the day, so none
  follows itself. The story is chosen by importance as before. One small read more, only for a story with a picture.
