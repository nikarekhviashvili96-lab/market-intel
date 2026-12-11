// SPEC-0007 REQ-706 panels 5 and 6: the Monte Carlo (a bootstrap of historical monthly returns, fixed seed) and the
// fee impact. Pure functions: the page runs them in the owner's browser as the sliders move.

/** mulberry32: a small seeded generator in [0, 1), so the same inputs always draw the same paths. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Nearest-rank percentile of sorted values: the value at round(p · (n − 1)). */
export function percentile(sorted: readonly number[], p: number): number {
  return sorted[Math.round(p * (sorted.length - 1))];
}

export type FanPoint = { month: number; p10: number; p50: number; p90: number };
export type MonteCarlo = {
  fan: FanPoint[];
  median: number;
  good: number;
  bad: number;
  /** Share of paths ending at or above 2 × (start + every contribution). */
  doubled: number;
  invested: number;
};

export const MC_PATHS = 1000;
export const MC_SEED = 20261211;

/**
 * Each path: value(0) = start; each month value = value · (1 + r) + contribution, r drawn with replacement from the
 * historical monthly returns.
 */
export function monteCarlo(
  monthly: readonly number[],
  start: number,
  contribution: number,
  months: number,
  paths = MC_PATHS,
  seed = MC_SEED,
): MonteCarlo | null {
  if (!monthly.length || months < 1 || paths < 1) return null;
  const rand = seeded(seed);
  const values: Float64Array[] = Array.from({ length: months + 1 }, () => new Float64Array(paths));
  for (let p = 0; p < paths; p++) {
    let v = start;
    values[0][p] = v;
    for (let m = 1; m <= months; m++) {
      v = v * (1 + monthly[Math.floor(rand() * monthly.length)]) + contribution;
      values[m][p] = v;
    }
  }
  const fan = values.map((col, month) => {
    const sorted = [...col].sort((a, b) => a - b);
    return { month, p10: percentile(sorted, 0.1), p50: percentile(sorted, 0.5), p90: percentile(sorted, 0.9) };
  });
  const invested = start + contribution * months;
  const last = values[months];
  const doubled = last.filter((v) => v >= 2 * invested).length / paths;
  const end = fan[months];
  return { fan, median: end.p50, good: end.p90, bad: end.p10, doubled, invested };
}

export type FeeRow = { years: number; withFee: number; cheap: number; cost: number };
export const CHEAP_FEE = 0.0003;
export const FEE_YEARS = [5, 10, 15, 20] as const;

/** Value after `years` when a yearly return r is earned and a fee f is taken once a year: P · ((1 + r)(1 − f))^years. */
export const grow = (start: number, r: number, fee: number, years: number): number => start * ((1 + r) * (1 - fee)) ** years;

/** Cost of an expense ratio against the 0.03 % alternative at 5 / 10 / 15 / 20 years. */
export function feeImpact(start: number, r: number, fee: number): FeeRow[] {
  return FEE_YEARS.map((years) => {
    const withFee = grow(start, r, fee, years);
    const cheap = grow(start, r, CHEAP_FEE, years);
    return { years, withFee, cheap, cost: cheap - withFee };
  });
}
