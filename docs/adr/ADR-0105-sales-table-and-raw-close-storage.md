---
id: ADR-0105
type: adr
title: Sales table and raw-close storage — `portfolio.sales` with a holding check, and the raw close and split ratio in their own append-only table next to the adjusted close
status: proposed
date: 2026-12-15
deciders: owner (`/approve`); proposed by Claude Fable 5.2
related:
  - "[[SPEC-0015-sell-lots-and-entered-price]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0103-scheduler-supabase-pg-cron]]"
  - "[[supabase-free-plan]]"
---

# ADR-0105: Sales table and raw-close storage

## Context

[[SPEC-0015-sell-lots-and-entered-price]] (approved 2026-12-13) needs two changes to the data model, and names this
ADR as the step before its plan:

1. **Sales.** The portfolio records buys only (`portfolio.lots`). REQ-1501 asks for recorded sales with a database
   rule that a sale never exceeds what is held on its date, counted in that date's shares (splits included).
2. **Raw close and split ratio.** `markets.observations` holds one `value` per series, date and vintage: the close
   adjusted for dividends and splits. The owner enters real prices and quantities, so REQ-1513 … REQ-1516 need, for
   each date, the price actually quoted that day (raw close) and the split ratio of each ex-date.

Both touch accepted decisions. [[ADR-0101-data-and-access-model]] makes market data append-only and point-in-time
("a revision is a new row", no update or delete for any role). [[ADR-0102-portfolio-records-and-dispatch-token]] makes
the `portfolio` schema the owner's own editable records, with no grant for any other role, and forbids ticker names
in public logs. This ADR adds to both and supersedes neither; it refines one rule of ADR-0101 for one kind of value
(the tolerance for restated adjusted closes — see "How it fits the accepted ADRs").

What the code is today (read 2026-12-15): `ingest/prices.py` downloads from Yahoo with `auto_adjust=True,
actions=False`, so neither the raw close nor the splits are fetched; `ingest/job.py` asks a later run only for a
recent window (`run_start`) and writes a row only when a value is new or changed (`_changed`); `portfolio.lots` is
protected by the policy `lots_owner` (owner, own user id, own portfolio, not in the future, not an index).

## Decision

### 1. `portfolio.sales` — a new table, shaped like `portfolio.lots`

- Columns: `id` (uuid), `portfolio_id` (references `portfolio.portfolios`, deleted with it), `user_id` (default
  `auth.uid()`, references the Auth user, deleted with it), `symbol` (references `core.series`), `quantity > 0`,
  `sale_price > 0`, `sale_date` (not before 1970-01-01), `created_at`. `portfolio.lots` is not altered: no column is
  added, renamed or re-read, and no lot row is touched (REQ-1502).
- **Access — the rule of ADR-0102, decision 1, unchanged.** One policy for all four operations, to `authenticated`:
  `core.app_role() = 'owner'` and `user_id = auth.uid()`; on write also `sale_date <= current_date`, the symbol is not
  an index (`core.is_index`), and the portfolio is the caller's own. Select, insert, update and delete are granted to
  `authenticated` only. Viewers, accounts without a role, `anon`, `ai_reader` and `ingest_writer` get no grant.
- `portfolio.tracked_symbols` (the job's only view into the owner's records) is not changed: a sale can exist only
  for a symbol that has a buy, so the lots already list it.

### 2. The holding check — one database function, run after the change

- **The rule, per portfolio and symbol, on calendar dates (REQ-1512):** for every date d that has a sale, the buys
  dated on or before d minus **all** sales dated on or before d — the sales of d itself included — is zero or more.
  Every quantity is counted in the share basis of d: an entry dated e is multiplied by the product of the split
  ratios with an ex-date after e and on or before d (REQ-1501, the rule S(d) of REQ-1515). So a sale of everything
  held is accepted (the balance is exactly 0), and two sales on one day cannot together exceed the holding.
- One function, `portfolio.held_on(portfolio, symbol, date)`, returns that balance for a date; the trigger asks it for
  each sale date of the key. On a violation the error text carries what the refused sale could have used: the
  balance at its date before that sale itself is counted ("You hold N on that date").
