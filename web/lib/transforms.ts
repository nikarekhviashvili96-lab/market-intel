// SPEC-0002 REQ-102: figures derived from stored raw observations, computed on the page and never stored.
// Every input is oldest first with one point per date; every output is too.
import { yearsBefore, type Point } from "./observations";

/** a − b on the dates both have (2s10s = spread(DGS10, DGS2)), in the inputs' unit (percentage points). */
export function spread(a: Point[], b: Point[]): Point[] {
  const other = new Map(b.map((p) => [p.date, p.value]));
  const out: Point[] = [];
  for (const p of a) {
    const v = other.get(p.date);
    if (v !== undefined) out.push({ date: p.date, value: round(p.value - v) });
  }
  return out;
}

/** Year-on-year % change of a monthly index: value / the value 12 months earlier − 1. No year-ago value, no point. */
export function yoy(points: Point[]): Point[] {
  const byDate = new Map(points.map((p) => [p.date, p.value]));
  const out: Point[] = [];
  for (const p of points) {
    const before = byDate.get(yearsBefore(p.date, 1));
    if (before !== undefined && before !== 0) out.push({ date: p.date, value: round((p.value / before - 1) * 100) });
  }
  return out;
}

/** Period-on-period growth, annualised: (x / x₋₁)^periodsPerYear − 1, in % (GDP: quarterly, 4). */
export function annualizedGrowth(points: Point[], periodsPerYear: number): Point[] {
  const out: Point[] = [];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1].value;
    if (prev > 0) out.push({ date: points[i].date, value: round(((points[i].value / prev) ** periodsPerYear - 1) * 100) });
  }
  return out;
}

/** Change against the previous observation (payrolls: thousands added in the month). */
export function difference(points: Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 1; i < points.length; i++) {
    out.push({ date: points[i].date, value: round(points[i].value - points[i - 1].value) });
  }
  return out;
}

/** The mean of each calendar month, dated the 1st (DFF daily → monthly, to sit beside CPI). */
export function monthlyAverage(points: Point[]): Point[] {
  const months = new Map<string, { sum: number; n: number }>();
  for (const p of points) {
    const key = `${p.date.slice(0, 7)}-01`;
    const m = months.get(key) ?? { sum: 0, n: 0 };
    m.sum += p.value;
    m.n += 1;
    months.set(key, m);
  }
  return [...months.entries()].map(([date, m]) => ({ date, value: round(m.sum / m.n) }));
}

/**
 * A rate set at irregular dates (a central bank's decisions) as a monthly step series: for each month from the first
 * decision's month to `until`'s month, the rate in force at the month's end, dated the 1st — to sit beside a monthly
 * series. Never interpolated: a month with no decision carries the previous rate.
 */
export function monthlyStep(points: Point[], until: string): Point[] {
  if (points.length === 0) return [];
  const out: Point[] = [];
  let [y, m] = points[0].date.split("-").map(Number);
  const [ey, em] = until.split("-").map(Number);
  let i = 0;
  let value = points[0].value;
  while (y < ey || (y === ey && m <= em)) {
    const monthEnd = `${y}-${String(m).padStart(2, "0")}-31`;
    while (i < points.length && points[i].date <= monthEnd) value = points[i++].value;
    out.push({ date: `${y}-${String(m).padStart(2, "0")}-01`, value });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export type ChartRow = Record<string, string | number | null>;

/** Rows by date for a chart: one key per series, null where a series has no value on that date; dates ≥ `from`. */
export function rowsByDate(series: Record<string, Point[]>, from: string): ChartRow[] {
  const rows = new Map<string, ChartRow>();
  for (const [key, points] of Object.entries(series)) {
    for (const p of points) {
      if (p.date < from) continue;
      const row = rows.get(p.date) ?? { date: p.date };
      row[key] = p.value;
      rows.set(p.date, row);
    }
  }
  return [...rows.values()]
    .map((r) => ({ ...Object.fromEntries(Object.keys(series).map((k) => [k, null])), ...r }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

/** The last point on or before `date`, or null. */
export function lastOnOrBefore(points: Point[], date: string): Point | null {
  let found: Point | null = null;
  for (const p of points) {
    if (p.date > date) break;
    found = p;
  }
  return found;
}

export type Changes = { previous: number | null; oneYear: number | null };

/** Latest − the observation before it, and latest − the last one on or before a year earlier (value units). */
export function changes(points: Point[]): Changes {
  if (points.length === 0) return { previous: null, oneYear: null };
  const latest = points[points.length - 1];
  const previous = points.length > 1 ? round(latest.value - points[points.length - 2].value) : null;
  const yearAgo = lastOnOrBefore(points, yearsBefore(latest.date, 1));
  return { previous, oneYear: yearAgo ? round(latest.value - yearAgo.value) : null };
}

/** Latest against the observation before it and against the last one on or before a year earlier, in % (ETF prices). */
export function percentChanges(points: Point[]): Changes {
  if (points.length === 0) return { previous: null, oneYear: null };
  const latest = points[points.length - 1];
  const pct = (from: number) => (from > 0 ? round((latest.value / from - 1) * 100) : null);
  const yearAgo = lastOnOrBefore(points, yearsBefore(latest.date, 1));
  return {
    previous: points.length > 1 ? pct(points[points.length - 2].value) : null,
    oneYear: yearAgo ? pct(yearAgo.value) : null,
  };
}

/** The date `months` calendar months before `isoDate`; a day past the month's end falls back to its last day. */
export function monthsBefore(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const back = new Date(Date.UTC(y, m - 1 - months, d));
  if (back.getUTCDate() !== d) back.setUTCDate(0);
  return back.toISOString().slice(0, 10);
}

/**
 * The yield curve's three dates: the newest date on which every tenor has a value, and the last such date on or before
 * one month and one year earlier. A date missing from any tenor is never used, so a curve never has a gap.
 */
export function curveDates(tenors: Point[][]): { latest: string; monthAgo: string | null; yearAgo: string | null } | null {
  if (tenors.length === 0 || tenors.some((t) => t.length === 0)) return null;
  const sets = tenors.map((t) => new Set(t.map((p) => p.date)));
  const complete = tenors[0].map((p) => p.date).filter((d) => sets.every((s) => s.has(d)));
  if (complete.length === 0) return null;
  const latest = complete[complete.length - 1];
  const pick = (target: string) => {
    let found: string | null = null;
    for (const d of complete) {
      if (d > target) break;
      found = d;
    }
    return found;
  };
  return { latest, monthAgo: pick(monthsBefore(latest, 1)), yearAgo: pick(yearsBefore(latest, 1)) };
}

function round(x: number): number {
  const r = Math.round(x * 1e6) / 1e6; // float noise off (4.85 − 4.61 = 0.24, not 0.2399999…)
  return r === 0 ? 0 : r;
}
