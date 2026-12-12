// D-065 (owner's Batch 2) items 4 and 5: a proposed mix beside the current one, and the "Add X?" candidate screen.
// Both are today's mix applied to the window's history, rebalanced daily, like the rest of the Analytics tab
// (lib/wm/series.ts constantMix). Pure functions, tested in web/tests/wm-batch2.test.ts.
import type { Point } from "../observations";
import { annualisedReturn, correlation, maxDrawdown, sharpe, volatility } from "./metrics";
import { simulatePlan } from "./planning";
import { constantMix, monthlyReturns } from "./series";

/**
 * Annual inflation over a window from monthly CPI levels: (CPI₁ / CPI₀)^(12 / months) − 1, CPI₀ the last level dated on
 * or before `start`, CPI₁ the last on or before `end`, months between their dates. NaN with under one month between.
 */
export function annualInflation(cpi: readonly Point[], start: string, end: string): number {
  const at = (d: string) => [...cpi].filter((p) => p.date <= d).at(-1);
  const a = at(start);
  const b = at(end);
  if (!a || !b || !(a.value > 0)) return NaN;
  const months = (Number(b.date.slice(0, 4)) - Number(a.date.slice(0, 4))) * 12 + Number(b.date.slice(5, 7)) - Number(a.date.slice(5, 7));
  return months >= 1 ? (b.value / a.value) ** (12 / months) - 1 : NaN;
}

/** A nominal annual return in real terms: (1 + R) / (1 + π) − 1. */
export const realReturn = (nominal: number, inflation: number): number => (1 + nominal) / (1 + inflation) - 1;

export const WHATIF_YEARS = 10;
export const WHATIF_SEED = 20261212;

export type MixStats = {
  ret: number;
  volatility: number;
  sharpe: number;
  maxDrawdown: number;
  realReturn: number;
  /** Monte Carlo, 10 years, no contributions, bootstrap of the mix's whole months (lib/wm/planning.ts, fixed seed). */
  mc: { median: number; p5: number; p95: number; probLoss: number; months: number } | null;
};

/** The window's figures for one mix (weights of any scale over symbols in `returns`). */
export function mixStats(input: {
  dates: readonly string[];
  returns: Map<string, number[]>;
  weights: Map<string, number>;
  riskFree: number;
  inflation: number;
  start: number;
}): MixStats | null {
  const r = constantMix(input.returns, input.weights);
  if (r.length < 2) return null;
  const monthly = monthlyReturns(input.dates, r);
  const plan = monthly.length
    ? simulatePlan({ start: input.start, contribution: 0, withdrawal: 0, months: WHATIF_YEARS * 12, inflation: Number.isFinite(input.inflation) ? input.inflation : 0, target: input.start, model: { kind: "bootstrap", monthly }, seed: WHATIF_SEED, samples: 0 })
    : null;
  const ret = annualisedReturn(r);
  const last = plan?.real.at(-1);
  return {
    ret,
    volatility: volatility(r),
    sharpe: sharpe(r, input.riskFree),
    maxDrawdown: maxDrawdown(input.dates, r).depth,
    realReturn: realReturn(ret, input.inflation),
    mc: plan && last ? { median: last.p50, p5: last.p5, p95: last.p95, probLoss: plan.probLoss, months: monthly.length } : null,
  };
}

export type Candidate = {
  ret: number;
  volatility: number;
  sharpe: number;
  /** Correlation of the candidate's daily returns with today's mix. */
  correlation: number;
  /** Today's mix alone, and with the candidate at `weight`: (1 − w) · portfolio + w · candidate, rebalanced daily. */
  before: { ret: number; volatility: number; sharpe: number };
  after: { ret: number; volatility: number; sharpe: number };
  weight: number;
};

/** The "Add X?" screen: `portfolio` and `candidate` are aligned daily returns; `weight` a fraction (0.1 = 10 %). */
export function candidateScreen(portfolio: readonly number[], candidate: readonly number[], weight: number, riskFree: number): Candidate {
  const mixed = portfolio.map((r, i) => (1 - weight) * r + weight * candidate[i]);
  const stats = (r: readonly number[]) => ({ ret: annualisedReturn(r), volatility: volatility(r), sharpe: sharpe(r, riskFree) });
  return { ...stats(candidate), correlation: correlation(portfolio, candidate), before: stats(portfolio), after: stats(mixed), weight };
}

const SYMBOL = /^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/;

/**
 * A proposed mix from the address: "VOO:40,AGG:60" (weights in %, 0–100, at most two decimals; repeated symbols are
 * added). Anything else is refused with a message naming the part.
 */
export function parseMix(raw: string): { ok: true; value: Map<string, number> } | { ok: false; message: string } {
  const value = new Map<string, number>();
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return { ok: false, message: "Add at least one ticker with a weight." };
  if (parts.length > 30) return { ok: false, message: "At most 30 tickers." };
  for (const part of parts) {
    const m = /^([^:]+):\s*(\d{1,3}(?:\.\d{1,2})?)%?$/.exec(part);
    const symbol = m?.[1].trim().toUpperCase() ?? "";
    const w = m ? Number(m[2]) : NaN;
    if (!m || !SYMBOL.test(symbol) || !(w >= 0 && w <= 100)) return { ok: false, message: `"${part.slice(0, 40)}": write TICKER:weight, a weight from 0 to 100.` };
    if (w > 0) value.set(symbol, (value.get(symbol) ?? 0) + w);
  }
  if (!value.size) return { ok: false, message: "Every weight is 0." };
  return { ok: true, value };
}

/** A mix back into the address form ("VOO:40,AGG:60"). */
export const mixText = (mix: Map<string, number>): string => [...mix.entries()].map(([s, w]) => `${s}:${Math.round(w * 100) / 100}`).join(",");
