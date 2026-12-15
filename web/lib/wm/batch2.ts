// D-065 (Analytics Batch 2): the real-history figures the Performance tab and the factsheet show, in one call — the
// periods' TWR and MWR, money put in by year, contribution per holding and Brinson by asset class over the window, the
// monthly grid. Pure (the page loads the data); every formula lives in performance.ts and attribution.ts.
import type { Point } from "../observations";
import type { Lot } from "../portfolio-math";
import { bookBrinsonPeriods, bookPeriods, brinsonLinked, contributionLinked, type Brinson, type ContributionResult } from "./attribution";
import { buildBook, contributionsByYear, monthlyGrid, PERFORMANCE_PERIODS, periodPerformance, twrDaily, yearReturns, type MonthCell, type PeriodPerformance } from "./performance";
import { windowStart, type Window } from "./series";

export type RealHistory =
  | { kind: "empty"; excluded: string[]; pending: string[] }
  | {
      kind: "ok";
      inception: string;
      asOf: string;
      periods: PeriodPerformance[];
      byYear: { year: string; amount: number }[];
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
}): RealHistory {
  const bySymbol = buildBook(input.lots, input.history);
  if (bySymbol.dates.length < 2) return { kind: "empty", excluded: bySymbol.excluded, pending: bySymbol.pending };
  const byClass = buildBook(input.lots, input.history, input.classOf);
  const asOf = bySymbol.dates.at(-1)!;
  const start = windowStart(asOf, input.window);
  let i0 = 0;
  for (let i = 0; i < bySymbol.dates.length && bySymbol.dates[i] <= start; i++) i0 = i;
  const brinsonInput = bookBrinsonPeriods(byClass, input.benchWeights, input.etfByClass, bySymbol.dates[i0]);
  const linked = brinsonInput.periods.length ? brinsonLinked(brinsonInput.periods) : null;
  const brinson = linked && linked.periods > 0 ? linked : null; // every period left with nothing to compare: no table
  const daily = twrDaily(bySymbol.value, bySymbol.flow);
  const months = monthlyGrid(bySymbol.dates, daily);
  const b0 = brinsonInput.from === null ? -1 : bySymbol.dates.indexOf(brinsonInput.from);
  const brinsonTwr = b0 < 0 ? null : daily.slice(b0).reduce((g, r) => g * (1 + r), 1) - 1;
  return {
    kind: "ok",
    inception: bySymbol.dates[0],
    asOf,
    periods: PERFORMANCE_PERIODS.map((p) => periodPerformance(bySymbol, p)),
    byYear: contributionsByYear(bySymbol),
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
  };
}
