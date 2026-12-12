// SPEC-0007 REQ-706 panel 6: the fee impact, and the seeded generator and percentile the Planning Monte Carlo
// (lib/wm/planning.ts, D-064) draws with. Pure functions: the page runs them in the owner's browser.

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
