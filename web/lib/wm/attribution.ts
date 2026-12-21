// D-065 (owner's Batch 2) items 2 and 3: where the return came from, on the real history (the lots' book of
// lib/wm/performance.ts), and the active weights against the benchmark.
// - Contribution to return per holding: each day w(i, d − 1) × r(i, d), the days linked with Cariño's factors so the
//   parts add up to the period's compounded return.
// - Brinson–Fachler by asset class against the benchmark's class weights and class ETFs, daily, linked the same way:
//   allocation (wp − wb)(rb,c − B), selection wb (rp,c − rb,c), interaction (wp − wb)(rp,c − rb,c). Linked, the
//   effects add up to the active return R − B (compounded) exactly; the residual left by floating point is shown.
//   A class with no ETF return in a period is left out of it (never read as 0 %) and reported (usablePeriod).
// Pure functions, tested in web/tests/wm-batch2.test.ts.
import { carried, twrDaily, type Book } from "./performance";

/** Cariño's factor: (ln(1 + R) − ln(1 + B)) / (R − B); 1 / (1 + R) when R = B. */
export function carino(r: number, b: number): number {
  return Math.abs(r - b) < 1e-15 ? 1 / (1 + r) : (Math.log(1 + r) - Math.log(1 + b)) / (r - b);
}

export type BrinsonPeriod = {
  /** Portfolio weights (fractions, summing to 1) at the start of the period, by key. */
  wp: Map<string, number>;
  /** Portfolio return by key; a key the portfolio did not hold may be missing (it then has no selection). */
  rp: Map<string, number>;
  /** Benchmark weights (fractions, summing to 1) and returns by key. */
  wb: Map<string, number>;
  rb: Map<string, number>;
};
export type Effects = { allocation: number; selection: number; interaction: number };

const hasReturn = (p: BrinsonPeriod, k: string): boolean => Number.isFinite(p.rb.get(k));

/**
 * A missing ETF return is never read as 0 %. A class with weight (benchmark or portfolio) and no benchmark return in the
 * period is left out of it: both weight sets are renormalised over the classes that have a return, so the effects still
 * add up to that period's R − B. `excluded` names the left-out classes; `period` is null when nothing is left to compare
 * (no benchmark weight, or no portfolio weight, remains).
 */
export function usablePeriod(p: BrinsonPeriod): { period: BrinsonPeriod | null; excluded: string[] } {
  const keys = new Set([...p.wp.keys(), ...p.wb.keys()]);
  const excluded = [...keys].filter((k) => ((p.wp.get(k) ?? 0) > 0 || (p.wb.get(k) ?? 0) > 0) && !hasReturn(p, k)).sort();
  if (!excluded.length) return { period: p, excluded };
  const keep = (m: Map<string, number>): Map<string, number> | null => {
    const kept = [...m.entries()].filter(([k, w]) => w > 0 && hasReturn(p, k));
    const sum = kept.reduce((a, [, w]) => a + w, 0);
    return sum > 0 ? new Map(kept.map(([k, w]) => [k, w / sum] as const)) : null;
  };
  const wp = keep(p.wp);
  const wb = keep(p.wb);
  return { period: wp && wb ? { wp, rp: p.rp, wb, rb: p.rb } : null, excluded };
}

const benchmarkReturn = (p: BrinsonPeriod): number => [...p.wb.entries()].reduce((a, [k, w]) => a + (w > 0 ? w * p.rb.get(k)! : 0), 0);

