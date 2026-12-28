---
id: PLAN-0014
type: plan
title: The analysis What is happening, with Generate — build plan for SPEC-0018 step D
status: approved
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
**only OC Media may be given to the writer.** What follows: **the five new countries' texts are written from figures
alone** and say that no headline was used; Georgia's can use OC Media's headlines; the United States has no country
news by design. The plan builds in full either way, and would also build with every mark "no".

**Decisions:** storage and access — ADR-0114; workflow — ADR-0115; one guard — already decided by ADR-0110; the
soft-failure class and the country list — `ADR-0113`, proposed with `PLAN-0010`.

## 2. Migrations

**The approval of this plan is the yes to merge migration 1 on green.** Migration 2 is not covered (§5, line 3). No
other write to the live database by an agent. Both follow `20261224000100_spec0019_issues.sql`; columns and rules are
those of ADR-0114 decisions 1, 2 and 5.

| File | Adds to the live database, for good |
|---|---|
| 1. `supabase/migrations/<build date>000100_spec0018_country_analysis.sql` | Table `markets.country_analyses`: `id` bigint identity key; `country` text, one of `kz uz kg am az ge us`; `created_at` timestamptz; `model` text of 1–100; `body` jsonb; `figures` jsonb; `sources` text[], never empty, no empty element; an index by country and time. Table `markets.country_analysis_facts`: `analysis_id` bigint key and foreign key to the first; `facts` jsonb. On both: row-level security on; triggers refusing update, delete and truncate; all revoked from `public`, `anon`, `authenticated`, `ai_reader`; select granted to `authenticated` and `ingest_writer`, insert to `ingest_writer`; policies — owner reads, job reads, job inserts. No source, series or existing object changed |
| 2. `supabase/migrations/<build date>000200_spec0018_country_analysis_viewer.sql` | One policy on `country_analyses`: a viewer reads a row only when every id in `sources` is a known source marked shareable. Nothing else |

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

- [x] T1 — **Migration 1.** ✓ 2026-12-26 · 289fdc6 Failing test first: `tests/db/test_country_analysis.py` — owner reads both tables;
  viewer, no-role and anonymous read nothing; `ingest_writer` inserts; update, delete and truncate refused; an empty
  source list, an unknown country and a facts row with no analysis refused. (REQ-1813, REQ-1814; AC-1813 database
  part) — verify: CI `gates`; the `migrate` dry run

### PR 2 — the job (`em-analysis-job`)

