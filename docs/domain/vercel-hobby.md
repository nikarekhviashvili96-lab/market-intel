---
id: vercel-hobby
type: domain
title: Vercel Hobby plan — use restriction and limits
status: living
updated: 2026-12-30
related:
  - "[[SPEC-0001-foundation-walking-skeleton]]"
---

# Vercel Hobby plan

Checked 2026-11-15.

## Use restriction

Source: Vercel Terms of Service, section 4, <https://vercel.com/legal/terms> (last updated 2026-10-19).

- "You shall only use the Services under a Hobby plan for your personal or non-commercial use." The terms do not
  define commercial use.
- Owner's decision (2026-11-15): at most 5 invited viewers, non-commercial use. More viewers or any commercial use is
  a new decision with its own ADR.

## Limits

Source: <https://vercel.com/docs/plans/hobby> and <https://vercel.com/docs/limits/fair-use-guidelines> (both last
updated 2026-11-12).

- Function maximum duration: 300 s.
- Included per month: 1,000,000 function invocations, 4 active CPU-hours, 100 GB fast data transfer, 1,000,000 CDN
  requests.
- No spend management on Hobby: when a limit is exceeded the feature is generally unavailable until 30 days have
  passed — there is no bill.
- Deployment Protection on Hobby: Vercel Authentication for preview and production deployments.
- Image Optimization on Hobby (https://vercel.com/docs/image-optimization/limits-and-pricing, page updated 2026-11-12,
  read 2026-12-08): 5,000 transformations, 300,000 cache reads and 100,000 cache writes a month; a transformation is
  counted on every cache miss or stale. Past the limit new images "fail to optimize" with HTTP 402 — no bill;
  images already optimized keep working. The site keeps one or two small sizes per picture and a 31-day cache.
- Data cache (`unstable_cache`, [[ADR-0104-cross-request-data-cache]]), checked 2026-12-16:
  - **Size of one entry.** Next.js 16.4.6 itself refuses an entry over 2 MB: it writes "items over 2MB can not be
    cached" to the log and stores nothing, so that read is simply made again on every request (in `next dev` it
    throws instead). Source: `web/node_modules/next/dist/server/lib/incremental-cache/index.js`, the block under
    "FetchCache has upper limit of 2MB per-entry currently", read 2026-12-16. Vercel's own limit per item, the total
    size and the monthly read/write allowance on Hobby: **not verified** — no Vercel page was read.
  - **A captured cookie-bound client inside `unstable_cache` under `cacheComponents: true` works** (ADR-0104
    Verification 2). Proven locally 2026-12-16: `npm run e2e -- cache.spec` builds the production build
    (`next build` finished with no "request data inside a cache scope" error) and serves it with `next start`; with
    `web/lib/cached.ts` wrapping the Markets pages' loaders, a second request of the same role made 1 data-API call
    (the role) where the first made 5–16, and `revalidateTag(tag, { expire: 0 })` from the Route Handler
    `POST /api/revalidate` made the next request read the new rows. This is `next start` on a Windows machine with the
    cache on the local disk — not Vercel.
  - **Does an entry survive a cold start on Vercel Hobby, and does `revalidateTag` from a Route Handler reach every
    instance there (Verification 1): not verified.** It needs a deployed preview and a wait for a cold start. No
    probe route was added: preview deployments sit behind Vercel Authentication (above), so a call without a login
    would not reach it. Until it is checked on a deployment, the cache's effect on the live
    site after a cold start is unknown; within one warm instance it works as measured above.
- **Python beside the Next.js site** (ADR-0120, PLAN-0018 T0; documentation read 2026-12-30, **nothing of it proved on a
  deployment yet**):
  - A `.py` file in `api/` of the project's root becomes a function at the same path; it defines `handler`, a
    `BaseHTTPRequestHandler`. The page offers this for "existing projects" and points new ones to Services
    (<https://vercel.com/docs/functions/runtimes/python/api-directory>, updated 2026-08-12).
  - Python 3.12 by default, 3.13 to 3.15 on request; a bundle holds every reachable file of the project unless
    `excludeFiles` leaves it out; at most 500 MB (<https://vercel.com/docs/functions/runtimes/python>, 2026-12-15).
  - Services (Beta, all plans): a Python service in the same project is private by default, and the site reaches it by a
    binding, without a public address; such calls skip Deployment Protection and the site's proxy
    (<https://vercel.com/docs/services>, 2026-12-16; <https://vercel.com/docs/services/bindings>, 2026-10-29).
  - The sign-in wall of previews also stops the site's own server. The documented way: call the address the reader used
    and pass his cookies on; the bypass secret "is an option but not required"
    (<https://vercel.com/docs/deployment-protection>, 2026-11-24).
  - If a branch matches several rules of `git.deploymentEnabled`, one `true` is enough
    (<https://vercel.com/docs/project-configuration/git-configuration>, 2026-08-25).
- Ticker logos: `https://financialmodelingprep.com/image-stock/{TICKER}.png` answers without a key (2026-12-08: 200
  for AAPL, MSFT, SPY, GLD, BRK-B; 404 for an unknown ticker).
