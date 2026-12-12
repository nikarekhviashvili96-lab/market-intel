// D-065 (owner's Batch 2) item 9: concentration and rebalancing trades. Pure functions, tested in
// web/tests/wm-batch2.test.ts.
import type { AssetClass } from "./classes";

/** Weights (any scale) normalised to fractions; non-positive weights dropped. */
function shares(weights: readonly number[]): number[] {
  const pos = weights.filter((w) => w > 0);
  const total = pos.reduce((a, w) => a + w, 0);
  return total > 0 ? pos.map((w) => w / total) : [];
}

/** Herfindahl–Hirschman index on fractions: Σ w² (1 = one holding). NaN without any weight. */
export function hhi(weights: readonly number[]): number {
  const s = shares(weights);
  return s.length ? s.reduce((a, w) => a + w * w, 0) : NaN;
}

/** The effective number of holdings: 1 / HHI. */
export const effectiveN = (weights: readonly number[]): number => 1 / hhi(weights);

/** The share of the `n` largest weights (fraction). */
export function topWeight(weights: readonly number[], n = 5): number {
  const s = shares(weights).sort((a, b) => b - a);
  return s.length ? s.slice(0, n).reduce((a, w) => a + w, 0) : NaN;
}

export type RebalanceHolding = { symbol: string; assetClass: AssetClass; marketValue: number; price: number };
export type Trade = {
  symbol: string;
  assetClass: AssetClass;
  /** USD to buy (+) or sell (−). */
  amount: number;
  /** amount / price, fractional. */
  units: number;
  price: number;
  /** true: a class with a target and no holding — bought through its benchmark ETF. */
  viaEtf: boolean;
};

/**
 * Trades that bring each asset class to its target % of the holdings' total value. A class's gap
 * (target × total − its value) is split over its holdings in proportion to their value; a class with a target and no
 * holding is bought through its ETF (`etfPrice`; left out, and named in `unpriced`, without a price). Targets are used
 * as given: when they do not add up to 100 %, the trades do not add up to 0 (the page flags the total).
 */
export function rebalanceTrades(
  holdings: readonly RebalanceHolding[],
  targets: Map<string, number>,
  etf: (c: AssetClass) => { symbol: string; price: number | null },
): { trades: Trade[]; unpriced: string[]; total: number } {
  const total = holdings.reduce((a, h) => a + h.marketValue, 0);
  const trades: Trade[] = [];
  const unpriced: string[] = [];
  const classes = new Set<AssetClass>([...holdings.map((h) => h.assetClass), ...([...targets.keys()] as AssetClass[])]);
  for (const c of classes) {
    const members = holdings.filter((h) => h.assetClass === c);
    const value = members.reduce((a, h) => a + h.marketValue, 0);
    const gap = ((targets.get(c) ?? 0) / 100) * total - value;
    if (Math.abs(gap) < 0.005) continue;
    if (members.length && value > 0) {
      for (const h of members) {
        const amount = (gap * h.marketValue) / value;
        trades.push({ symbol: h.symbol, assetClass: c, amount, units: amount / h.price, price: h.price, viaEtf: false });
      }
    } else if (gap > 0) {
      const e = etf(c);
      if (e.price && e.price > 0) trades.push({ symbol: e.symbol, assetClass: c, amount: gap, units: gap / e.price, price: e.price, viaEtf: true });
      else unpriced.push(e.symbol);
    }
  }
  trades.sort((a, b) => a.amount - b.amount || a.symbol.localeCompare(b.symbol));
  return { trades, unpriced, total };
}