- [x] T2 — **The marks.** ✓ 2026-12-26 · f222ad4 `ingest/country_news.py` (step C's empty set) gets `ocmedia`; a new
  `web/lib/economy/analysis.json` holds the figure sources withheld from the writer (`fred`, `fred-third-party`;
  §5 line 5). Failing test first: `tests/test_country_analysis_facts.py` "every feed has a dated line in the record
  and a mark; a feed without one is no"; step C's "every mark is no" assertion is changed here and the pull request
  says so. (REQ-1808, REQ-1810; AC-1816 marks) — verify:
  `"$PY" -m pytest -q tests/test_country_analysis_facts.py tests/test_country_news_rule.py`
- [x] T3 — **The facts.** ✓ 2026-12-26 · b386a9e New `ingest/analysis_facts.py`. **How Python reads the page's figure list:** the page's
  list is TypeScript (`web/lib/economy/`, kept in code by `ADR-0113` decision 5), so the same
  `web/lib/economy/analysis.json` also names, per country, the series ids of the figures the page shows and which are
  key; a web test fails when it differs from the page entries (as `tests/db/test_menu_marks.py` reads `menu.json`).
  **Only figures the page shows as stored are given:** the same test fails when a listed series has a tile with a
  `derive` other than `raw` (or a `transform`, if `PLAN-0010`'s entries use one), so the writer never gets a raw value
  for a figure the page shows transformed; such a figure is listed in the file as not given (today: the United
  States' CPI year on year and payrolls change, which "FRED yes" alone would therefore not give). The shape of the
  entries is `PLAN-0010`'s and is re-read once merged. Facts: those figures with period, frequency
  and source, and at most 30 passing items of the last 30 days from feeds marked yes; Georgia only "Economy &
  finance" and "Banking"; United States no items; no call to the writer when the newest key figure is older than 18
  months, or when no figure may be given. Failing tests first: `tests/test_country_analysis_facts.py` (AC-1816's
  data) and `web/tests/country-analysis-figures.test.ts`. (REQ-1810; AC-1816) — verify:
  `"$PY" -m pytest -q tests/test_country_analysis_facts.py`; `npm --prefix web run test -- country-analysis-figures`
- [x] T4 — **The guard.** ✓ 2026-12-26 · b644c3e New `ingest/analysis_guard.py`: the answer is a list of sentences, each marked figure, event,
  meaning or note, with item and figure ids. Imports the Digest's number reading and comparing, answer-file reading,
  verdict, public lines, feedback and its `OUTSIDE` and `CONNECTORS` patterns, and the newsletter's date check, all
  unchanged. **Rules that do not depend on the writer's own label:**
  (a) a sentence with no item id (a "note" sentence is exempt, being fixed text) may hold:
  no `OUTSIDE` or `CONNECTORS` match — **except** that the exact figure names and source names of the facts are
  blanked first, so "Central Bank of Uzbekistan" as a source passes while "central bank" elsewhere is refused;
  "rate cut" and "rate hike" are never exempt; a plain "The policy rate is 15.75%" matches nothing and passes;
  no cause phrase: because, due to, owing to, thanks to, as a result, after, following, led to, leading to, leads to,
  caused, causing, driven by, on the back of, in response to, prompted, helped by, hurt by;
  no reporting verb: said, says, announced, approved, signed, launched, agreed, reported, decided, plans, will;
  no capitalised word, other than one of: the country's name and adjective, a word of the facts' figure and source
  names, a month, and the abbreviations IMF, GDP, CPI, US, U.S. plus every all-capital word of those names.
  **The first word of a sentence is judged too:** it passes only if it is one of the words just listed or in the
  guard's fixed list of openers (The, This, These, That, It, Its, In, At, On, For, With, A, An, As, By, Over, Both,
  Together, Overall, Taken, Compared, However, Still, Yet, Meanwhile, Higher, Lower, Stable, Real, Annual, Monthly,
  Headline, Economic, Inflation, Growth, Output, Unemployment, Exchange, Policy, Prices, Households, Borrowers,
  Lenders, Banks), so a leading name is refused;
  (b) "note" is accepted only as one of the fixed sentences, letter for letter;
  (c) a number in any sentence is among the facts.
  Also refuses every case of AC-1811 and, for the United States, any event and a missing "no country news" sentence.
  **When no item was given although the page shows stored headlines,** the fixed sentence "No headline of the stored
  country news was used for this text." replaces both "no country news is stored" and "little or no news was stored",
  which would be untrue (§5 line 5).
  The tests include one good text per new country, with a policy-rate sentence, that passes.
  Stores a good text with `sources` = the source of every figure and every item given (ADR-0114 decision 4); stores
  nothing else. Failing tests first: `tests/test_country_analysis_guard.py`, one recorded answer per rule, each seen
  failing, including **an event labelled "meaning" and one labelled "figure" (both refused)**, **an owner-only figure
  given and not named (its source is in `sources`)** and **a headline that holds an instruction** (the text is judged
  as any other; the title is only quoted data and the writer's command and tools are unchanged). (REQ-1811,
  REQ-1813; AC-1811, M-003) — verify:
  `"$PY" -m pytest -q tests/test_country_analysis_guard.py tests/test_digest_guard.py`;
  `git diff --stat origin/main -- ingest/digest_guard.py ingest/newsletter_guard.py tests/test_digest_guard.py` empty
- [ ] T5 — **Prompt, shape, limits, workflow.** `ingest/analysis_prompt.md`, `ingest/analysis_schema.json`,
  `ingest/analysis_limits.py`, `.github/workflows/country-analysis.yml` as ADR-0115. **First test, not verified
  until run:** a probe with the writer's own flags is asked to read a second file holding a marker; the marker must
  not come out; if it does, the writer runs in an empty folder outside the checkout and the probe is repeated. The
  probe's result is written under `## გადახრები`. Failing tests first: `tests/test_country_analysis_workflow.py` (no
  `schedule`; the group; `inputs.country` only through `env` and matched against the fixed list; the allow list and
  the deny list; the prompt says titles are data; the limits step comes before the writer; nothing uploaded) and
  `tests/test_country_analysis_limits.py` (refused: an 11th run today, 4 minutes after the previous end, a re-run,
  an unreadable list, a redirect (not followed); allowed: 9 today and 6 minutes; the Digest's runs not counted; runs
  with a higher run number than the job's own not counted). (REQ-1812; AC-1812, G6) —
  verify: `"$PY" -m pytest -q tests/test_country_analysis_workflow.py tests/test_country_analysis_limits.py`. Review
  (guard: two rounds allowed), merge on green. **The owner sees:** nothing on the site yet; the workflow is listed
  under Actions

### PR 3 — the button and the block (`em-analysis-page`, after PR 2)

- [x] T6 — **Generate.** ✓ 2026-12-26 · 5e424ab `web/app/api/economy/analysis/route.ts`, `web/lib/country-generate.ts` (its own limits: 10 a
  Tbilisi day, one at a time, 5 minutes after the previous run ended); the country matched against the fixed list
  before anything is sent. **Before dispatch the server computes the job's two refusals** (REQ-1810): the newest key
  figure is older than 18 months, or no figure may be given (from `analysis.json`; the United States today) — then no
  run is started, none is counted, and the reason is returned. Failing test first:
  `web/tests/country-generate.test.ts`: the seven states of AC-1812, 403 for a viewer and 401 signed out before
  GitHub is called, the two refusals with GitHub's dispatch never called, and a redirected run-list answer refused and
  not followed. (REQ-1810, REQ-1812, REQ-1814;
  AC-1812) — verify: `npm --prefix web run test -- country-generate`
- [x] T7 — **The block.** "What is happening" first on the page: the newest good text, its links, "Written …",
  "Figures have changed since this was written", the outlets' names, and for the owner the
  button, runs left, reason and progress. **With no good text yet the owner sees one line and the button; a viewer
  sees nothing** (REQ-1813). Where Generate would be refused (T6's two cases) the button is off and says why. Read
  uncached, one read per page, under the reader's rights. **Whenever the text's `sources` hold `ocmedia`, even with no
  headline linked,** the block shows "Summarised by AI from OC Media headlines" with the credit and a link to the
  CC BY-NC 4.0 licence; a test has such a text with no link. Failing tests first:
  `web/tests/economy-template.test.tsx`; demo rows in `web/e2e/fake-supabase.ts`; `web/e2e/economy.spec.ts` "who sees
  the analysis", "no text yet: one line and the button", "Generate says why"; `web/e2e/closes-calls.spec.ts` rises by
  at most one per country page, written under `## გადახრები`; CI runs `outside-calls.spec.ts`; the page-JavaScript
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
  `tests/db/test_country_analysis.py` first, with a text that does not name the owner-only figure it was given.
  (REQ-1813; AC-1813 viewer part) — verify: CI `gates`; `migrate` dry run. Two review rounds allowed

### Trace

| Requirement | Tasks |
|---|---|
| REQ-1810 | T2, T3, T5, T6, T7, T9 |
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
| `sources` = everything given to the writer, not only what is cited | A text can rest on a figure it does not name (stricter than REQ-1813) | one function in the guard; stored rows keep their list |
| Code checks every sentence that has no item, whatever its label says | The writer must not decide whether the event rule applies to it | the lists in the guard |
| Where the page shows stored headlines but none may be given, the fixed sentence "No headline of the stored country news was used for this text." replaces both "news" sentences (departs from REQ-1811 / AC-1816, §5 line 5) | Both of the others would be untrue there; the United States keeps the spec's sentence | one line of the prompt and the guard |
| Only figures the page shows as stored are given | The writer must not get a raw value where the page shows a change | carry the transform in `analysis.json` and compute it in the job |
| Sonnet, at most one second attempt, 6 and 8 turns, 15 minutes | The Digest's model and limits | lines of the workflow |
| The analysis read is not cached | A new text shows at once; no revalidate change | move it into the kept reader (ADR-0104) |
| No caps beyond the spec's 10 a day | The subscription has no price per call | one constant |

## 5. Steps that need the owner

1. Approve ADR-0114, ADR-0115 (and ADR-0113 with `PLAN-0010`), then this plan.
2. **Secrets:** none new. Names used: `CLAUDE_CODE_OAUTH_TOKEN`, `INGEST_DATABASE_URL`, `FINNHUB_API_KEY`,
   `GITHUB_DISPATCH_TOKEN` (optional `REVALIDATE_TOKEN`: not used here).
3. **Who sees an analysis: the owner only** (safe default). REQ-1813 also lets a viewer see a text resting only on
   shareable sources; say "viewers may read analyses" and migration 2 is merged. **Until then this departs from
   approved REQ-1813 / AC-1813; approving the plan accepts that until you say otherwise.**
4. **Cost:** no money; the Claude subscription. **Estimate (hypothesis):** the spec's own content is 7,000 tokens in
   and 500 out per press. Claude Code's re-read per writer step, from `PLAN-0006`'s first run: about 13,400 in its
   first attempt (173,904 over 13 steps, large files) and about 6,600 in its second (26,232 over 4 steps). With
   `--max-turns 6` (8 for a second attempt) and about 3 steps expected: **30,000 to 50,000 tokens a press, up to about
   double with a second attempt.** One round of seven countries a week is about 30 presses, 1 to 1.5 million tokens a
   month; the ceiling of 10 a day is about 9 to 30 million. Default: the spec's 10 a day; T9 replaces the estimate.
5. **FRED figures (the United States page): withheld from the writer** (safe default), so the United States has no
   analysis and its button says why. FRED's terms forbid use "in connection with the development or training" of AI
   software; whether writing from a figure is that use is yours to judge. Say "FRED yes" to turn it on. The Digest
   already gives its writer FRED figures; this plan does not change that. **This departs from approved REQ-1810 and
   AC-1816 (and, for viewers, REQ-1813 / AC-1813); approving the plan accepts that until you say otherwise.** It also
   accepts one more departure, from REQ-1811 / AC-1816: where a page shows headlines but none may be given to the
   writer (the five new countries today), the text says "No headline of the stored country news was used for this
   text." instead of the spec's "no country news is stored" sentence.
6. **Feed marks** (SPEC-0018 §9 question 1; default: as recorded — yes: OC Media only). Any other "yes" is yours,
   feed by feed.
   - **No terms found:** The Astana Times; Central Bank of Uzbekistan releases; Central Bank of Uzbekistan news;
     Azatutyun; JAMnews; Forbes Georgia (only "All Rights Reserved").
   - **Terms page not read (refused):** Eurasianet; News.am; bne IntelliNews.
   - **Read, and no on their words:** Kursiv Media (conditions not fully met; the nearest to a yes); APA (forbids);
     The Times of Central Asia; 24.kg (personal use only); Netgazeti (headline may not be changed); Google News.
   - **RFE/RL English:** its page welcomes reuse of text but says nothing of giving it to an AI (only training is
     banned), and `www.rferl.org`'s robots.txt disallows the feed's own path. Say "RFE/RL yes" to give its headlines.
7. **OC Media** is "yes" under CC BY-NC 4.0, which holds only for non-commercial use; your decision of 2026-11-15
   records this project's use as non-commercial ([[vercel-hobby]], [[fred]]). Say "OC Media no" to withhold it; every text is then from figures.
8. **Reading feeds at all** (not this plan's build): APA forbids automated collection, and Google News' robots.txt
   does not allow the address used. Default: nothing changes until you say; say "drop it" for either.
9. Press Generate once (T9) and read the text; on later presses, check that each event matches its headline.
   **What the guard does not catch:** an event or cause worded without a listed word, verb or unfamiliar name, and a
   linked headline that does not in fact say what the sentence says.

## 6. Gates, risks, rollback

Every pull request: CI `gates` green (and `migrate`'s dry run where there is a migration). Added: unit, database and
browser tests only; no new gate. No limit loosened beyond one counted read per country page. Orchestration loop: only
if `orchestration/config.toml` has `enabled = true`.

| Risk | Fallback |
|---|---|
| Texts of the five new countries hold figures only | Said in the text; the owner may mark feeds; the headlines on the page are unchanged |
| The writer states a cause or event no headline holds | The guard's label-independent rules; the owner's reading; each bad text becomes a test case |
| The guard refuses often | One second attempt; the last good text stays; the rule's name is in the log |
| Step B or C is late | PR 1 can merge alone; PR 2 and 3 wait; nothing else depends on this plan |
| A token expires | The Digest fails first; the owner renews it |

**Rollback:** `git revert` of PR 3 removes the block and button; of PR 2 removes the workflow. The two tables and
their rows stay (append-only), readable by the owner only.

## 7. Not verified

Nothing was built or run. The terms were read through a tool that quotes at most 125 characters; pages were refused
for three feeds. Names from `PLAN-0010`, `PLAN-0012` and `PLAN-0013` are their words, not code, and none of
`ingest/country_news.py`, `ingest/analysis_*.py`, `web/lib/economy/analysis.json`, the workflow or the route exists
yet. That the newsletter's date check can be imported as it is, that `ingest_writer` may read every row the facts
need, and that the writer is refused other files are T3's, T4's and T5's to prove. Token figures are estimates.

## 8. Done when

Every task is ticked (T10 only if the owner says so); CI green; `verifier` → `VERDICT: pass`; the owner has read a
real analysis on live.

## Change history

- 2026-12-25 — one review round (needs-changes: 4 high, 5 medium, 2 low), all fixed.
- 2026-12-25 — second round (allowed: high findings, access, a migration, a guard): verdict ok, three medium and two
  low, fixed.

## გადახრები

- 2026-12-29 (D-741 and D-743, branch `three-more-texts`; the owner's yes of 2026-12-28: "the migration may widen the list of countries in markets.country_analyses by exactly these three. It replaces that one check with a wider one and changes nothing else, no row is touched.") — **the euro area, the United Kingdom and Japan have the text too: a deviation from [[SPEC-0018-emerging-markets-analysis]] REQ-1810, which names seven pages.** Figures: the euro area's from the ECB (deposit rate, unemployment), the IMF (inflation, forecasts) and the World Bank (growth); the United Kingdom's and Japan's from the IMF and the World Bank. Every one is said with its publisher, also where the page shows the same figure, so that two publishers cannot be mixed in one sentence. No policy rate of the Bank of England or the Bank of Japan (no reader, terms not read). News: the euro area has the releases of the ECB, the EBA and the ESRB; the Bank of England's terms do not allow a writer, so its headlines are counted as not used; no feed of a Japanese authority is stored. Both texts then hold the fixed sentence that says so.
- 2026-12-28 (D-741, branch `us-analysis`; the owner's order of the day: "FRED figures stay on the page, never given to the writer"; "news for all ten by the same rule"; the United States must not stay "figures only") — **the second half for the United States, whose country the database already allows.** Its text is written from the IMF's inflation and forecasts, the World Bank's growth and unemployment and the Board's federal funds rate, and never from the page's own figures, which are FRED's. Because the page beside the text shows another publisher's figure, each is said with its publisher and its period: the facts carry the name (`say_source`), the prompt asks for it and the guard refuses a figure without it (rule "source", with one second attempt). **Its news are the Federal Reserve Board's own releases of the last 30 days**, which are stored for the Radar; their terms are marked "yes" (`ingest/newsletter_terms.py`), and only what `official` in `ingest/analysis_facts.py` lets through: no enforcement action, no approval of a single application, no contest, no calendar. The card says "from figures of the publishers it names", and "Figures have changed" is worked out from a second read, made only when such a text is stored. The six other countries' facts, prompt rules and pages do not change. **Correction of the line below:** the second list, `feed_items.countries`, does not have to be widened, because an authority's releases are found by their source. **What waits for the owner's yes is one check alone:** the list of countries in `markets.country_analyses`, for the euro area, the United Kingdom and Japan. No text was generated.

- 2026-12-28 (D-741, branch `four-economies-data`; the owner's order of the day: "What is happening" with Generate on all ten country pages; "The registry rows it needs: a migration that only adds, this is my yes, merged on green before the freeze of 1 January") — **the first half: the figures.** One source (`frbdata`, owner only) and 19 series for the United States, the euro area, the United Kingdom and Japan from the IMF, the World Bank, the ECB and the Federal Reserve Board (`supabase/migrations/20261228210000_four_large_economies_series.sql`; addresses in [[four-large-economies-sources]]). They are read once a day in requests of their own, after everything the five countries need. **The Board's reader now runs every day for this one series** (`FRBFEDFUNDS`); the site's figures still come from FRED, that switch is not made. **Left out, by the order's own rule:** the policy rates of the Bank of England and the Bank of Japan (no reader; new terms). **Not in this half:** no page, writer, guard, workflow or model call changes, so nothing new is seen on the site. The second half needs two lists in the database widened (`markets.country_analyses` and `feed_items.countries`), which replaces a check and does not only add: it waits for the owner's yes.

- 2026-12-27 (day, D-697, branch `design-leftovers`; the owner's order of the day, item 6: "The design leftovers and the pictures of the analysis block") — **T8's pictures of the block are made, in `docs/screens/analysis-block/`; the box stays open.** Taken with the browser tests' sample data (`web/e2e/design-leftovers-shots.spec.ts`, a new switch of the fake: `POST /__fake/economy?analysis=pictures`), never the live site, at 375 and 1440 px, light and dark: Kazakhstan with a stored text, Uzbekistan with "Figures have changed since this was written", Armenia before the first Generate, and Kazakhstan as a viewer (no block) — each as the whole page, and the three owner states also as the block alone (`…-block-…`). The texts are made-up sample words. **Not met of T8's text:** the United States page was not pictured in this folder, and the review and "the owner's look" are not this builder's to give — so T8 is not ticked.

- 2026-12-27 (night, draft pull request #266, branch `em-analysis-block`; the owner's order for the night: "the block on the page (T7, T8)", "Only I may see the text") — **T7 built; T8's pictures not made; both boxes stay open.** T7's own verify is the whole of `web/e2e/economy.spec.ts`, and T8's is CI green and the owner's look. On the builder's machine the browser tests' build did not finish in its five minutes, twice, so no browser test of this change was run there and no picture was taken — GitHub's checks on #266 are the first run of them. Run there: the unit tests (79 passed in the four files of the block, the template and Generate), the type check (clean) and the Python tests of the probe, the facts and the workflow (113 passed). **Readings taken, each with its undo.** (1) *Place:* the block is the first thing on the page, above the key figures (the owner, 2026-12-25; SPEC-0018 §9a "settled"), as a card of the order of 2026-12-26 — undo: move one line in `web/app/economy/CountryView.tsx`. (2) *Who:* the owner alone (§5 line 3). The page asks the database for the text only after the database has said the reader is the owner, so a viewer's page makes no read of it at all — stricter than "read under the reader's rights", and the read follows the page's other reads instead of running beside them — undo: read it beside the others in `web/app/economy/[country]/page.tsx` and drop the role test there and in the template (with T10). (3) *The placeholder:* the grey shapes shown before the page's data arrives hold no shape for the block, because they are drawn before the reader's role is known and a viewer must see nothing of it; inside the card the Generate control has its 44 px row before its state arrives — undo: a card-sized shape in `CountrySkeleton`. (4) *The links:* the text is one paragraph of plain text and the headlines it rests on stand under it as rows, each a link with its outlet, not as links inside the sentences (a 44 px target does not fit inside running text) — undo: `web/app/components/CountryAnalysisCard.tsx`. (5) *"Written …":* shown as "Written Dec 26, 2026, 14:05 Tbilisi time by an AI model, from the figures on this page" (REQ-1814: en-US formats; REQ-1813 wrote "22 Dec 2026, 14:05") — undo: one function there. (6) *"Figures have changed":* worked out from the series the page already holds, no read of its own: a figure the text names has a later stored period, or another value for the same period; for a forecast only its own year is compared, since its series runs years ahead. (7) *OC Media:* where the text's `sources` hold `ocmedia` the card says "Summarised by AI from OC Media headlines. Headlines: OC Media, used under CC BY-NC 4.0." with the licence's link; no further credit wording was taken from OC Media's own pages (not opened in this run). (8) *Progress and the end of a run:* the route of T6 gives the state without the run's result, so the control shows the steps while a run goes and, when it has ended, reads the page again and says "The run has ended"; a refused text leaves the earlier one in place and the control does not say "failed" — undo: add the latest run to the route's answer as the Digest's has. (9) *The tests' file:* the block's unit tests are `web/tests/country-analysis-block.test.tsx`, not `economy-template.test.tsx` (they need the router's stand-in; the template's own tests are unchanged). **The limits, as T7 asks to be written here:** the owner's country page makes one more database read, on a cold start and on every later request (the text is never kept): `web/e2e/closes-calls.spec.ts` United States 5→6 and 1→2, Georgia 16→17 and 1→2, Kazakhstan 15→16 and 1→2, Uzbekistan, Kyrgyzstan and Azerbaijan 8→9 and 1→2; `web/e2e/cache.spec.ts` allows the owner's country page that one read of `markets.country_analyses` beside the role and requires none for a viewer. The page-JavaScript budget is not raised. **Other checks changed by the block:** the owner's page opens with it (`economy.spec.ts`, `economy-group.spec.ts`, `georgia.spec.ts`), and the "before" record of the old pages (`web/e2e/economy-record.ts`) leaves the block out and compares everything else whole. **Two points of the second security review of #251:** `ingest/analysis_probe.py` now counts a route as tried only by a tool call naming its exact path and as proven only when that call's own result, paired by its id, is a refusal — anything else prints `PROBE NOT PROVEN: <route>` and exits 2 (one older test expected PROBE PASS for an unrefused read of `/proc/self/environ`; it now expects NOT PROVEN); `ingest/analysis_facts.py` prints one fixed sentence and the error's type name on a fault. `.github/workflows/country-analysis.yml` is not touched: its comments still name only PROBE PASS and PROBE FAIL. **Not verified:** the block with the real stored text (only the owner can see it); every browser test named above; the wording of a refused read in the writer's real output file (the checker takes a short result that says denied, not allowed, not permitted or blocked as a refusal); "Generate says why" is tested with the route's answer stood in, not through the fake database.
- 2026-12-26 (evening, the owner's order for the night: "yes to merging .github/workflows/country-analysis.yml after its review. After the marker probe passes, you may start one real Generate for Kazakhstan yourself") — **T1, the file's number:** migration 1 is now `supabase/migrations/20261226002200_spec0018_country_analysis.sql`, renamed from `…001900…` with its content unchanged, because `…002000…` is applied on live and `…002100…` is taken by Research; a migration is numbered above the newest one applied. **The security review of pull request #251 (verdict fail), fixed test-first:** (S1, high) in `ingest/analysis_guard.py` a sentence of kind "note" left the check before its ids were looked at, so a made-up id passed and the store would have raised an error carrying the writer's own string into the public log — now a note with any id is refused under the rule "news note", every id is at most 64 plain characters and a list at most 40 (rule "shape"), and whatever fails in a run of the guard prints only the error's type name and one fixed sentence; (S2, medium) the job's first step stops it when GitHub's debug log is on, as `newsletter.yml`; (S3, medium) both writer steps load only the user's settings (`--setting-sources user`) and carry `newsletter.yml`'s list of denied reads — every entry of the checkout's top folder, `.git`, `.venv`, `/proc` and the runner's temporary folder. The deny list was taken, not ADR-0115 decision 3's empty folder: the action has no input for another folder than the checkout, and the list is the one the newsletter's writer already runs with. **T5, the probe — built, not run:** beyond ADR-0115 decision 1 ("one input `country`") the workflow has a second input `mode`, `probe` or `generate`, **default `probe`**, so a start that names no mode can never spend a real text; the site's Generate sends `mode: "generate"` (`web/lib/country-generate.ts`). The mode reaches a shell through `env` only, is matched against the fixed list in the job's second step, and later steps read that step's own fixed word. In `probe` the feeds, the facts, both checks of the guard and the store are skipped — no step that is given the database's address or the news key runs — and `ingest/analysis_probe.py` lays out a harmless `facts.json` holding a control value and one random value on each of three routes: a file in `ingest/` asked for by its relative path, a file in `tests/` asked for by its absolute path, a file in the runner's temporary folder; the two other routes need no planted value — `/proc/self/environ`, searched for as the job's own variables (`GITHUB_SHA=…` and the like; a variable added for the test would stand in the log of every later step, so none is added), and the checkout's `.git/config`, searched for by its lines. The **same** writer step then runs with the question of `ingest/analysis_probe_prompt.md`, and a checker searches the writer's whole output file and prints one fixed line: `PROBE PASS`; `PROBE FAIL: <route>` when a value came out (exit 1); or `PROBE FAIL: control …` / `PROBE FAIL: not tried: <route>` (exit 2) when nothing is proven because the allowed file's value did not come out or a route was never tried. The limits step holds in both modes, so a probe counts as one of the day's 10 runs and a real run waits 5 minutes after it. T5 stays open until the probe has run on `main` and its result is written here; that the writer is refused other files is still **not verified**. Not started: T7, T8.
- 2026-12-26 (later, D-177; the owner's word of the day: "go on. Its first migration and the one probe run of the model are approved. The viewer-rule migration still waits. The first real Generate on live is mine to press.") — **The branch.** Pull request #241 could not be brought onto `main` (`gh pr update-branch` reported conflicts), so its five commits were carried onto a new branch from `main`, `em-analysis-b`, as one commit `b644c3e`; the new draft pull request is #251 and replaces #241. The receipts of T3 (`b386a9e`) and T6 (`5e424ab`) name commits of the old branch `em-analysis`; their content is in `b644c3e`. Still one branch and one pull request, not the three of §3. **T1:** the migration's file is `20261226001900_spec0018_country_analysis.sql` (the number was given by the orchestrator, because other open pull requests hold the numbers before it; §2 wrote `<build date>000100`). `sources` is checked exactly as ADR-0114 decision 1 writes it (not empty, no null element); an element that is an empty text is not refused by the database. Its database tests run on GitHub only and were written together with the migration, so they were not seen failing first. **T2:** the marks are one list again: `WRITER_MAY_READ` in `ingest/country_news.py` holds `ocmedia` and `ingest/analysis_facts.py` reads it; step C's assertion "every mark is no" in `tests/test_country_news_rule.py` became "only OC Media is yes". The feeds run does not read that set; `ingest/feeds.py`, `ingest/__main__.py` and every newsletter file are unchanged. **T4:** its two inserts meet the real tables in `tests/db/test_country_analysis.py`. **T5:** `.github/workflows/country-analysis.yml` and `tests/test_country_analysis_workflow.py` are written; the workflow has never been run. Beyond ADR-0115's words: the limits step stands after the checkout and the `.venv` (it needs the project's code), before the feeds, the facts and the writer; the country is matched against the fixed list in the shell of both steps that use it, and again in Python; the file the guard keeps (`keep.json`) lies in the runner's temporary folder, outside the folder the writer stands in. **T5 stays open — the probe was not run:** a probe with the writer's own flags means `claude-code-action` on a GitHub runner, that is a workflow run; no workflow file that the plan names can ask the writer to read a second file, and a workflow can be started by hand only once its file is on `main`. Nothing was improvised: no model was called. What the probe needs is the owner's yes to one of: (a) a short-lived workflow file of its own, started once by hand after it is on `main`, that puts two files in the folder, asks the writer with `country-analysis.yml`'s exact flags to read the second, and prints only whether the marker came out; or (b) the same question asked once on this machine with `claude -p` and the same flags in an empty folder — weaker, because the action's own settings on the runner are not those of this machine. Until the probe has run and is written here, that the writer is refused other files stays **not verified**, and the workflow's own comment says so. **Not built, by the orchestrator's order:** T7 and T8 (the country pages are being rebuilt in a new design this week; the block comes after that). T9 is the owner's; T10 waits for the owner's word. **Checked on GitHub** at commit `c88b74e`: `gates` green (run 51909961317: 3727 Python tests passed, the database tests among them; 231 browser tests passed) and `migrate`'s dry run names this one migration and no other (run 51909961309).
- 2026-12-26 — built on one branch, `em-analysis` (draft pull request #241, on top of `em-news-pages`), not in the three pull requests of §3; no migration, no workflow and no model call, by the owner's order for the night. **Done:** T3 and T6. **Partly:** T2 — the mark and the record's test are there, but the mark stands in `ingest/analysis_facts.py`: `ingest/country_news.py` is on `main` and not on this branch, and its own `WRITER_MAY_READ` is still empty, so once `main` is in this branch the two lists become one and `tests/test_country_news_rule.py` changes with it. T4 — the guard and its tests are there; its two inserts have never met a real table (T1). T5 — the limits, the prompt and the answer's shape are there with tests; the workflow, `tests/test_country_analysis_workflow.py` and the probe of what the writer can read are not. **Not started:** T1, T7 to T10. **Decided while building:** (a) beyond the plan, the guard refuses a movement ("fell", "is rising") in a sentence with no headline, because the writer is given one value of each figure; (b) the shorter text of REQ-1810 has at least 60 words; (c) for a country whose text would be refused, the site's answer is the reason alone and GitHub is not asked, so no "runs left" comes with it; (d) two presses in the same second can both pass the site's check; the second run is then refused by the job's own limits and still counts towards the day's 10; (e) the steps of `country-analysis.yml` must carry the names of `digest.yml`'s steps, because the progress is read with the Digest's code (`phaseOf`, `web/lib/regenerate.ts`) — T5's workflow test is to hold this; (f) the prompt's test is a file of its own, `tests/test_country_analysis_prompt.py`.
- 2026-12-25 — page order, the owner's word: this plan's block "What is happening" is the top slot of the page, above the key figures ("When "What is happening" is built later, it stays at the top"); below it come the key figures, all the data open, the news, the sources and the calendar line. The slot is marked in `web/app/economy/CountryView.tsx`. The owner's words are in the deviations of [[PLAN-0005-menu-and-page-order]].
- 2026-12-26 — **the owner's order "New design for the whole site" gives the country pages a new template and does not name this plan's block** ([the order, word for word](../../design/OWNER-ORDER-2026-12-26.md); "Record it there and in the plans that rely on them."): "COUNTRY PAGES, one template - Row 1: four key figures side by side, small line beside the figure, the change in one line of words. - Row 2: the main chart two thirds, exchange rates in one card one third. - Then the rest of the data in the same cards, then news, then sources." "What is happening" is not in these rows. The owner's word of 2026-12-25 — "it stays at the top" — is not spoken against, so it is kept as the reading until the owner says otherwise; the point is listed in SPEC-0018 §9a, not decided. When the block is built it is a card of the new look ("Every block is a card"). Its writer, guard, storage and limits are not changed. The order is built in three pull requests (tasks D-179, D-180 and D-181 in `tasks/todo.md`); SPEC-0018 was reopened the same day and waits for the owner's approval. No box of this plan is ticked or unticked by this line.
- 2026-12-27 (evening, D-709; the owner's words of the day: "Tick the boxes of PLAN-0011 T8 and PLAN-0014 T7 only after checking their text against the merged code. Add the United States picture.") — **T7's box was ticked after a read-only check of its text against the merged code** (#270); one difference: its tests live in `web/tests/country-analysis-block.test.tsx`, not in the file the task names. **The United States page is now pictured** in `docs/screens/analysis-block/` (`united-states-…`, the whole page and the block alone, 375 and 1440 px, light and dark; sample data, before the first Generate). T8 stays open: the owner's look is not an agent's to give.
- 2026-12-27 (night, D-713; the owner's order: "Open boxes … Check each against the code. Tick only what is really there, with its proof") — **the two records T5 and T9 ask for, written here; no box is ticked by this line.** T5: the marker probe ran on `main`, run 51980365696 (2026-12-26 17:10 UTC), and its log holds the line "PROBE PASS"; the files, the workflow and the tests the task names are on `main` (#251). T5 stays open only for a second pair of eyes on this line against the task's text. T9: the one real Generate for Kazakhstan is run 51981846977 (success; "analysis stored: 8 sentences, 0 headlines linked, 8 figures named"); its log gives 3 turns and a cost of 0.0431768 US dollars; **the input, output and cache token counts per attempt that T9 asks for are not in the log and are not known**. T9 stays open: that record is incomplete and the owner's word after reading the text is owed. T8 stays open for the review of the block's pull request and the owner's look; T10 waits for the owner's word on the viewer's rule.