- The check runs for every insert, update and delete on `portfolio.sales` **and** every update and delete on
  `portfolio.lots`. An insert checks the new row's portfolio and symbol; a delete checks the old row's; an update
  checks **both** the old and the new portfolio and symbol, so a buy or a sale moved to another portfolio or symbol
  cannot leave a sale behind without its holding.
- **One writer per key at a time.** Before it reads, the trigger function takes a transaction-level lock on the
  portfolio and symbol it checks (two keys in a fixed order when a row moved), so two saves sent at the same moment —
  a double-clicked Sell — are checked one after the other and cannot both pass against the same holding.
- It runs **after** the row change and after row-level security has accepted the row, as a constraint trigger checked
  at the end of the transaction. Two reasons. (a) The message can then only ever describe the caller's own
  holding, because a row for someone else's portfolio was already refused by the policy. (b) Deleting a portfolio or
  an account removes its lots and sales together in an order Postgres chooses; a check at the end sees both gone and
  passes, where a row-by-row check could refuse the lot whose sales are deleted a moment later.
- The trigger function is `SECURITY DEFINER` with an empty `search_path` (the pattern of `core.is_owner_only`),
  because a cascade started by an account deletion runs as a role with no grant on `markets`. It returns no rows; it
  only raises. A function that returns `trigger` cannot be called through the data API.
- **`portfolio.held_on` is not a way to ask about holdings.** The `portfolio` schema is exposed to the data API, and
  Postgres lets every role execute a new function by default, so the migration revokes `execute` on `held_on` from
  `public`, `anon`, `authenticated`, `ai_reader` and `ingest_writer`; only the trigger function calls it. The form
  shows the held quantity from the lots and sales the owner already reads, computed in the site's code by the same
  rule. The access test calls `/rpc/held_on` as every role and expects a refusal.
- **Split data must reach back to the buy.** The check counts an entry dated e only when the ticker's earliest row in
  the table of decision 3 is dated on or before e — then every split after e is known. Otherwise the sale is refused
  with "split data for this ticker is not loaded yet" (REQ-1516): a missing factor is never read as 1. This matters
  between the migration and the backfill, when the daily run has stored only the last 30 days: a buy older than that
  is not covered until the backfill has run, and a buy inside those 30 days already is.
- Cost basis, realised P&L and FIFO matching are computed in code from lots and sales and are not stored (REQ-1503).

### 3. Raw close, split ratio and dividend — a new append-only table `markets.price_basis`

- Columns: `series_id` (references `core.series`), `observation_date`, `raw_close` (numeric, > 0, in the same
  currency units as the adjusted close — minor units already divided), `split_ratio` (numeric, > 0, 1 on a day
  without a split, 2 for a 2:1 split on its ex-date), `dividend` (numeric, ≥ 0, 0 on a day without one, the amount
  the source reports on its ex-date), `as_of`, `source_id`, `run_id`; unique on (series id, date, `as_of`). A view
  `markets.price_basis_latest` (`security_invoker`) gives the newest row per series and date.
- The dividend is stored for one purpose: it is how the job knows that the adjusted history has been restated
  (decision 4). No return is computed from it — dividends as cash flows stay out of scope (SPEC-0015 §3).
- **It follows ADR-0101 row for row**: append-only by the same triggers as `markets.observations` (update, delete and
  truncate refused for every role); a correction by the source is a new vintage; the job inserts a row only when the
  date is new or one of the three values differs from the latest stored one. These three are compared **exactly**:
  in the measurement below the raw close of a past date, the split and the dividend never differed between downloads.
- **Access is the same as the adjusted close of the same series**, so the two can never be shared differently: the
  owner reads all; a viewer reads a row only when its source is `shareable` and the series is not `owner_only`;
  accounts without a role and `anon` read nothing; `ai_reader` reads; `ingest_writer` inserts and reads. The policy
  text is the one of `observations_read_app`. Grants, for the table and the view alike, as the earlier migrations
  write them for `observations_latest` and `quotes_latest`: everything revoked from `public`, `anon` and
  `authenticated`, then `select` to `authenticated`, `ai_reader` and `ingest_writer`, and `insert` on the table to
  `ingest_writer` only. Today every price source is owner-only, so a viewer reads none of it.
