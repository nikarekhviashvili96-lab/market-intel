// D-064 (owner's Batch 1): the underwater line, the deepest drawdown episodes and the rolling 1-year figures, each a
// pure function over the aligned daily returns. `dates[0]` is the window's first close; `returns[i]` is the return into
// `dates[i + 1]` (as in metrics.ts maxDrawdown).
import type { Point } from "../observations";
import { annualisedReturn, beta, DAYS_PER_YEAR, volatility } from "./metrics";

/** A relative gap below which a level counts as back at its peak (rounding of the compounded index). */
const RECOVERED = 1e-12;

/** The fall below the running peak at every date (0 at a new high, −0.2 = 20 % under it); `dates[0]` is 0. */
export function underwater(dates: readonly string[], returns: readonly number[]): Point[] {
  if (!dates.length) return [];
  const out: Point[] = [{ date: dates[0], value: 0 }];
  let index = 1;
  let peak = 1;
  returns.forEach((r, i) => {
    index *= 1 + r;
    if (index > peak) peak = index;
    out.push({ date: dates[i + 1], value: Math.min(index / peak - 1, 0) });
  });
  return out;
}

export type Episode = {
  /** Negative: −0.1 = a 10 % fall from the peak. */
  depth: number;
  /** The peak's date — the drawdown starts after it. */
  start: string;
  trough: string;
  /** The first date the index is back at the peak; null = not recovered by the window's end. */
  recovery: string | null;
  /** Trading days from the peak to the recovery, or to the window's last date when not recovered. */
  length: number;
  /** Trading days from the trough to the recovery; null when not recovered. */
  recoveryDays: number | null;
};

/**
 * Every drawdown episode — from a peak, through its trough, to the first date the index is back at that peak (or the
 * window's end) — the `top` deepest first.
 */
export function topDrawdowns(dates: readonly string[], returns: readonly number[], top = 5): Episode[] {
  const episodes: Episode[] = [];
  let index = 1;
  let peak = 1;
  let peakAt = 0;
  let open: { depth: number; troughAt: number } | null = null;
  returns.forEach((r, i) => {
    const at = i + 1;
    index *= 1 + r;
    if (index >= peak * (1 - RECOVERED)) {
      if (open) {
        episodes.push({
          depth: open.depth,
          start: dates[peakAt],
          trough: dates[open.troughAt],
          recovery: dates[at],
          length: at - peakAt,
          recoveryDays: at - open.troughAt,
        });
        open = null;
      }
      if (index > peak) peak = index;
      peakAt = at;
      return;
    }
    const depth = index / peak - 1;
    if (!open) open = { depth, troughAt: at };
    else if (depth < open.depth) open = { depth, troughAt: at };
  });
  if (open) {
    const o = open as { depth: number; troughAt: number };
    episodes.push({ depth: o.depth, start: dates[peakAt], trough: dates[o.troughAt], recovery: null, length: dates.length - 1 - peakAt, recoveryDays: null });
  }
  return episodes.sort((a, b) => a.depth - b.depth).slice(0, top);
}

export type RollingPoint = { date: string; volatility: number; sharpe: number; beta: number };

/**
 * Rolling figures over the last `window` daily returns (252 = one year), one point per date from the first full
 * window: volatility (σ × √252), Sharpe ((annualised return − Rf) / volatility) and beta vs the benchmark.
 */
export function rolling(
  dates: readonly string[],
  portfolio: readonly number[],
  benchmark: readonly number[],
  riskFree: number,
  window = DAYS_PER_YEAR,
): RollingPoint[] {
  const out: RollingPoint[] = [];
  for (let end = window; end <= portfolio.length; end++) {
    const p = portfolio.slice(end - window, end);
    const b = benchmark.slice(end - window, end);
    const vol = volatility(p);
    out.push({ date: dates[end], volatility: vol, sharpe: (annualisedReturn(p) - riskFree) / vol, beta: beta(p, b) });
  }
  return out;
}
