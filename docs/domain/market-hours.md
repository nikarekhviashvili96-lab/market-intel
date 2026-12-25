---
id: market-hours
type: domain
title: Trading hours, holidays and early closes of the New York and London stock exchanges, 2026–2028
status: living
updated: 2026-12-25
related:
  - "[[SPEC-0023-today-home-page]]"
  - "[[PLAN-0008-today-home-page]]"
  - "[[us-business-days]]"
---

# Trading hours of New York and London

Used by SPEC-0023 REQ-2302 / AC-2304: the word "open" or "closed" beside the city times on the page Today. The table is
kept by hand in `web/lib/market-hours.ts`; a date outside it gets no word. Every page below was read on **2026-12-25**
through a page-to-text tool, so a quote is that tool's reading of the page.

**Once a year, from 1 October of the table's last year** (`web/tests/market-hours.test.ts` then fails): read the pages
again, add the next year here and in the code.

## New York Stock Exchange

Source: <https://www.nyse.com/markets/hours-calendars>. "Core Trading Session: 9:30 a.m. to 4:00 p.m. ET".

| Holiday | 2026 | 2027 | 2028 |
|---|---|---|---|
| New Year's Day | 1 Jan | 1 Jan | none observed (a Saturday) |
| Martin Luther King Jr. Day | 19 Jan | 18 Jan | 17 Jan |
| Washington's Birthday | 16 Feb | 15 Feb | 21 Feb |
| Good Friday | 3 Apr | 26 Mar | 14 Apr |
| Memorial Day | 25 May | 31 May | 29 May |
| Juneteenth | 19 Jun | 18 Jun | 19 Jun |
| Independence Day | 3 Jul | 5 Jul | 4 Jul |
| Labor Day | 7 Sep | 6 Sep | 4 Sep |
| Thanksgiving Day | 26 Nov | 25 Nov | 23 Nov |
| Christmas Day | 25 Dec | 24 Dec | 25 Dec |

Early close at 1:00 p.m. ET: 27 Nov 2026, 24 Dec 2026, 26 Nov 2027, 3 Jul 2028, 24 Nov 2028.

## London Stock Exchange

Hours: <https://www.londonstockexchange.com/personal-investing/faqs> — "London Stock Exchange trading hours are from
8:00 to 16:30."

Days: <https://www.londonstockexchange.com/equities-trading/business-days>. The page lists only days still to come, so
**the table starts on 24 December 2026**; an earlier date has no word.

- Non-trading days, 2026: 25 and 28 Dec.
- Non-trading days, 2027: 1 Jan, 26 Mar, 29 Mar, 3 May, 31 May, 30 Aug, 27 Dec, 28 Dec. (28 Dec 2027 was missing from
  what was read for the specification on 2026-12-23; the page lists it.)
- Non-trading days, 2028: 3 Jan, 14 Apr, 17 Apr, 1 May, 29 May, 28 Aug, 25 Dec, 26 Dec.
- Early close, "Markets closing process commences from 12:30 London time": 24 and 31 Dec 2026, 24 and 31 Dec 2027,
  22 and 29 Dec 2028. The site says "closed" from 12:30.

## Tbilisi

No word is shown. The Georgian Stock Exchange's page read for the specification gives public holidays without a year and
without saying that they are non-trading days (SPEC-0023 §4.7): a trading-holiday calendar was not found.