- **What is stored and what is not** (REQ-1513, REQ-1514): the raw close as quoted on the day (Yahoo's `Close` × the
  product of later split ratios, computed once at ingest); the split ratio per ex-date; the dividend per ex-date. A
  dividend or split the source reports on a date without a close is stored on the next date that has one, so every
  such event has a row to live on. **Not stored:** the
  cumulative split factor S(d) and the ratio adjusted ÷ raw — both are computed when read, from the latest stored
  rows, because the adjusted history is restated by every dividend.
- `markets.observations` is not altered. The adjusted close stays where it is, with its existing readers.
- The site reads little from this table: the split rows (`split_ratio <> 1`, a partial index) and the raw close of
  the dates lots and sales land on — not the whole history. The exact queries belong to the plan.

### 4. Ingest and the backfill

**The measurement behind this decision (2026-12-15, written to no database).** The full history of five public
registry tickers was downloaded from Yahoo twice, 13.5 minutes apart (17:44 and 17:58 UTC, `auto_adjust=False,
actions=True`; scripts and both answers in the git-ignored `web/.tmp/adj/`). On past dates — the latest date is a
live price during market hours and is left out:

| Ticker | Past dates | Adjusted close differs at 4 decimals | Largest relative difference | Raw close, split, dividend differ |
|---|---|---|---|---|
| AGG (278 dividends) | 5,840 | 1,254 dates (21.5 %) | 0.0000019 (1.9 × 10⁻⁶) | 0 |
| HYG (235 dividends) | 4,952 | 718 dates (14.5 %) | 1.7 × 10⁻⁶ | 0 |
| EFA (47 dividends, 1 split) | 6,362 | 316 dates (5.0 %) | 0.9 × 10⁻⁶ | 0 |
| QQQ (90 dividends, 1 split) | 6,985 | 1,223 dates (17.5 %) | 1.3 × 10⁻⁶ | 0 |
| GLD (no dividend) | 5,552 | 0 | 0 | 0 |

So Yahoo's adjusted close of a dividend-paying ticker is not a stable figure: between two downloads minutes apart
it moves in the sixth significant digit on a large share of dates (the largest absolute difference was 0.0002), with
no dividend or split in between. Compared exactly at 4 decimals, as `_changed` does today, a daily full-history
download would store that noise as hundreds to more than a thousand new rows per ticker per day. The comparison with
what is stored on live was **not made**: the agent has no read access to the live database.

- **The daily run reads a recent window** — the 30 days the job already asks for (`LATER_RUN_DAYS`) — with
  `auto_adjust=False, actions=True`, and takes `Adj Close`, `Close`, `Stock Splits` and `Dividends` from one answer.
  New dates and corrections inside the window are stored: the adjusted close in `markets.observations` as today, the
  raw close, split ratio and dividend in `markets.price_basis`, under the same run id. **One change to the window:**
  today `run_start` always asks from 30 days back, whatever is stored; from now it asks from 30 days back or from the
  ticker's latest stored date, whichever is earlier, so after an outage longer than 30 days no ex-date falls between
  two windows.
- **"Full history" means the dates the job keeps for that series** — what `history_start` gives today: ten years for
  a tracked ticker, the source's shorter cap for an untracked one — not everything the source has.
- **A full history is downloaded, and the adjusted closes restated, only for a ticker whose history has changed.**
  The trigger is in the data, not in a clock: the window's answer shows a dividend or a split on a date for which the
  latest stored `markets.price_basis` row has no such dividend or split (the date is new, or its stored amount
  differs — a corrected amount, or dividend amounts the source rescaled after a split, trigger it too). The job then
  downloads that ticker's full history in the same run and stores it in the same transaction
  as the row that carries the new dividend or split — so the trigger is spent exactly when the restatement is stored;
  if the download or the write fails, nothing is stored for that ticker, the run is recorded as failed, and the next
  run meets the same trigger again.
- **A missed or late-reported dividend is caught three ways.** (1) The window is 30 days and every run reads all of
  it, so a dividend the source adds up to 30 days after its ex-date still meets the trigger. (2) A run that follows
  an outage starts at the latest stored date (the change above), so no ex-date falls between two windows.
  (3) **A weekly full check**: a prices run downloads the full history of every Yahoo price series and compares it
  with what is stored under the rules below, whenever no full check has succeeded in the last 7 days. A check that
  fails for any ticker — the source refusing requests, for example — is not recorded as succeeded, so the next
  day's run tries again; "succeeded" is read from `core.job_runs`, where the check is recorded as its own run (this
  ADR's migration adds a nullable `kind` column to mark it; existing rows are untouched). It catches a dividend
  reported more than 30 days late, a correction of an old date, and anything the first two missed. When nothing was
  missed it stores nothing. It needs no new schedule: it is part of the daily prices run
  ([[ADR-0103-scheduler-supabase-pg-cron]] is unchanged).
