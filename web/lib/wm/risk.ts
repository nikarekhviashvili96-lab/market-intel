// D-064 (owner's Batch 1): risk decomposition, historical stress tests on today's mix, custom shocks by asset class
// and the market-shock line. Pure functions; every figure comes from stored closes and today's market values.
import type { Point } from "../observations";
import type { AssetClass } from "./classes";
import { covariance, DAYS_PER_YEAR } from "./metrics";

export type Contribution = {
  symbol: string;
  /** Share of the included holdings' value, 0–1. */
  weight: number;
  /** Annualised volatility this holding contributes; the column sums to the portfolio's volatility. */
  volatility: number;
  /** Share of the portfolio's variance, 0–1; the column sums to 1. */
  share: number;
  /** 1-day VaR 95 % this holding contributes (fraction of the included value); sums to the portfolio's VaR. */
  var95: number;
  var95Usd: number;
};

/**
 * Euler (component) decomposition. With weights w and the sample covariance matrix Σ of the daily returns:
 * σp = √(wᵀΣw); holding i contributes w_i (Σw)_i / σp to σp (× √252 a year) — the parts add up to σp exactly. Its share
 * of the risk is w_i (Σw)_i / σp², and its part of the 1-day VaR is that share × the portfolio's historical VaR (the
 * component VaR of a portfolio whose returns are linear in its holdings'; the parts add up to the VaR).
 */
export function riskContributions(
  returns: Map<string, readonly number[]>,
  values: { symbol: string; marketValue: number }[],
  portfolioVar95: number,
): Contribution[] {
  const held = values.filter((v) => v.marketValue > 0 && returns.has(v.symbol));
  const total = held.reduce((a, v) => a + v.marketValue, 0);
  if (!held.length || total <= 0) return [];
  const w = held.map((v) => v.marketValue / total);
  const series = held.map((v) => returns.get(v.symbol)!);
  const sigmaW = series.map((ri) => series.reduce((a, rj, j) => a + covariance(ri, rj) * w[j], 0));
  const variance = w.reduce((a, wi, i) => a + wi * sigmaW[i], 0);
  const sigma = Math.sqrt(variance);
  return held.map((v, i) => {
    const share = variance > 0 ? (w[i] * sigmaW[i]) / variance : NaN;
    return {
      symbol: v.symbol,
      weight: w[i],
      volatility: sigma > 0 ? ((w[i] * sigmaW[i]) / sigma) * Math.sqrt(DAYS_PER_YEAR) : NaN,
      share,
      var95: share * portfolioVar95,
      var95Usd: share * portfolioVar95 * total,
    };
  });
}

export type StressWindow = { id: string; label: string; detail: string; start: string; end: string };

/** The owner's three historical windows (no 2008: we keep ten years). Each runs from the last close on or before
 *  `start` to the last close on or before `end`. */
export const STRESS_WINDOWS: readonly StressWindow[] = [
  { id: "q4-2018", label: "Q4 2018", detail: "rate-hike sell-off, 30 Sep – 31 Dec 2018", start: "2018-09-30", end: "2018-12-31" },
  { id: "covid", label: "COVID crash", detail: "S&P 500 peak to trough, 19 Feb – 23 Mar 2020", start: "2020-02-19", end: "2020-03-23" },
  { id: "2022", label: "2022", detail: "rates and inflation, 31 Dec 2021 – 31 Dec 2022", start: "2021-12-31", end: "2022-12-31" },
];

/** The earliest date the stress windows need (with a week's margin for the first close). */
export const STRESS_SINCE = "2018-09-20";

/** A close counts for a window's edge only if it is at most this many calendar days before it (else: no history). */
const EDGE_DAYS = 7;

