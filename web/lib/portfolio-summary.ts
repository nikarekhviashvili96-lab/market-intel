// A portfolio's figures in US dollars from its lots, its instruments' stored closes and the official rates: the one
// function behind the Portfolios page's summary cards and the home page's day-change block (SPEC-0016 REQ-1631), so
// the two can never show different numbers. No arithmetic of its own: lib/multi-currency.ts converts,
// lib/portfolio-math.ts adds up.
import { currencyOf, historyOf, type Instrument } from "./load-portfolio";
import { toUsdPortfolio, type UsdPortfolio, type UsdRates } from "./multi-currency";
import { summarise, type Lot, type Summary } from "./portfolio-math";

/** The Portfolios page reads this many years of closes and rates (its longest performance period). */
export const CLOSES_YEARS = 10;

/** `years` back from `now`, and ten days more so the period's first day has a close: "YYYY-MM-DD" (UTC). */
export function yearsBack(now: Date, years: number): string {
  return new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10);
}

/** `today`: the UTC calendar date the latest close is valued at ("YYYY-MM-DD"). */
export function usdSummary(lots: readonly Lot[], instruments: Map<string, Instrument>, rates: UsdRates, today: string): { usd: UsdPortfolio; summary: Summary } {
  const usd = toUsdPortfolio(lots, historyOf(instruments), currencyOf(instruments), rates, today);
  return { usd, summary: summarise(usd.lots, usd.history) };
}
