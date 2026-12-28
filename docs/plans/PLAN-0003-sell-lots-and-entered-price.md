---
id: PLAN-0003
type: plan
title: Sell lots and the entered price — build plan for SPEC-0015 (database and ingest, backfill, calculations, Sell form), with the "Show on Today" flag
status: approved
created: 2026-12-20
updated: 2026-12-20
spec: "[[SPEC-0015-sell-lots-and-entered-price]]"
adrs:
  - "[[ADR-0105-sales-table-and-raw-close-storage]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0103-scheduler-supabase-pg-cron]]"
  - "[[ADR-0104-cross-request-data-cache]]"
  - "[[ADR-0100-stack-and-hosting]]"
---

# PLAN-0003: Sell lots and the entered price

## 1. Approach

The work is built in the order the owner set on 2026-12-20: **(1) the database and the ingest job, (2) the backfill,
(3) the calculations, (4) the Sell form.** Each phase stands on the one before it: the form needs the calculations,
the calculations need the raw closes and splits the backfill loads, and the backfill needs the new tables and the new
download. The data model is the one [[ADR-0105-sales-table-and-raw-close-storage]] decided: a table `portfolio.sales`
with a holding check that runs at the end of the transaction, and an append-only table `markets.price_basis` (raw
close, split ratio, dividend) beside the adjusted closes. Access follows [[ADR-0101-data-and-access-model]] and
[[ADR-0102-portfolio-records-and-dispatch-token]] unchanged.

Before anything is built on the holding check, **task T1 proves one thing ADR-0105 lists as not verified**: that an
error raised by a check at the end of a transaction reaches the site with its own sentence ("You hold 20 on that
date"), not as a generic failure. If it does not, the plan stops there (see T1).

Every hand-worked case of the spec becomes a named test (§2.6, 20 cases, 20 tests). One more thing rides with the
Sell migrations at the owner's request (2026-12-20): a "Show on Today" flag on a portfolio. It is outside SPEC-0015
and changes what the approved SPEC-0016 says; it is recorded as a deviation at the end of this plan.

**Pull requests.** PR-0: T1 (the proof). PR-A: T2–T4 (both migrations and their database tests) — merged in T5.
PR-B: T6–T11 (ingest) — merged in T12. PR-C: T14–T24 (calculations and the site, one branch) — merged in T25. PR-C's
tasks use fixtures only, so they may be written while PR-A and PR-B wait, but PR-C is merged only after the backfill
(T13) is checked: without stored raw closes every lot would read "adjusted basis unavailable".

**Words used below.** *Migration*: a file that changes the live database's tables; the `migrate` workflow applies it
by itself the moment its pull request is merged to main, and a merge cannot be taken back by `git revert` alone.
*Backfill*: a one-time run of the ingest job that loads the raw close, split and dividend history. *Data API*: the
web address the site uses to read and write the database. **OWNER PRESENT** marks a step that is done only while the
owner is at the keyboard.

**What is taken as fact and what is not.** Nothing in `docs/domain/` describes how the data API reports a database
error, which error codes it passes on, or whether the test database in CI can serve the data API (today CI starts it
without that part: `.github/workflows/gates.yml` excludes `postgrest` and `kong`). All of this is **to be proven by
T1**. Whether FMP has a free non-adjusted price endpoint is **to be proven by T6**. Bytes per stored row are **to be
measured by T11**, the live database's size by T13.

## 2. Tasks

One task is one commit (a merge or a run is one step). Every code task writes its failing test first. "CI `gates`"
means the pull request's `gates` check, where the database tests really run; on a laptop they are skipped, and a
skipped test proves nothing, so the verify line says where it must be seen passing.

### 2.1 Phase 0 — the proof (PR-0)

- [x] T1 — **Proof: a check at the end of the transaction reaches the site with its own text.** Nothing else is built until it is green. Three links, each a test: (a) database — `tests/db/test_deferred_check_text.py::test_a_check_at_commit_fails_the_commit_with_its_own_text`: a throwaway table with a check that fires at commit (a constraint trigger, `deferrable initially deferred`, raising "You hold 20 on that date" with an error code of our own; proposed `PF001`, fixed by this task); the insert is accepted, the commit fails with exactly that sentence and code, no row is stored. (b) data API — same file, `::test_the_data_api_returns_the_checks_text_and_code`: the same insert sent through the local data API as a signed-in owner is refused, the answer's `message` is the sentence and its `code` is the code, no row is stored, and the answer equals the committed file `web/tests/fixtures/deferred-check-error.json` (so the site's tests can never drift from what the data API really sends). This needs the data API in CI's test database: `.github/workflows/gates.yml` stops excluding it — how it is reached there is found out in this task. (c) the site's boundary — `web/tests/check-message.test.ts`: the site's own database client, given that recorded answer, yields the sentence, and the new function `checkMessage` in `web/lib/check-message.ts` returns it for our code and the generic "Sorry" text for every other error (no internal database text is ever shown); and `web/e2e/portfolio.spec.ts` "a refused change shows the database's own sentence": the fake data API answers a lot edit with the recorded answer and the form shows "You hold 20 on that date" through the existing `updateLot` server action. **The owner can see it:** the screenshot of that form. **If the text does NOT arrive** (link b fails: a generic message, no message, a wrong status, or the row is stored): stop; no task from T2 on starts. The agent writes a dated line under `## გადახრები`, tells the owner in plain words what arrived instead, and asks. ADR-0105 names one fallback as part of its own decision — the check at the end of the statement, with an explicit rule for a deleted portfolio or account; T1 may measure whether that form delivers the text, but it is used only after the owner's yes. Anything else (a write function, a check in the site's code only, another error channel) is a new ADR that supersedes ADR-0105 decision 2 — it is not designed around silently. (REQ-1501, AC-1505; ADR-0105 "not verified") — verify: CI `gates` on PR-0 shows the two database tests passed, not skipped; `npm --prefix web run test -- check-message`; `bash scripts/e2e.sh`

### 2.2 Phase 1 — database and ingest (PR-A, then PR-B)