/** One period's Brinson–Fachler effects by key. B = Σ wb · rb. Their sum over every key is Σ wp · rp − B (over the classes with a return). */
export function brinsonPeriod(input: BrinsonPeriod): Map<string, Effects> {
  const out = new Map<string, Effects>();
  const { period: p } = usablePeriod(input);
  if (!p) return out;
  const keys = new Set([...p.wp.keys(), ...p.wb.keys()]);
  const B = benchmarkReturn(p);
  for (const k of keys) {
    if (!hasReturn(p, k)) continue; // weight 0 on both sides and no ETF return: nothing to attribute
    const wp = p.wp.get(k) ?? 0;
    const wb = p.wb.get(k) ?? 0;
    const rb = p.rb.get(k)!;
    const rp = wp > 0 ? (p.rp.get(k) ?? rb) : rb; // nothing held: no selection, no interaction
    out.set(k, { allocation: (wp - wb) * (rb - B), selection: wb * (rp - rb), interaction: (wp - wb) * (rp - rb) });
  }
  return out;
}

export type BrinsonRow = Effects & { key: string; total: number; avgPortfolioWeight: number; benchmarkWeight: number };
export type Brinson = {
  /** Compounded over the periods. */
  portfolio: number;
  benchmark: number;
  active: number;
  rows: BrinsonRow[];
  totals: Effects;
  /** active − (allocation + selection + interaction): 0 up to floating point. */
  residual: number;
  /** Periods used. */
  periods: number;
  /** Classes left out of some periods for want of an ETF return, with the number of periods affected. */
  excluded: { key: string; periods: number }[];
  /** Periods with nothing left to compare after leaving classes out (not in `periods`). */
  skipped: number;
};

/** The periods' effects linked with Cariño's factors: effect = Σt effect(t) · k(t) / k. */
export function brinsonLinked(input: readonly BrinsonPeriod[]): Brinson {
  const excludedCount = new Map<string, number>();
  const periods: BrinsonPeriod[] = [];
  for (const raw of input) {
    const u = usablePeriod(raw);
    for (const k of u.excluded) excludedCount.set(k, (excludedCount.get(k) ?? 0) + 1);
    if (u.period) periods.push(u.period);
  }
  const perR = periods.map((p) => [...p.wp.entries()].reduce((a, [k, w]) => a + (w > 0 ? w * (p.rp.get(k) ?? p.rb.get(k)!) : 0), 0));
  const perB = periods.map(benchmarkReturn);
  const R = perR.reduce((g, r) => g * (1 + r), 1) - 1;
  const B = perB.reduce((g, r) => g * (1 + r), 1) - 1;
  const k = carino(R, B);
  const acc = new Map<string, Effects & { wsum: number; wb: number }>();
  periods.forEach((p, t) => {
    const kt = carino(perR[t], perB[t]) / k;
    for (const [key, e] of brinsonPeriod(p)) {
      const a = acc.get(key) ?? { allocation: 0, selection: 0, interaction: 0, wsum: 0, wb: 0 };
      a.allocation += e.allocation * kt;
      a.selection += e.selection * kt;
      a.interaction += e.interaction * kt;
      a.wsum += p.wp.get(key) ?? 0;
      a.wb += p.wb.get(key) ?? 0;
      acc.set(key, a);
    }
  });
  const n = periods.length || 1;
  const rows: BrinsonRow[] = [...acc.entries()]
    .map(([key, a]) => ({
      key,
      allocation: a.allocation,
      selection: a.selection,
      interaction: a.interaction,
      total: a.allocation + a.selection + a.interaction,
      avgPortfolioWeight: a.wsum / n,
      benchmarkWeight: a.wb / n,
    }))
    .sort((x, y) => Math.abs(y.total) - Math.abs(x.total) || x.key.localeCompare(y.key));
  const totals = rows.reduce((t, r) => ({ allocation: t.allocation + r.allocation, selection: t.selection + r.selection, interaction: t.interaction + r.interaction }), {
    allocation: 0,
    selection: 0,
    interaction: 0,
  });
  return { portfolio: R, benchmark: B, active: R - B, rows, totals, residual: R - B - (totals.allocation + totals.selection + totals.interaction),
    periods: periods.length,
    excluded: [...excludedCount.entries()].map(([key, n]) => ({ key, periods: n })).sort((a, b) => a.key.localeCompare(b.key)),
    skipped: input.length - periods.length,
  };
}

