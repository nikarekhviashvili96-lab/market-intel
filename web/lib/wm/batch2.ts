// D-065 (Analytics Batch 2): the real-history figures the Performance tab and the factsheet show, in one call — the
// periods' TWR and MWR, money put in by year, contribution per holding and Brinson by asset class over the window, the
// monthly grid. Pure (the page loads the data); every formula lives in performance.ts and attribution.ts.
import type { Point } from "../observations";
import type { Lot } from "../portfolio-math";
import { bookBrinsonPeriods, bookPeriods, brinsonLinked, contributionLinked, type Brinson, type ContributionResult } from "./attribution";
import { buildBook, entryReturn, monthlyGrid, paidByYear, PERFORMANCE_PERIODS, periodPerformance, receivedByYear, twrDaily, yearReturns, type MonthCell, type PeriodPerformance, type SellInput } from "./performance";
import { windowStart, type Window } from "./series";

export type RealHistory =
  | { kind: "empty"; excluded: string[]; pending: string[]; unavailable: { symbol: string; date: string }[] }
  | {
      kind: "ok";
      inception: string;
      asOf: string;
      periods: PeriodPerformance[];
      /** Money put in by year, as the owner reads it: the cost paid for the buys (SPEC-0015 REQ-1517). */
      byYear: { year: string; amount: number }[];
      /** Money taken out by year: the proceeds received for the sales (REQ-1511 item 5, REQ-1517); empty without sales. */
      takenOutByYear: { year: string; amount: number }[];
      /** Attribution over the window (from its start, or inception when later). */
      from: string;
      days: number;
      contribution: ContributionResult;
      brinson: Brinson | null;
      /** Brinson starts where every benchmark ETF has a close (normally `from`). */
      brinsonFrom: string | null;
      /** The whole portfolio's time-weighted return over the Brinson span (`brinsonFrom` → `asOf`), every holding on
       *  every day — shown next to the Brinson portfolio return, which leaves out a class on the days its ETF has no
       *  return (SPEC-0016 REQ-1653). null when Brinson has no start. */
      brinsonTwr: number | null;
      months: MonthCell[];
      years: { year: number; ret: number; partial: boolean }[];
      excluded: string[];
      early: string[];
      pending: string[];
      /** Tickers with a sale not applied yet — "sale pending" (REQ-1512); always empty without `sell`. */
      salePending: string[];
      /** Buys and sales left out as "adjusted basis unavailable" (REQ-1516); always empty without `sell`. */
      unavailable: { symbol: string; date: string }[];
    };

export function realHistory(input: {
  lots: readonly Lot[];
  /** USD closes of the held tickers. */
  history: Map<string, readonly Point[]>;
  classOf: (symbol: string) => string;
  /** USD closes of each class's benchmark ETF, keyed by class. */
  etfByClass: Map<string, readonly Point[]>;
  /** Benchmark weights by class (fractions). */
  benchWeights: Map<string, number>;
  window: Window;
  /** SPEC-0015: the sales and the price-basis data. Left out, the book is buys only, each entering at its close. */
  sell?: SellInput;
}): RealHistory {
  const bySymbol = buildBook(input.lots, input.history, undefined, input.sell);
  if (bySymbol.dates.length < 2) return { kind: "empty", excluded: bySymbol.excluded, pending: bySymbol.pending, unavailable: bySymbol.unavailable };
  const byClass = buildBook(input.lots, input.history, input.classOf, input.sell);
  const asOf = bySymbol.dates.at(-1)!;
  const start = windowStart(asOf, input.window);
  let i0 = 0;
  for (let i = 0; i < bySymbol.dates.length && bySymbol.dates[i] <= start; i++) i0 = i;
  const brinsonInput = bookBrinsonPeriods(byClass, input.benchWeights, input.etfByClass, bySymbol.dates[i0]);
  const linked = brinsonInput.periods.length ? brinsonLinked(brinsonInput.periods) : null;
  const brinson = linked && linked.periods > 0 ? linked : null; // every period left with nothing to compare: no table
  const daily = twrDaily(bySymbol.value, bySymbol.flow, bySymbol.outflow);
  // the entry day's own return (REQ-1508 a) is in the first month and the first year, as it is in the TWR since inception
  const months = monthlyGrid(bySymbol.dates, daily, entryReturn(bySymbol));
  const b0 = brinsonInput.from === null ? -1 : bySymbol.dates.indexOf(brinsonInput.from);
  // from the book's first day the entry day's own return is part of it (SPEC-0015 REQ-1508 a; 0 without `sell`) — the
  // contributions and the Brinson periods count that day too (attribution.ts `startPeriod`)
  const brinsonTwr = b0 < 0 ? null : daily.slice(b0).reduce((g, r) => g * (1 + r), b0 === 0 ? 1 + entryReturn(bySymbol) : 1) - 1;
  return {
    kind: "ok",
    inception: bySymbol.dates[0],
    asOf,
    periods: PERFORMANCE_PERIODS.map((p) => periodPerformance(bySymbol, p)),
    byYear: paidByYear(bySymbol),
    takenOutByYear: receivedByYear(bySymbol),
    from: bySymbol.dates[i0],
    days: bySymbol.dates.length - 1 - i0,
    contribution: contributionLinked(bookPeriods(bySymbol, i0)),
    brinson,
    brinsonFrom: brinsonInput.from,
    brinsonTwr,
    months,
    years: yearReturns(months),
    excluded: bySymbol.excluded,
    early: bySymbol.early,
    pending: bySymbol.pending,
    salePending: bySymbol.salePending,
    unavailable: bySymbol.unavailable,
  };
}
