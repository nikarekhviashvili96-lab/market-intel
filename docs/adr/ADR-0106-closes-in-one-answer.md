---
id: ADR-0106
type: adr
title: Closes in one database answer — a function that returns the closes of several series as one JSON value, run with the caller's own rights
status: proposed
date: 2026-12-16
deciders: owner (`/approve`); proposed by Claude Fable 5.2
related:
  - "[[SPEC-0016-design-batch-warm-desk]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0104-cross-request-data-cache]]"
  - "[[ADR-0105-sales-table-and-raw-close-storage]]"
  - "[[supabase-free-plan]]"
---

# ADR-0106: Closes in one database answer

## Context

The three portfolio pages read 5–10 years of daily closes for 14–17 series on every request. The data API (PostgREST,
the HTTP layer Supabase puts in front of the database) answers at most 1000 rows per request (`max_rows`), so these
pages page through `markets.observations_latest`: Portfolios 41 data calls per request, Analytics 49, Factsheet 55, of
which 35, 40 and 46 are pages of closes (docs/perf/2026-12-13-reads-before-after.md — exact counts from the fake's
counter, not timings). Batching (D-084) already removed the per-series overhead; what is left is the row limit itself.
That document's proposal 1 is this decision; its proposal 2 (raise `max_rows`) is alternative A below.

These pages are not served from the cross-request cache of [[ADR-0104-cross-request-data-cache]]: the portfolio and
Analytics loaders (`web/lib/load-portfolio.ts`, `web/app/portfolio/analytics/context.ts`) read on every request, so
every open pays all of these calls.

[[ADR-0101-data-and-access-model]] puts all access control in row-level security (RLS) on `markets.observations`:
the owner reads everything; a viewer reads rows of shareable sources and never an owner-only ticker
(`core.is_owner_only`, [[ADR-0102-portfolio-records-and-dispatch-token]]); an account without a role reads nothing;
`anon` has no access to the `markets` schema; `ai_reader` and `ingest_writer` read everything. The view
`markets.observations_latest` (`security_invoker = true`) gives the newest vintage per series and date under those
same rules. Anything new that reads closes must give every role exactly what that view gives it.

## Decision

