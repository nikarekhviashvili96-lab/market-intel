---
id: SPEC-0006
type: spec
title: Named watchlists — several Watchlist lists, a default "General"
status: approved
created: 2026-12-08
updated: 2026-12-08
intent: "[[intent]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
related:
  - "[[SPEC-0005-portfolio-and-watchlist]]"
---

# SPEC-0006: Named watchlists

D-045, at the owner's instruction of 2026-11-29, specified on 2026-12-08 ("spec only for the new watchlists table").
It extends [[SPEC-0005-portfolio-and-watchlist]] REQ-504 (one Watchlist) to several named lists. Built in the same PR
as the spec; it waits for `/approve spec 0006`.

## 1. Requirements

- **REQ-601 Table.** `portfolio.watchlists (id uuid, user_id, name 1–60 characters after trimming, is_default,
  created_at)`, a name unique per user, at most one default list per user. Row-level security: only the owner, and
  only their own lists — the same rule as `portfolio.portfolios`.
- **REQ-602 Membership.** `portfolio.watchlist` gets `watchlist_id` (not null, references `portfolio.watchlists`,
  deleted with its list); a ticker is unique within one list and may be in several lists. A row may only point at one
  of the owner's own lists. A row written without a list goes to the owner's default list.
- **REQ-603 Default list.** Each owner has one list "General" (`is_default`); it cannot be deleted. The migration
  creates it for every account that has Watchlist rows or the owner role, and moves every existing Watchlist row into
  it. Deleting another list removes only that list's rows; the ticker stays registered and stays in other lists.
- **REQ-604 Page.** A picker at the top of `/portfolio` (the same pattern as the portfolio picker): choose a list,
  create, rename and delete it inline; the choice is in the address (`?list=<id>`); without one, General is shown.
- **REQ-605 The daily job** keeps seeing only the tracked tickers (`portfolio.tracked_symbols`, unchanged in shape):
  a ticker in any list is tracked.

## 2. Acceptance criteria

- **AC-601** (REQ-601, REQ-602, REQ-603) A database test: a viewer, an account with no role and `anon` read and write
  no list; the owner cannot delete General, cannot put a row into another account's list, and can put one ticker in
  two lists — `tests/db/test_portfolio_access.py`.
- **AC-602** (REQ-603) A database test: Watchlist rows that existed before the change end up in their owner's
  General list — the migration's own function, run on rows made the old way.
- **AC-603** (REQ-604) The owner's look on the live site: create, rename, delete, switch by the address.

## 3. Known limits

- The lists are not ordered by hand; they appear in the order they were made, General first.