- [x] T2 — Migration `supabase/migrations/20261222000100_spec0015_sales_and_price_basis.sql`, part one: `portfolio.sales` with its owner-only policy and grants; `markets.price_basis`, its view `price_basis_latest`, policies, grants and append-only triggers; the nullable column `kind` on `core.job_runs` (ADR-0105 decisions 1, 3, 5). With it the down script `supabase/down/20261222000100_spec0015_sales_and_price_basis.down.sql` (a new folder: the `migrate` workflow never reads it). Tests: `tests/db/test_portfolio_access.py` — one assertion per role and operation on `portfolio.sales` (owner, another owner, viewer, anon, `ingest_writer`, `ai_reader`); `tests/db/test_access.py` — the role table, the append-only test and the catalog test extended to `markets.price_basis`, and a viewer reads no price-basis row of an owner-only ticker; `tests/db/test_sales_migration.py::test_lots_are_unchanged_by_the_migration_and_by_its_down_script` — lot count and checksums equal before, after the down script and after applying the migration again. No existing row is moved or changed. (REQ-1501, REQ-1502, AC-1506, AC-1507, M-003) — verify: CI `gates` on PR-A, the named tests passed; the `migrate` check on PR-A (a dry run) lists exactly the new files
- [x] T3 — The holding check, in the same migration file (not yet merged): the function `portfolio.held_on`, closed to every role, and the trigger on `portfolio.sales` (insert, update, delete) and `portfolio.lots` (update, delete), with the per-key lock, raising with T1's code. Tests in `tests/db/test_portfolio_access.py`: H10, H17, H18 of §2.6; a sale before the first buy; an edit or delete of a buy under a later sale; two sales of 10 on one day against 15; buy 20, sell 20; a buy or a sale moved to another portfolio or symbol; two connections at once — exactly one sale stored; deleting a portfolio, and an account, that hold lots and sales succeeds; a ticker with no split data, and a buy older than the stored price-basis rows, are refused with "split data for this ticker is not loaded yet"; the check counts on calendar dates (a Sunday sale); `/rpc/held_on` is refused for every role. (REQ-1501, REQ-1512, REQ-1516, AC-1505, AC-1510, AC-1513, AC-1519) — verify: CI `gates` on PR-A, every named test passed
- [x] T4 — Migration `supabase/migrations/20261222000200_today_portfolio_flag.sql` and its down script `supabase/down/20261222000200_today_portfolio_flag.down.sql`: a column `show_on_today` (true or false, false for every existing portfolio) on `portfolio.portfolios`, with a rule that at most one portfolio per account is flagged, and one function that moves the flag in a single step. The existing owner-only policy covers it; no new reader. Test `tests/db/test_today_flag.py`: a second flagged portfolio of the same account is refused; two accounts each flag one; moving the flag leaves exactly one; nobody but the owner reads or sets it; the down script removes the column and leaves every portfolio row. (owner, 2026-12-20 — deviation from SPEC-0016, see `## გადახრები`) — verify: CI `gates` on PR-A, `tests/db/test_today_flag.py` passed
- [x] T5 — **OWNER PRESENT — migration merge.** Merge PR-A (both migrations in one merge) once `gates` and the `migrate` dry run are green; watch the `migrate` run on main to its end; its migration list shows both new files as applied. If the run fails: stop, no further merge, report to the owner. After it, nothing on the site changes yet: both new tables are empty and no page reads them. (REQ-1502) — verify: `gh run watch` on the `migrate` run of the merge commit ends in success
- [ ] T6 — The FMP fact (L-012): read FMP's own documentation for a non-adjusted historical price endpoint, whether the free plan serves it and what it returns; record it, dated and with its link, in a new domain file `docs/domain/fmp.md`. This plan does not use the endpoint: SPY keeps no raw close and its lots read "adjusted basis unavailable" (REQ-1516) unless the owner decides otherwise (§7, question 2). (REQ-1513, spec §9) — verify: `bash .claude/hooks/py.sh tools/context_graph.py check docs/domain/fmp.md`
- [x] T7 — The Yahoo download and its parser in `ingest/prices.py`: ask with `auto_adjust=False, actions=True`; from one answer take the adjusted close (`Adj Close`), the raw close as quoted on the day (`Close` × the product of later split ratios), the split ratio per ex-date (1 elsewhere), the dividend per ex-date (0 elsewhere); a dividend or split on a day without a close goes to the next day that has one; pence-quoted tickers divided by 100 as before. Tests in `tests/test_prices.py` on a fixture frame: H19, a reverse split (ratio 0.5), a dividend day, a pence ticker, an answer without `Close` refused. (REQ-1513, AC-1514) — verify: `"$(bash scripts/venv_python.sh)" -m pytest tests/test_prices.py -q`
- [x] T8 — The job stores both tables or neither (`ingest/job.py`): for one ticker in one run the adjusted closes and the price-basis rows are written in one transaction under one run id; raw close, split and dividend compared exactly; an already stored adjusted close of a Yahoo price series gets a new row only beyond ADR-0105's tolerance; the window starts 30 days back or at the latest stored date, whichever is earlier; an answer lacking raw close, splits or dividends for a date that had them stores nothing for that ticker and the run is recorded as failed. Tests `tests/db/test_price_basis_job.py` with a fake download: the tolerance cases of ADR-0105 (0.0002 % no row, 0.002 % one row, 0.5000 → 0.5001 no row, → 0.5002 one row, a FRED value keeps the exact rule), a new date always stored, the incomplete answer, 45 days without a run. (REQ-1514 b and c, AC-1515) — verify: CI `gates` on PR-B, `tests/db/test_price_basis_job.py` passed
- [x] T9 — Restatement and the weekly full check: a dividend or split in the window that is not stored yet (a new ex-date or a changed amount) makes exactly one full-history download for that ticker, stored in the same transaction as the row that carries it; if it fails nothing is stored and the next run tries again; once in 7 days a prices run compares every Yahoo price series' full history, recorded as its own run (`kind`), and a check that failed for any ticker runs again the next day. Tests in `tests/db/test_price_basis_job.py`, the fake download counting its calls: no new ex-date → the window only; a new dividend, a new split → one full download; a dividend 20 days late caught by the window, 40 days late caught only by the weekly check; a restated history stored as a new vintage while the raw closes are not rewritten and the ratio read for an old date is the new one. (REQ-1514 b and c, AC-1515) — verify: CI `gates` on PR-B, the named tests passed
- [x] T10 — The count lines and private tickers: for a public ticker the run prints "raw closes stored: N, splits stored: M"; for owner-only tickers it prints one total and writes the per-ticker counts to the run's record in `core.job_runs`; a run that restates a private ticker prints no per-ticker line. Tests in `tests/test_ingest_tickers.py`. (REQ-1514 a, AC-1514, M-005) — verify: `"$(bash scripts/venv_python.sh)" -m pytest tests/test_ingest_tickers.py -q`
- [ ] T11 — The backfill mode: `python -m ingest --basis-backfill` and a new true/false input `basis_backfill` on `.github/workflows/ingest.yml`'s manual start (no ticker is sent; the existing `backfill` input of SPEC-0005 and what the site sends stay as they are). One full-history download per Yahoo price series over the dates the job keeps for it, one transaction per ticker, inserts only, a run record. Tests in `tests/db/test_price_basis_job.py`: run twice — every stored date has a raw close and split ratio, the second run writes nothing (also for prices under 10), the adjusted closes within the tolerance are unchanged. The same task measures the real bytes per row of both tables in the CI database and writes the figure into the pull request and into [[supabase-free-plan]] (dated), replacing ADR-0105's estimate of 150. (REQ-1514 a, AC-1515, M-005) — verify: CI `gates` on PR-B, the named tests passed; the measured figure is in the PR text
- [ ] T12 — Merge PR-B (no migration in it; the owner need not be present) only after T5's `migrate` run succeeded — the new job writes to `markets.price_basis`. Then once, by hand (L-009): start the `ingest` workflow with `part=prices` from GitHub Actions and read its log — one public ticker shows "raw closes stored: N, splits stored: M" for the recent window, no owner-only ticker is named, the run is green. If it is red: revert PR-B (the tables stay, empty or partly filled, and harm nothing). (AC-1514) — verify: `gh run watch` on that run ends in success; the log line is quoted in `progress.md`

