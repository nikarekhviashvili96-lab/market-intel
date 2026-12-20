---
id: supabase-free-plan
type: domain
title: Supabase Free plan — limits and inactivity pause
status: living
updated: 2026-12-20
related:
  - "[[SPEC-0001-foundation-walking-skeleton]]"
  - "[[ADR-0106-closes-in-one-answer]]"
---

# Supabase Free plan

Checked 2026-11-15, except "The size of one data-API answer", read 2026-12-20. Neither page shows a last-updated date.

## Inactivity pause

Source: <https://supabase.com/kb/faqs/platform/free-project-pausing>.

- Only Free projects are paused: "If a Free project gets too little database activity over a week, Supabase
  pauses it."
- What counts: "Opening the project in the dashboard or sending real requests from your app both count as
  activity." — so the daily job's database writes are real requests and count.
- No guarantee: "A few requests a day is usually enough to keep a project running, though that isn't a guarantee."
  The exact threshold is not published.
- Warning: an email about a week before a pause, and another when it happens.
- A paused project keeps all its data and settings; it can be restored (separate restore guide).
- Supabase's advice: if people rely on the project, upgrade to a paid plan.

Consequence for this project: the daily job runs every day (weekends included) and writes at least its run record,
so there is database activity daily; the owner's warning email is the backstop.

## Built-in email (invites, password reset)

Source: <https://supabase.com/docs/guides/auth/auth-smtp> (no last-updated date shown), read 2026-11-15.

- Rate limit: "Currently this value is set to 2 messages per hour" — may change without notice.
- "Supabase Auth will refuse to deliver messages to addresses that are not part of the project's team." Sending to
  anyone else needs a custom SMTP server.
- "Not meant for production use"; no SLA.

Consequence: invite and reset emails reach only the owner (a team member); viewers need another path or a custom
SMTP service.

## Limits

Source: <https://supabase.com/docs/guides/platform/billing-on-supabase>.

- Two free projects (counted across organisations where you are Owner or Administrator); paused projects do not
  count toward the limit.
- Per project: 500 MB database, 50,000 monthly active users, 5 GB egress, 1 GB storage, 500,000 Edge Function
  invocations.

## The size of one data-API answer

Read 2026-12-20 for [[ADR-0106-closes-in-one-answer]] (its Verification, the documentation reading). The pages were
fetched and quoted by a subagent of that session; the quotes below are its report of the pages' text, and the pages
show no last-updated date.

- **No limit on the size of one answer is documented.** Pages read, none of which states a byte limit for a response
  of the data API or its gateway on any plan: <https://supabase.com/docs/guides/api>,
  <https://supabase.com/docs/guides/api/securing-your-api>,
  <https://supabase.com/docs/guides/platform/billing-on-supabase>, <https://supabase.com/pricing>,
  <https://supabase.com/docs/guides/database/postgres/timeouts>, and the index of
  <https://supabase.com/docs/guides/troubleshooting> (its linked articles were not opened). The only size limits found
  there belong to other products: Storage "Max file upload size | 50 MB" and Realtime "Max Message Size | 256 KB" on
  the Free plan. "Not documented" is not "no limit": only the probe of ADR-0106 shows whether a large answer arrives.
- **The row limit counts rows.** PostgREST's configuration reference
  (<https://docs.postgrest.org/en/stable/references/configuration.html>, `db-max-rows`): "A hard limit to the number of
  rows PostgREST will fetch from a view, table, or function." The page does not say how it treats a function that
  returns one JSON value; that a value's inside is not cut is **not stated there and not verified** — the probe shows
  it. Supabase's own pages read above do not mention the setting; this project's value is 1000
  (`supabase/config.toml`, `web/lib/paged.ts`).
- **Time limit of one statement.** <https://supabase.com/docs/guides/database/postgres/timeouts>: "The default role
  timeouts are:" … "`authenticated`: 8s", "`anon`: 3s". So a call of a logged-in account that takes the database
  longer than 8 seconds is cut off, unless the project changed the default (not checked).
- **Egress.** <https://supabase.com/pricing>: "5 GB egress" on the Free plan; the billing page's quota table has
  "Egress | 5 GB" and says the quota applies "to your entire organization". Neither page read says "per month" next
  to the figure.

Consequence for ADR-0106: the documentation neither allows nor forbids an answer of about 1 MB (its computed size
for the largest real request); the 8-second statement limit is the documented bound on the time. Both are measured by
`web/scripts/probe-closes.mjs`.

**Measured on this project, 2026-12-20** (the owner ran that script against the real project, logged in as the
owner; one run): one call of `markets.closes` for 21 series over 10 years answered HTTP 200 with **1,258.7 KB** in
**1,691 ms**, and all 52,137 points of the paged read were in it — none missing, none extra, none different. So on
the Free plan, on that day, a data-API answer of about 1.26 MB arrived whole, the row limit of 1000 did not cut the
inside of one JSON value, and the call stayed well under the 8-second limit. The same series read in pages took 53
calls and 3,624.4 KB. Not measured: an answer larger than this, and the same call as a viewer account. Details:
docs/perf/2026-12-15-closes-one-answer.md.
