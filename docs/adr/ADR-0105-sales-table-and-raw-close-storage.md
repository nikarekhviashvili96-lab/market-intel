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
in public logs. This ADR adds to both and changes neither: nothing here supersedes them.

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
- A ticker with no split data at all (no row in the table of decision 3) refuses the sale with "split data for this
  ticker is not loaded yet" (REQ-1516): a missing factor is never read as 1.
- Cost basis, realised P&L and FIFO matching are computed in code from lots and sales and are not stored (REQ-1503).

### 3. Raw close and split ratio — a new append-only table `markets.price_basis`

- Columns: `series_id` (references `core.series`), `observation_date`, `raw_close` (numeric, > 0, in the same
  currency units as the adjusted close — minor units already divided), `split_ratio` (numeric, > 0, 1 on a day
  without a split, 2 for a 2:1 split on its ex-date), `as_of`, `source_id`, `run_id`; unique on (series id, date,
  `as_of`). A view `markets.price_basis_latest` (`security_invoker`) gives the newest row per series and date.
- **It follows ADR-0101 row for row**: append-only by the same triggers as `markets.observations` (update, delete and
  truncate refused for every role); a correction by the source is a new vintage; the job inserts a row only when the
  date is new or either value differs from the latest stored one.
- **Access is the same as the adjusted close of the same series**, so the two can never be shared differently: the
  owner reads all; a viewer reads a row only when its source is `shareable` and the series is not `owner_only`;
  accounts without a role and `anon` read nothing; `ai_reader` reads; `ingest_writer` inserts and reads. The policy
  text is the one of `observations_read_app`. Grants, for the table and the view alike, as the earlier migrations
  write them for `observations_latest` and `quotes_latest`: everything revoked from `public`, `anon` and
  `authenticated`, then `select` to `authenticated`, `ai_reader` and `ingest_writer`, and `insert` on the table to
  `ingest_writer` only. Today every price source is owner-only, so a viewer reads none of it.
- **What is stored and what is not** (REQ-1513, REQ-1514): the raw close as quoted on the day (Yahoo's `Close` × the
  product of later split ratios, computed once at ingest); the split ratio per ex-date. **Not stored:** the
  cumulative split factor S(d) and the ratio adjusted ÷ raw — both are computed when read, from the latest stored
  rows, because the adjusted history is restated by every dividend.
- `markets.observations` is not altered. The adjusted close stays where it is, with its existing readers.
- The site reads little from this table: the split rows (`split_ratio <> 1`, a partial index) and the raw close of
  the dates lots and sales land on — not the whole history. The exact queries belong to the plan.

### 4. Ingest and the backfill

- The Yahoo download changes to `auto_adjust=False, actions=True` and reads `Adj Close`, `Close` and `Stock Splits`
  from one answer. The adjusted value keeps going to `markets.observations` exactly as today; the other two go to
  `markets.price_basis` in the same run and under the same run id.
- **Both tables or neither.** For one ticker in one run, the adjusted closes and the price-basis rows are written in
  one transaction. An answer that lacks the raw close or the splits for a date that had them stores nothing for that
  ticker and records the run as failed (REQ-1514 c).
- **The backfill** is the ingest job in a manual mode: a new boolean input on `ingest.yml`'s manual start (no ticker
  is sent — ADR-0102, decision 4), one full-history download per tracked Yahoo ticker, inserts only, safe to repeat
  (a second run writes nothing). It writes `markets.price_basis` rows and, where the source has restated an adjusted
  close, a new vintage in `markets.observations`; it never changes a stored row. It is started by the owner or the
  agent from GitHub Actions, as `ingest_writer` through the session pooler like every run (ADR-0101: never from a
  laptop). `GITHUB_DISPATCH_TOKEN`'s use is unchanged: the site still sends only `{ backfill: "true" }`.
- A ticker the owner adds later gets its raw closes and splits from the existing site-started backfill, because the
  same download now carries them.
- **The count line and private tickers.** SPEC-0015 asks for one log line per ticker, "raw closes stored: N, splits
  stored: M". For an owner-only ticker that line must not reach the public Actions log even with the name hidden:
  N (trading days since listing) and M (number of splits) together identify the ticker to anyone with public data,
  which is what ADR-0102, decision 4 forbids. So: the per-ticker line is printed for public tickers only; for
  owner-only tickers the public log prints one total over all of them, and the per-ticker counts are written to the
  run's record in `core.job_runs`, which only the owner reads. A test next to `tests/test_ingest_tickers.py` proves
  it. **This narrows three lines of the approved spec** (REQ-1514 a, AC-1514 and M-005 say "per ticker" and "the
  log"): the owner decides with this ADR whether the spec is reopened to say "the run record" for private tickers.
- **FMP (SPY).** Its endpoint returns no raw close; until the plan verifies a source for it, SPY has no
  `markets.price_basis` rows and its lots show "adjusted basis unavailable" (REQ-1516). The table needs no change
  when a source is found.

### 5. Migration and rollback

One migration creates `portfolio.sales`, its policy, grants, the function and triggers, and `markets.price_basis`
with its view, policies, grants and append-only triggers. It moves and changes no existing row. The down script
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
| ADR-0102, decision 4: no ticker names in public places | the backfill input carries no ticker; the new log line hides private tickers |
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
- − The daily run downloads each tracked ticker's full history, not a recent window (REQ-1514 c), so runs are slower;
  by how much is **not measured**.
- − Storage grows. The price-basis rows add roughly one row per stored price date, once. In addition, every dividend
  restates the adjusted close of all earlier dates, and each restated date becomes a new vintage in
  `markets.observations` (today the job does not re-read old dates, so this growth is new). The size is **not
  measured**; the Free plan allows a 500 MB database ([[supabase-free-plan]]). The plan measures the database size
  before and after the backfill and states the yearly growth.
- − The owner can no longer delete or shrink a buy that a later sale depends on; the sale must be changed first. The
  form says so.
- − An error raised at the end of the transaction must reach the site as a refused request with its message. That
  Supabase's data API reports it this way is **not verified** here; the plan proves it in its first database task.
  If it does not, the check runs at the end of the statement instead, with an explicit rule for a deleted portfolio
  or account — a detail of the same decision, not a new one.
- − SPY (FMP) has no raw close until a source is verified.
- The spec named two candidate places for the raw close (sibling series, or columns) and left the choice to this
  ADR (REQ-1513, last sentence). A separate table is a third place; no requirement or acceptance criterion of the
  spec changes, so the spec is not reopened.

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
- Once, by hand, after the build (L-009): the real backfill from GitHub Actions; its per-ticker log line compared
  with a count of stored adjusted dates; the database size read before and after.