### 2.3 Phase 2 — the backfill

- [ ] T13 — **OWNER PRESENT — starting the backfill.** It cannot be taken back: the restated adjusted closes it stores are new rows in an append-only table (ADR-0105 expects one new row for nearly every stored date of every dividend-paying ticker, about 30 MB in all, estimated). Steps: (1) the owner reads the database size in the Supabase dashboard (the agent has no access to it) and it is noted; (2) the `ingest` workflow is started with `basis_backfill` ticked; (3) the run is watched to its end; (4) for each public ticker the log's N is compared with the count of stored adjusted dates of that ticker, and for owner-only tickers the owner compares the counts in the run's record — the count query is given to the owner as one line to paste in the SQL editor; (5) the backfill is started a second time and must write nothing; (6) the owner reads the database size again; both figures and the measured growth go into [[supabase-free-plan]] and `progress.md`. If the run fails for a ticker, that ticker has nothing stored from this run (one transaction per ticker) and the run is repeated; nothing needs cleaning. (REQ-1514 a, AC-1515, M-005) — verify: both runs green; second run's log shows 0 rows written; N equals the adjusted date count for every public ticker

### 2.4 Phase 3 — the calculations (PR-C, first half)

All unit tests of this phase live in one new file, `web/tests/sell-lots.test.ts` (the spec's "new file for this
spec"). Run one case with `npm --prefix web run test -- sell-lots -t "H01"`.

- [x] T14 — One conversion function for both tabs, new file `web/lib/wm/basis.ts`: adjusted price = entered price × adjusted close ÷ raw close of the landing date; adjusted quantity = entered quantity × S(d); S(d) from the stored split ratios (an entry on the ex-date has S = 1); the quantity held on a date in that date's shares — the same rule as the database function, for the form; an entry without a stored raw close, or with split data that does not reach back to it, is returned as "adjusted basis unavailable" and never as ratio 1. Tests: H16; no raw close → unavailable, no number; a reverse split. (REQ-1515, REQ-1516, AC-1516, AC-1519) — verify: `npm --prefix web run test -- sell-lots`
- [x] T15 — The loader (`web/lib/load-portfolio.ts`) reads, for the selected portfolio, its sales, the split rows (`split_ratio <> 1`) of its symbols, each symbol's earliest price-basis date, and the raw close of only the dates lots and sales land on — as the signed-in owner, through `ownerOnly()` where it is kept between requests (the REVIEW.md invariant of [[ADR-0104-cross-request-data-cache]]). The fake data API (`web/e2e/fake-supabase.ts`) gets `portfolio.sales` and `markets.price_basis` with a demo portfolio that holds the spec's dividend lot, split lot and one sale. Tests: a loader test against the fake's answers; a viewer's request reads none of it. (REQ-1503, REQ-1515, spec §7 security) — verify: `npm --prefix web run test`; `bash scripts/e2e.sh`
- [x] T16 — The book (`web/lib/wm/performance.ts`, `buildBook` and `twrDaily`): sales enter as outflows on the adjusted basis at the first stored close on or after their date; inflow and outflow are carried separately; a day with a flow is kept even when nothing is held at its end; the first day after a day with nothing held returns V / F − 1; a buy's flow is the adjusted quantity × the adjusted entered price; a sale after the last stored close is left out and listed as "sale pending". Tests: H01, H08; a Sunday sale lands on Monday; a pending sale leaves the holding unchanged; a buy and a full sale on one day keep their flows; a sale's sign flipped turns H01 red. (REQ-1505, REQ-1508 a and b, REQ-1511 items 1, 2, 7, REQ-1512, REQ-1515, AC-1501, AC-1510, AC-1512, M-001, M-004) — verify: `npm --prefix web run test -- sell-lots`
- [x] T17 — Period performance (`periodPerformance`, `contributionsByYear`): MWR takes every nonzero flow (a sale positive for the investor, a buy negative); money put in = inflows after the start, money taken out = outflows, gain = end value − start value − put in + taken out; a "taken out by year" beside "put in by year"; a rate outside the solver's bound is "—". Tests: H02, H04, H05. (REQ-1506, REQ-1508, REQ-1511 items 3, 4, 5, AC-1501, AC-1503a, AC-1503b, M-001, M-002) — verify: `npm --prefix web run test -- sell-lots`
- [x] T18 — FIFO and the money lines, new file `web/lib/wm/fifo.ts`, used by Portfolios and Analytics alike: a sale consumes the oldest buys first, on adjusted quantities and prices; per sale and per holding the five figures of REQ-1517 (cost paid, market value or proceeds, price gain, "Dividends and adjustments (approx.)", total gain or realised) and the label function ("Total return, dividends reinvested"); holdings after sales and closed positions. Tests: H03, H07, H09, H11, H12, H13; realised + unrealised equals the book's gain since inception. (REQ-1503, REQ-1504, REQ-1517, AC-1502, AC-1511, AC-1513, AC-1517, AC-1518, AC-1520, M-001, M-004) — verify: `npm --prefix web run test -- sell-lots`
- [x] T19 — Currency (`web/lib/multi-currency.ts`): a sale's proceeds at the rate in force on its own date, the matched cost at each lot's buy-date rate; realised split into price return and FX return; a sale dated before the first stored rate has no USD value. Tests: H14, H15; a day without a published rate uses the rate in force; a date before the first rate is refused. (REQ-1503, REQ-1509, AC-1508) — verify: `npm --prefix web run test -- sell-lots`
- [x] T20 — Contributions and Brinson (`web/lib/wm/attribution.ts`, `web/lib/wm/batch2.ts`): weights from the remaining holdings; a sold holding contributes up to its sale date and nothing after; the sale's own gap counts on the sale date; per-key flows are signed and a key sold in full keeps value 0; effects add up to the active return. Tests: H06 (residual 0 to 1e-9). (REQ-1507, REQ-1511 item 6, AC-1504) — verify: `npm --prefix web run test -- sell-lots`

### 2.5 Phase 4 — the Sell form and the pages (PR-C, second half)

Test ids fixed here (AC-1509, AC-1517): `sell-form`, `sale-held-qty`, `sale-error`, `sales-list`, `sale-row`,
`sale-pending`, `closed-positions`, `holding-sell`, `holding-cost-paid`, `holding-market-value`,
`holding-price-gain`, `holding-adjustments`, `holding-total-gain`, `holding-return-label`, `basis-unavailable`,
`today-flag`.

- [x] T21 — The Portfolios tab reads the new calculations (`web/app/portfolio/portfolios/HoldingsTable.tsx`, `page.tsx`): quantity held today in today's shares with "bought 10 at 200" in the row's detail; the five money lines and the return label; the note that the adjustment line is not cash dividends and the total gain is not cash received; "Adjusted cost" appears nowhere; a "Closed positions" block; "—" and "adjusted basis unavailable" for a lot without a raw close. Tests in `web/e2e/portfolio.spec.ts` on the demo portfolio: H20; the split lot shows 20 shares and +5.00 %; a lot without a raw close shows the note. **The owner can see it:** the screenshots at 375 px and 1440 px, light and dark. (REQ-1504, REQ-1508 c, REQ-1516, REQ-1517, AC-1502, AC-1503a, AC-1504, AC-1512, AC-1516, AC-1517, M-002) — verify: `bash scripts/e2e.sh`
- [x] T22 — The Sell form (`web/app/portfolio/portfolios/SellForm.tsx`, `web/lib/sale-input.ts`, actions `addSale`, `updateSale`, `deleteSale` in `web/app/portfolio/actions.ts`): symbol (a held one), quantity, sale price in the instrument's currency (labelled), sale date; the quantity held on the chosen date, in that date's shares; a "Sell" button on each holding row that opens the form pre-filled with the symbol and the quantity held today; a "Sales" list with the money lines per row, edit and delete; the pending-sale note. Every refusal of the database check is shown with its own sentence through `checkMessage` (T1) — also when a lot is edited or deleted under a later sale (`updateLot`, `deleteLot`). Input tests in `web/tests/sale-input.test.ts`; `web/e2e/portfolio.spec.ts`: an oversized sale shows "You hold N on that date" and the Sales list is unchanged; a saved sale appears with its realised figure; the pre-fill; screenshots at 375 px and 1440 px, light and dark. (REQ-1509, REQ-1510, REQ-1512, REQ-1517, AC-1505, AC-1509, AC-1510, AC-1513, AC-1519) — verify: `npm --prefix web run test -- sale-input`; `bash scripts/e2e.sh`
- [x] T23 — Analytics (`web/app/portfolio/analytics/Performance.tsx`, `MethodologyText.tsx`, `web/lib/load-portfolio.ts` → `loadAnalyticsInputs`): the performance table shows money taken out and loses the "withdrawals are 0" note; money figures are cost-paid based with the adjustment as its own line; every return percentage carries "dividends reinvested"; lots left out are listed as "adjusted basis unavailable", sales not yet applied as "sale pending"; the methodology drawer states the sale flow convention, FIFO and the adjusted basis. Tests: `web/e2e/analytics-tabs.spec.ts` — the demo portfolio's since-inception TWR equals the Portfolios return of the same single lot; the labels; the notes. (REQ-1506, REQ-1516, REQ-1517, spec §7 method note, AC-1501, AC-1503a, AC-1511, AC-1516, AC-1517, M-002) — verify: `bash scripts/e2e.sh`
- [x] T24 — "Show on Today" (owner, 2026-12-20): a control on the Portfolios tab (`PortfolioBar.tsx`) flags the open portfolio or clears the flag; the Today page (`web/app/page.tsx`, `web/lib/load-today.ts`) shows the day change of the flagged portfolio; with none flagged the portfolio block is left out and the Digest takes the full width. A viewer still sees no portfolio block. Tests in `web/e2e/today.spec.ts`: flagged → the block shows that portfolio's figure, equal to the Portfolios page's; none flagged → no `today-portfolio`, and the digest block spans the row; `web/tests/today.test.ts` for the choice. (owner, 2026-12-20 — deviation from SPEC-0016 REQ-1631 / AC-1631, see `## გადახრები`) — verify: `bash scripts/e2e.sh`; `npm --prefix web run test -- today`
- [ ] T25 — Merge PR-C after T13 is checked and every gate is green (no migration in it). The pull request carries the change note the spec asks for: returns of old dividend-paying lots go up, split lots return to normal, Analytics numbers change with the entered-price rule. Then the `verifier` subagent, and the owner's look on the live site, phone included: one sale entered, an oversized sale refused with its sentence, Portfolios and Analytics showing the same return for a lot, the Today flag set. The owner's first real sale is also the first time the live data API delivers the check's sentence (§5, not verified until live). (AC-1509; every AC's "what you will see") — verify: `verifier` → `VERDICT: pass`; the owner's word