/** The last close on or before `date`, if it is within a week of it. */
export function closeAt(points: readonly Point[] | undefined, date: string): Point | null {
  let found: Point | null = null;
  for (const p of points ?? []) {
    if (p.date > date) break;
    if (p.value > 0) found = p;
  }
  if (!found) return null;
  const gap = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${found.date}T00:00:00Z`)) / 86_400_000;
  return gap <= EDGE_DAYS ? found : null;
}

/** Simple return over a window from the stored closes (USD), null when either edge has no close. */
export function windowReturn(points: readonly Point[] | undefined, start: string, end: string): number | null {
  const a = closeAt(points, start);
  const b = closeAt(points, end);
  return a && b && b.date > a.date ? b.value / a.value - 1 : null;
}

export type StressRow = { symbol: string; weight: number; ret: number; pp: number; usd: number };
export type StressResult = {
  window: StressWindow;
  rows: StressRow[];
  /** Holdings with no close at one of the window's edges: left out, never guessed. */
  excluded: string[];
  /** Σ pp: the included holdings' return over the window, held unchanged (fraction). */
  total: number;
  totalUsd: number;
  includedValue: number;
  /** SPY over the same window, for comparison (null without its closes). */
  spy: number | null;
};

/**
 * Today's holdings, held unchanged through a historical window: holding i returns r_i; with w_i its share of the
 * included holdings' value, it contributes w_i · r_i (pp ×100) and marketValue_i · r_i dollars; the total is their sum.
 */
export function stressTest(
  window: StressWindow,
  holdings: readonly { symbol: string; marketValue: number }[],
  history: Map<string, readonly Point[]>,
): StressResult {
  const withReturn = holdings
    .filter((h) => h.marketValue > 0)
    .map((h) => ({ ...h, ret: windowReturn(history.get(h.symbol), window.start, window.end) }));
  const included = withReturn.filter((h): h is typeof h & { ret: number } => h.ret !== null);
  const includedValue = included.reduce((a, h) => a + h.marketValue, 0);
  const rows = included.map((h) => {
    const weight = h.marketValue / includedValue;
    return { symbol: h.symbol, weight, ret: h.ret, pp: weight * h.ret * 100, usd: h.marketValue * h.ret };
  });
  return {
    window,
    rows: rows.sort((a, b) => a.usd - b.usd),
    excluded: withReturn.filter((h) => h.ret === null).map((h) => h.symbol),
    total: rows.reduce((a, r) => a + r.pp, 0) / 100,
    totalUsd: rows.reduce((a, r) => a + r.usd, 0),
    includedValue,
    spy: windowReturn(history.get("SPY"), window.start, window.end),
  };
}

export type ShockRow = { assetClass: AssetClass; value: number; shock: number; usd: number };

/** A shock of s % to a class moves its holdings' value by s % (fraction in, dollars out); the total is the sum. */
export function customShock(
  holdings: readonly { assetClass: AssetClass; marketValue: number }[],
  shocks: ReadonlyMap<AssetClass, number>,
): { rows: ShockRow[]; totalUsd: number; total: number } {
  const value = new Map<AssetClass, number>();
  for (const h of holdings) if (h.marketValue > 0) value.set(h.assetClass, (value.get(h.assetClass) ?? 0) + h.marketValue);
  const rows = [...value.entries()].map(([assetClass, v]) => {
    const shock = shocks.get(assetClass) ?? 0;
    return { assetClass, value: v, shock, usd: v * shock };
  });
  const all = [...value.values()].reduce((a, v) => a + v, 0);
  const totalUsd = rows.reduce((a, r) => a + r.usd, 0);
  return { rows, totalUsd, total: all > 0 ? totalUsd / all : NaN };
}

/** A market move of `shock` (−0.2 = −20 %) and a beta: the portfolio moves β × shock; a 100 % equity holding moves the shock. */
export function marketShock(betaToMarket: number, shock: number, value: number) {
  return { portfolio: betaToMarket * shock, portfolioUsd: betaToMarket * shock * value, equity: shock, equityUsd: shock * value };
}