- **A tolerance for restated adjusted closes.** An adjusted close already stored for a date gets a new vintage only
  when the new figure differs from the latest stored one by more than **0.001 % of the stored figure (a relative
  difference of 10⁻⁵) and by more than 0.0001, one unit of the last stored decimal** — whichever of the two is
  larger. The first is five times the largest noise measured (1.9 × 10⁻⁶) and far below a real restatement: a
  dividend of 0.1 % of the price moves every earlier adjusted close by 0.1 %, a hundred times the tolerance. The
  second is needed because values are stored rounded to 4 decimals: for a price under 10 a flip of the last digit is
  itself more than 0.001 % (at 0.50 it is 0.02 %), and without the floor that rounding flip would be stored as a
  change. The measurement compared unrounded figures; the rule is applied to the rounded ones the job stores, and its
  test has a case under 10. It applies to the adjusted closes of price series from Yahoo in every run — the window,
  the restatement, the weekly check and the backfill. A new date is always stored; raw close, split ratio and
  dividend are compared exactly. A restatement smaller than the tolerance leaves the earlier adjusted closes as
  stored until the difference adds up past it, so a stored adjusted close is never further from the source's figure
  than 0.001 % or 0.0001, whichever is larger. Series of other sources (FRED, NBG, Geostat) keep the exact
  comparison.
- **Both tables or neither.** For one ticker in one run, the adjusted closes and the price-basis rows are written in
  one transaction. An answer that lacks the raw close, the splits or the dividends for a date that had them stores
  nothing for that ticker and records the run as failed (REQ-1514 c).
- **The backfill** is the ingest job in a manual mode: a new boolean input on `ingest.yml`'s manual start (no ticker
  is sent — ADR-0102, decision 4), one full-history download per Yahoo price series — tracked or not, each over the
  dates the job keeps for it, which is what REQ-1514 (a) and M-005 ask — inserts only, safe to repeat
  (a second run writes nothing, because of the tolerance). It writes `markets.price_basis` rows and, where the
  stored adjusted close is further than the tolerance from the source's, a new vintage in `markets.observations`; it
  never changes a stored row. It is started by the owner or the agent from GitHub Actions, as `ingest_writer`
  through the session pooler like every run (ADR-0101: never from a laptop). `GITHUB_DISPATCH_TOKEN`'s use is
  unchanged: the site still sends only `{ backfill: "true" }`.
- **What the first backfill will restate.** Today the job re-reads only 30 days, so after each dividend the adjusted
  closes older than the window were left as they were: the stored adjusted history of a dividend payer is a mix of
  bases. The first backfill therefore writes one new vintage for nearly every stored date of every dividend-paying
  ticker — once.
- A ticker the owner adds later gets its raw closes, splits and dividends from the existing site-started backfill,
  because the same download now carries them.
- **The count line and private tickers.** SPEC-0015's first version asked for one log line per ticker, "raw closes
  stored: N, splits stored: M". For an owner-only ticker that line must not reach the public Actions log even with
  the name hidden: N (trading days since listing) and M (number of splits) together identify the ticker to anyone
  with public data, which is what ADR-0102, decision 4 forbids. So: the per-ticker line is printed for public
  tickers only; for owner-only tickers the public log prints one total over all of them, and the per-ticker counts
  are written to the run's record in `core.job_runs`, which only the owner reads. A test next to
  `tests/test_ingest_tickers.py` proves it. A run that restates a private ticker prints no per-ticker line either:
  a restatement on a known date would name the ticker by its ex-date.
- **The spec is changed with this ADR, narrowly** (owner, 2026-12-15): SPEC-0015 is reopened for REQ-1514 (a) and
  (c), AC-1514 and M-005 — the private tickers' counts go to the owner-only run record, and a full history is
  downloaded only as above, with the tolerance. Two more lines of the spec (§7 "Speed" and §9) only referred to the
  old (c) and were brought in line with it, so that the spec does not contradict itself; no other requirement,
  criterion or measure changes. The spec is `draft` again and needs the owner's approval together with this ADR.
