---
id: SPEC-0022
type: spec
title: Generate newsletter — three period choices ("Since my last issue", "From - to", one past month) and the tick box "Skip what I already have"
status: review
created: 2026-12-23
updated: 2026-12-23
intent: "[[intent]]"
adrs:
  - "[[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]"
  - "[[ADR-0109-one-newsletter-workflow-schedule-and-generate]]"
  - "[[ADR-0110-one-guard-core-and-the-writers-boundary]]"
  - "[[ADR-0111-skip-tick-box-is-a-column-of-the-request-row]]"
related:
  - "[[SPEC-0019-regulatory-newsletter]]"
  - "[[PLAN-0006-regulatory-newsletter]]"
  - "[[PLAN-0007-newsletter-generate]]"
---

# SPEC-0022: Generate newsletter — three period choices and "Skip what I already have"

## 1. Problem and goal

[[SPEC-0019-regulatory-newsletter]] REQ-1904 gives the Generate form two periods: "Last 30 days" and one past
calendar month. Both repeat. An owner who generates twice in a month gets the same stories twice, and "Last 30 days"
has no tie to what the owner already holds. The owner decided on 2026-12-23, before Generate was built:

> "The period has three choices: 'Since my last issue' (the default), 'From - to' with two dates, and one past
> calendar month. A tick box 'Skip what I already have', ticked by default: an item that an earlier good issue
> already covered is left out. It must work by the item, not only by the date, so that nothing published later on
> the same day is lost. The automatic monthly issue is always complete and never skips anything. When little or
> nothing is new, say so plainly. Never fill up with old items."

This spec defines exactly that. It serves G13 (nothing in an issue that was not read), G9 (owner only), G6 (opening
a page calls no outside service) and G3 (a run repeated does no harm).

**How this spec sits beside SPEC-0019 — the route that does not block the running build.** SPEC-0019 is approved and
frozen, and [[PLAN-0006-regulatory-newsletter]] is being built on it (T13 merged, T14 onwards open; the first
automatic issue is due on 3 January 2027). Reopening SPEC-0019 would set it to draft, and the graph gate (an
automatic check, rule CHAIN-PLAN in `tools/context_graph.py`) fails a plan that is in progress on a spec that is not
approved. So SPEC-0019 is **not reopened and not edited**. This spec is a separate, small spec that **amends** it.
It does not use the `supersedes` link: that link is for replacing a whole document (the gate then demands the old
one be marked superseded), and SPEC-0019 stays in force. The link used is `related`, as SPEC-0019 §3 itself does
for the approved specs it changes ("they are not edited; this list is the record"). Where the two differ, this spec
wins for Generate's period and the tick box, and nothing else of SPEC-0019 changes.

