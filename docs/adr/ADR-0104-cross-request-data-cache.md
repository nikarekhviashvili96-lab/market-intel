---
id: ADR-0104
type: adr
title: Cross-request data cache — stored data kept between requests, keyed by role and filled with the reader's own database rights
status: accepted
date: 2026-12-13
deciders: owner (`/approve`); proposed by Claude Fable 5.2
related:
  - "[[SPEC-0016-design-batch-warm-desk]]"
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0103-scheduler-supabase-pg-cron]]"
  - "[[vercel-hobby]]"
  - "[[supabase-free-plan]]"
---

# ADR-0104: Cross-request data cache

## Context

[[SPEC-0016-design-batch-warm-desk]] REQ-1603 asks that data which changes only when a job runs is read from a cache
that survives a cold start; REQ-1604 forbids building such a cache before this decision, and sets its hard rule: a
cached answer reaches only a reader who could have read it from the database, and portfolio or other owner-only data is
never stored in an entry shared between users. [[ADR-0101-data-and-access-model]] puts all access control in row-level
security (RLS) and says the site uses no service-role key.

What Phase 0 measured (docs/perf/2026-12-13-speed-before.md and -after.md; lab numbers — the production build against
a fake Supabase that waits 40 ms per call; the live pages behind the login could not be measured):

- Every page reads everything again on every request. Calls to the data API per request, after Phase 0's own fixes:
  Overview 34, Georgia 22, News 14, Radar 5, Digest 2, Series 7, Company 23, Watchlist 15, Portfolios 54, Analytics 60,
  Factsheet 60 — plus one session check (`web/proxy.ts`) and one role read on each.
- Phase 0 put the frame first, so the title no longer waits; the data blocks still wait for those reads: 0.6–1.1 s on
  the phone profile for the Markets pages, 1.4–2.5 s for the three portfolio pages.
- The company page's Yahoo/Finnhub answers (10 outside calls on a first open) are kept 15 minutes in the memory of one
  function instance (`makeCache`) and are lost on a cold start.
- The data changes on a known schedule ([[ADR-0103-scheduler-supabase-pg-cron]]): feeds every 2 hours, prices and
  macro once a day, the digest once a day; portfolio records change only when the owner edits them.
- The function region and the database region are both Frankfurt, so there is no distance to remove — only the number
  of reads.

What the installed Next.js 16.4.6 says (`web/node_modules/next/dist/docs/01-app/03-api-reference/`, read 2026-12-13):

- `use cache` (`01-directives/use-cache.md`): stored in memory by default; "Serverless: cache entries typically don't
  persist across requests"; the key holds the build id, so a new deploy starts empty. A cached function cannot read
  `cookies()`; every value it uses must be passed in as a serialisable argument and becomes part of the key.
- `use cache: remote` (`use-cache-remote.md`): a store shared by all instances, provided by the hosting platform; a
  network round trip per lookup; also emptied by a deploy.
- `use cache: private` (`use-cache-private.md`): may read cookies, but is not stored on the server between requests —
  it does not meet REQ-1603.
- `unstable_cache` (`04-functions/unstable_cache.md`): "persist the result across requests and deployments"; keyed by
  its arguments and `keyParts`; takes `tags` and a `revalidate` age; its function may not call `cookies()` itself.
- `revalidateTag(tag, { expire: 0 })` (`04-functions/revalidateTag.md`) is the form for a call that comes from outside
  (a webhook to a Route Handler).

**Not verified** (no primary source read; to be proven before anything is built, see Verification): which store Vercel
gives `use cache: remote` and `unstable_cache` on the Hobby plan, its limits, and whether it survives a cold start
there. [[vercel-hobby]] has no line on it yet.

## Decision

Proposed, for the owner to accept or reject. Nothing below is built.

1. **Where the cache lives.** Next.js's own data cache through `unstable_cache`, in one module (`web/lib/cached.ts`),
   so entries survive a cold start and a deploy. Not the in-memory `use cache` (lost with the instance). If the probe
   in Verification shows that Vercel Hobby does not keep `unstable_cache` entries between instances, the fallback is
   `use cache: remote` for the shareable entries only (alternative B below) and this ADR is superseded by a new one.
