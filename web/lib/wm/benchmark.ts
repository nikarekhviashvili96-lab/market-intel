// Which class weights the Brinson attribution and the active weights are measured against (Analytics, Performance tab
// and the factsheet). Pure; tested in web/tests/wm-brinson.test.ts.
// - "targets": the owner's saved targets, when they add up to 100 %.
// - "policy": a fixed, stated policy mix (POLICY_MIX) — the default when no complete targets are saved.
// - "today": today's class mix — hindsight: it is the weights the portfolio ends with, so active weights against it are 0
//   today and the allocation effect only measures drift. Offered only as an explicit, labelled choice.
// This is not the "blended benchmark" of the risk charts (lib/wm/analytics.ts), which stays today's mix on purpose.
import { targetsOff } from "./targets";

export const BENCH_CHOICES = ["targets", "policy", "today"] as const;
export type BenchChoice = (typeof BENCH_CHOICES)[number];
export const isBenchChoice = (v: unknown): v is BenchChoice => typeof v === "string" && (BENCH_CHOICES as readonly string[]).includes(v);

/** The stated policy mix, fractions by asset class: a plain 60/40 global mix (60 % equity: US 40, developed ex-US 15, EM 5). */
export const POLICY_MIX: ReadonlyMap<string, number> = new Map([
  ["us_equity", 0.4],
  ["dev_ex_us_equity", 0.15],
  ["em_equity", 0.05],
  ["us_ig_bonds", 0.4],
]);

/** Saved targets (percent by class) that add up to 100 % — the only targets that can serve as a benchmark. */
export const targetsComplete = (targets: Map<string, number>): boolean => targets.size > 0 && !targetsOff(targets);

export type BenchSelection = {
  weights: Map<string, number>;
  /** The option actually used. */
  used: BenchChoice;
  /** The owner asked for their targets (or nothing, with no complete targets) and the policy mix was used instead. */
  noTargets: boolean;
};

/**
 * The rule: an explicit "today" is today's mix; an explicit "policy" is the policy mix; otherwise (absent, unknown, or
 * "targets") the owner's targets when saved and complete, else the policy mix.
 */
export function selectBenchmark(requested: unknown, targetsPct: Map<string, number>, todayMix: Map<string, number>): BenchSelection {
  const choice = isBenchChoice(requested) ? requested : null;
  if (choice === "today") return { weights: new Map(todayMix), used: "today", noTargets: false };
  if (choice !== "policy" && targetsComplete(targetsPct)) {
    return { weights: new Map([...targetsPct.entries()].filter(([, v]) => v > 0).map(([k, v]) => [k, v / 100] as const)), used: "targets", noTargets: false };
  }
  return { weights: new Map(POLICY_MIX), used: "policy", noTargets: choice !== "policy" };
}

/** "US equity 40 % · Developed ex-US equity 15 % · …" for the note on the Brinson card. */
export function mixLabel(weights: ReadonlyMap<string, number>, labelOf: (key: string) => string): string {
  return [...weights.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k, w]) => `${labelOf(k)} ${+(w * 100).toFixed(1)} %`)
    .join(" · ");
}