### 2.6 The spec's hand-worked cases as named tests

Every example, table and scenario the spec computes by hand: **20 cases, 20 named tests.** A test's name starts with
its case id, so one command finds it. Files: `sell-lots` = `web/tests/sell-lots.test.ts`; `access` =
`tests/db/test_portfolio_access.py`; `prices` = `tests/test_prices.py`; `e2e` = `web/e2e/portfolio.spec.ts`.

| Case | What the spec works out by hand | From | Test name | File | Task |
|---|---|---|---|---|---|
| H01 | Main example, the four-day table: values 1 000 / 1 100 / 666 / 690, flow −448, daily returns +10.0000 %, +1.2727 %, +3.6036 %, TWR +15.414 % | §5 table, AC-1501 | `H01 main example: values, flows and TWR +15.414 %` | sell-lots | T16 |
| H02 | Main example, money: MWR flows −1 000 / +448 / +690, put in 1 000, taken out 448, gain +138, the rate shown as "—" | §5, AC-1501 | `H02 main example: flows −1000 / +448 / +690, taken out 448, gain 138, rate is a dash` | sell-lots | T17 |
| H03 | Main example, P&L: realised 4 × (112 − 100) = +48, unrealised +90, sum 138 = the gain; Closed positions empty | §5, AC-1502 | `H03 main example: realised +48, unrealised +90, sum 138` | sell-lots | T18 |
| H04 | Example A, a first lot entered at 98 (close 100, then 102): first return +2.0408 %, TWR +4.0816 %, flows −980 / +1 020, start 980, gain +40, Portfolios 102 / 98 − 1 the same | §5, §2 scenario 3, REQ-1508 a and c, AC-1503a | `H04 example A: first lot at 98 — +2.0408 %, TWR +4.0816 %, same on Portfolios` | sell-lots | T17 |
| H05 | Example B, a second lot of 5 at 104 (close 105): day return +3.4314 % (not +2.9412 %, the lot's gain adds 0.4902 points), TWR +7.6531 %, flows −980 / −520 / +1 575, gain +75, put in after the start 520 | §5, REQ-1508 b, AC-1503b | `H05 example B: second lot at 104 — +3.4314 %, TWR +7.6531 %, gain 75` | sell-lots | T17 |
| H06 | Full sale, two holdings: values 1 500 / 1 600 / 500 / 500, F = −1 120, returns +6.6667 %, +1.25 %, 0, TWR +8.0 %, A's contributions 6.6667 % / 1.25 % / 0, B's 0, flows −1 500 / +1 120 / +500, realised +120, Brinson residual 0 | §5, AC-1504 | `H06 full sale: TWR +8.0 %, A contributes nothing after its sale, Brinson adds up` | sell-lots | T20 |
| H07 | Dividend case: adjusted entry 85, adjusted cost 850, return +29.4118 %, gain +250, internal flows −850 / +1 100, day-d return 0 % (not −15 %); shown: cost paid 1 000, market value 1 100, price gain +100, adjustments +150, total gain +250; a ratio taken as 1 gives the false +10 % | §5, §2 scenario 8, REQ-1515, REQ-1517, AC-1511 | `H07 dividend case: +29.4118 %, 1000 / 1100 / +100 / +150 / +250, never +10 %` | sell-lots | T18 |
| H08 | Split case: adjusted quantity 20, adjusted entry 100, cost 2 000, value 2 100, return +5.0000 %, gain +100; without the quantity factor −47.5 % (and −50 % on day one) | §5, §2 scenario 7, REQ-1515 "20 shares at 100", AC-1512 | `H08 split case: 20 shares at 100, +5.0000 %, never −47.5 %` | sell-lots | T16 |
| H09 | Sale after the split, 5 at 105: proceeds 525, FIFO cost 500, realised +25, unrealised +75, sum 100, internal flows −2 000 / +525 / +1 575 | §5, AC-1513 | `H09 sale after the split: realised +25, unrealised +75, flows −2000 / +525 / +1575` | sell-lots | T18 |
| H10 | Sale after the split, the database check: 20 held on the sale date; 5 accepted, 20 accepted, 25 refused with "You hold 20 on that date" | §5, AC-1513 | `test_h10_after_the_split_5_and_20_pass_and_25_is_refused_you_hold_20` | access | T3 |
| H11 | Combined case: adjusted entry 90, quantity 20, adjusted cost 1 800 against cost paid 2 000, value 2 100, return +16.6667 %, day-d return 0 %; shown: price gain +100, adjustments +200, total gain +300; false numbers −47.5 % and −55 % | §5, AC-1518 | `H11 combined case: +16.6667 %, +100 / +200 / +300, never −47.5 % or −55 %` | sell-lots | T18 |
| H12 | Realised in the dividend case, sell 4 of 10 at 110: cost paid 400, proceeds 440, price gain +40, adjustment +60, realised +100 = 4 × (110 − 85); remaining 6: 660 / 600 / +60 / 90 / +150; 100 + 150 = 250 | §5, AC-1520 | `H12 dividend case, sell 4: 400 / 440 / +40 / +60 / +100, the rest +150` | sell-lots | T18 |
| H13 | The split-only sale as shown: cost paid 5 / 20 × 2 000 = 500, proceeds 525, price gain +25, adjustment 0, realised +25 | §5, AC-1520 | `H13 split case, sell 5 as shown: 500 / 525 / +25 / 0 / +25` | sell-lots | T18 |
| H14 | Euro share sold: bought 1.00 EUR at 1.10, sold 1.20 EUR at 1.20 — cost 1.10 USD, proceeds 1.44, realised +0.34; price +20 %, FX +9.09 %, USD +30.91 % | AC-1508 | `H14 euro share sold: 1.10 → 1.44, +0.34, +20 % price, +9.09 % FX, +30.91 % USD` | sell-lots | T19 |
| H15 | Euro share still held at today's rate 1.25: unrealised 1.25 − 1.10 = 0.15, the same as the Analytics gain since inception | AC-1508 | `H15 euro share held: unrealised 0.15 on both tabs` | sell-lots | T19 |
| H16 | The ex-date rule in code: 10 bought the day before x are 20 adjusted shares, 10 bought on x are 10; a sale of 4 dated before x counts as 8; held on x is 30; the Sell button pre-fills 30 | AC-1519, REQ-1501, REQ-1515 | `H16 ex-date rule: 20 and 10 shares, a sale of 4 before x is 8, held on x is 30` | sell-lots | T14 |
| H17 | The ex-date rule in the database: a sale of 30 on x accepted, 31 refused with "You hold 30 on that date" | AC-1519 | `test_h17_on_the_ex_date_30_pass_and_31_is_refused_you_hold_30` | access | T3 |
| H18 | REQ-1501's own example: 10 bought, a 2:1 split (20 held) — a sale of 15 accepted, a sale of 25 refused | REQ-1501 | `test_h18_ten_bought_before_a_2_for_1_split_15_pass_and_25_is_refused` | access | T3 |
| H19 | The download's arithmetic: a day whose frame `Close` is 100 before a 2:1 split is stored with raw close 200; ratio 2.0 on the ex-date, 1 elsewhere | AC-1514, REQ-1513 | `test_h19_a_frame_close_of_100_before_a_2_for_1_split_is_stored_as_raw_200` | prices | T7 |
| H20 | The dividend case as the owner reads it on the Portfolios row: Cost paid 1 000, Market value 1 100, Price gain +100, Dividends and adjustments (approx.) +150, Total gain +250, "+29.41 % Total return, dividends reinvested"; 850 nowhere on screen | AC-1517 | `H20 the dividend lot's row reads 1 000 / 1 100 / +100 / +150 / +250 and +29.41 %` | e2e | T21 |

Count check: H01–H20 are 20 cases; the "Test name" column has 20 different names; none is shared and none is empty.
The two false-number checks the spec asks for by name (a flipped sale sign in AC-1501, F taken at the close in
AC-1503b) are assertions inside H01 and H05.

### 2.7 Trace: every requirement and criterion has a task

| Requirement | Tasks | | Criterion | Tasks |
|---|---|---|---|---|
| REQ-1501 | T1, T2, T3 | | AC-1501 | T16, T17, T23 |
| REQ-1502 | T2, T5 | | AC-1502 | T18, T21 |
| REQ-1503 | T15, T18, T19 | | AC-1503a | T17, T21, T23 |
| REQ-1504 | T18, T21 | | AC-1503b | T17 |
| REQ-1505 | T16 | | AC-1504 | T20, T21 |
| REQ-1506 | T17, T23 | | AC-1505 | T1, T3, T22 |
| REQ-1507 | T20 | | AC-1506 | T2 |
| REQ-1508 | T16, T17, T21 | | AC-1507 | T2 |
| REQ-1509 | T19, T22 | | AC-1508 | T19 |
| REQ-1510 | T22 | | AC-1509 | T22, T25 |
| REQ-1511 | T16 (items 1, 2, 7), T17 (3, 4, 5), T20 (6) | | AC-1510 | T3, T16, T22 |
| REQ-1512 | T3, T16, T22 | | AC-1511 | T18, T23 |
| REQ-1513 | T6, T7 | | AC-1512 | T16, T21 |
| REQ-1514 | T8, T9, T10, T11, T13 | | AC-1513 | T3, T18, T22 |
| REQ-1515 | T14, T15, T16 | | AC-1514 | T7, T10, T12 |
| REQ-1516 | T3, T14, T21, T23 | | AC-1515 | T8, T9, T11, T13 |
| REQ-1517 | T18, T21, T22, T23 | | AC-1516 | T14, T21, T23 |
| | | | AC-1517 | T18, T21, T23 |
| | | | AC-1518 | T18 |
| | | | AC-1519 | T3, T14, T22 |
| | | | AC-1520 | T18 |

Checked against the spec's lists: 17 requirements (REQ-1501 to REQ-1517) and 21 criteria (AC-1501, AC-1502,
AC-1503a, AC-1503b, AC-1504 to AC-1520) — each has at least one task. Measures: M-001 → T16–T18; M-002 → T17, T21,
T23; M-003 → T2; M-004 → T16, T18; M-005 → T10, T11, T13. T4 and T24 trace to the owner's requirement of 2026-12-20,
not to SPEC-0015.