2. **Who reads — the reader's own database rights.** The cached function is created per request around the
   **cookie-bound user client that the request already has** (`web/lib/supabase/server.ts`). On a miss the read runs
   as the logged-in user, through RLS, exactly as today; on a hit nothing is read. No service-role or secret key, no
   new database role, no change to [[ADR-0101-data-and-access-model]]. The client is captured, never passed as an
   argument, so no token becomes part of a key or of a stored value.
3. **Keys.** Every key starts with a schema version (bumped by hand when a stored shape changes, because entries
   outlive a deploy) and the reader's **role as the database reports it in this request** (`core.app_role()`, read
   uncached on every request — the role is never cached and never taken from the browser):
   - market data, feeds, digests, the registry: `v1 · role · what · its parameters` (series ids, window start rounded
     to the day, region, limit). An entry written by an owner's read is found only by an owner; one written by a
     viewer's read only by a viewer. Today's one owner makes the `owner` entries per-user in effect; the up-to-5
     viewers share the `viewer` entries, which hold only what RLS gave a viewer — rows of shareable sources.
   - portfolio records (lists, lots, targets, IPS) and anything computed from them: `v1 · owner · user id · …`. A rule
     of its own, beside the key: the module has two helpers, `sharedByRole()` and `ownerOnly()`, and a portfolio read
     can only be made through `ownerOnly()`, which refuses any role but `owner` before looking anything up.
   - an account without a role is never served from the cache and never fills it.
   - the company page's outside answers: `v1 · owner · company · symbol`, 15 minutes as today (REQ-1605), read only
     after the role is known to be `owner` — a viewer causes no outside call and finds no entry.
4. **How an ingest refreshes it.** Each entry carries the tags of the sources it read (`src:fred`, `src:yahoo`,
   `src:finnhub`, `kind:radar`, `digest`, …). A new Route Handler `POST /api/revalidate` checks a bearer secret
   (`REVALIDATE_TOKEN`: the site's second server secret, in Vercel's environment and in GitHub Secrets; compared in
   constant time; the handler accepts only tag names from a fixed list) and calls `revalidateTag(tag, { expire: 0 })`.
   The ingest, digest and regenerate **workflows** call it as their last step, after the rows are stored. The
   scheduler (pg_cron, [[ADR-0103-scheduler-supabase-pg-cron]]) does not change. The owner's own edits (add a ticker,
   a lot, a target) refresh their `ownerOnly()` entries from the server action that made them (`updateTag`).
5. **The fallback by age.** Every entry also has a maximum age, so a missed call cannot leave old data for long:
   2 hours for feeds and what is built from them, 24 hours for daily prices, macro and the digest, 15 minutes for the
   company page's outside answers, 24 hours for portfolio records. "Updated … Tbilisi" and the stale badge are
   computed from the cached rows' own times, so they keep telling the truth about the data shown.
6. **What stays uncached.** The session check in `web/proxy.ts`, the role read, every write, the add flow's outside
   checks, and the Regenerate status.

### What it would save, by the Phase 0 numbers

A warm page would make 2 calls to Supabase (session check, role) and a handful of cache lookups instead of the reads
below. Lab stand-in: 40 ms per call, many of them side by side.

| Page | Data-API calls per request now | With the cache, warm | Data on screen now, phone / desktop, ms |
|---|---|---|---|
| Overview | 34 | 1 (role) | 955 / 674 |
| Georgia | 22 | 1 | 1084 / 683 |
| News | 14 | 1 | 632 / 413 |
| Radar | 5 | 1 | 686 / 425 |
| Digest | 2 | 1 | 688 / 482 |
| Series | 7 | 1 | 745 / 459 |
| Company | 23 (+10 outside calls on a first open) | 1 (0 outside within 15 minutes, also after a cold start) | 1020 / 781 |
| Watchlist | 15 | 1 | 697 / 527 |
| Portfolios | 54 | 1 | 2465 / 1387 |
| Analytics, Factsheet | 60 | 1 | 1909 / 1398, 1605 / 1243 |

How much time that removes on the live site is **not known**: the lab's portfolio-page times include the fake
database's own work, and the price of a lookup in Vercel's store has not been measured. The call counts are exact.

## Alternatives considered

- **A. `use cache: remote`, read with a server key, access rules repeated in code.** The highest hit rate (one entry
  for everyone) and the documented Next.js 16 path. Rejected as the recommendation: a cached function cannot use the
  cookie-bound client, so it would have to read with a key that goes around RLS — the site's first such key
  ([[ADR-0101-data-and-access-model]]: "The Supabase service-role key is not used by the job or the site") — and one
  mistake in the repeated rule would show a viewer an owner-only row. Entries are also emptied by every deploy.
