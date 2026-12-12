// SPEC-0007 REQ-703, REQ-704 (alignment: SPEC-0010 REQ-1016): windows, aligned daily returns and the constant-mix ("today's mix applied to history")
// series for the portfolio and the blended benchmark. Dates are "YYYY-MM-DD" and sort as text.
import type { Point } from "../observations";

export const WINDOWS = ["1Y", "3Y", "5Y"] as const;
export type Window = (typeof WINDOWS)[number];
export const DEFAULT_WINDOW: Window = "3Y";
/** Expected trading days a year; the "× √252" of every annualised figure. */
export const TRADING_DAYS = 252;

/**
 * The fewest daily returns a holding needs to count in a window: 90 % of the expected trading days (1Y 226, 3Y 680,
 * 5Y 1,134). A calendar year has only ~249–251 returns (exchange holidays), so a full 252 would leave every 1Y holding out.
 */
export function minObservations(window: Window): number {
  return Math.floor(0.9 * TRADING_DAYS * Number(window[0]));
}

export const isWindow = (v: unknown): v is Window => typeof v === "string" && (WINDOWS as readonly string[]).includes(v);

/** The first date of a window ending on `latest`: "2026-12-10", "3Y" → "2023-12-10" (29 Feb → 28 Feb). */
export function windowStart(latest: string, window: Window): string {
  const [y, m, d] = latest.split("-").map(Number);
  const year = y - Number(window[0]);
  const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return `${year}-${String(m).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

/** Number of daily returns a ticker has from its own closes on or after `start` (closes − 1). */
export function observationsSince(points: readonly Point[] | undefined, start: string): number {
  const n = (points ?? []).filter((p) => p.date >= start).length;
  return Math.max(n - 1, 0);
}

export type Aligned = { dates: string[]; returns: Map<string, number[]> };

/**
 * Union of trading days (SPEC-0010 REQ-1016; it replaces SPEC-0007's inner join): every date on or after `start` (and
 * on or before `end`, when given) on which at least one symbol has a close, from the first such date on which every
 * symbol has a close on or before it. Each symbol's level on a date is its last close on or before it — carried over its
 * own market's holidays, so a London or US holiday drops no day (that market's return there is 0). Each symbol's
 * simple return from one date to the next; `dates` has one more entry than each return list.
 */
export function alignReturns(history: Map<string, readonly Point[]>, symbols: readonly string[], start: string, end?: string): Aligned {
  if (!symbols.length) return { dates: [], returns: new Map() };
  const series = symbols.map((s) => (history.get(s) ?? []).filter((p) => p.value > 0 && (end === undefined || p.date <= end)));
  const union = [...new Set(series.flatMap((pts) => pts.filter((p) => p.date >= start).map((p) => p.date)))].sort();
  const cursors = series.map(() => -1);
  const dates: string[] = [];
  const levels: number[][] = series.map(() => []);
  for (const d of union) {
    series.forEach((pts, k) => {
      while (cursors[k] + 1 < pts.length && pts[cursors[k] + 1].date <= d) cursors[k]++;
    });
    if (cursors.some((c) => c < 0)) continue; // a symbol without any close yet
    dates.push(d);
    series.forEach((pts, k) => levels[k].push(pts[cursors[k]].value));
  }
  const returns = new Map<string, number[]>();
  symbols.forEach((s, k) => {
    const lv = levels[k];
    const out: number[] = [];
    for (let i = 1; i < lv.length; i++) out.push(lv[i] / lv[i - 1] - 1);
    returns.set(s, out);
  });
  return { dates, returns };
}

/** Weights (any scale) rebalanced every day: r(d) = Σ w · r_i(d) / Σ w. */
export function constantMix(returns: Map<string, number[]>, weights: Map<string, number>): number[] {
  const entries = [...weights.entries()].filter(([s, w]) => w > 0 && returns.has(s));
  const total = entries.reduce((a, [, w]) => a + w, 0);
  if (!entries.length || total <= 0) return [];
  const n = returns.get(entries[0][0])!.length;
  const out = new Array<number>(n).fill(0);
  for (const [s, w] of entries) {
    const r = returns.get(s)!;
    for (let i = 0; i < n; i++) out[i] += (w / total) * r[i];
  }
  return out;
}

/** A return series as a line that is 100 at `dates[0]`. */
export function indexLine(dates: readonly string[], returns: readonly number[]): Point[] {
  if (!dates.length) return [];
  const out: Point[] = [{ date: dates[0], value: 100 }];
  let v = 100;
  returns.forEach((r, i) => {
    v *= 1 + r;
    out.push({ date: dates[i + 1], value: v });
  });
  return out;
}

/**
 * Calendar-month returns compounded from daily ones. The first month and the latest one are left out when they are
 * not whole (the window starts or ends inside them), so every return used is a full month's.
 */
export function monthlyReturns(dates: readonly string[], returns: readonly number[]): number[] {
  return monthlySeries(dates, returns).map((m) => m.ret);
}

/** The same whole calendar months with their "YYYY-MM" (D-065: the factor regression matches them by month). */
export function monthlySeries(dates: readonly string[], returns: readonly number[]): { month: string; ret: number }[] {
  const months: { month: string; growth: number }[] = [];
  returns.forEach((r, i) => {
    const month = dates[i + 1].slice(0, 7);
    const last = months[months.length - 1];
    if (last?.month === month) last.growth *= 1 + r;
    else months.push({ month, growth: 1 + r });
  });
  if (!months.length) return [];
  // the first month is whole only if the window's first close is the last close of the month before it
  const firstWhole = dates[0].slice(0, 7) < months[0].month;
  const lastDate = dates[dates.length - 1];
  const [y, m] = lastDate.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const lastWhole = businessDaysBetween(lastDate, monthEnd) === 0;
  return months.slice(firstWhole ? 0 : 1, lastWhole ? months.length : months.length - 1).map((x) => ({ month: x.month, ret: x.growth - 1 }));
}

/** Weekdays after `from` up to and including `to`. */
function businessDaysBetween(from: string, to: string): number {
  let n = 0;
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  for (d.setUTCDate(d.getUTCDate() + 1); d <= end; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6 !== 0) n++;
  return n;
}