- **FMP (SPY).** Its endpoint returns no raw close; until the plan verifies a source for it, SPY has no
  `markets.price_basis` rows and its lots show "adjusted basis unavailable" (REQ-1516). The table needs no change
  when a source is found.

### 5. Migration and rollback

One migration creates `portfolio.sales`, its policy, grants, the function and triggers, and `markets.price_basis`
with its view, policies, grants and append-only triggers, and adds the nullable column `kind` to `core.job_runs`
(decision 4, the weekly check). It moves and changes no existing row. The down script
drops what was added; lots and adjusted closes are as they were (REQ-1502, AC-1507). The migration is applied by
`migrate.yml` after the merge, as always.

## How it fits the accepted ADRs

| Accepted rule | This ADR |
|---|---|
| ADR-0101: market data is append-only, a revision is a new row | `markets.price_basis` has the same triggers and the same "new or changed" insert rule; the backfill only inserts |
| ADR-0101: row-level security on every table; the catalog test fails on a table without it | both new tables have it from their first migration; the catalog test covers `markets`, and the `portfolio` access test covers `portfolio.sales` |
| ADR-0101: a viewer reads only `shareable` sources | the price-basis policy copies the observations policy, with the `owner_only` rule of ADR-0102 |
| ADR-0101: `ingest_writer` only inserts market data and reads what it compares against | insert and select on `markets.price_basis`; nothing on `portfolio.sales` |
| ADR-0101: `ai_reader` reads every table — narrowed by ADR-0102 to exclude `portfolio` | reads `markets.price_basis`; no grant on `portfolio.sales` |
| ADR-0102, decision 1: only the owner selects, inserts, updates and deletes portfolio rows | `portfolio.sales` has exactly that policy; the new trigger also guards `portfolio.lots` edits, which narrows what the owner can save but adds no reader |
| ADR-0102, decision 3: one server secret, one use | unchanged; no new secret |
| ADR-0101: the job inserts a row only when a date is new or its value differs from the latest stored value | unchanged for every source but one case: an already stored **adjusted close of a Yahoo price series** gets a new row only beyond the tolerance of decision 4. This is the one place this ADR narrows ADR-0101's wording; the owner accepts it with this ADR |
| ADR-0102, decision 4: no ticker names in public places | the backfill input carries no ticker; private tickers' counts and restatements go to the owner-only run record, the log carries totals |
| ADR-0103: Supabase starts the scheduled runs | unchanged; the backfill is a manual start |

## Alternatives considered

