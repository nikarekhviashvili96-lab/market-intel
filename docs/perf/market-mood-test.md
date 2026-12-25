# "Market mood": how to run the test, and how to read it

For the owner. "Market mood" is one number from 0 (fear) to 100 (greed), made from five parts. It is **not** on the site,
and it is not built until you have seen this test ([PLAN-0008](../plans/PLAN-0008-today-home-page.md) T11, T12).

## How to run it

1. Open Supabase, then **SQL Editor**, then **New query**.
2. Open [market-mood-test.sql](market-mood-test.sql), copy the whole file and paste it there.
3. Press **Run**. It may take up to a minute.
4. Copy the result as CSV and paste it into the chat.

It is one statement that only reads: it changes nothing and holds no secret. It reads six stored series: the VIX (VIXCLS),
the US stock fund SPY, the bond fund AGG, the gold fund GLD, and the 10-year and 2-year US Treasury yields (DGS10, DGS2).

## What the answer says

The first column is the report's number. Lines with 0 are the newest day: its number and the score of each part.

| Report | What it tells |
|---|---|
| 1 | How many days have a number, how many of them have all five parts, and how much history each part has |
| 2 | How often each word ("Fear", "Neutral", "Greed" …) would have been shown. If one word covers almost every day, the number says little |
| 3 | What SPY did in the next 20 and 60 trading days after each word, beside the line "all days". If the words' lines look like "all days", the number told nothing about what came next |
| 4 | The ten largest 20-day falls and rises of SPY, with the number at the start and at the end of each |
| 5 | How close the number is to the VIX part alone. The nearer to 1, the less the other four parts add |
| 6 | For each part, how often it stands on the other side of 50 from the other parts, and how closely it moves with them |

## Three cautions

- **Report 5 can show that the number is different from the VIX. It cannot show that it is better.**
- **The first line of report 5 is flattered.** It compares the VIX part with an average that contains the VIX part, so they
  move together partly by themselves. The second line, the other parts against the VIX part, is the fair one.
- **The number shown on a live evening can differ from this test.** The test uses each day's final values. The VIX and the
  yields of a day can reach us after SPY's close of that day, so the evening's number may still use the day before.

In report 3 neighbouring days overlap, so there are far fewer separate cases than days; the line "Please note" gives
how many. Nothing here is a forecast.