### 2.8 Steps that need the owner present

| Step | Why the owner must be there | What the owner does |
|---|---|---|
| T5 — merging PR-A (both migrations) | the `migrate` workflow changes the live database the moment the merge lands | says yes to the merge; is there while the `migrate` run finishes |
| T13 — starting the backfill | it writes restated closes that cannot be removed again, and the database size must be read before and after | reads the size in the Supabase dashboard twice; says yes to the start; pastes one count query for the private tickers |

No other step changes the live database's shape. A rollback of a migration (§5) is itself a migration merge, so it
too is done with the owner present. Two more moments need the owner, though not at a fixed time: a yes or no if T1's
text does not arrive, and the look at the finished pages in T25.

## 3. Gates, tests and evals

- Must be green before every merge: `bash .claude/hooks/py.sh tools/gates/gate.py` (graph, json, toml, python,
  shell, eol, secrets, instructions, tasks, budget, lint, unit, e2e) and CI `gates`, where the database tests run;
  on a pull request with a migration also the `migrate` dry run. The page JavaScript budget in the `e2e` gate is not
  raised by this plan: if the Sell form does not fit, that is a question to the owner, not a new number.
- Added: unit, database and browser tests only — the named tests of §2 and §2.6. No new gate, so no new drill case.
  T1 changes what CI's test database starts (the data API); if that proves impossible in CI, T1 stops and reports, as
  it does when the text does not arrive.