Proposed, for the owner to accept or reject. The migration, the reader and the tests are **prepared on a branch
(draft PR #119) and not merged**; nothing is applied to the live database.

**The order, each step only after the one before it:**

1. The owner accepts this ADR.
2. The migration pull request (the function and its grants, with the database tests) is merged with the owner
   present, and the `migrate` workflow run is green.
3. The probe against the real project (Verification): the response size, the time, no point missing against the
   paged read, and a viewer gets only shareable series.
4. Only then the code pull request, with `CLOSES_RPC` on. If the probe shows a size or time problem, that pull request
   lowers the chunk size from 40 (one constant, `CLOSES_MAX_IDS`) before the switch goes on.

The probe cannot run before acceptance: it needs the function, and the function exists in the real project only
after the migration. Acceptance is therefore given on the computed sizes of point 5, and the probe is the check that
stands between the migration and the code.

1. **The function.** `markets.closes(p_ids text[], p_since date) returns jsonb` — one JSON object
   `{series_id: [[date, value], …]}`: for each asked series that the caller may read and that has rows on or after
   `p_since`, its dates ascending, each with the value of the latest vintage. A series with no readable row is absent
   from the object (the client fills it with an empty list). It reads `markets.observations_latest` and nothing else.
2. **Whose rights.** `SECURITY INVOKER` with `set search_path = ''` and every name schema-qualified. The function
   holds no rule of its own: RLS on `markets.observations` decides, exactly as for the view. A viewer gets shareable
   sources only and never an owner-only ticker; an account without a role gets `{}`; `anon` is refused (no execute,
   and no usage on the schema); `ai_reader` and `ingest_writer` get what the view gives them.
3. **Grants.** `revoke all … from public, anon`; `grant execute … to authenticated, ai_reader, ingest_writer` — the
   same three that hold `select` on the view today. No new role, no key ([[ADR-0101-data-and-access-model]]: the site
   uses no service-role key — unchanged).
4. **Limits, so one call cannot ask for everything.** At most **40 ids** per call and `p_since` no earlier than
   **15 years** (5,479 days) before today; a null argument, more ids or an older date is refused with
   `invalid_parameter_value` (22023), which the data API reports as an error, not as an empty answer. The largest
   request the site makes today is 17 series over 10 years; the site sends more than 40 ids as several calls.
5. **The answer's size.** Computed, **not measured**: one point prints as about 24 bytes (`["2026-12-15", 123.45], `);
   the largest real request is 35,000–46,000 points (the 2026-12-13 measurement), so about 0.8–1.1 MB of JSON before
   compression in one answer. The ceiling the limits allow is 40 series × about 3,900 trading days × 24 bytes, about
   3.8 MB. Today the same rows travel as objects of about 100 bytes each, over 35–46 calls. **Not verified** (no
   primary source read, the real data API not tried): that the data API applies `max_rows` only to rows and not to the
   inside of one JSON value; whether Supabase's free plan or its gateway caps the size of one response; the time the
   database needs to build the value. These three are the probe in Verification, and the limits of
   [[supabase-free-plan]] get a line once read.
6. **The site.** One reader, `readCloses` (`web/lib/load-many.ts`), is used where the portfolio pages read closes
   (the holdings' and the Watchlist's instruments, the benchmark ETFs with the risk-free rate, the currency rates in
   `web/lib/load-portfolio.ts`). One constant, `CLOSES_RPC`, switches it back to the paged reads; with the constant
   off nothing calls the function. The Markets pages keep the paged reader: they also need each row's `as_of` for
   "Updated …", which this answer does not carry, and they are served from the cache.
7. **How it fits the cache** ([[ADR-0104-cross-request-data-cache]]). Nothing changes in the cache module. The reader
   runs with the request's cookie-bound client, like every read on a miss. If portfolio closes are cached later, they
   go through `ownerOnly()` with the key `v… · owner · user id · closes · ids · since`, and the 40-id chunks are the
   natural entries; whether one entry of about 1 MB fits the store's per-entry limit is **not verified** and must be
   read before that is built.

### What it saves — data calls per request, counted by the fake

See docs/perf/2026-12-15-closes-one-answer.md for the table and the method (that file is on draft PR #119 and comes
to main with the code pull request). The count is exact for the fake; the real data API was not tried.

## Relation to ADR-0105

`markets.closes` returns the value stored in `markets.observations_latest` and nothing else.
[[ADR-0105-sales-table-and-raw-close-storage]] stores the raw close and a split factor in their own place, for Sell;
this function does not read them. If a page needs raw closes through this path, that is a new function or a
superseding ADR — never a silent change to `markets.closes`.

## Alternatives considered

- **A. Raise `max_rows`** in the project's API settings (proposal 2 of the 2026-12-13 document), for example to
  10,000. No code and no migration; the three pages drop to about 12–15 calls. A project-wide setting only the owner
  can change: every table's answers may then be ten times larger, for every reader, and the pages still page. Can be
  done as well as, or instead of, this decision.
- **B. Keep paging.** Nothing to decide or secure. 41–55 calls per request stay.
- **C. A view that aggregates** (one row per series holding its points as an array). Keeps `security_invoker`, needs
  no function, but a view takes no arguments: the date window would have to be fixed in the view or the whole history
  aggregated and cut in the client, and 17 rows of 100 KB each are no smaller than one value.
- **D. A `SECURITY DEFINER` function that checks the role itself.** Rejected: it would repeat the RLS rule in a second
  place, and one mistake there shows a viewer an owner-only row.
- **E. Cache the portfolio closes instead** (through `ownerOnly()` of ADR-0104). Removes the reads on a warm visit
  only; the first visit after each daily refresh still pays 41–55 calls. Fits together with this decision, see 7.

## Consequences

- One new database object exposed by the data API. Its access rule is RLS, so a change to the policies changes the
  function's answers with no edit here; the database tests compare it with the view row for row, per role.
- Every caller with execute can make the database build an answer of up to about 3.8 MB (computed); the limits bound
  it, they do not make it cheap. A viewer's answers are smaller (shareable sources only).
- The answer carries no `as_of`. Pages that show when a value was stored cannot use it without a change to the shape
  (a new function or a superseding ADR, not a silent edit).
- A value stored with trailing zeros (`101.50`) arrives as the same JSON number the view gives; the site converts both
  with `Number()`, so the figures are the same. The browser tests run with the constant on and off.
- If the function is not yet applied where the site runs, `CLOSES_RPC` on makes the portfolio pages fail (the data
  API answers "function not found"). **The order is the one in Decision: owner accepts → migration merged and the
  `migrate` run green → probe → then the code with the constant on.** There is no quiet fallback to paging: it would
  hide a broken function.
- Rollback: set `CLOSES_RPC` to off (one line); the function may stay, unused.

## Verification

Prepared with this proposal (run in CI on the pull request; **not run locally** — the database tests need a database):

- `tests/db/test_closes.py`: owner, viewer, an account without a role, `anon`, `ai_reader`, `ingest_writer` — the
  function's answer equals `markets.observations_latest` row for row for the same ids and date as each of them; the
  viewer never gets an owner-only ticker, even tagged with a shareable source; the latest vintage wins; dates ascend;
  41 ids, a date older than the floor and a null argument are refused; `anon` is refused.
- `web/tests/closes.test.ts`: the client's parser (shape, order, a malformed answer is an error, chunks of 40).
- The fake Supabase answers the rpc per role as RLS would. `web/e2e/closes-calls.spec.ts` counts the calls per page
  and passed with the constant on and off (Portfolios 41 → 9, Analytics 51 → 14, Factsheet 55 → 12); which other
  browser specs were run each way is in docs/perf/2026-12-15-closes-one-answer.md.

The probe against the real project — **after** the owner accepts and the migration pull request is merged with the
`migrate` run green, and **before** the code pull request (step 3 of the order in Decision; by the owner's go — not
done):

1. One call for the Analytics page's real ids over 10 years — note the response size, the time, and that no point is
   missing against the paged read.
2. The same call as a viewer account returns only shareable series.
3. Read Supabase's documentation for a response-size limit on the free plan; write the result, dated and sourced, into
   [[supabase-free-plan]]. (This reading needs no migration and may be done earlier.)

The probe's result decides the code pull request: clean — it goes ahead with `CLOSES_RPC` on and chunks of 40; a size
or time problem — it first lowers `CLOSES_MAX_IDS` from 40 (one constant; the function's own limit of 40 ids stays),
and the probe is repeated at the lower size before the switch goes on.
