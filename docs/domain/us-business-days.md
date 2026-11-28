---
id: us-business-days
type: domain
title: US business days for the stale rule — federal holidays and H.15 publication timing
status: living
updated: 2026-11-28
related:
  - "[[SPEC-0001-foundation-walking-skeleton]]"
  - "[[PLAN-0001-foundation-walking-skeleton]]"
  - "[[fred]]"
---

# US business days for the stale rule

Used by SPEC-0001 REQ-003 / AC-003: a daily series is stale when its latest observation date is more than 2 US
business days old; weekends and US federal holidays are not business days.

## US federal holidays (OPM)

Source: U.S. Office of Personnel Management, "Federal Holidays",
https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/ — read 2026-11-28. Part of the page was read
verbatim and part through a summary (**secondary for the table rows**, L-012); every row below is therefore also
re-derived from the statutory rule by `web/lib/business-days.ts` and the two are compared in
`web/tests/business-days.test.ts` — they agree for 2025–2027 (the rule also yields Fri 2027-12-31, New Year's Day
2028 observed, which OPM lists under 2028).

- The rule (OPM, verbatim): "the holiday usually is observed on Monday (if the holiday falls on Sunday) or Friday
  (if the holiday falls on Saturday)."
- The eleven holidays (5 U.S.C. 6103): New Year's Day (1 Jan), Birthday of Martin Luther King, Jr. (3rd Monday of
  January), Washington's Birthday (3rd Monday of February), Memorial Day (last Monday of May), Juneteenth (19 June),
  Independence Day (4 July), Labor Day (1st Monday of September), Columbus Day (2nd Monday of October), Veterans Day
  (11 November), Thanksgiving Day (4th Thursday of November), Christmas Day (25 December).
- 2026 as listed by OPM: 01-01, 01-19, 02-16, 05-25, 06-19, 07-03 (Independence Day observed), 09-07, 10-12,
  11-11, 11-26, 12-25.
- 2027 as listed by OPM: 01-01, 01-18, 02-15, 05-31, 06-18 (Juneteenth observed), 07-05 (Independence Day observed),
  09-06, 10-11, 11-11, 11-25, 12-24 (Christmas observed).
- Inauguration Day (20 January after a presidential election; 2025-01-20, on MLK Day) is a holiday only for the
  Washington, DC area and is left out of the rule; the next one (2029-01-20) is a Saturday.
- A New Year's Day that falls on a Saturday is observed on the Friday before (31 December of the previous year).

## H.15 publication timing (Federal Reserve Board)

Source: https://www.federalreserve.gov/releases/h15/ — read verbatim 2026-11-28:

- "The release is posted daily Monday through Friday at 4:15pm."
- "The release is not posted on holidays or in the event that the Board is closed."
- The page names no time zone; the Board is in Washington, DC, so the agent reads it as US Eastern time
  (inference, not stated on the page).

FRED's `DGS10` page (https://fred.stlouisfed.org/series/DGS10, read 2026-11-28): "Release: H.15 Selected Interest
Rates", "Frequency: Daily", "Updated: Nov 27, 2026 3:16 PM CST" with the latest observation 2026-11-25 — on that day
the newest point was two calendar days old. The T1 recording's 110 `"."` dates over ten years (about 11 a year)
match the federal holidays, so FRED has no value on any of them.

## The rule the site applies

"Today" is the date in US Eastern time. The lag is the number of business days strictly after the latest
observation date and strictly before today (today's value is not published before 4:15 pm). The series is stale
when the lag is more than the registry's `stale_after_business_days` (2 for `DGS10`). Examples (tests): latest
Friday, today Monday → lag 0; latest Thursday, today Tuesday → lag 2, not stale; latest Thursday, today Wednesday →
lag 3, stale; a holiday in between does not count.