- No install is needed by any task as far as the code read shows; if one turns out to be needed, the task stops and
  asks first.

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]], stage I): Sonnet 5.5 writes the code, Opus 5.5 checks it, at
most 2 rounds per task — only if `orchestration/config.toml` has `enabled = true`. Whether or not it is, the holding
check (T3) and the money functions (T16–T20) get the `critic-correctness` lens, and T2–T4 the `critic-security` lens,
before their pull request is merged; a background subagent stops at 90 minutes (P-013).

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| The check's text does not reach the site | T1 proves it before anything is built on it | nothing to undo: T1 adds tests and one helper; the plan stops and the owner decides |
| A migration fails on the live database, or must be undone | the dry run on the pull request; the up-and-down test of T2 and T4 | **Phase 1, database:** the text of the down script is merged as a new, later migration (the `migrate` workflow only goes forward; never from a laptop), owner present. It drops `portfolio.sales`, `markets.price_basis`, the `kind` column, the flag column. No lot and no adjusted close is touched (AC-1507). Sales entered by then are lost with the table, and so are backfilled raw closes (the backfill can load those again) |
| The new download breaks the daily run | T12's real run right after the merge; "both tables or neither" per ticker | **Phase 1, ingest:** `git revert` of PR-B; the job is the old one again; rows already in `markets.price_basis` stay and harm nothing |
| The backfill stops half-way, or stores too much | one transaction per ticker; the second run writes nothing; bytes per row measured in T11 before it starts | **Phase 2:** stop it by cancelling the run in GitHub Actions. State it leaves: every ticker finished before the stop is complete in both tables, the ticker in flight has nothing from this run, the rest are untouched; starting it again continues safely. What cannot be undone: restated adjusted closes already stored are new rows of an append-only table and stay (they are the source's newer figures; charts read the newest) |
| Storage grows faster than ADR-0105's estimate (about 70 MB a year of 500 MB) | measured in T11 and T13, recorded in [[supabase-free-plan]] | a new ADR ("adjustment factors, not restated closes"), as ADR-0105 says — not a change inside this plan |
| A calculation is wrong | the 20 hand-worked cases; `critic-correctness` | **Phase 3 and 4:** `git revert` of PR-C; the pages and numbers are last week's again; stored sales stay in their table, unread |
| Returns the owner sees change (old dividend lots up, split lots back to normal) | the change note in PR-C; the hand cases show why | — (it is the purpose) |
| SPY (FMP) has no raw close | "adjusted basis unavailable" is shown, never a guess; T6 records the fact | — |
| The Today block disappears after PR-C until a portfolio is flagged | said to the owner before T25; one click on the Portfolios tab brings it back | `git revert` of PR-C; the column stays, unread |
| The owner cannot delete or shrink a buy that a later sale depends on | the form shows the check's sentence naming why | — (ADR-0105 consequence) |

**Not verified until live** — said plainly, each with the step that settles it:

- that the hosted data API delivers the check's sentence exactly as the local one in CI does (T1 proves the local
  one; the first refused sale on the live site in T25 settles it);
