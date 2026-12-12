// D-064 (owner's Batch 1) item 8: the Planning Monte Carlo. Monthly steps; each month's return is drawn with
// replacement from the portfolio's historical monthly returns (bootstrap), or from a normal distribution with the
// owner's μ and σ; a fixed seed, so the same inputs always draw the same paths. Runs in the owner's browser.
import { percentile, seeded } from "./simulate";

export type ReturnModel = { kind: "bootstrap"; monthly: readonly number[] } | { kind: "normal"; mu: number; sigma: number };

export type PlanInput = {
  start: number;
  /** Added at the end of every month. */
  contribution: number;
  /** Taken at the end of every month (a path never goes below 0). */
  withdrawal: number;
  months: number;
  /** Yearly inflation (0.025 = 2.5 %): real value = nominal / (1 + i)^(m / 12). */
  inflation: number;
  /** In today's dollars (compared with the real final value). */
  target: number;
  model: ReturnModel;
  paths?: number;
  seed?: number;
  /** How many paths to keep whole for the chart. */
  samples?: number;
};

export const PLAN_PATHS = 1000;
export const PLAN_SEED = 20261212;
export const PERCENTILES = [0.05, 0.25, 0.5, 0.75, 0.95] as const;

export type Band = { month: number; p5: number; p25: number; p50: number; p75: number; p95: number };
export type Plan = {
  /** Nominal percentiles per month (0 … months). */
  nominal: Band[];
  /** The same, in today's dollars. */
  real: Band[];
  /** The first `samples` paths, nominal, month by month. */
  samples: number[][];
  /** Share of paths whose real final value ≥ the target. */
  probTarget: number;
  /** Share of paths whose final value is below the net amount put in (start + contributions − withdrawals). */
  probLoss: number;
  /** Share of paths that ran out of money (value 0) at some month. */
  probDepleted: number;
  netInvested: number;
  deflator: number[];
};

/** A normal draw (Box–Muller) from two uniform draws in [0, 1). */
export function normalDraw(rand: () => number): number {
  const u1 = 1 - rand(); // (0, 1]: log is finite
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** A yearly μ and σ as monthly: μm = (1 + μ)^(1/12) − 1, σm = σ / √12. */
export const monthlyMoments = (mu: number, sigma: number) => ({ mu: (1 + mu) ** (1 / 12) - 1, sigma: sigma / Math.sqrt(12) });

/**
 * Each path: v(0) = start; each month v = max(v · (1 + r) + contribution − withdrawal, 0), r drawn by the model
 * (a normal draw is floored at −100 %).
 */
export function simulatePlan(input: PlanInput): Plan | null {
  const { start, contribution, withdrawal, months, inflation, target, model } = input;
  const paths = input.paths ?? PLAN_PATHS;
  const samples = Math.min(input.samples ?? 20, paths);
  if (months < 1 || paths < 1 || (model.kind === "bootstrap" && !model.monthly.length)) return null;
  const rand = seeded(input.seed ?? PLAN_SEED);
  const mm = model.kind === "normal" ? monthlyMoments(model.mu, model.sigma) : null;
  const draw = (): number =>
    model.kind === "bootstrap" ? model.monthly[Math.floor(rand() * model.monthly.length)] : Math.max(mm!.mu + mm!.sigma * normalDraw(rand), -1);
  const values: Float64Array[] = Array.from({ length: months + 1 }, () => new Float64Array(paths));
  let depleted = 0;
  for (let p = 0; p < paths; p++) {
    let v = start;
    let hitZero = false;
    values[0][p] = v;
    for (let m = 1; m <= months; m++) {
      v = Math.max(v * (1 + draw()) + contribution - withdrawal, 0);
      if (v === 0) hitZero = true;
      values[m][p] = v;
    }
    if (hitZero) depleted++;
  }
  const deflator = Array.from({ length: months + 1 }, (_, m) => (1 + inflation) ** (m / 12));
  const nominal = values.map((col, month) => {
    const sorted = [...col].sort((a, b) => a - b);
    const [p5, p25, p50, p75, p95] = PERCENTILES.map((q) => percentile(sorted, q));
    return { month, p5, p25, p50, p75, p95 };
  });
  const real = nominal.map((b) => {
    const d = deflator[b.month];
    return { month: b.month, p5: b.p5 / d, p25: b.p25 / d, p50: b.p50 / d, p75: b.p75 / d, p95: b.p95 / d };
  });
  const last = values[months];
  const netInvested = start + (contribution - withdrawal) * months;
  let reached = 0;
  let lost = 0;
  for (const v of last) {
    if (v / deflator[months] >= target) reached++;
    if (v < netInvested) lost++;
  }
  return {
    nominal,
    real,
    samples: Array.from({ length: samples }, (_, p) => values.map((col) => col[p])),
    probTarget: reached / paths,
    probLoss: lost / paths,
    probDepleted: depleted / paths,
    netInvested,
    deflator,
  };
}
