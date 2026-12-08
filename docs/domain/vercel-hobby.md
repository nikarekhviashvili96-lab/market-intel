---
id: vercel-hobby
type: domain
title: Vercel Hobby plan — use restriction and limits
status: living
updated: 2026-12-08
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
- Ticker logos: `https://financialmodelingprep.com/image-stock/{TICKER}.png` answers without a key (2026-12-08: 200
  for AAPL, MSFT, SPY, GLD, BRK-B; 404 for an unknown ticker).