export type ContributionPeriod = { w: Map<string, number>; r: Map<string, number> };
export type ContributionResult = { total: number; rows: { key: string; contribution: number }[]; residual: number; periods: number };

/** Contribution to the compounded return by key: Σt w(t) r(t) · k(t) / k with Cariño's factors against 0. */
export function contributionLinked(periods: readonly ContributionPeriod[]): ContributionResult {
  const per = periods.map((p) => [...p.w.entries()].reduce((a, [k, w]) => a + w * (p.r.get(k) ?? 0), 0));
  const R = per.reduce((g, r) => g * (1 + r), 1) - 1;
  const k = carino(R, 0);
  const acc = new Map<string, number>();
  periods.forEach((p, t) => {
    const kt = carino(per[t], 0) / k;
    for (const [key, w] of p.w) acc.set(key, (acc.get(key) ?? 0) + w * (p.r.get(key) ?? 0) * kt);
  });
  const rows = [...acc.entries()].map(([key, contribution]) => ({ key, contribution })).sort((a, b) => b.contribution - a.contribution);
  return { total: R, rows, residual: R - rows.reduce((a, r) => a + r.contribution, 0), periods: periods.length };
}

/**
 * A day that starts with nothing held — the book's first day, or the first day after everything was sold: the money
 * put in that day is the start (SPEC-0015 REQ-1508 a). Each key's weight is its share of that money and its return
 * (what is left + what was taken out) / what was put in − 1, so Σ w · r is the day's return V / F − 1 (`entryReturn`,
 * `twrDaily`). null when nothing was put in or no key has a gap — every lot entered at its close, as before SPEC-0015.
 */
function startPeriod(book: Book, i: number): ContributionPeriod | null {
  const put = book.inflow[i];
  if (!(put > 0)) return null;
  const w = new Map<string, number>();
  const r = new Map<string, number>();
  let gap = false;
  for (const [key, part] of book.parts) {
    const paid = part.inflow[i];
    if (!(paid > 0)) continue;
    const ret = (part.value[i] + part.outflow[i]) / paid - 1;
    w.set(key, paid / put);
    r.set(key, ret);
    if (ret !== 0) gap = true;
  }
  return gap ? { w, r } : null;
}

/**
 * The book's days as periods, each with the index of its date. Day i of a held book: a key's weight is its share of
 * the value at the end of day i − 1 and its return (V(i) − F(i)) / V(i − 1) − 1 with its own signed flow — a sale is a
 * negative flow, so the gap between the sale price and the close counts to the key on the sale date, and a key sold in
 * full (value 0) has no weight and contributes nothing after (REQ-1507, REQ-1511 item 6).
 * `from` 0 is the book's first day, whose own return is a period (`startPeriod`); a later `from` is a window's start:
 * the value then is the start and the periods begin the day after.
 * `gaps`: a key NOT held the day before whose lot enters at an entered price away from the close has no weight, yet
 * its gap V − F is part of that day's return (REQ-1508 b: contributions count F, not V). With `gaps` it is added as
 * weight F / V(i − 1) and return V / F − 1, so the periods add up to the book's daily return; the weights then sum to
 * more than 1, which Brinson cannot take — it passes false and that gap is not in its portfolio return.
 */
