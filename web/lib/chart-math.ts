// D-016 (owner, 2026-11-20): the chart's y-axis in round steps, and the change of the latest value in basis points.
import { digitsFor, RATE_DIGITS, trueMinus } from "./format";
import { yearsBefore, type Point } from "./observations";

// 0.25 / 0.5 / 1 are the owner's (D-016); 0.05 / 0.1 only for an exchange rate (owner, 2026-11-29: FX step 0.05);
// the rest only for wider ranges (SPEC-0002: payrolls in thousands, GDP in billions), 1-2-5 up to 5e14: a fund's net
// assets are stored in single lari, and a last step too small for a range means thousands of labels and a frozen page
const STEPS = [0.05, 0.1, 0.25, 0.5, ...Array.from({ length: 15 }, (_, e) => [1, 2, 5].map((n) => n * 10 ** e)).flat()];
const MAX_INTERVALS = 6;
const EPS = 1e-9;

/** The smallest y-axis step for a series (owner, 2026-11-29): an exchange rate 0.05, rates and everything else 0.25.
 *  `rateDigits`: the decimals a country's entry gives the series (lib/economy/digits.ts) — a series is an exchange rate
 *  by being listed as one, and one an entry shows with two decimals (hundreds of units per dollar) keeps the wide
 *  step. Without it, a series no entry lists is still judged by its unit, as lib/format.ts digitsFor does. */
export function minStepFor(units: string, rateDigits?: number): number {
  return (rateDigits ?? digitsFor(units)) === RATE_DIGITS ? 0.05 : 0.25;
}

/** Ticks in the smallest round step (at least `minStep`) that covers [lo, hi] in at most six intervals. */
export function roundTicks(lo: number, hi: number, minStep = 0.25): number[] {
  for (const step of STEPS) {
    if (step < minStep - EPS) continue;
    const first = Math.floor(lo / step + EPS);
    let last = Math.ceil(hi / step - EPS);
    if (last === first) last += 1; // a flat line still gets an axis
    if (last - first <= MAX_INTERVALS || step === STEPS[STEPS.length - 1]) {
      const ticks: number[] = [];
      for (let i = first; i <= last; i++) ticks.push(Number((i * step).toFixed(6)));
      return ticks;
    }
  }
  return [lo, hi];
}

function bp(from: number, to: number): number {
  const r = Math.round((to - from) * 100);
  return r === 0 ? 0 : r; // never "-0"
}

/** Latest value against the observation before it (1D) and against the last one on or before a year earlier (1Y). */
export function changesInBp(points: Point[]): { oneDay: number | null; oneYear: number | null } {
  if (points.length === 0) return { oneDay: null, oneYear: null };
  const latest = points[points.length - 1];
  const oneDay = points.length > 1 ? bp(points[points.length - 2].value, latest.value) : null;
  const target = yearsBefore(latest.date, 1);
  let yearAgo: Point | null = null;
  for (const point of points) {
    if (point.date > target) break;
    yearAgo = point;
  }
  return { oneDay, oneYear: yearAgo ? bp(yearAgo.value, latest.value) : null };
}

/** 3 → "+3 bp", −12 → "−12 bp" (U+2212), null → "n/a" */
export function formatBp(value: number | null): string {
  if (value === null) return "n/a";
  return `${value > 0 ? "+" : ""}${trueMinus(String(value))} bp`;
}
