---
id: PLAN-0013
type: plan
title: Country news for the five countries and Georgia's two topics — build plan for SPEC-0018 step C
status: in-progress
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

**Changes:** 2026-12-25 — one review round (needs-changes), all findings fixed; second round (allowed: high findings,
migrations, access): verdict ok, two medium and two low, fixed.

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

**What the approval covers, your choice:** Default: store only items that name a country. The other choice: store
every item (about 150 rows a day, estimated, never removed) — say so before approval.

| File | Adds to the live database, for good |
|---|---|
| `supabase/migrations/<build date>000100_spec0018_country_news.sql` | 11 rows in `core.sources` (below); columns `markets.feed_items.countries text[]` (values `kz uz kg am az` only, may be empty) and `topic_pass boolean`, null for every existing and every non-country item; a check constraint on `core.sources` that `timesca` and `kg24` can never be shareable. No grant, policy or role change. |

`sharing_decided` is 2026-12-22 for all (SPEC-0018 §3). `terms_url` and the basis from
[[economy-central-asia-caucasus-sources]] §4.1–4.2; where terms were not found, `terms_url` is the outlet's site and the
basis says so. Every basis ends "only title, link, outlet, category and date are stored".

| Id (outlet; feeds: SPEC-0018 §3) | Shareable | `terms_url` | `sharing_basis` |
|---|---|---|---|
| `eurasianet` (Eurasianet, N1) | yes | `https://eurasianet.org/about/republishing` | CC BY-ND 4.0: reuse with credit and a link |
| `rferl` (RFE/RL English, N1) | yes | `https://about.rferl.org/use-our-content/` | Reuse of text welcomed with credit and a link; sale and AI training prohibited |
| `astanatimes` (The Astana Times, N2) | no | `https://astanatimes.com/` | Terms not found: owner only |
| `kursiv` (Kursiv Media English, N2) | no | `https://kz.kursiv.media/en/` | Terms not found: owner only |
| `cbunews` (Central Bank of Uzbekistan, releases and news, N2) | no | `https://cbu.uz/en/` | Terms not found: owner only |
| `azatutyun` (Azatutyun, N2) | no | `https://www.azatutyun.am/` | Terms not verified for this site: owner only |
| `newsam` (News.am English, N2) | no | `https://news.am/eng/` | "not … without proper attribution": owner only until recorded |
| `apaaz` (APA English, N2) | no | `https://en.apa.az/` | Asks for a link: owner only until recorded |
| `bne` (bne IntelliNews, N2) | no | `https://www.intellinews.com/terms/` | Nothing found on headline reuse: owner only |
| `timesca` (The Times of Central Asia, N3) | no, never | `https://timesca.com/contact-us/terms-of-service/` | Personal, non-commercial use: the owner's own use only (owner, 2026-12-22) |
| `kg24` (24.kg English, N3) | no, never | `https://24.kg/english/` | Personal use only: the owner's own use only (owner, 2026-12-22) |

Trend, AzerNews, Kun.uz, Daryo, AKIpress and Armenpress are not read.

**Newsletter of 3 January.** The newsletter imports from `ingest/feeds.py` and reads stored items. **T2 and T4 touch
these.** PR 1 and PR 2 are merged **no later than 30 December 2026**. PR 2 counts as done only when a live feeds run
after the merge is seen green **and** in its log every Radar source that read "success" in the run before the merge reads "success" in it too
(a green run alone proves nothing: `feeds_only` ends 0 even when every source fails); otherwise the merge is reverted
at once. Whatever misses 30 December waits
until the owner has seen the issue of 3 January — never between. No task touches `newsletter.yml`, the guard or the
newsletter's own migrations.

## 3. Tasks

Commands below: `PY="$(bash scripts/venv_python.sh)"`. **No title of a `timesca`, `kg24` or left-out outlet is ever
written to a log, fixture or file**; all feed fixtures of this plan hold made-up titles.

### PR 1 — the rows (`em-news-migration`; by 30 December, or after the issue of 3 January is seen)

