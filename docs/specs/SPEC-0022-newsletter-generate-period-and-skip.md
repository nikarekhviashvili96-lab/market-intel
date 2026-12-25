---
id: SPEC-0022
type: spec
title: Generate newsletter — three period choices ("Since my last issue", "From - to", one past month) and the tick box "Skip what I already have"
status: approved
created: 2026-12-23
updated: 2026-12-25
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

**What the owner's words leave open.** The quoted words do not say which items an earlier issue "already covered",
where "Since my last issue" starts when issues leave a gap, or which clock a day runs on. Each is an open question
in §9 with a recommended answer and what follows from each answer. The requirements below are written with the
answers so that the spec can be tested; every such place is marked "(open question N)". **The owner answered
them on 2026-12-25** — the recommendations for questions 1 and 3, the middle answer for question 2 (§9) — and the
requirements carry those answers. A place still marked **hypothesis** is Claude's proposal, accepted by approving
the spec.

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
| REQ-1903, the monthly issue | **Kept, and made explicit** by REQ-2204: it never skips. A scheduled run with nothing to write from still ends as a failed run, as today (REQ-2205). |
| REQ-1909: "never an item added to fill space; an issue of 3 items is a valid issue" | **Kept, and made testable for old items** by REQ-2205. |
| REQ-1914, the limits | **Kept.** REQ-2205 adds: a press that is answered "nothing new" starts no run, so it uses none of the 3. |
| AC-1909, AC-1912 | **Kept.** AC-1912's hand start "for the last 30 days" is a start from GitHub's own page, where an empty period still means the last 30 days ([[ADR-0109-one-newsletter-workflow-schedule-and-generate]], decision 1). |

Nothing is built by this spec until the owner approves it. Generate itself (PLAN-0006 T15) has not been built.

## 2. Users and scenarios

Scenarios 4 and 5 depend on open question 1; they are written for its recommended answer, and §9 says how each
reads under the other answer.

1. On 14 January the owner opens Generate. "Since my last issue" is chosen and "Skip what I already have" is
   ticked. Under them the form says "From January 3 to January 14, 2027 · 41 new items · 12 left out (an earlier
   issue already had them)". The owner presses Generate and gets an issue that holds none of the twelve.
2. The last issue was asked for at 10:00 on 3 January. The FSB published a report at 16:00 the same day. On 14
   January the period reaches back to 3 January, because that day holds an item no issue has had; what the first
   issue already had is left out item by item, and the FSB report is a candidate. Nothing of that afternoon is lost.
3. The owner picks "From - to", 1 December to 20 December, to re-read a stretch, and takes the tick off. The issue
   is complete for those days, whatever earlier issues held.
4. The owner picks "December 2026" from the month list with the box ticked, two days after the automatic December
   issue. Three December items reached the Radar after that issue was written. The form says "Only 3 new items in
   this period. The issue will be short." The owner may generate it or not.
5. A bad day: the owner presses Generate an hour after the last issue, and the Radar has taken in nothing since.
   The form says "Nothing new: an earlier issue already had every Radar item of this period. No issue was started,
   and no run was used." The number of runs left today is the same as before the press.
6. A bad day: somebody sends the server a request with the dates "2026-13-45", a date in the future, or a period of
   three years. The server refuses each with a plain message; nothing is stored and no run starts.
7. On 3 February the automatic issue for January is written. It is complete: it holds what the owner's own issues of
   January already had, because it never skips.

## 3. Scope

- **In:** the period part of the Generate form (three choices) for the regulatory kind; the tick box and the rule
  for what an earlier good issue "already had", by the item; what is said and stored when little or nothing is new;
  how the choices reach the job; the checks on dates; what an issue says about its own skipping.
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

**Where each part comes from.**

- **The owner's message of 2026-12-23, quoted in §1:** the three choices and which is the default (REQ-2201); the
  tick box, ticked by default, working by the item so that nothing published later on the same day is lost
  (REQ-2203); the automatic monthly issue is complete (REQ-2204); "say so plainly" and "never fill up with old
  items" (REQ-2205).
- **SPEC-0019 and the accepted ADRs, unchanged:** the month list and its "partial" mark (REQ-1904 a); the UTC day
  of the monthly issue (REQ-1903); choices kept in the database with only a reference passed on (REQ-1904,
  ADR-0108, ADR-0109); owner only (REQ-1901, REQ-1904); the limits (REQ-1914); no outside service when a page
  opens (REQ-1901); the title's pattern (REQ-1911); what may be given to the writer (ADR-0110).
- **Claude's proposals, not the owner's words** — each is an open question of §9 or is marked **hypothesis** where
  it stands: what "already have" means; where "Since my last issue" starts; the UTC day for Generate; the numbers
  92, 1 to 4, and 30; the copy rule and its 30-day look-back; that a press with nothing new is refused before a run
  instead of running; that a hand start from GitHub never skips; the quiet ending of a run that finds nothing new;
  counting apart the items that can never be summarised; the job checking the stored request again; the one-day
  title; every fixed sentence's wording.

Terms used below:

- A **day** is a day in UTC (open question 3) — the clock the monthly issue already uses ("by an item's published
  date in UTC", SPEC-0019 REQ-1903). An item belongs to a day when its published time, in UTC, is from 00:00:00 to
  23:59:59 of that day.
- A **good issue** is a row of `markets.issues` with `status = 'ok'`. The only other status is `rejected`; a
  refused issue never counts for anything here.
- An issue was **asked for** at the `created_at` of its request row (`markets.issues.request_id` →
  `markets.issue_requests.created_at`) — the moment before the job loaded the period's items.
- An item was **stored** at its `markets.feed_items.as_of` — set once, when the Radar first took the item in, and
  never changed afterwards (`ingest/feeds.py` inserts with "on conflict do nothing").
- **The last 92 days** are today and the 91 days before it — from "today minus 91" to today, both counted. A
  period **holds at most 92 days** when its last day is at most 91 days after its first.

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2201 | **Three period choices.** The Generate form of the regulatory kind offers, in this order: (1) **"Since my last issue"**, chosen when the form opens (REQ-2202); (2) **"From - to"**, two dates, both days included; the second may not be later than today, the first may not be later than the second, and the period may hold at most 92 days — the second date at most 91 days after the first (open question 3); (3) **one past calendar month**, from the list SPEC-0019 REQ-1904 (a) already defines — the months that have ended and have stored Radar items, newest first, each marked "partial" by that requirement's own rule. Every choice becomes one pair of days, first and last, both included. Under the choices the form shows the pair in words ("From January 3 to January 14, 2027") before anything is started. "Last 30 days" is not offered. | G13 | must |
| REQ-2202 | **Where "Since my last issue" starts — by the items, but never before the first day of the owner's earliest issue (open question 2; the owner's answer of 2026-12-25, the middle one).** The period ends today. **The earliest issue's first day** is the earliest `period_start` among the good issues of the kind. **The search days** are the days from the later of two days — today minus 91, and the earliest issue's first day — to today. The period starts at **the earliest search day that holds at least one new item** — a stored Radar item that no good issue of the kind has yet had, by REQ-2203's rule. So nothing that is new on a search day can be jumped, whatever periods the earlier issues had: an item published later on an issue's last day, an item a feed delivered late, and a day that a later "From - to" issue stepped over all pull the start back to their day. The start is found the same way whether the box is ticked or not; with the box off the issue is then complete for those days. **Never before the earliest issue's first day:** an item published before that day never pulls the start back, however new it is and even inside the 92 days — the weeks before the owner's first issue are left out; "From - to" reaches them. **Nothing new on the search days:** the period is today alone and REQ-2205's "Nothing new" applies. **Older items are named once and never pulled in:** when new items exist that were published on or after the earliest issue's first day but before the 92 days, the period is not widened for them and the form says, in one line under the period, "12 older items, from October 3, 2026 on, are in no issue and are not in this one. Use 'From - to' for them." (for one: "1 older item, from October 3, 2026, is in no issue and is not in this one. Use 'From - to' for it.") — the number of such items and the day of the oldest. This line changes no period, now or at a later press. Items published before the earliest issue's first day are not counted in this line and not named (**hypothesis**, Claude's: the owner's answer leaves those weeks out, and a line about them would stand on the form at every opening for ever). **No good issue of the kind yet:** the period is today and the 29 days before it, and the form says "No earlier issue. This covers the last 30 days." The start is worked out by the server from the database at the moment of the press, never taken from the browser. | G13 | must |
| REQ-2203 | **"Skip what I already have" — by the item (the meaning of "already have" is open question 1; this is the recommended one).** A tick box under the period, ticked when the form opens, for all three choices. When it is ticked, a stored Radar item of the period that an earlier issue **already had** is left out before anything else is done with it: it takes none of the 24 places, is not read, is not given to the writer and cannot be in the issue. An item is already had when a good issue of the same kind **considered** it: the item's day is inside that issue's period, and the item was stored before that issue was asked for. It makes no difference what the issue then did with it — summarised it, listed it under "Could not be read", withheld it by its source's terms, or passed it over: the owner's issue was chosen from a list that held it. An item is **new** when no good issue considered it: it was published on a day no issue has taken in, or it was stored after the issue that took in its day was asked for — so an item published later on an issue's own last day, and an item a feed delivers late, are both new and are not lost. An automatic monthly issue makes its items considered exactly as a generated one does. **A copy is not new (hypothesis, Claude's, with its bound).** The same-title rule the selection already uses inside one period ("a title stored again on another day is not a second one") is applied **before** the skip and across periods: an item is left out as a copy when a good issue of the same kind **summarised** (`markets.issue_sources.used = true` for its `item_link`) a stored Radar item of the same institution with the same title, published on an earlier day that is inside the period or at most 30 days before the period's first day — so also when that original lies before the period. The look-back is bounded on purpose: without a bound a title an institution reuses — a monthly report under one name — would be left out for ever; with it, such a title can still be lost once when two of its issues fall within 30 days (§8). Only a summarised original counts, because only then has the owner read the story. Inside the period the existing rule is untouched: two new items of one title are one story. Anything of a refused issue counts for nothing. The focus-topic counts of SPEC-0019 REQ-1905 are counted after the skip, so the count shown is still the count the job works from. | G13 | must |
| REQ-2204 | **The automatic monthly issue is always complete.** A scheduled issue never skips: the tick box does not exist for it, the job ignores the stored choice for any run whose origin is "scheduled", and the database refuses a scheduled request that carries it. With the tick off, a generated issue is complete in the same way. **Hypothesis, Claude's:** the same holds for a hand start from GitHub's own page — it has no tick box and no stored choice, so it is complete; the owner's words speak only of the automatic issue. | G3 | must |
| REQ-2205 | **Little or nothing new is said plainly, and old items never fill an issue.** The **new items** of a choice are the stored Radar items of the period, less the already-had ones and their copies when the box is ticked. Of them, those whose source may not be given to the writer ([[ADR-0110-one-guard-core-and-the-writers-boundary]]) can never be summarised; the rest are the new items **that can be summarised**, and that number decides. The site and the job count by the same rule. The form shows the counts as soon as a choice is made: "41 new items · 12 left out (an earlier issue already had them)", and, when there are any, "· 6 more are title and link only (their source's terms do not allow a summary)". **With the box off** nothing is called new and nothing is left out: the same number is then all the period's items whose source may be summarised, and the form says "190 items in this period", with the same "· 6 more are title and link only …" when there are any. **Nothing that can be summarised (0) — refused before a run (hypothesis, Claude's: the owner said "say so plainly", not what should happen to the press; the alternative is to let the press start a run that reports "nothing new", which uses one of the day's 3 runs to say what the form already knows):** the Generate button is not active, and a request sent anyway is refused by the server before any run is started and before anything is stored, with one of three fixed sentences — "Nothing new: an earlier issue already had every Radar item of this period. No issue was started, and no run was used."; or, when the period holds no item at all, "No Radar items in this period. No issue was started, and no run was used."; or, when new items exist but none can be summarised, "Nothing new that can be summarised: the 6 new items are from sources whose terms do not allow it. No issue was started, and no run was used." With the box off the first sentence cannot occur, the second is the same, and the third reads "Nothing that can be summarised: the 6 items of this period are from sources whose terms do not allow it. No issue was started, and no run was used." Such a press starts no run, so it does not count towards the 3 runs a day or the 30-minute pause (SPEC-0019 REQ-1914). **Little (1 to 4; open question 3):** the form says "Only 3 new items in this period. The issue will be short." — for one, "Only 1 new item in this period. The issue will be short." — and the owner may still generate. "Little" is about the number that can be summarised, whatever the tick: with the box off the same line reads "Only 3 items in this period. The issue will be short." (for one, "Only 1 item"). **If the job of a run started from the site finds nothing that can be summarised** — the count changed between the press and the run — it makes no writer call, stores no issue the page shows, records the run as a refused row with the fixed reason "Nothing new in the period — no issue was written.", ends without a failure email, and the form shows that sentence with "This run counted towards today's limit." This quiet ending is **only** for a run whose origin is "generated" and whose request row was stored by the owner from the site (it has a creator). A scheduled run, a backup and a hand start from GitHub's page that have nothing to summarise end exactly as today — stored as refused, the run failed, GitHub's email to the owner — because SPEC-0019 REQ-1903 relies on that failure to tell the owner an automatic issue is missing. **Never filled:** the job never widens the period, never drops the skip and never adds an item from outside the period or an already-had item to reach a size; an issue of one item is a valid issue. | G13, G9 | must |
| REQ-2206 | **How the choices travel.** The browser sends the server the name of the choice and, for "From - to", two dates as `YYYY-MM-DD`, or for a month `YYYY-MM`, and the tick. The server checks the owner first, then the values: an exact pattern, a real calendar date, the rules of REQ-2201, a month only from its own list. It works out the pair of days itself, stores them in the existing columns `period_start` and `period_end` of a new row of `markets.issue_requests`, and stores the tick in one new column of that row (§10, [[ADR-0111-skip-tick-box-is-a-column-of-the-request-row]]). It then starts the workflow with what ADR-0109 already names and nothing more: `kind`, `origin` = `generated`, `period` empty, `request` = the row's id. **The workflow's four inputs do not change**, in name or meaning; no date and no tick is ever a workflow input, a run name or a log line. The job reads the row and **checks it again** before using it: the first day not after the last, the last day not after today, at most 92 days, and the tick honoured only for a generated run. A row that fails is refused with a fixed sentence and nothing is read or written. Dates reach the database only as typed query values and never become part of a command line. | G9, G3 | must |
| REQ-2207 | **Owner only; the guard, the writer and the limits unchanged; the issue says what it did.** Only the owner may open the form, read the counts or start a run; anyone else gets "not allowed" from the server whatever the page shows, and the database gives a viewer no row of issues, requests or reading records, as today. The guard's rules, the writer's instructions and tools, and the limits of REQ-1914 are not changed by this spec; an already-had item that appeared in a writer's answer would be refused by the guard's existing rule "an item is not one of the read candidates". A good issue written with the tick on carries, by code, the line "Left out, because an earlier issue already had them: 12 items." — for one, "… already had it: 1 item."; the line is not shown when the number is 0 or the tick was off. A good issue generated from 1 to 4 items that could be summarised carries "Short issue: only 3 new items in this period." (for one, "only 1 new item") when the tick was on, and "Short issue: only 3 items in this period." (for one, "only 1 item") when it was off — the line is about the number the issue was chosen from, whatever the tick; a scheduled issue and an issue stored before this spec carry neither line. Both counts and the tick are stored in the issue's body. The issue's title follows SPEC-0019 REQ-1911 from the pair of days; a period of one single day, which that requirement did not foresee, is titled with the one date — "International Regulatory Review — January 14, 2027" (**hypothesis**, Claude's; approving this spec accepts it). | G9, G13 | must |
| REQ-2208 | **Opening the form calls no outside service.** The form, its period in words, its month list and its counts are made from the project's own database under the owner's session. Opening the form or changing a choice makes no request to GitHub, to a model or to any source's site; only the press of Generate that is accepted calls GitHub, and only to read the run list and start the one run. The run-list reading for "runs left today" stays as SPEC-0019 REQ-1901 allows it ("the owner's own Generate state, as the Digest page does today"). | G6 | must |

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2201 | Given the form of the regulatory kind, When the owner opens it and changes the choice and the tick at 375 and 1440 px, light and dark, Then the three choices stand in the order of REQ-2201 with "Since my last issue" chosen, "Skip what I already have" is ticked, "Last 30 days" is not offered, the chosen period is shown in words, and neither opening the form nor changing a choice made a request to any outside service. | You open Generate and see three period choices, the first one chosen, and a ticked box under them. | e2e `web/e2e/newsletters.spec.ts` "the generate form"; e2e `outside-calls.spec.ts` with the form's address added |
| AC-2202 | Given today 14 January 2027; stored Radar items published on every day from 1 December to 14 January and none earlier, each with its own title, published and stored at 08:00 of its day unless said; the automatic (scheduled) good issue for 1 to 31 December, asked for on 3 January at 04:30; and, one state at a time: (i) nothing more; (ii) a good issue for 3 to 5 January asked for on 5 January at 23:00 — 1 and 2 January taken in by none; (iii) a good "From - to" issue for 10 to 12 January asked for on 12 January at 23:00; (iv) as (i) plus a refused issue for 1 to 10 January; (A) a good issue for 1 to 10 January asked for on 10 January at 23:00, a good issue for 11 to 14 January asked for today at 09:00 with every item of today stored before it, and one item published on 5 January but stored on 12 January; (B) a good issue for 1 to 3 January asked for on 3 January at 10:00, a good "From - to" issue for 4 to 14 January asked for today at 09:00 with every item of today stored before it, and one item published on 3 January at 16:00; (C) as (B) without the 16:00 item — every item of the last 92 days considered — plus a good issue for 1 to 30 September 2026 asked for on 1 October at 04:30, so that the earliest issue's first day is 1 September, plus 12 items published between 3 and 9 October 2026, more than 92 days back, that no issue considered; (D) every item of the last 92 days considered and no older item; (E) no good issue at all; (F) as (i) plus 5 items published between 20 and 24 November 2026 — inside the 92 days, before 1 December, the first day of the earliest issue — that no issue considered; (G) as (D) plus the same 5 November items, When "Since my last issue" is resolved, Then the period always ends on 14 January and starts on: (i) 1 January — the December items were considered by the scheduled issue; (ii) **1 January**, not 5 January; (iii) 1 January; (iv) 1 January — the refused issue counts for nothing; (A) **5 January** — the late-stored item is offered; (B) **3 January** — the 16:00 item is offered; (C) 14 January alone, **not** 92 days back, with "Nothing new" and the line "12 older items, from October 3, 2026 on, are in no issue and are not in this one. Use 'From - to' for them.", and a second resolution a minute later gives the same period and the same line; (D) 14 January alone with "Nothing new" and no older-items line; (E) 16 December, 29 days before today, with "No earlier issue. This covers the last 30 days."; (F) **1 January**, not 20 November — the November items lie before the earliest issue's first day, are not offered and are not named in any line; (G) 14 January alone with "Nothing new" and no older-items line; in no state does the period start before 15 October 2026 (today minus 91), and in no state with a good issue does it start before the first day of the earliest good issue; and a start date sent by the browser is ignored. | You see "From January 1 to January 14, 2027" under the choice when earlier issues left days out. | unit `web/tests/newsletter-period.test.ts` "since my last issue", one case per state |
| AC-2203 | Given requests as the owner with: "From - to" 1 to 20 December; the same day twice; a period of exactly 92 days; a period of 93 days; a second date of tomorrow; the first date after the second; "2026-13-45"; "2026-02-30"; a date with text after it; a past month on the list; a past month on the list that is marked "partial"; a month that is not on the list; and the month that has not ended, When each is sent, Then the first three and the two listed months are accepted — the month as its first to its last day, "partial" shown and not a reason to refuse — and each other is refused with a plain message naming the fault, nothing is stored and no run is started. | You type a date in the future and see "The second date cannot be later than today." | unit `web/tests/newsletter-period.test.ts` "from - to" and "a past month"; unit `web/tests/newsletter-generate.test.ts` "a refused period starts nothing" |
| AC-2204 | Given one shared fixture — a good generated issue of the regulatory kind for 1 to 10 January asked for at 10:00 on 10 January; the good scheduled issue for 1 to 31 December asked for on 3 January at 04:30; a good regulatory issue for 1 to 30 November asked for on 1 December; a good issue of the weekly kind for 11 to 12 January; a refused regulatory issue for 11 to 12 January; and stored items, each stored when it was published unless said: (a) several stored before 10:00 on 10 January that the January issue summarised, listed under "Could not be read", withheld by terms, or passed over; (b) one published at 16:00 on 10 January; (c) one published on 5 January but stored on 12 January; (d) one published on 12 January with the same institution and title as an item of 4 January that the January issue summarised, under a new link; (e) one published on 12 January with the same institution and title as an item of 4 January that the January issue only passed over; (f) one published on 13 January with the same institution and title as an item of 20 December that the December issue summarised; (g) one published on 13 January with the same institution and title as an item of 25 November that the November issue summarised; (h) one published on 12 January with the same title as another new item of 11 January; (i) items published at 00:00:00 on 11 January and at 23:59:59 on 14 January, and one second outside each of those ends; (j) one published on 20 December and stored on 21 December, and one published on 20 December but stored on 4 January — and, with the tick on, the period 11 to 14 January, then the period 1 to 14 January, then the period 1 December to 14 January, When the new items are worked out by the site and by the job, Then both give the same list each time, of the items the period holds: everything of (a) is left out whatever the issue did with it; (b) and (c) are new; (d) is left out as a copy in all three periods — in the first its original lies 7 days before the period; (f) is left out as a copy in all three — in the first its original lies 22 days before the period; (e) is new, because its original was never summarised; (g) is new in the first two periods, where its original lies 47 and 37 days before the period's first day, and is left out in the third, where it lies 6 days before; (h) is one story with its item of 11 January; in the first period the two items of (i) at its ends are new and the two one second outside are not in it; the first item of (j) is left out — a scheduled issue makes its items considered exactly as a generated one — and the second is new; the weekly issue and the refused issue leave nothing out; and the job's shortlist is built from exactly that list. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_skip.py` and `web/tests/newsletter-new-items.test.ts` on the one fixture `tests/fixtures/newsletter_new_items.json`, each asserting the same links |
| AC-2205 | Given the fixture of AC-2204 and the tick off, When the job builds the shortlist, Then it equals the shortlist built today with no skip at all; and given a request of origin "scheduled" whose stored tick is forced on in the test, Then the job skips nothing; and the database refuses to store a scheduled request, or a request without a creator, that carries the tick. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_skip.py` "tick off" and "a scheduled run never skips"; database test `tests/db/test_issue_access.py` "the tick only on the owner's generated request" |
| AC-2206 | Given a period with 0 new items because an earlier issue had them all, a period with no item at all, a period with 3 new items and a period with 1, and a day on which one issue was already generated, When the form shows each and the owner's Generate is requested for each, Then the first two show their fixed sentence, the server refuses them, no request row is stored, GitHub is not asked to start anything, and "runs left today" is the same number before and after (2, not 3); the third shows "Only 3 new items in this period. The issue will be short.", the fourth "Only 1 new item in this period. The issue will be short.", and each of those starts one run. | You press Generate twice in an hour and read "Nothing new … no run was used"; the runs left do not go down. | unit `web/tests/newsletter-generate.test.ts` "nothing new starts nothing" and "little is said and still starts" |
| AC-2207 | Given, one at a time: (a) a request the owner stored from the site (origin "generated", with a creator), tick on, whose period holds nothing new that can be summarised by the time the job runs; (b) the same with the tick off and a period whose only items are from sources that may not be given to the writer; (c) a scheduled request for a month with no item that can be summarised; (d) a hand start from GitHub's page (origin "generated", no stored request, so no creator) whose 30 days hold no item that can be summarised, When the job's first step runs, Then in (a) and (b) no writer file is written, the run makes no writer call and no request to a source, one row with status `rejected` and the fixed reason "Nothing new in the period — no issue was written." is stored, the step does not fail, the workflow file skips the writer, check, retry and guard steps on that outcome, and the issue list shows nothing new; and in (c) and (d) the run ends as it does today — a row with status `rejected` and today's reason, the step fails, so the run is red and GitHub emails the owner — with no quiet ending. | You see "Nothing new in the period — no issue was written. This run counted towards today's limit." on the form. | unit `tests/test_newsletter_run.py` "nothing new by the time the job runs" (a, b) and "a scheduled run and a hand start with nothing to write from still fail" (c, d; the existing case "nothing read is a refused issue and no writer file" stays green, unedited); unit `tests/test_newsletter_workflow.py` (reads the file's step conditions) |
| AC-2208 | Given a period of 40 items of which 38 are already had, the tick on, and a recorded writer answer that holds the 2 new items — and a second recorded answer that adds one already-had item — When the run is judged, Then the first is stored as a good issue of 2 items and the second is refused by the guard's existing rule; in neither case did the job read or hand over an already-had item, widen the period or drop the skip. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_run.py` "never filled with old items"; unit `tests/test_newsletter_guard.py` unchanged and green |
| AC-2209 | Given request rows changed one way at a time after they were stored in the test — a last day after today, a first day after the last, a period of 200 days, the tick on a scheduled row — and a workflow started with a `request` that is not an id, When the job's first step runs, Then each is refused with a fixed sentence before any source is requested; and the workflow file still declares exactly the four inputs `kind`, `origin`, `period`, `request`, puts none of them into a command's text, and builds its run name from the first three only — so a run started from the site, whose `period` input is empty, shows no date. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_run.py` "the stored request is checked again"; unit `tests/test_newsletter_workflow.py` "its inputs are the ones the scheduler's entry passes", "its name is built from the first three inputs only" and "nothing from outside is put into a command" (all three exist today; they must stay green unedited) |
| AC-2210 | Given an owner, a viewer, an account without a role and a signed-out visitor, When each asks the server for the counts and sends a Generate request, Then only the owner gets counts and a start; the others get "not allowed" (the visitor the login page) before the database or GitHub is asked; and a direct database read as viewer, no role and anonymous still returns 0 rows of requests, the new column included. | You see the form; a viewer does not — a test proves that part. | unit `web/tests/newsletter-generate.test.ts` "who may ask"; database test `tests/db/test_issue_access.py` (existing cases, green with the new column) |
| AC-2211 | Given a period whose only new items — 6 — are from sources that may not be given to the writer, and a period with 4 such items and 2 others, When the form shows each and Generate is requested, Then the first shows "Nothing new that can be summarised: the 6 new items are from sources whose terms do not allow it. No issue was started, and no run was used.", is refused by the server, stores nothing and starts nothing; the second shows "Only 2 new items in this period. The issue will be short." with "· 4 more are title and link only (their source's terms do not allow a summary)" and starts one run; and the site's list of such sources equals the job's. | You see how many new items can only be listed, before you spend a run. | unit `web/tests/newsletter-generate.test.ts` "only items that cannot be summarised"; unit `web/tests/newsletter-new-items.test.ts` "the same sources as the job" (reads the job's table) |
| AC-2212 | Given good issues stored with: the tick on and 12 left out and 3 new; the tick on and 1 left out and 1 new; the tick on and 0 left out and 20 new; the tick off and 20 items; the tick off and 3 items; the tick off and 1 item; a scheduled issue chosen from 3 items; and an issue stored before this spec, with no counts — and a period of the single day 14 January 2027, When each issue page is opened and the title is made, Then the first shows "Left out, because an earlier issue already had them: 12 items." and "Short issue: only 3 new items in this period."; the second "… already had it: 1 item." and "Short issue: only 1 new item in this period."; the third and the fourth show neither line; the fifth shows only "Short issue: only 3 items in this period." and the sixth only "Short issue: only 1 item in this period."; the scheduled issue and the old issue show neither line; and the one-day title is exactly "International Regulatory Review — January 14, 2027", while the twelve month titles and the two range titles of SPEC-0019 AC-1907 are unchanged. | You open a short issue and read, under its title, how many items were left out and that it is short. | e2e `web/e2e/newsletters.spec.ts` "the issue page" (the two lines, singular and plural, with the tick on and off, and their absence); unit `tests/test_newsletter_title.py` "one day" with the existing cases unedited |
| AC-2213 | Given the owner's form with "Skip what I already have" taken off, and, one at a time: a period of 190 items whose source may be summarised and 6 whose source may not, all of which an earlier good issue considered; a period of 3 such items; a period of 1; a period whose only 6 items are from sources that may not be given to the writer; and a period with no item, When the form shows each and Generate is requested, Then the first shows "190 items in this period · 6 more are title and link only (their source's terms do not allow a summary)", with no word "new" and no "left out", and starts one run whose request row holds the tick as off; the second shows "Only 3 items in this period. The issue will be short." and the third "Only 1 item in this period. The issue will be short.", and each starts one run; the fourth shows "Nothing that can be summarised: the 6 items of this period are from sources whose terms do not allow it. No issue was started, and no run was used." and the fifth "No Radar items in this period. No issue was started, and no run was used.", and for both the server refuses, stores nothing and starts nothing; and "Since my last issue" with the tick off resolves to the same pair of days as with it on. | You take the tick off and read "190 items in this period": the issue will be complete for those days. | unit `web/tests/newsletter-generate.test.ts` "the tick off"; unit `web/tests/newsletter-period.test.ts` "the same start with the tick on or off" |

## 6. Success measures and evals

The owner gave no measure for this change and was not asked for one: the message of 2026-12-23 asks for the
documents "ready for my approval". The four measures below are Claude's proposal (**hypothesis**), not the owner's
words; they are approved or changed with the spec.

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-2201 | Items in an issue generated with the tick on that an earlier good issue of the kind already had, copies included | 0 | AC-2204 and AC-2208 in the `unit` gate; on live, a read-only count the plan records after the first two generated issues | Every change; the first two generated issues |
| M-2202 | New items the skip wrongly removed, or "Since my last issue" jumped — published later on an issue's last day, stored after the issue was asked for, or lying on a day a later issue stepped over | 0 | AC-2204's items (b), (c), (e), (g) and (i), and AC-2202's states (ii), (A) and (B), in the `unit` gate. Items published before the first day of the owner's earliest issue are outside this measure by the owner's answer of 2026-12-25 (AC-2202 states F and G) | Every change |
| M-2203 | Runs used by a press that had nothing new that could be summarised | 0 | AC-2206 and AC-2211 in the `unit` gate; the owner's check on live in the plan | Every change; once on live |
| M-2204 | Lists of new items worked out by the site and by the job on the shared fixture that differ | 0 differences | AC-2204, both test files on one fixture | Every change to either side |

No eval set for a model is added: this spec changes which items are chosen, by code, and changes nothing the writer
or the guard does.

## 7. Non-functional requirements

- **Speed.** Opening the form makes database reads only: the good issues' periods and the moments they were asked
  for; the Radar items of the last 92 days with the moment each was stored — "Since my last issue" needs all of
  them to find its start, whatever period is then shown; one count of older items that are in no issue; and, for
  copies, the items of the same institutions in the 30 days before the period with the reading records that say
  which were summarised. At the present size — tens of issues, about 300 Radar items a month (316 in the 30 days
  of the first real issue, PLAN-0006's record of 2026-12-23), so about a thousand rows for 92 days — these are
  small reads served by the existing index on Radar items by published time; the page's JavaScript budget in the
  `e2e` gate is not raised. Not measured on live.
- **Cost.** No new service, package or secret. A press with nothing new costs no run and no writer call. A skipped
  item is not fetched, so an issue with the tick on makes fewer requests, never more.
- **Security.** The dates and the tick are outside input: checked on the server by pattern and by calendar, stored
  as typed values, checked again by the job, and never placed in a command line, a workflow input, a run name or a
  log (REQ-2206). The repository's run pages are public; they keep showing only the kind, the origin and counts.
  The new column is in an owner-only, append-only table and changes no policy or grant. Nothing here gives the
  writer a new tool or a new file.
- **Truth.** The skip removes candidates; it never adds one. Nothing about the guard is loosened.
- **Language.** English, en-US dates ("January 14, 2027"), as SPEC-0019; "1 item", "2 items".
- **Accessibility and phone.** The three choices are one group of radio buttons with a visible label; the two date
  fields and the tick box are at least 44 px high on a phone; the count line is announced to screen readers when it
  changes; it works at 375 px in light and dark.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| **Hypothesis, Claude's — not the owner's words:** "already have" means "an earlier good issue considered it", not "summarised it" (REQ-2203) | Under the other meaning a second issue for the same days would be written from what the first one passed over | Open question 1, with what each answer does to scenarios 4 and 5; the rule is one function on each side, so the other answer is a small change |
| With the recommended meaning, an item an earlier issue listed under "Could not be read" is not tried again by a ticked run | A source that failed on the day is never summarised unless the owner asks | The owner takes the tick off for those days ("From - to"), or adds the address as an own link (SPEC-0019 REQ-1913); the automatic monthly issue is complete and tries it again |
| A source can fail when it is fetched, which the form cannot know beforehand | A run whose every new item fails to be read ends as SPEC-0019's "no source could be read" refusal and uses one of the day's 3 | Sources that can never be summarised are counted out before the press (REQ-2205, AC-2211); the rest is a fault of the day, and the refusal says so |
| An item stored in the minutes between "asked for" and the job loading the items is treated as new although the issue considered it | It can appear in two issues | The safe side on purpose: a repeat, never a loss; the window is minutes and the feeds run every 2 hours |
| The same-title rule joins two different documents an institution gave one title (a monthly statistic, "Press release") | With the tick on, the later one is left out as a copy when the earlier one was summarised by a good issue and was published inside the period or at most 30 days before it — so a title an institution reuses every month can be lost once, when two of them fall within 30 days | The look-back is bounded at 30 days so that it is never lost for ever; only a summarised original counts; inside one period it is the rule the selection already applies; the automatic monthly issue applies it only inside its month; the tick can be taken off (open question 3 names the rule and its number) |
| "Since my last issue" is found from the items, so one old item that no issue considered — a feed that delivered late, a day that was stepped over — pulls the start back as far as 92 days, but never before the first day of the earliest issue | The period shown can be much longer than "since the last issue" sounds, although with the tick on the issue still holds only what is new | The form shows the pair of days and the counts before anything starts; the reach is bounded at 92 days and at the earliest issue's first day; older items are only named (the owner's answer to open question 2) |
| Older new items, beyond the 92 days, are named on the form but never offered by "Since my last issue" | They stay in no issue unless the owner uses "From - to" | The line names how many and from which day, at every opening, until an issue takes them in |
| Items published before the first day of the owner's earliest issue are never offered by "Since my last issue" and are not named on the form (the owner's answer of 2026-12-25; that they are not named is Claude's **hypothesis**) | They stay in no issue, and the form does not say so | "From - to" reaches them; an issue made for such days moves the earliest issue's first day back, and the rule then holds from that day on |
| The site and the job each work out the new items | They could drift apart, and the count shown would differ from what the job does | One shared fixture, two tests that must give the same links (AC-2204, M-2204); if the job disagrees at run time, REQ-2205's "the job itself finds nothing new" covers the worst case |
| Decided by Claude (**hypothesis**): a run in which the job finds nothing new ends without a failure email and is stored as a `rejected` row with a fixed reason, because the table has only the statuses `ok` and `rejected` | "Rejected" here means "not written", not "the guard refused it" | The reason is a fixed sentence the form shows as it is; no new status and no change to the check on `status`; only a run the owner started from the site can end this way — a scheduled run, a backup and a hand start from GitHub's page fail as today, so a missing automatic issue still sends its email (REQ-2205, AC-2207) |
| A period of one day, or one that ends today, is a part of a day | The issue may hold very little | REQ-2205 says so before the run and in the issue; the next "Since my last issue" starts on that same day and loses nothing |
| Adding a column to an append-only table | A fault in the migration would touch a table the first automatic issue needs | The migration only adds — one column with a default and one check; no policy, grant or trigger is changed; it is merged before PLAN-0006's freeze (1 January, 12:00 UTC) or after the issue of 3 January is seen, never between ([[PLAN-0007-newsletter-generate]]) |

## 9. Open questions

Three. The owner's words of 2026-12-23 did not settle them. **The owner answered all three on 2026-12-25:**
question 1 — the recommendation ("it was considered"); question 2 — **the middle answer** (by the items, but never
before the first day of the earliest issue); question 3 — the recommendations, the smaller rules listed there
included. The requirements above are written with these answers. The text of each question is kept as the record
of what was offered.

1. **What does "already have" mean — which items does an earlier issue make old?**

    **Recommended — "it was considered":** an item is old when a good issue's period held its day and the item
    was already stored when that issue was asked for — whether the issue summarised it, listed it under "Could
    not be read", withheld it by its source's terms, or read it and passed it over. New is what was published
    after the days your issues took in, or reached the Radar after the issue for its day. *Scenario 4* (December
    again, after the automatic December issue): only the few December items that arrived late are new — "Only 3
    new items", often "Nothing new". *Scenario 5* (a press an hour after the last issue): "Nothing new", no run
    used. The cost: an item that could not be read on the day is not tried again by a ticked run; taking the tick
    off, or adding the address as an own link, is the way.

    **The other answer — "it was summarised":** only the 12 to 15 items an issue wrote about, and those under
    "Also worth knowing", are old. Items under "Could not be read", withheld items and passed-over items stay new
    for ever. *Scenario 4:* of about 190 December items some 175 are "new", and a full second December issue is
    written from what the first passed over. *Scenario 5:* the press starts a run and writes another issue from
    the leftovers. "Little or nothing new" would then almost never be said, which sits badly with "Never fill up
    with old items"; that is why it is not recommended. A middle answer is possible: considered, except that
    "Could not be read" items are tried once more. Either answer needs no further change to the database (§10).

2. **Where does "Since my last issue" start when the issues do not join up?**

    **Recommended — by the items (REQ-2202):** at the earliest day, within the last 92 days, that holds an item
    no good issue has had. It follows the same idea as the tick box: what counts is the item, not the date. An
    item published in the afternoon of your last issue's day, an item a feed delivered late, and days that a
    short "From - to" issue stepped over are then all offered again by themselves; nothing new inside 92 days
    can be missed. Items older than 92 days that are in no issue are only named in one line, never pulled in.
    The cost: the period shown can reach further back than "since my last issue" sounds — one late item of six
    weeks ago puts the start six weeks back (with the tick on the issue still holds only what is new). And it
    reaches before your very first issue: the first real issue (the hand run of 2026-12-23) took in its 30 days,
    so the first press will also offer Radar items published before those 30 days, back to 92 days, because no
    issue has had them.

    **The other answer — by the date:** always from the last day of the issue that ends latest. Simpler to say
    and never surprising, and with the tick on nothing of that last day is repeated. But an item that reached the
    Radar late for an earlier day, and days no issue covered, are never offered again unless the owner notices
    and uses "From - to".

    **A middle answer — the owner's choice (2026-12-25; REQ-2202 is written with it):** by the items, but never
    before the first day of your earliest issue. It keeps "nothing after my first issue is missed" and leaves out
    the weeks before it. The owner's words: "'Since my last issue' starts by the items, but never before the first
    day of my earliest issue." So the two costs named under the recommended answer change: one late item can
    still put the start weeks back, but the first press no longer reaches before the 30 days of the first real
    issue. "The earliest issue" is read as the good issue of the kind whose period starts earliest (Claude's
    reading, a **hypothesis**; the other reading — the issue that was written first — gives the same day today).

    All three count the automatic monthly issue and a hand start from GitHub as "my issues"; if only issues
    generated from the site should count, the first Generate after each 3rd of a month would start from an older
    day and lean on the tick.

3. **The clock, the numbers and the smaller rules — defaults Claude chose; the owner's words do not give them.**
   Each is marked **hypothesis** where it stands in §4 and can be changed by a word:

    - **The clock.** A day is a UTC day, as for the automatic monthly issue, so "December 2026" means the same
      for both; the cost is that a day changes at 04:00 in Tbilisi. The other answer, Tbilisi days, makes a
      generated month differ from the automatic one by four hours at each end.
    - **The numbers.** "From - to" holds at most 92 days, and "Since my last issue" looks back as far. "Little"
      means 1 to 4 items that can be summarised. With no earlier issue at all, the period is the last 30 days.
    - **A press with nothing new starts no run** and uses none of the day's 3 (REQ-2205). The other answer: the
      press starts a run that reports "nothing new" — it costs a run to say what the form already knows.
    - **A copy is not new** (REQ-2203): an item with the same institution and title as one an earlier good issue
      summarised, published at most 30 days before the period, is left out. The other answers: no such rule (a
      re-posted story under a new link appears twice), or no 30-day bound (a title an institution reuses every
      month would be left out for ever).
    - **A hand start from GitHub's page never skips** (REQ-2204): it has no tick box. Your words speak only of
      the automatic issue.
    - **A site-started run that finds nothing new by the time it runs ends quietly**, without a failure email,
      and counts towards the day's limit (REQ-2205). Automatic issues, backups and hand starts keep failing
      loudly, as today.
    - **A period of one day** is titled with the one date, "International Regulatory Review — January 14, 2027"
      (REQ-2207).
    - **The wording** of every fixed sentence on the form and in the issue.

## 10. Does it need a migration? — yes, one small one, for the tick box only

Read in `supabase/migrations/20261224000100_spec0019_issues.sql` and
`20261129000400_spec0004_prices_news_radar.sql` on 2026-12-23 (the files, not the live database).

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
`false`.

**The rule for "already had" needs no column and no index, under either answer to open question 1.**

- *Recommended answer ("considered"):* every fact it uses is stored today — `markets.issues.kind`, `status`,
  `period_start`, `period_end`, `request_id`; `markets.issue_requests.created_at timestamptz not null default
  now()`; and `markets.feed_items.published_at timestamptz not null`, `as_of timestamptz not null`, `source_id`,
  `title`. `as_of` is written once per item: `ingest/feeds.py` inserts with "on conflict (link) do nothing", so it
  is the moment the item was first stored. The period's items are found through the existing index
  `feed_items_kind_published (kind, published_at desc)`; the issues through `issues_ok_newest (kind, created_at
  desc) where status = 'ok'`. The copy rule reads, besides these, `markets.issue_sources.item_link` and `used`
  (true when the issue wrote an item from that source, under a topic or under "Also worth knowing" — set by
  `ingest/newsletter.py` `store`) and
  `markets.feed_items.link`. The owner's session and the job's role may already read all four tables.
- *The other answer ("summarised"):* it would read `markets.issue_sources.used` and `item_link`, and the `links`
  of the candidate's entry in `markets.issues.shortlist` — also stored today.

`markets.issues` and `markets.issue_sources` need nothing: what an issue says about its skipping goes into the
existing `body jsonb`.

The decision and its alternatives — among them a fifth workflow input, which needs no migration but would put an
owner's choice on a public run page — are in [[ADR-0111-skip-tick-box-is-a-column-of-the-request-row]]. The
migration itself is **not written yet**; it is the first task of [[PLAN-0007-newsletter-generate]] and reaches live
only by a merge with the owner's yes.

**Not verified:** the live database's tables (only the migration files were read); that adding a column with a
default to these append-only tables passes on Supabase without firing the "refuse change" triggers — expected,
because the triggers fire on row updates and deletes, and proven only when the plan's first task runs it on the test
database; how many items a real period holds after the skip, and how fast the form's reads are on live (no database
access); any rule here on a real issue row — the first real issue exists (PLAN-0006's record of 2026-12-23: a hand
start from GitHub, origin "generated", the last 30 days, 316 Radar items in the period, 94 of them withheld by
their source's terms), but its rows were not read.

## Change history

- 2026-12-23 — first version, from the owner's decision of 2026-12-23.
- 2026-12-23 — after the spec review (needs-changes, 4 high and 5 medium; this version not re-reviewed). What the
  owner did not decide is no longer written as decided: three open questions, each with a recommendation and what
  follows from each answer (§9), and "covered is summarised" is no longer attributed to the owner. The recommended
  meaning of "already have" is now "an earlier issue considered it" — its day in that issue's period and stored
  before the issue was asked for — so a second issue is not built from leftovers and a late-stored item is not
  lost (REQ-2203, scenarios 4 and 5, AC-2204). The same-title rule is applied before the skip and across periods
  (REQ-2203, AC-2204). "Since my last issue" cannot jump a gap, and the 92-day limit is said on the form
  (REQ-2202, AC-2202). Items from sources that can never be summarised are counted apart and cannot start a run
  alone (REQ-2205, AC-2211). Added: REQ-2208 for G6; an accepted month, a "partial" month and exactly 92 days
  (AC-2203); the first and last second of a day (AC-2204); the one-day title, the hidden line at 0 and the words
  for one item (AC-2212); "runs left" after an issue of the same day (AC-2206, scenario 5). §10 re-checked: the
  new rule needs no column and no index.
- 2026-12-23 (night) — after the second spec review (nine findings, three high; the limit of two rounds is used
  up, so this version was re-read by hand against the reviewer's cases and not reviewed again). The three high
  ones: "Since my last issue" starts by the items, not by the issues' dates — the earliest day within the last 92
  days that holds an item no good issue has had (REQ-2202); "92 days" is defined once, today and the 91 days
  before it (§4 terms, REQ-2201); AC-2202 has one state per case, with the late-stored item, the item of the last
  day's afternoon, the older items that are only named, and the day before which no period may start. The others:
  the quiet ending is only for a run the owner started from the site — a scheduled run, a backup and a hand start
  fail as today (REQ-2205, AC-2207, §8); the copy rule counts only a summarised original and looks back 30 days
  (REQ-2203, AC-2204 items d to g, §8); what the form and the issue say with the tick off (REQ-2205, REQ-2207,
  AC-2212, new AC-2213); a scheduled issue, another kind's issue and a refused one in the shared fixture
  (AC-2204); §4 says which part is the owner's, which is SPEC-0019's and which is Claude's, and §6 no longer
  gives the owner words the owner did not write; the plan follows (PLAN-0007). Open question 2 is rewritten for
  the rule by the items, with the by-the-date answer and a middle one; question 3 now lists every smaller rule
  Claude chose. §10 re-checked against the migration file and `ingest/newsletter.py`: still one column, for the
  tick only; the copy rule reads `issue_sources.used`, which exists. AC-2209 names the three workflow tests that
  exist today. The first real issue (2026-12-23) is recorded in "Not verified".
- 2026-12-25 — the owner's answers to the three open questions (§9): the recommendations for 1 and 3, the middle
  answer for 2. "Since my last issue" still starts by the items, but never before the first day of the earliest
  good issue of the kind (REQ-2202; AC-2202 state C given an older issue so that its line still has a case, new
  states F and G for the new bound; M-2202; §8, one row changed and one added). Items published before that day
  are not offered and, as Claude's hypothesis, not named on the form. Nothing else changes: the tick's rule, the
  migration (§10) and ADR-0111 are as they were. This change was not put through a third spec review (the limit
  of two rounds was used up on 2026-12-23).