- **A `side` column on `portfolio.lots` (buy / sell).** One table and one policy. Not chosen: `buy_price` and
  `buy_date` would hold sale values, and every existing reader of lots — the site, the analytics code and
  `tracked_symbols` — would have to filter on the side or silently count a sale as a buy (the spec's option A).
- **Raw close and split ratio as sibling series in `markets.observations`** (two more `core.series` rows per ticker).
  No new table. Not chosen: the registry drives every label, list and stale check, so each ticker would appear three
  times unless every reader learned to hide the siblings; `portfolio.track_symbol` and the ticker pattern would need
  a naming rule; and nothing would tie a raw close to the adjusted close of the same date.
- **Two new columns on `markets.observations`.** One read gives all three values. Not chosen: the table is
  append-only, so the backfill could not fill the columns of existing rows — it would have to write a second copy of
  every stored price row; the columns would be empty for every non-price series (rates, CPI, FX); and
  `observations_latest`, which every chart reads, would change shape.
- **A full-history download in every daily run, compared exactly** (this ADR's first version, and the first wording
  of REQ-1514 c). Simplest rule. Not chosen: the measurement in decision 4 — it would store the source's noise, on
  the order of the whole database allowance in a year.
- **Adjustment factors, not restated closes**: store only the raw close, the split ratio and the dividend (exact,
  never restated) and compute the adjusted close when it is read. Storage would hardly grow at all. Not chosen now:
  every reader of adjusted closes — the charts, the Markets tiles, all of Analytics — reads `markets.observations`
  and would have to change, and the adjusted close would become our own computation instead of the source's figure
  (G1). It is the step to take, by a new ADR, if the measured growth turns out too high.
- **Restating only the tickers held in a portfolio.** Fewer rows. Not chosen: the Watchlist and the Markets charts
  would keep the mix of bases they have today.
- **The holding check in the site's code only.** Simpler to write. Not chosen: REQ-1501 asks for a database rule,
  and ADR-0101's stance is that access and integrity rules hold even when the API is called directly.
- **A row-by-row trigger instead of an end-of-transaction check.** Not chosen for the cascade reason in decision 2.

## Consequences

- + Sales are added without touching a lot row or any reader of lots; rollback is dropping two tables.
- + The raw close and the adjusted close of a series can never be visible to different people.
- + The adjusted history and its readers are untouched; charts and the existing analytics keep working during the
  build.
- + Split handling has one rule in one database function, which the trigger uses; the site's code mirrors it and the
  spec's AC-1519 cases test both.
- − A second price table: the job writes two tables per ticker and the site joins them when it converts an entry.
- + The tolerance also stops a waste that exists today: the daily run already re-reads 30 days of adjusted closes
  and compares them exactly, so the noise measured above is being stored now, a few rows per dividend-paying ticker
  per day. How many is **not counted** (no read access to the live database).
- − The daily run is a little slower by the full downloads of the tickers that had an ex-date, and once a week by
  one full download per ticker; by how much is **not measured**.
- − **Storage grows with every dividend: about 70 MB a year, estimated, of the Free plan's 500 MB**
  ([[supabase-free-plan]]). A dividend restates every earlier adjusted close of its ticker, and each restated date
  is a new row in `markets.observations`. The arithmetic:

  | Part | Tickers | Restatements a year | Rows a year |
  |---|---|---|---|
  | Public Yahoo tickers paying monthly (AGG, HYG measured at 12 a year; EMB, TLT, BIL assumed) | 5 | 60 | 151,200 |
  | Public, quarterly (QQQ measured at 3–4 a year; IWM assumed) | 2 | 8 | 20,160 |
  | Public, twice a year (EFA measured at 2; EWJ, EWU, IEMG, IEUR assumed) | 5 | 10 | 25,200 |
  | Public, no dividend (GLD measured; BNO assumed) | 2 | 0 | 0 |
  | Owner-only tickers, 26 tracked (the public log of 2026-12-11), **assumed quarterly** — the agent does not look at which they are | 26 | 104 | 262,080 |
  | New dates, both tables (40 tickers × 252 days × 2) | 40 | — | 20,160 |
  | **Total** | 40 | 182 | **about 479,000** |

  Each restatement is taken as 2,520 rows (ten years of trading days, what a tracked ticker keeps; a public ticker
  the owner does not track keeps less, so for those the figure is an upper bound). At an
  **estimated** 150 bytes a row with its index entry (not measured: the row is a short text id, a date, a number, a
  timestamp, a source id and a run id), 479,000 rows are about 72 MB a year. The backfill adds, once, about 100,000
  rows in `markets.price_basis` and up to about 100,000 restated rows in `markets.observations` — about 30 MB.
  If every owner-only ticker paid monthly the yearly figure would be about 150 MB; if none paid, about 33 MB.
  Without this ADR's two rules it would be far more: at the measured 5–21 % of dates a day, a daily full download
  compared exactly would store roughly 130 to 530 rows per dividend-paying ticker per day — about 0.3 to 1.1 GB a
  year if 38 tickers pay dividends, more than the whole database allowance.
  The plan measures the real bytes per row in the CI database and the live database's size before and after the
  backfill, and the run's log states the rows each restatement wrote, so the estimate is replaced by a count. If the
  growth is too high, the next step is the alternative "adjustment factors, not restated closes" below — a new ADR.
- − The owner can no longer delete or shrink a buy that a later sale depends on; the sale must be changed first. The
  form says so.
- − An error raised at the end of the transaction must reach the site as a refused request with its message. That
  Supabase's data API reports it this way is **not verified** here; the plan proves it in its first database task.
  If it does not, the check runs at the end of the statement instead, with an explicit rule for a deleted portfolio
  or account — a detail of the same decision, not a new one.
- − SPY (FMP) has no raw close until a source is verified.
- − A stored adjusted close may differ from the source's latest figure by up to 0.001 %. A return computed from two
  such closes is off by at most about 0.002 percentage points per 100 %; the hand-computed cases of SPEC-0015 use
  fixed figures and are not affected.
- − The weekly full check is the only net under a dividend reported more than 30 days late; until it runs, the
  returns of that ticker are off by that dividend for about a week — longer only while the source refuses the
  check, which the run record shows as a failed check.
- **SPEC-0015 and this ADR.** The spec is reopened for exactly four items — REQ-1514 (a) and (c), AC-1514 and M-005
  (decision 4, last point) — and two lines that referred to the old (c) follow it. Where the raw close is stored
  needs no change to the spec: it named two candidate places (sibling series, or columns) and left the choice to
  this ADR (REQ-1513, last sentence); a separate table is a third place.

## Verification

- `tests/db/test_portfolio_access.py` (CI database), AC-1506: owner, another owner, viewer, anon and `ingest_writer`
  each try select, insert, update and delete on `portfolio.sales`; `ai_reader` is refused.
- The same file, AC-1505, AC-1513, AC-1519: a sale above the holding, a sale before the first buy, an edit or delete
  of a buy under a later sale, the split cases in the sale date's shares, and the ticker with no split data — each
  refused with its message; deleting a portfolio that holds lots and sales succeeds, and so does deleting the account.
- The same file, the cases one sale at a time cannot catch: buy 15, two sales of 10 on one day — the second is
  refused; buy 20, sell 20 — accepted; the only buy of a symbol moved to another portfolio, or renamed to another
  symbol, while a sale depends on it — refused; a sale moved to a portfolio that does not hold the symbol — refused;
  two sales of 10 against 15 sent from two connections at once — exactly one is stored.
- `/rpc/held_on` called as owner, viewer, roleless account, anon, `ai_reader` and `ingest_writer`: refused for all.
- A role-by-operation test on `markets.price_basis` matching the `markets.observations` row of ADR-0101's table,
  plus: a viewer reads no price-basis row of an owner-only ticker even when its source is shareable.
- The append-only test of ADR-0101 extended to `markets.price_basis` (update, delete, truncate refused for every
  role); the catalog test finds row-level security on both new tables.
- AC-1507: lot count and checksums equal before the migration, after it, and after the down script.
- AC-1514, AC-1515: the parser on a fixture frame; the backfill run twice (the second writes nothing, adjusted closes
  unchanged); an answer without raw closes stores nothing in either table.
- The window and the trigger, with a fake download that counts its calls: a daily run with no new ex-date asks for
  the window only and no full history; a new dividend in the window, and likewise a new split, makes exactly one
  full-history download for that ticker and stores the restated closes and the dividend row together; when that
  download fails nothing is stored and the next run downloads again; a dividend that first appears 20 days after its
  ex-date is caught by the window; one that appears 40 days late is caught by the weekly check and by no daily run;
  after 45 days without a run the window starts at the latest stored date; a dividend on a date without a close is
  stored on the next date and does not trigger again the day after; a weekly check that failed for one ticker runs
  again the next day.
- Between the migration and the backfill: with only 30 days of price-basis rows, a sale against a buy older than
  those rows is refused with "split data for this ticker is not loaded yet", and a sale against a buy inside them is
  checked normally.
- The tolerance: an adjusted close near 100 restated by 0.0002 % (the measured noise) stores no row; by 0.002 % it
  stores one; an adjusted close of 0.5000 answered as 0.5001 stores no row and as 0.5002 stores one; a backfill run
  twice over a series with prices under 10 writes nothing the second time; a new date is always stored; a raw close, split or dividend that differs in its last stored digit stores a
  row; a FRED value that differs by 0.0002 % stores a row (the tolerance is for Yahoo's adjusted closes only).
- The public log: a run that stores and restates an owner-only ticker prints no per-ticker line for it, only the
  total; its counts are in the run record.
- The measurement is repeatable: `web/.tmp/adj/fetch.py` and `stats.py` (kept, git-ignored); the plan moves them
  into `tests/` or `scripts/` if the tolerance is to be re-checked later.
- Once, by hand, after the build (L-009): the real backfill from GitHub Actions; its per-ticker log line compared
  with a count of stored adjusted dates; the database size read before and after.