- [x] T1 — **Each feed read once.** One request per address (12) with the job's user agent; record, dated, in
  [[economy-central-asia-caucasus-sources]] (new section "Re-checked for PLAN-0013"): status, format, how the date is
  written — no titles. A feed that does not answer or is refused is left out of T2 and T4 and the owner is told.
  (REQ-1808) — verify: `bash .claude/hooks/py.sh tools/context_graph.py check docs/domain/economy-central-asia-caucasus-sources.md`
- [x] T2 — **The migration** of §2. Failing test first: `tests/db/test_country_news.py` (CI) — the 11 sources and
  their flags; the two columns refuse another country code; `ingest_writer` inserts; of the new sources' items a viewer reads only
  `eurasianet` and `rferl`; updating `timesca` to shareable is refused. **One existing assertion changes:** the exact set
  of source ids a viewer reads in `tests/db/test_access.py` gains the 11 ids — additions only. (The owner-only ids belong
  there too: every role reads registry rows, as the set's `googlenews` shows; what a viewer may not read is their items.) Merged alone, so the columns exist before any code
  writes them. (REQ-1808, REQ-1814; AC-1810) — verify: CI `gates`; the `migrate` dry run. Review: one round, a second
  if needed (migration, access)

### PR 2 — the rule and the storing (`em-news-ingest`, after PR 1; same dates)

- [x] T3 — **The rule.** New `ingest/country_news.py`, pure: title → countries and topic, word lists exactly as
  REQ-1809; a central bank's own item belongs to its country and passes. It also holds the writer's mark: an empty set,
  so every feed is "no" until step D. Failing test first: `tests/test_country_news_rule.py` — AC-1809 on
  `docs/domain/economy-em-news-sample-2026-12-22.json` (at least 90 % and 70 %, none of the 230 unjudged shown, the
  Astana Times item to Uzbekistan only, the two made-up manat titles to no country); every feed has mark "no".
  (REQ-1808, REQ-1809; AC-1809, M-002) — verify: `"$PY" -m pytest -q tests/test_country_news_rule.py`
- [x] T4 — **The feeds run stores them, and cannot be broken by them.** `ingest/feeds.py`: a registry `COUNTRY_FEEDS`;
  **a separate insert statement** for these items with `countries` and `topic_pass` — the existing insert and every
  other source's rows are unchanged. **Only items whose title names at least one of the five countries are
  stored** (§4; if the owner chose "store every item" before approval, all are, with an empty `countries` list).
  The date form "Dec 21, 2026" (Eurasianet), if T1 confirms the
  parser does not read it, is applied to the country feeds only: the shared `_parse_date` behaviour for Radar and the
  other feeds does not change. The country jobs are stored **after all existing ones**, and **any** exception from one
  of them (fetch, parse, store or writing its run record) is a note naming the source and the error's type, never the
  end of the run — today `store` catches three error types only and the run record is written unguarded. Output holds
  source ids, counts and error types or existing safe texts only. Failing tests first:
  `tests/test_country_news_store.py` — stored columns (no summary anywhere); region `em`; an item naming no country
  is not stored; a dead feed, an unexpected exception and a missing source row are notes and every existing source is
  still stored; no title in the output; the existing statement's text unchanged; `_parse_date` still refuses the new
  form for a Radar feed. The existing feed tests stay as they are. (REQ-1808, REQ-1809; AC-1810) — verify:
  `"$PY" -m pytest -q tests/test_country_news_store.py tests/test_feeds_parse.py`
- [ ] T5 — **Show it and merge PR 2.** First check the migration is applied on live (the `migrate` run of PR 1 is
  green); one review round; CI green; merge no later than 30 December, or after the issue of 3 January is seen (§2).
  Done only when a live feeds run after the merge is green and every Radar source that read "success" in the run before the merge reads "success" in it too (§2); otherwise revert. **The owner sees:** that run's log lists each of the 11
  sources with "items added"; the agent records in `tasks/todo.md` which stored nothing or failed, and adds the sources
  line to it. — verify: the `migrate` run; the feeds run's log lines

### PR 3 — the pages (`em-news-page`, after PR 2 and step B's pages)

- [x] T6 — **Stop if step B's five entries and the page order of pull request #188 are not on `main`.** **Country news
  on the five pages.** The entry's news may name a country code; the page reads `region='em'`,
  that code, `topic_pass`, last 30 days, newest 8, through the kept reader (by role, ADR-0104), **with the country code
  in its key** (`cachedFeed` in `web/lib/cached.ts` keys on kind, sources, limit and region only, and all five use `em`:
  one country could be served another's list); each headline shows
  outlet and date and links out; the credit line names only the outlets shown; with none, "No country news in the last
  30 days". The page applies no rule. Failing tests first: `web/tests/economy-template.test.tsx`;
  `web/e2e/fake-supabase.ts` gets made-up items of an N1, an N2 and an N3 source
  for two countries, and the test opens one after the other and finds only its own; `web/e2e/economy.spec.ts` "country
  news" (owner all three, viewer N1 only, nothing of N2/N3 in the viewer's raw answer). (REQ-1808, REQ-1809; AC-1810)
  — verify: `npm --prefix web run test -- economy-template`; `cd web && npm run --silent e2e -- e2e/economy.spec.ts`
- [x] T7 — **Stop if step B's entries and the page order of #188 are not on `main`.** **Georgia: two topics.** Its entry says which topics its country page shows ("Economy & finance",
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
| Store only items that name one of the five (REQ-1808 does not require the others; REQ-1810 builds only on items stored for a country) | Rows are permanent and nothing would read the rest | remove one filter; earlier unassigned items are not recovered beyond what a feed still holds |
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
| PR 1 or PR 2 misses 30 December, or the live run after PR 2 is not green or a Radar source no longer reads "success" | Waits (reverted if merged) until the owner has seen the issue of 3 January |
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

- 2026-12-26 — T6–T8 (#231) are brought together on `main` as #243 with #215 and #223, on which they stood: #215 had come into conflict with `main` and could not be updated. The review's low point is closed there: `web/e2e/economy-record.ts` compares each headline's stored time with the record's again (`onRecordsClock`: all of a page's times are moved by one step, which sets the first equal to the record's first), so the T7 line's "no longer compared" below no longer holds.
- 2026-12-25 — T6–T8 (pull request 3, branch `em-news-pages`, built on `em-tab-b` because the five pages are not on `main` yet: it merges only after them, which is what "stop if step B's entries are not on `main`" protects). (a) The five countries' news has a reader of its own (`web/lib/load-country-news.ts`, kept by `cachedCountryNews`) and not `cachedFeed` with one more field: `cachedFeed` makes three reads of its own, and T8 allows one more per page. (b) T8's one read, written down as asked: `web/e2e/closes-calls.spec.ts` goes from 14 to 15 (Kazakhstan, opened first) and from 7 to 8 (Uzbekistan, Kyrgyzstan, Azerbaijan) on a cold start; a second request stays at 1, and Georgia's and the United States' limits are unchanged. (c) The browser check "country news" is in `web/e2e/economy-group.spec.ts`, where the sample data of the five is switched on, not in `economy.spec.ts`; the unit tests are in `web/tests/country-news.test.tsx`. (d) The three sample outlets are Eurasianet (N1), Kursiv Media (N2) and The Times of Central Asia (N3), with made-up titles. (e) The day the window starts is part of the kept key, and the page itself leaves out what is older than 30 days to the hour. (f) A headline of the five shows no topic: none is stored. (g) An item whose link is not a whole https address is left out.
- 2026-12-25 — T7: the "before" record is not edited; `withTwoTopics` in `web/e2e/economy-record.ts` says what differs — two of the five recorded headlines (Politics, Business) go, the next two of the sample come, the description says two topics, and both of Georgia's old empty sentences (the owner's and the viewer's) become "No country news in the last 30 days". The sample Georgia headlines are now nine days old on any day (they had a fixed date, which leaves the 30-day window on 29 December), so the record's stored times are no longer compared; a check that each is within 30 days stands instead. Two older assertions of the page's wording follow it: `web/e2e/georgia.spec.ts` and `web/tests/pension-fund-out.test.tsx`. The page reads 200 headlines instead of 40, the same read News → Georgia makes.
- 2026-12-25 — page order, the owner's word: the news block stands below all the data and above the sources, its look unchanged; there is no "More data" fold. The owner's words are in the deviations of [[PLAN-0005-menu-and-page-order]].
- 2026-12-25 — T1: all twelve addresses answered; no source is left out. The Uzbek bank's releases address was asked twice, not once (the checking script stopped at its answer). Two surprises: the Uzbek bank's two feeds are RSS inside an XML namespace the job's reader refuses, and bne IntelliNews now answers in Atom. The wording of those three feeds' dates was not seen: the command that would have shown it was refused by the project's guard and was not repeated in another form. The first live run shows it.
- 2026-12-25 — T2: the migration is `20261225000700_spec0018_country_news.sql` (numbers 000400 to 000600 are kept for PLAN-0010, PLAN-0008 and PLAN-0012, so it merges after them). In three rows of §2 "Terms not found" reads "Terms not found on 2026-12-22": section 5 of [[economy-central-asia-caucasus-sources]] records that a rules page of Kursiv Media was found on 2026-12-25. Nothing else differs from §2, and no flag.
- 2026-12-25 — T4: the country outlets are read as News → Investing's are (main changed after this plan was written, #210): https on the outlet's own site only, a size limit, 60 seconds an outlet and 75 seconds for all, and an item whose link is on another site is dropped and counted in the log line. So no country feed can take a regulator's row.
- 2026-12-25 — T4: "the existing feed tests stay as they are" could not hold for three assertions that list every source of the run in order (`tests/test_google_news_store.py`, `tests/test_investing_feeds_parse.py`, `tests/test_investing_feeds_hostile.py`): the eleven ids are added at the end, and the stand-in database knows the new statement; nothing is taken out. `tests/test_feeds_run_unchanged.py` leaves the eleven ids out of its comparison; its record is untouched. A second record, of every source with Investing's included, was made from the code before the change and committed first (`tests/test_feeds_run_unchanged_country.py`).
- 2026-12-28 — boxes ticked after the fact, each with its proof on `main` (the owner's order of the day, D-730): T2 — #217 (d85e5c5), eight sources after the owner's cut; T6 and T7 — #243 (b81798a). Left open: T5 (merged, #218; which outlets stored nothing is not written down), T8 (the owner's look).
- 2026-12-25 — three outlets left out, the owner's words: "Country news: leave out APA, RFE/RL and Azatutyun. Take them out of the reader and also out of the migration before it is merged, with their tests and the plan's deviation line. Do not look for another way to read them." So eight outlets are read, not eleven, and one of them (Eurasianet) is shareable; wherever this plan says 11 sources, 12 addresses or names those three, read it so. The same day, after the review: Kursiv Media's row carries its rules page and its words ("strictly for personal and non-commercial purposes") instead of "Terms not found"; it stays owner only.
- 2026-12-26 — **the owner's order "New design for the whole site" changes the look and the place of this plan's news block** ([the order, word for word](../../design/OWNER-ORDER-2026-12-26.md); "Record it there and in the plans that rely on them."): "COUNTRY PAGES, one template … Then the rest of the data in the same cards, then news, then sources." and "Every block is a card: card fill, 1 px line on all four sides, radius 14, padding 20-22 px, no shadow. … Rows inside a card are parted by a 1 px line." So the news still stands below the data and above the sources, now as a card of the new look (the line of 2026-12-25 above said "its look unchanged"; the order of 2026-12-26 is the later word). The feeds, the rule, what is stored and who sees it are not changed. The template is rebuilt in the order's pull request 2 (the three are tasks D-179, D-180 and D-181 in `tasks/todo.md`). SPEC-0018 was reopened the same day (REQ-1801) and waits for the owner's approval. No box of this plan is ticked or unticked by this line.