function periodsOf(book: Book, from: number, gaps: boolean): { i: number; period: ContributionPeriod }[] {
  const out: { i: number; period: ContributionPeriod }[] = [];
  const first = Math.max(from, 0);
  for (let i = first === 0 ? 0 : first + 1; i < book.dates.length; i++) {
    const total = i === 0 ? 0 : book.value[i - 1];
    if (!(total > 0)) {
      const start = startPeriod(book, i);
      if (start) out.push({ i, period: start });
      continue;
    }
    const w = new Map<string, number>();
    const r = new Map<string, number>();
    for (const [key, part] of book.parts) {
      const v0 = part.value[i - 1];
      if (v0 > 0) {
        w.set(key, v0 / total);
        r.set(key, (part.value[i] - part.flow[i]) / v0 - 1);
      } else if (gaps && part.inflow[i] > 0) {
        const ret = (part.value[i] + part.outflow[i]) / part.inflow[i] - 1;
        if (ret === 0) continue; // entered at its close: nothing to add
        w.set(key, part.inflow[i] / total);
        r.set(key, ret);
      }
    }
    out.push({ i, period: { w, r } });
  }
  return out;
}

/** A book's per-key weights and returns for each day from `from` (an index into its dates) on; Σ w · r of a period is
 *  the book's time-weighted return of that day, so linked they add up to its TWR from `from` (see `periodsOf`). */
export function bookPeriods(book: Book, from = 0): ContributionPeriod[] {
  return periodsOf(book, from, true).map((p) => p.period);
}

/**
 * Brinson periods for a book keyed by asset class against fixed benchmark weights by class (fractions) and each
 * class's ETF closes (USD), from the first date on or after `start` on which every benchmark ETF has a close.
 */
export function bookBrinsonPeriods(
  book: Book,
  benchWeights: Map<string, number>,
  etfCloses: Map<string, readonly { date: string; value: number }[]>,
  start: string,
): { periods: BrinsonPeriod[]; from: string | null } {
  const prices = new Map([...benchWeights.keys()].map((k) => [k, carried(etfCloses.get(k) ?? [], book.dates)]));
  // the classes the portfolio held without a benchmark weight still need their ETF's return for allocation
  for (const k of book.parts.keys()) if (!prices.has(k)) prices.set(k, carried(etfCloses.get(k) ?? [], book.dates));
  const i0 = book.dates.findIndex((d, i) => d >= start && [...benchWeights.keys()].every((k) => Number.isFinite(prices.get(k)![i])));
  if (i0 < 0) return { periods: [], from: null };
  const periods: BrinsonPeriod[] = [];
  for (const { i, period } of periodsOf(book, i0, false)) {
    const rb = new Map<string, number>();
    // a day that starts with nothing held (SPEC-0015 REQ-1508 a): the portfolio's return is the gap between the money
    // put in and that day's close; the benchmark enters at the close, so its return over that gap is 0
    const start = i === 0 || !(book.value[i - 1] > 0);
    for (const [k, px] of prices) {
      if (start) {
        if (Number.isFinite(px[i])) rb.set(k, 0);
      } else if (Number.isFinite(px[i - 1]) && Number.isFinite(px[i])) rb.set(k, px[i] / px[i - 1] - 1);
    }
    periods.push({ wp: period.w, rp: period.r, wb: benchWeights, rb });
  }
  return { periods, from: book.dates[i0] };
}

export type ActiveRow = { key: string; portfolio: number; benchmark: number; active: number };

/** Active weight = portfolio − benchmark per key (fractions); active share = ½ Σ |active|. */
export function activeWeights(portfolio: Map<string, number>, benchmark: Map<string, number>): { rows: ActiveRow[]; activeShare: number } {
  const keys = [...new Set([...portfolio.keys(), ...benchmark.keys()])];
  const rows = keys
    .map((key) => {
      const p = portfolio.get(key) ?? 0;
      const b = benchmark.get(key) ?? 0;
      return { key, portfolio: p, benchmark: b, active: p - b };
    })
    .filter((r) => r.portfolio > 0 || r.benchmark > 0)
    .sort((a, b) => b.active - a.active || a.key.localeCompare(b.key));
  return { rows, activeShare: rows.reduce((a, r) => a + Math.abs(r.active), 0) / 2 };
}

/** The book's daily TWR between two indices (a convenience for the heatmap). */
export const bookReturns = (book: Book): number[] => twrDaily(book.value, book.flow, book.outflow);