**What this spec replaces and adds in SPEC-0019** (the record; SPEC-0019's text stays as it is):

| SPEC-0019 text | What happens to it |
|---|---|
| REQ-1904 (a): "the period — 'Last 30 days' by default, or one past calendar month from a list of the months that have stored Radar items, each marked 'partial' …" | **Replaced** by REQ-2201 and REQ-2202. The month list and its "partial" mark are kept, word for word, as the third choice. "Last 30 days" is no longer a choice on the form. |
| REQ-1904, the rest: (b) focus topics, (c) own links, the progress steps, "only a reference … is passed to the workflow", "Anyone but the owner gets 'not allowed'" | **Kept.** REQ-2203 adds one rule to (b): the counts are counted after the skip. |
| §2 scenario 2: "keeps 'Last 30 days'" | **Read as** "keeps 'Since my last issue'". |
| REQ-1902, the list of what is kept for every run | **Added:** whether "Skip what I already have" was ticked (REQ-2206; a migration — §10). |
| REQ-1903, the monthly issue | **Kept, and made explicit** by REQ-2204: it never skips. |
| REQ-1909: "never an item added to fill space; an issue of 3 items is a valid issue" | **Kept, and made testable for old items** by REQ-2205. |
| REQ-1914, the limits | **Kept.** REQ-2205 adds: a press that is answered "nothing new" starts no run, so it uses none of the 3. |
| AC-1909, AC-1912 | **Kept.** AC-1912's hand start "for the last 30 days" is a start from GitHub's own page, where an empty period still means the last 30 days ([[ADR-0109-one-newsletter-workflow-schedule-and-generate]], decision 1). |

Nothing is built by this spec until the owner approves it. Generate itself (PLAN-0006 T15) has not been built.

## 2. Users and scenarios

1. On 14 January the owner opens Generate. "Since my last issue" is chosen and "Skip what I already have" is
   ticked. Under them the form says "From January 3 to January 14, 2027 · 41 new items · 6 already covered and left
   out". The owner presses Generate and gets an issue that holds none of the six.
2. The last issue was written at 10:00 on 3 January. The FSB published a report at 16:00 the same day. On 14
   January the period starts on 3 January again, the items the first issue covered are left out one by one, and the
   FSB report is a candidate. Nothing of that afternoon is lost.
3. The owner picks "From - to", 1 December to 20 December, to re-read a stretch, and takes the tick off. The issue
   is complete for those days, whatever earlier issues held.
4. The owner picks "December 2026" from the month list with the box ticked, two days after the automatic December
   issue. The form says "Only 3 new items in this period. The issue will be short." The owner may generate it or not.
5. A bad day: the owner presses Generate an hour after the last issue. The form says "Nothing new: every Radar item
   of this period is already in an earlier issue. No issue was started, and no run was used." The button shows the
   same "3 runs left today" as before.
6. A bad day: somebody sends the server a request with the dates "2026-13-45", a date in the future, or a period of
   three years. The server refuses each with a plain message; nothing is stored and no run starts.
7. On 3 February the automatic issue for January is written. It is complete: it holds what the owner's own issues of
   January already covered, because it never skips.

## 3. Scope

- **In:** the period part of the Generate form (three choices) for the regulatory kind; the tick box and the rule
  "covered by an earlier good issue", by the item; what is said and stored when little or nothing is new; how the
  choices reach the job; the checks on dates; what an issue says about its own skipping.
- **Out:**
  - Everything else of Generate — the button, the progress steps, the limits, the focus topics, the owner's links
    and pasted text. They stay as SPEC-0019 defines them (REQ-1904 b and c, REQ-1913, REQ-1914).
  - The guard and the writer's rules. Neither changes (REQ-2207).
  - The automatic monthly issue, except the one sentence that it never skips (REQ-2204).
  - The Weekly letter's period choices (SPEC-0020). The tick box and the stored column are made for any kind; the
    weekly kind's own choices are its spec's.
  - Hiding, editing or deleting an earlier issue. Every issue stays as it is.
  - A hand start from GitHub's own page. It keeps its four inputs and never skips (REQ-2206).

## 4. Requirements

All of them come from the owner's message of 2026-12-23 quoted in §1. A **day** in this spec is a day in UTC — the
clock the monthly issue already uses ("by an item's published date in UTC", SPEC-0019 REQ-1903) — so a day changes
at 04:00 in Tbilisi (open question 1). A **good issue** is a row of `markets.issues` with `status = 'ok'`; the only
other status is `rejected`, and a refused issue never counts for anything here.

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2201 | **Three period choices.** The Generate form of the regulatory kind offers, in this order: (1) **"Since my last issue"**, chosen when the form opens (REQ-2202); (2) **"From - to"**, two dates, both days included; the second may not be later than today, the first may not be later than the second, and the two may be at most 92 days apart, both counted; (3) **one past calendar month**, from the list SPEC-0019 REQ-1904 (a) already defines — the months that have ended and have stored Radar items, newest first, each marked "partial" by that requirement's own rule. Every choice becomes one pair of days, first and last, both included; an item belongs to the period when its published time, in UTC, is on one of those days. Under the choices the form shows the pair in words ("From January 3 to January 14, 2027") before anything is started. "Last 30 days" is not offered. | G13 | must |
| REQ-2202 | **What "my last issue" means.** It is the good issue of the same kind whose period ends latest — its stored `period_end`, whoever started it, the automatic monthly issue included; not the one written last, because an issue for an old month written yesterday must not pull the start back. The period is from **that `period_end` day itself, included**, to today. Starting on the same day and not on the next one is on purpose: the earlier issue was written during that day, so what was published later that day is still new, and REQ-2203 leaves out what it already covered. When the last period ended more than 92 days ago, the period is the last 92 days and the form says "Your last issue ended more than 92 days ago. This covers the last 92 days." When there is no good issue of the kind yet, the period is today and the 29 days before it, and the form says "No earlier issue. This covers the last 30 days." The start is worked out by the server from the database at the moment of the press, never taken from the browser. | G13 | must |
| REQ-2203 | **"Skip what I already have" — by the item.** A tick box under the period, ticked when the form opens, for all three choices. When it is ticked, a stored Radar item that is **covered** is left out before the shortlist is chosen, so it takes none of the 24 places, is not read, is not given to the writer and cannot be in the issue. An item is covered when a good issue of the same kind **summarised** it: `markets.issue_sources` holds a row with `used = true` whose `item_link` is the item's link and whose `issue_id` is an issue with `status = 'ok'` and the same `kind`; and, because one candidate can carry several stored items of one institution and day, every link in the `links` list of that candidate's entry in the issue's `shortlist` is covered with it. This counts the items under the four topics and under "Also worth knowing" alike — both were written about. It does **not** count an item listed under "Could not be read" or withheld by its source's terms (`used = false`): the owner was given a title and a link, not the content, and a source that failed once may be readable the next time. It does not count a candidate the writer read and passed over, an owner's own link (it has no `item_link`), or anything of a refused issue. The focus-topic counts of SPEC-0019 REQ-1905 are counted after the skip, so the count shown is still the count the job works from. | G13 | must |
| REQ-2204 | **The automatic monthly issue is always complete.** A scheduled issue never skips: the tick box does not exist for it, the job ignores the stored choice for any run whose origin is "scheduled", and the database refuses a scheduled request that carries it. The same holds for a hand start from GitHub's own page, which has no tick box: it is complete. | G3 | must |
| REQ-2205 | **Little or nothing new is said plainly, and old items never fill an issue.** The **new items** of a choice are the stored Radar items of the period, less the covered ones when the box is ticked; the site and the job count them by the same rule. The form shows the count as soon as a choice is made, from the database alone: "41 new items · 6 already covered and left out". **Nothing (0):** the Generate button is not active, and a request sent anyway is refused by the server before any run is started and before anything is stored, with "Nothing new: every Radar item of this period is already in an earlier issue. No issue was started, and no run was used." — or, when the period holds no item at all, "No Radar items in this period. No issue was started, and no run was used." Such a press starts no run, so it does not count towards the 3 runs a day or the 30-minute pause (SPEC-0019 REQ-1914). **Little (1 to 4):** the form says "Only 3 new items in this period. The issue will be short." and the owner may still generate; the issue then carries the line "Short issue: only 3 new items in this period." **If the job itself finds nothing new** — the count changed between the press and the run — it makes no writer call, stores no issue the page shows, records the run as a refused row with the fixed reason "Nothing new in the period — no issue was written.", ends without a failure email, and the form shows that sentence with "This run counted towards today's limit." **Never filled:** the job never widens the period, never drops the skip and never adds an item from outside the period or from the covered set to reach a size; an issue of one item is a valid issue. | G13, G9 | must |
| REQ-2206 | **How the choices travel.** The browser sends the server the name of the choice and, for "From - to", two dates as `YYYY-MM-DD`, or for a month `YYYY-MM`, and the tick. The server checks the owner first, then the values: an exact pattern, a real calendar date, the rules of REQ-2201, a month only from its own list. It works out the pair of days itself, stores them in the existing columns `period_start` and `period_end` of a new row of `markets.issue_requests`, and stores the tick in one new column of that row (§10, [[ADR-0111-skip-tick-box-is-a-column-of-the-request-row]]). It then starts the workflow with what ADR-0109 already names and nothing more: `kind`, `origin` = `generated`, `period` empty, `request` = the row's id. **The workflow's four inputs do not change**, in name or meaning; no date and no tick is ever a workflow input, a run name or a log line. The job reads the row and **checks it again** before using it: the first day not after the last, the last day not after today, at most 92 days, and the tick honoured only for a generated run. A row that fails is refused with a fixed sentence and nothing is read or written. Dates reach the database only as typed query values and never become part of a command line. | G9, G3 | must |
| REQ-2207 | **Owner only; the guard, the writer and the limits unchanged; the issue says what it did.** Only the owner may open the form, read the counts or start a run; anyone else gets "not allowed" from the server whatever the page shows, and the database gives a viewer no row of issues, requests or reading records, as today. The guard's rules, the writer's instructions and tools, and the limits of REQ-1914 are not changed by this spec; a covered item that appeared in a writer's answer would be refused by the guard's existing rule "an item is not one of the read candidates". A good issue written with the tick on carries, by code, the line "Left out as already covered: 6 items." (not shown when the number is 0), and the count is stored in the issue's body. The issue's title follows SPEC-0019 REQ-1911 from the pair of days; a period of one single day, which that requirement did not foresee, is titled with the one date — "International Regulatory Review — January 14, 2027" (**hypothesis**, confirmed by approving this spec). | G9, G13 | must |

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2201 | Given the form of the regulatory kind, When the owner opens it at 375 and 1440 px, light and dark, Then the three choices stand in the order of REQ-2201 with "Since my last issue" chosen, "Skip what I already have" is ticked, "Last 30 days" is not offered, the chosen period is shown in words, and opening the form made no request to any outside service. | You open Generate and see three period choices, the first one chosen, and a ticked box under them. | e2e `web/e2e/newsletters.spec.ts` "the generate form"; e2e `outside-calls.spec.ts` |
| AC-2202 | Given good issues whose periods end on 30 November (written yesterday), 3 January and — refused — 10 January, and today 14 January, When "Since my last issue" is resolved, Then the period is 3 January to 14 January, both included; given a newest end 120 days ago, Then it is the last 92 days with the fixed sentence; given no good issue, Then it is today and the 29 days before with the fixed sentence; and a start date sent by the browser is ignored. | You see "From January 3 to January 14, 2027" under the choice. | unit `web/tests/newsletter-period.test.ts` "since my last issue", one case per state |
| AC-2203 | Given "From - to" requests with: 1 to 20 December; the same day twice; a second date of tomorrow; the first after the second; 93 days; "2026-13-45"; "2026-02-30"; a date with text after it; and a month that is not on the list or has not ended, When each is sent as the owner, Then only the first two are accepted, each other is refused with a plain message naming the fault, nothing is stored and no run is started. | You type a date in the future and see "The second date cannot be later than today." | unit `web/tests/newsletter-period.test.ts` "from - to" and "a past month"; unit `web/tests/newsletter-generate.test.ts` "a refused period starts nothing" |
| AC-2204 | Given one shared fixture — an earlier good issue with items under two topics, one under "Also worth knowing", one listed under "Could not be read", one withheld by terms, one read candidate the writer passed over, a merged candidate with two links, an owner's link, and a refused issue with one used-looking item — and a period that holds all of them plus four items published later on the earlier issue's last day, When the covered set is worked out by the site and by the job, Then both give the same set: the topic items, the "Also worth knowing" item and both links of the merged candidate, and nothing else; and with the tick on the job's shortlist holds none of them and holds the four later items. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_skip.py` and `web/tests/newsletter-new-items.test.ts` on the one fixture `tests/fixtures/newsletter_covered.json`, each asserting the same links |
| AC-2205 | Given the fixture of AC-2204 and the tick off, When the job builds the shortlist, Then it equals the shortlist built today with no skip at all (the covered items are candidates again); and given a request of origin "scheduled" whose stored tick is forced on in the test, Then the job skips nothing; and the database refuses to store a scheduled request, or a request without a creator, that carries the tick. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_skip.py` "tick off" and "a scheduled run never skips"; database test `tests/db/test_issue_access.py` "the tick only on the owner's generated request" |
| AC-2206 | Given a period with 0 new items because all are covered, a period with no item at all, and a period with 3 new items, When the form shows each and the owner's Generate is requested for each, Then the first two show their fixed sentence, the server refuses them, no request row is stored, GitHub is not called, and "runs left today" is the same number before and after; the third shows "Only 3 new items in this period. The issue will be short." and starts one run. | You press Generate twice in an hour and read "Nothing new … no run was used"; the runs left do not go down. | unit `web/tests/newsletter-generate.test.ts` "nothing new starts nothing" and "little is said and still starts" |
| AC-2207 | Given a stored request with the tick on whose period holds only covered items by the time the job runs, When the job's first step runs, Then no writer file is written, the run makes no writer call, one row with status `rejected` and the fixed reason "Nothing new in the period — no issue was written." is stored, the run does not end as failed, and the issue list shows nothing new; and the workflow file skips the writer steps on that outcome. | You see "Nothing new in the period — no issue was written. This run counted towards today's limit." on the form. | unit `tests/test_newsletter_run.py` "nothing new by the time the job runs"; unit `tests/test_newsletter_workflow.py` (reads the file's step conditions) |
| AC-2208 | Given a period of 40 items of which 38 are covered, the tick on, and a recorded writer answer that holds the 2 new items — and a second recorded answer that adds one covered item — When the run is judged, Then the first is stored as a good issue of 2 items carrying "Short issue: only 2 new items in this period." and "Left out as already covered: 38 items.", and the second is refused by the guard's existing rule; in neither case did the job read or hand over a covered item, widen the period or drop the skip. | You open a short issue and read, under its title, how many items were left out as already covered. | unit `tests/test_newsletter_run.py` "never filled with old items"; unit `tests/test_newsletter_guard.py` unchanged and green; e2e `newsletters.spec.ts` "the issue page" (the two lines) |
| AC-2209 | Given request rows changed one way at a time after they were stored in the test — a last day after today, a first day after the last, a period of 200 days, the tick on a scheduled row — and a workflow started with a `request` that is not an id, When the job's first step runs, Then each is refused with a fixed sentence before any source is requested; and the workflow file still declares exactly the four inputs `kind`, `origin`, `period`, `request`, uses them only through environment variables, and its run name holds no date of a generated run. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_run.py` "the stored request is checked again"; unit `tests/test_newsletter_workflow.py` "four inputs" (exists today; must stay green unedited) |
| AC-2210 | Given an owner, a viewer, an account without a role and a signed-out visitor, When each asks the server for the new-item count and sends a Generate request, Then only the owner gets a count and a start; the others get "not allowed" (the visitor the login page) before the database or GitHub is asked; and a direct database read as viewer, no role and anonymous still returns 0 rows of requests, the new column included. | You see the form; a viewer does not — a test proves that part. | unit `web/tests/newsletter-generate.test.ts` "who may ask"; database test `tests/db/test_issue_access.py` (existing cases, green with the new column) |

## 6. Success measures and evals

The owner was not asked "how will we know it works?" for this change (the owner asked for documents ready to
approve, with no questions in between); these are Claude's proposal (**hypothesis**), approved or changed with the
spec.

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-2201 | Items in an issue generated with the tick on that an earlier good issue of the kind already summarised | 0 | AC-2204 and AC-2208 in the `unit` gate; on live, a read-only count the plan records after the first two generated issues | Every change; the first two generated issues |
| M-2202 | Items published in the period and not covered that the skip wrongly removed (the "later the same day" case) | 0 | AC-2204's four later items, in the `unit` gate | Every change |
| M-2203 | Runs used by a press that had nothing new | 0 | AC-2206 in the `unit` gate; the owner's check on live in the plan | Every change; once on live |
| M-2204 | Covered sets worked out by the site and by the job on the shared fixture that differ | 0 differences | AC-2204, both test files on one fixture | Every change to either side |

No eval set for a model is added: this spec changes which items are chosen, by code, and changes nothing the writer
or the guard does.

## 7. Non-functional requirements

- **Speed.** Opening the form makes database reads only: the latest period end, the covered links of the kind and
  the items of the period. At the present size — tens of issues, a few hundred Radar items a month — these are small
  reads; the page's JavaScript budget in the `e2e` gate is not raised.
- **Cost.** No new service, package or secret. A press with nothing new costs no run and no writer call. A skipped
  item is not fetched, so an issue with the tick on makes fewer requests, never more.
- **Security.** The dates and the tick are outside input: checked on the server by pattern and by calendar, stored
  as typed values, checked again by the job, and never placed in a command line, a workflow input, a run name or a
  log (REQ-2206). The repository's run pages are public; they keep showing only the kind, the origin and counts.
  The new column is in an owner-only, append-only table and changes no policy or grant. Nothing here gives the
  writer a new tool or a new file.
- **Truth.** The skip removes candidates; it never adds one. Nothing about the guard is loosened.
- **Language.** English, en-US dates ("January 14, 2027"), as SPEC-0019.
- **Accessibility and phone.** The three choices are one group of radio buttons with a visible label; the two date
  fields and the tick box are at least 44 px high on a phone; the count line is announced to screen readers when it
  changes; it works at 375 px in light and dark.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| An item a feed delivers late — published before the last issue's end day, stored after that issue was written — is outside "Since my last issue" | It is in no issue unless the owner asks for those days | "From - to" reaches it, and with the tick on only what is new comes back; the next automatic monthly issue is complete; `markets.feed_items` keeps when each item was stored (`as_of`), so a later spec can start from that instead |
| The same story stored again under a new address is not "covered" — the rule is by the stored link | A story can come back once | Within one period the existing rule already counts a repeated title once; the owner sees it and can say so; matching by title across issues is left out on purpose, because it would hide a different document with the same name |
| An item listed under "Could not be read", or withheld by its source's terms, is not covered, so it can be listed again | The same title and link under "Could not be read" in two issues | By the owner's choice of meaning — "covered" is "summarised" (REQ-2203); with "Since my last issue" only the one shared day can repeat; at most 5 are listed |
| A candidate the writer read and passed over is not covered | It is a candidate again in an overlapping period | That is correct: the owner was never told about it; only the one shared day overlaps by default |
| The site and the job each work out the covered set | They could drift apart, and the count shown would differ from what the job does | One shared fixture, two tests that must give the same links (AC-2204, M-2204); if the job disagrees at run time, REQ-2205's "the job itself finds nothing new" covers the worst case |
| Decided by Claude (**hypothesis**): a run in which the job finds nothing new ends without a failure email and is stored as a `rejected` row with a fixed reason, because the table has only the statuses `ok` and `rejected` | "Rejected" here means "not written", not "the guard refused it" | The reason is a fixed sentence the form shows as it is; no new status and no change to the check on `status`; a scheduled run is never in this case |
| A period of one day, or one that ends today, is a part of a day | The issue may hold very little | REQ-2205 says so before the run and in the issue; the next "Since my last issue" starts on that same day and loses nothing |
| Adding a column to an append-only table | A fault in the migration would touch a table the first automatic issue needs | The migration only adds — one column with a default and one check; no policy, grant or trigger is changed; it is merged before PLAN-0006's freeze (1 January, 12:00 UTC) or after the issue of 3 January is seen, never between ([[PLAN-0007-newsletter-generate]]) |
| Decided by Claude (**hypothesis**): the numbers 92 days, "little" = 1 to 4, and the fallback of 30 days | Too tight or too loose in real use | Each is one number in one place; open question 3 |

## 9. Open questions

Three, each with a recommended answer. Approving the spec as it stands accepts the recommendations.

1. **Which clock is a "day"?** Recommended and written above: UTC, because the automatic monthly issue and the
   stored items already use it, so "December 2026" means the same thing for both. The cost: in Tbilisi a day changes
   at 04:00, so "to today" at 02:00 at night still ends on yesterday's date. The other answer, Tbilisi days, would
   make a generated month differ from the automatic one by four hours at each end.
2. **Does "my last issue" include the automatic monthly issue, and an issue for an old period?** Recommended and
   written above: it is the good issue whose period ends latest, the monthly one included (REQ-2202). The other
   answer — only issues the owner generated — would make the first Generate after 3 January start from an older date
   and lean wholly on the skip.
3. **The three numbers.** Recommended: "From - to" at most 92 days; "little" means 1 to 4 new items; with no earlier
   issue the period is the last 30 days. Any of them can be changed by a word.

## 10. Does it need a migration? — yes, one small one, for the tick box only

Read in `supabase/migrations/20261224000100_spec0019_issues.sql` on 2026-12-23 (the file, not the live database).

**The period fits what exists.** Both tables hold two plain dates and no rule that forces a month:

- `markets.issue_requests`: `period_start date not null`, `period_end date not null`, `check (period_end >= period_start)`.
- `markets.issues`: `period_start date not null`, `period_end date not null`, `check (period_end >= period_start)`.

The job already writes ranges into them (a hand start stores "today and the 29 days before"). All three choices are
one pair of days, so **no change is needed for the period**, and the workflow's `period` input (`YYYY-MM` or empty)
is not touched: a run started by the site passes it empty and the job reads the days from the request row, as
`ingest/newsletter.py` `open_request` already does.

**The tick box does not fit.** The request row's columns are, in full: `id uuid`, `kind text`, `period_start date`,
`period_end date`, `origin text`, `focus text[]`, `links jsonb` (checked to be a list of at most 5), `created_at
timestamptz`, `created_by uuid`. There is no free JSON column and no spare field; `links` is checked to be a list,
and `focus` holds topic names the job validates. So the tick needs **one new column on `markets.issue_requests`**:

- `skip_covered boolean not null default false`, and
- one check: the tick may be true only on a row whose `origin` is `generated` and whose `created_by` is set — that
  is, only on a request the owner stored from the site; never on a scheduled row or a hand start (REQ-2204).

It only adds. No existing column, check, policy, grant or trigger is changed or removed; rows stored before it read
`false`. `markets.issues` and `markets.issue_sources` need **nothing**: what an issue says about its skipping goes
into the existing `body jsonb`, and "covered" is read from the existing `issue_sources.used`, `issue_sources.item_link`
and `issues.shortlist`.

The decision and its alternatives — among them a fifth workflow input, which needs no migration but would put an
owner's choice on a public run page — are in [[ADR-0111-skip-tick-box-is-a-column-of-the-request-row]]. The
migration itself is **not written yet**; it is the first task of [[PLAN-0007-newsletter-generate]] and reaches live
only by a merge with the owner's yes.

**Not verified:** the live database's tables (only the migration file was read); that adding a column with a default
to these append-only tables passes on Supabase without firing the "refuse change" triggers — expected, because the
triggers fire on row updates and deletes, and proven only when the plan's first task runs it on the test database;
how many items a real period holds after the skip (no database access); whether the hand-run first issue (PLAN-0006
T12) has been written — its record was not in the plan when this was written, so "my last issue" was tested on no
real row.

## Change history

- 2026-12-23 — first version, from the owner's decision of 2026-12-23. Not yet reviewed by the spec reviewer.