- **B. `use cache: remote` for shareable rows only, read with a dedicated low-rights reader** (a database identity
  that can read what a viewer can); owner-only data uncached. Safe by construction, no RLS bypass. But most of what
  the owner sees comes from non-shareable sources (Yahoo prices, Finnhub news, the Radar feeds, NBG, the digest,
  every portfolio record), so the owner — the main reader — would gain almost nothing; it needs a new stored
  credential for that reader. Kept as the fallback if `unstable_cache` does not persist on Vercel Hobby.
- **C. The reader's access token as an argument of a `use cache` function.** Rejected: the token becomes part of the
  key and changes about every hour, so entries are per user per hour and a secret sits in the cache's keys.
- **D. Refresh by age only, no endpoint.** One secret fewer and no workflow step. Data would be up to 2 hours (feeds)
  or 24 hours (prices) late after a run unless the ages are made short, which gives the cache back. Kept as the
  fallback inside the decision, not as the only means.
- **E. No cross-request cache** — keep only Phase 0's fixes. Nothing to secure; REQ-1603 stays unmet and the reads per
  request stay as in the table.
- **F. A cache in Supabase itself** (materialised views or a prepared "page" row per role written by the ingest job).
  Moves work to the job and keeps RLS, but changes the schema and the job for every page, and the site would still
  make a round trip per page; larger than this batch.

## Consequences

- One new server secret (`REVALIDATE_TOKEN`) and one new public endpoint that does nothing but mark tags stale; a
  wrong or missing token changes nothing. The owner sets the secret in Vercel and in GitHub (never the agent).
- The three workflows get one more step each (a `curl` to the endpoint); a failed call does not fail the run — the
  age fallback covers it — but is written to the run's log.
- Correctness now depends on two code rules that RLS used to carry alone: the key always holds the role read in this
  request, and portfolio reads go only through `ownerOnly()`. Both get tests (Verification) and a line in REVIEW.md's
  domain invariants.
- A change of a source's sharing flag, or of a viewer's role, takes effect at the next refresh of the affected entries
  (at most the entry's age) rather than at once; the migration or the owner's action that changes it should call the
  endpoint for the affected tags. Removing a viewer's account takes effect at once: without a role nothing is served.
- Entries outlive a deploy, so a deploy that changes a stored shape must bump the key's version.
- `unstable_cache` carries "unstable" in its name and Next.js steers new code to `use cache`; a later Next.js may ask
  for a migration. The module boundary (`web/lib/cached.ts`) keeps that in one file.
- The proxy's session check and the role read remain on every request (2 calls); removing them is a decision about
  authentication, not about this cache.

## Verification

Before building (a probe, as [[ADR-0103-scheduler-supabase-pg-cron]] did):

1. On a Vercel preview deployment of this project (Hobby), a test route wrapped in `unstable_cache` returns the time
   it was computed; it is called, the function is left idle until it goes cold, and called again: the same time must
   come back. `revalidateTag` from a Route Handler must then change it. The result, with the Vercel documentation page
   on the store and its Hobby limits, is written into [[vercel-hobby]] with its date and source.
2. A captured cookie-bound client inside `unstable_cache` works under `cacheComponents` (no "request data inside a
   cache scope" error in the production build).

After building (SPEC-0016 AC-1603, AC-1604, AC-1605):

- Unit tests on the key builder: every key holds the role; every `ownerOnly()` key holds the user id; `ownerOnly()`
  refuses `viewer` and an account without a role; no token or cookie value appears in a key.
- e2e with the fake Supabase in both roles and both orders (the fake gains a viewer account whose reads return only
  shareable sources and no portfolio row, as RLS does): owner then viewer, and viewer then owner, on every main page —
  the viewer's page holds no row of a non-shareable source and no portfolio data; the second request of the same role
  makes at most the session check and the role read (the fake's counter, `web/e2e/speed.spec.ts`).
- Refresh: before → `POST /api/revalidate` → after shows the new row and the new "Updated … Tbilisi"; a call with a
  wrong token changes nothing and answers 401; with the endpoint never called, the row appears once the age passes.
- The company page: a second open within 15 minutes makes 0 outside calls, a viewer's open makes 0.
- `web/e2e/speed.spec.ts` again, the table added to docs/perf/.