- the real Yahoo answer in the new download mode, on every ticker (T12 for one run, T13 for the whole history);
- the backfill's duration, the number of rows it restates and the storage it takes (T13);
- the weekly full check and a real restatement after a real dividend (seen in the run records in the weeks after;
  M-005 "weekly at stage 6");
- two saves at the same moment against the live database through its connection pooler (T3 proves it on the CI
  database with two direct connections);
- the forms on the owner's own phone (T25);
- FMP's endpoint, until T6 has read the source.

## 6. Done when

Every task is ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has seen the result with their own eyes.

## 7. Open questions for the owner

1. **The Today block after the migration.** No portfolio is flagged at first, so once PR-C is live the portfolio
   block is hidden until you tick "Show on Today" on one portfolio. The alternative is that the migration flags the
   portfolio Today shows now (the oldest one). The plan assumes the first: nothing flagged.
2. **SPY.** If T6 finds a free FMP endpoint with raw closes, should a later change use it? This plan does not; SPY
   lots read "adjusted basis unavailable".
3. **If T1's text does not arrive.** ADR-0105 calls the end-of-statement check "a detail of the same decision"; this
   plan still stops and asks you before using it. Say if you would rather it went ahead without asking.

## გადახრები

(Deviations — the heading stays in Georgian: the guard allows edits of an approved plan under it. Added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)

- 2026-12-20 — **Deviation from the approved [[SPEC-0016-design-batch-warm-desk]], REQ-1631 and AC-1631 (owner,
  2026-12-20).** What they say today: Today always has a portfolio block for the owner — "the portfolio's day
  change", which the code takes from the portfolio the Portfolios page opens first — and AC-1631 expects the owner to
  see "the five blocks of REQ-1631". What changes: the owner flags at most one portfolio per account as "Show on
  Today" (T4, T24); Today shows that portfolio's day change; with none flagged the portfolio block is left out and
  the Digest takes the full width, so the owner then sees four blocks. Unchanged: a viewer sees no portfolio block;
  every number equals the one on the page it links to; no new number and no new source. SPEC-0016 is approved and is
  not edited; this line is the record, and `web/e2e/today.spec.ts` is changed in T24 to test the new rule.
- 2026-12-20 — **The order of the phases is the owner's (2026-12-20): database and ingest, backfill, calculations,
  Sell form.** The `/feature-plan` skill asks for thin slices through every layer with something to open among the
  first three tasks; here the first pages change only in Phase 4. What the owner can look at earlier: T1's
  screenshot of the check's sentence in a form, T12's log line, T13's counts.
- 2026-12-20 — **The down script (REQ-1502) lives in a new folder `supabase/down/`.** The repository has had no down
  scripts so far and the `migrate` workflow only applies files forward; a rollback on the live database is therefore
  the down script's text merged as a new migration (§5).
- 2026-12-20 — **The owner's answer to §7 question 1 (owner, 2026-12-20, after approving the plan): nothing is
  flagged after the migration.** T4 stays as written — `show_on_today` is false for every existing portfolio — and
  the owner ticks a portfolio themselves. Until then Today has no portfolio block and the Digest takes the full
  width; the final report of T25 says so.
