// A portfolio's figures in US dollars from its lots, its instruments' stored closes and the official rates: the one
// function behind the Portfolios page's summary cards and the home page's day-change block (SPEC-0016 REQ-1631), so
// the two can never show different numbers. No arithmetic of its own: lib/multi-currency.ts converts,
// lib/portfolio-math.ts adds up.
import { currencyOf, historyOf, type Instrument } from "./load-portfolio";
import { toUsdPortfolio, type UsdPortfolio, type UsdRates } from "./multi-currency";
import { summarise, type Lot, type Summary, type Totals } from "./portfolio-math";
import type { FifoResult } from "./wm/fifo";

/** The Portfolios page reads this many years of closes and rates (its longest performance period). */
export const CLOSES_YEARS = 10;

/** `years` back from `now`, and ten days more so the period's first day has a close: "YYYY-MM-DD" (UTC). */
export function yearsBack(now: Date, years: number): string {
  return new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10);
}

export type SellTotals = Totals & { priceGain: number; adjustments: number };

/**
 * The Portfolios tab's totals and weights once sales, splits and entered prices count (SPEC-0015 REQ-1504, REQ-1517;
 * PLAN-0003 T21): added up from the FIFO result's money lines (lib/wm/fifo.ts) — nothing is converted or matched
 * here. `cost` is the cost paid of what is still held, `pnl` its total gain and `pnlPct` that gain over the adjusted
 * cost (market value − total gain), the same "Total return, dividends reinvested" the rows show. The day change is
 * `summarise`'s per ticker, scaled to the quantity held today (its own quantity knows no sale and no split); a
 * ticker without money lines (no price yet, "adjusted basis unavailable") is in no total and has no weight.
 */
export function sellView(result: FifoResult, summary: Summary): { totals: SellTotals; weights: Record<string, number | null> } {
  const before = new Map(summary.holdings.map((h) => [h.symbol, h]));
  const t = { marketValue: 0, cost: 0, pnl: 0, dayChange: 0, priceGain: 0, adjustments: 0 };
  for (const h of result.holdings) {
    if (!h.lines) continue;
    t.marketValue += h.lines.value;
    t.cost += h.lines.costPaid;
    t.pnl += h.lines.totalGain;
    t.priceGain += h.lines.priceGain;
    t.adjustments += h.lines.adjustments;
    const old = before.get(h.symbol);
    // summarise's day change is its own quantity × the close's move per (today's) share: the same move × what is held
    if (old && old.dayChange !== null && old.quantity > 0) t.dayChange += old.quantity === h.quantity ? old.dayChange : (old.dayChange / old.quantity) * h.quantity;
  }
  const adjustedCost = t.marketValue - t.pnl;
  const start = t.marketValue - t.dayChange;
  const weights: Record<string, number | null> = {};
  for (const h of result.holdings) weights[h.symbol] = h.lines && t.marketValue > 0 ? (h.lines.value / t.marketValue) * 100 : null;
  return {
    totals: {
      ...t,
      pnlPct: adjustedCost > 0 ? (t.pnl / adjustedCost) * 100 : null,
      dayChangePct: start > 0 ? (t.dayChange / start) * 100 : null,
      weight: Object.values(weights).reduce((a: number, w) => a + (w ?? 0), 0),
    },
    weights,
  };
}

/** `today`: the UTC calendar date the latest close is valued at ("YYYY-MM-DD"). */
export function usdSummary(lots: readonly Lot[], instruments: Map<string, Instrument>, rates: UsdRates, today: string): { usd: UsdPortfolio; summary: Summary } {
  const usd = toUsdPortfolio(lots, historyOf(instruments), currencyOf(instruments), rates, today);
  return { usd, summary: summarise(usd.lots, usd.history) };
}
