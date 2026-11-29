---
id: ADR-0102
type: adr
title: Portfolio records — owner-editable tables, owner-only registry rows, and the site's first server secret
status: proposed
date: 2026-11-29
deciders: owner (`/approve`); proposed by Claude Opus 5.5
related:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[SPEC-0005-portfolio-and-watchlist]]"
  - "[[github]]"
---

# ADR-0102: Portfolio records and the dispatch token

## Context

[[SPEC-0005-portfolio-and-watchlist]] adds the owner's Watchlist and portfolios. Three of its needs differ from what
the accepted ADRs say, so they are decided here instead of being stretched into them:

- [[ADR-0101-data-and-access-model]]: "No role gets an update or delete policy", and `ai_reader` reads every table.
  Both were written for market data, which is a record of what a source said; holdings are the owner's own records,
  which the owner must be able to correct and delete.
- [[ADR-0100-stack-and-hosting]]: "no server secret is needed by the site in SPEC-0001". Starting a backfill run from
  the site needs a GitHub token on the site's server.
- The repository is public, so its Actions logs are public; the tickers the owner holds are personal.

## Decision

1. **Schema `portfolio`** (as ADR-0101 foresaw): `watchlist`, `portfolios`, `lots`. Row-level security lets only the
   owner select, insert, update and delete, and only rows with their own user id. No other role — viewers, accounts
   without a role, `anon`, `ai_reader`, `ingest_writer` — has any grant on these tables. The daily job reads only the
   view `portfolio.tracked_symbols` (ticker names, nothing else). Market data stays append-only.
2. **Owner-only registry rows.** A ticker added by the owner becomes a `core.series` row with `owner_only = true`;
   viewers see neither the row nor its prices (a definer function `core.is_owner_only` is read inside the
   observations policy). Its quote fields live in `markets.quotes`, append-only and owner-only.
3. **One server secret.** `GITHUB_DISPATCH_TOKEN` — fine-grained, this repository only, Actions read and write — is a
   Vercel server variable, never `NEXT_PUBLIC_`, used only to start `ingest.yml` with `backfill: true`. The browser
   build is scanned for its name (`web/e2e/build-scan.spec.ts`).
4. **No ticker names in public places.** The dispatch carries no ticker; the job prints an owner-only ticker as
   "a private ticker" and silences yfinance's own failure log.

## Alternatives considered

- **Tickers as a workflow input** (the owner's first wording). Simplest to read, but the input is shown on the run's
  public page. Not chosen: the backfill finds tracked tickers without history itself, which also survives a queued
  run being replaced.
- **No token: prices arrive with the next daily run.** No secret on the site. Not chosen: the owner wants prices within
  minutes; the site still works this way when the token is missing.
- **A Supabase webhook or edge function to start the run.** Keeps the token out of Vercel, but adds a second platform
  to configure and watch for the same single call.

## Consequences

- + The owner edits holdings freely; viewers and the AI role see nothing of them.
- + A leaked token can only start or cancel this repository's workflows — no code, no secrets.
- − A server secret now exists: rotating it is a Vercel step for the owner.
- − The Actions log says less about private tickers; details stay in `core.job_runs`, which only the owner reads.

## Verification

- `tests/db/test_portfolio_access.py` (CI database): owner CRUD; every other role refused; job reads names only; a
  viewer never reads an owner-only ticker's registry row or prices.
- `web/tests/lot-input.test.ts`: the dispatch sends `{ backfill: "true" }` and nothing else; no token, no call.
- `tests/test_ingest_tickers.py`: an owner-only ticker is printed as "a private ticker".