- 2026-12-20 — **The owner's answer to §7 question 2 (owner, 2026-12-20): a held ticker whose prices come from FMP
  is not left "adjusted basis unavailable" when Yahoo serves the same ticker.** This changes T6, T7, T11 and the SPY
  rows of §5 and §7: SPY and every other held ticker with an FMP price series are added to the Yahoo price-basis
  download — raw close, split ratio and dividend go to `markets.price_basis` from Yahoo (T7, and the backfill of T11
  and T13) — while their adjusted closes stay from the current source and are not rewritten. A ticker Yahoo does not
  serve stays "adjusted basis unavailable" (REQ-1516) and is listed by name in the pull request and in the final
  report. This is the "source verified by the plan" that [[ADR-0105-sales-table-and-raw-close-storage]] leaves open
  for SPY; the table needs no change. T6 still records what FMP's own documentation says, but no longer decides
  anything. Added to T7 because two sources now meet in one formula (adjusted close from FMP ÷ raw close from Yahoo):
  a test and a one-time measurement compare, for each such ticker, Yahoo's adjusted close with the stored FMP
  adjusted close on the stored dates; a ticker where they differ by more than ADR-0105's tolerance is reported to the
  owner with the size of the difference before its lots are shown on that basis — it is not used silently. Not
  verified until T7: that Yahoo serves each of these tickers and that the two sources' adjusted closes agree.
- 2026-12-20 — **The owner's answer to §7 question 3 (owner, 2026-12-20): if T1's text does not arrive with the
  end-of-transaction check, the end-of-statement form that ADR-0105 names may be used without asking — but only if T1
  proves that this form delivers the text** (the same three links: database, data API, the site's boundary), with
  ADR-0105's explicit rule for a deleted portfolio or account. This replaces T1's "it is used only after the owner's
  yes" for that one form. The agent records under this heading which form is in use and why, and tells the owner in
  the report. Anything beyond that form (a write function, a check in the site's code only, another error channel)
  still stops and asks, as T1 says.
- 2026-12-20 — **T1's result: the end-of-transaction form is in use; the fallback is not needed.** CI on PR #128
  ran the four tests of `tests/db/test_deferred_check_text.py` (358 Python tests passed, none skipped): the commit
  fails with the sentence and the code `PF001`, and the data API answers HTTP 400 with the same sentence and code;
  no row is stored. The end-of-statement form was measured too and also delivers the text, but is not used.
- 2026-12-20 — **Night batch: T2–T4, T6–T11 and T14–T24 are built on branches and not merged, so their boxes stay
  open** (a box is ticked with the commit that lands on main). PR-A is #131 (T2–T4), PR-B is #132 (T6–T11, built on
  PR-A's branch), PR-C is #133 (T14–T24). T5, T12, T13 and T25 are untouched.
- 2026-12-20 — **T9: the weekly full check is written but does not run.** ADR-0105 reads the time of the last
  successful full pass from `core.job_runs`; the job's role may only insert there (ADR-0101, tested in
  `tests/db/test_access.py`). Giving it a narrow read is a migration and a change to who may read what, so it
  waits for the owner's decision. Until then each daily run prints "weekly full check: not run". A new dividend or
  split still restates its ticker in the same run.
- 2026-12-20 — **T6: FMP's documentation could not be read (HTTP 403)**; `docs/domain/fmp.md` says so. No series is
  registered under FMP any more (SPY moved to Yahoo on 2026-11-29); what is FMP-priced is older stored rows. The
  comparison the owner's answer 2 asks for is the read-only command `python -m ingest --compare-fmp-adjusted`; it
  was not run (it needs the live database) and belongs to T12.
- 2026-12-20 — **T10: a successful price run's counts are written to `core.job_runs.error_text`**, the record's only
  free-text column; nothing on the site reads it.
- 2026-12-20 — **T23, from the correctness review of T16–T20 (one MEDIUM finding, fixed):** the monthly grid and the
  year returns now include the first day's gain of a lot entered away from that day's close (REQ-1508 a); example A
  reads +4.0816 % in its first month and year.
- 2026-12-21 — **D-095 (T9): the weekly full check is switched back on behind one database function — prepared, not merged.** Migration `20261223000100_d095_last_full_check.sql` adds `core.last_full_check()`: no argument, one `timestamptz` — when the newest successful full pass (kind `full-check` or `basis-backfill`) ended, NULL when there is none — granted to `ingest_writer` only; the job gets no read of the `core.job_runs` table, and asks the function instead. Where the function is missing or the call fails, the daily run prints "weekly full check: not run" with the reason and goes on. This is a narrow exception to ADR-0101's "the job only inserts into `core.job_runs`": the owner's yes at merge time is the decision.
- 2026-12-28 — **Boxes ticked after the fact, each with its proof on `main`** (the owner's order of the day, D-730): T2 to T5 — #131 (38e1382), the `migrate` run 50747675063; T7, T8, T10 — #132 (546aeb5); T9 — #132 and #139 (260d738); T14 to T24 — #133 (d28817a), every test H01 to H20 of §2.6 is in the repository. T24 was built as written and its Today block and tick were taken away later on purpose ([[SPEC-0023-today-home-page]] §10 A9). Left open because a part is missing: T6 (FMP's page refuses automatic reading), T11 and T13 (the measured sizes are not in the domain file), T12 (its run was red for another reason), T25 (no `verifier` pass, the owner's look).
- 2026-12-21 — **D-095 merged (PR #139) and applied:** the `migrate` run on main was green and applied exactly `20261223000100_d095_last_full_check`.
- 2026-12-21 — **A price-basis row is written only for a session that has ended (PR #141).** The second backfill of this day stored three raw closes for a Monday still open and one new version of an old date (2017-06-08). The rule now: a US ticker gets a day's row from 22:00 UTC, a London `.L` ticker from 17:30 UTC, any other ticker once the date is over in UTC (session ends as Yahoo showed them on 2026-12-21: New York 21:00 UTC, London 16:30; one hour of margin). Cost: a ticker that is neither US nor London gets its raw close one day later. A changed old raw close is still stored as a new version, as ADR-0105 says ("compared exactly"), and the run's log now counts such rows; it can change a Sell result only for a lot or sale that lands on that exact date. Adjusted closes are untouched.
