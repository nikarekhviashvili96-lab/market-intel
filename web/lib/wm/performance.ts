// D-065 (owner's Batch 2) item 1: the portfolio's real past, from its lots — not today's mix applied to history.
// A "book" values every lot from the close of its buy date on (its entry), in US dollars from stored closes adjusted for
// dividends and splits; buying is money put in at that close. From the book: the time-weighted return (TWR, daily
// sub-periods chained) and the money-weighted return (MWR, the internal rate of return of the flows, XIRR on act/365).
// The lots table records buys only — a sold lot is deleted, not recorded as a sale — so withdrawals are always 0 here
// and the page says so. Pure functions, tested in web/tests/wm-batch2.test.ts.
import type { Point } from "../observations";
import type { Lot } from "../portfolio-math";
import { windowStart } from "./series";

export type BookPart = { value: number[]; flow: number[] };
export type Book = {
  /** Every date any held ticker has a close, from the first entry on ("YYYY-MM-DD", ascending). */
  dates: string[];
  /** Value of the lots entered by each date, at that date's close (each ticker's last close carried over its holidays). */
  value: number[];
  /** Money put in on each date: the lots entering at that close, valued at it. */
  flow: number[];
  /** The same split by key (a ticker, or an asset class — `keyOf`). */
  parts: Map<string, BookPart>;
  /** Tickers left out: no stored close at all. */
  excluded: string[];
  /** Tickers with a lot bought before their first stored close: that lot enters at the first close. */
  early: string[];
  /** Tickers with a lot bought after their latest stored close: not in the book yet. */
  pending: string[];
};

/** Each ticker's close on every date (the last one on or before it; NaN before its first close). */
export function carried(points: readonly Point[], dates: readonly string[]): number[] {
  const out: number[] = [];
  let k = -1;
  for (const d of dates) {
    while (k + 1 < points.length && points[k + 1].date <= d) k++;
    out.push(k >= 0 ? points[k].value : NaN);
  }
  return out;
}

/**
 * The book of these lots. A lot enters at its ticker's first close on or after its buy date (the first stored close
 * when it was bought earlier); from then on it is worth quantity × that ticker's close (carried over the ticker's own
 * holidays). `history` must be in one currency (USD) and sorted by date.
 */
export function buildBook(lots: readonly Lot[], history: Map<string, readonly Point[]>, keyOf: (symbol: string) => string = (s) => s): Book {
  const excluded = new Set<string>();
  const early = new Set<string>();
  const pending = new Set<string>();
  const entries: { symbol: string; quantity: number; entry: string }[] = [];
  for (const l of lots) {
    const pts = (history.get(l.symbol) ?? []).filter((p) => p.value > 0);
    if (!pts.length) {
      excluded.add(l.symbol);
      continue;
    }
    const at = pts.find((p) => p.date >= l.buyDate);
    if (!at) {
      pending.add(l.symbol);
      continue;
    }
    if (l.buyDate < pts[0].date) early.add(l.symbol);
    entries.push({ symbol: l.symbol, quantity: l.quantity, entry: at.date });
  }
  const empty: Book = { dates: [], value: [], flow: [], parts: new Map(), excluded: [...excluded].sort(), early: [...early].sort(), pending: [...pending].sort() };
  if (!entries.length) return empty;
  const first = entries.reduce((m, e) => (e.entry < m ? e.entry : m), entries[0].entry);
  const symbols = [...new Set(entries.map((e) => e.symbol))].sort();
  const series = new Map(symbols.map((s) => [s, (history.get(s) ?? []).filter((p) => p.value > 0)]));
  const dates = [...new Set(symbols.flatMap((s) => series.get(s)!.filter((p) => p.date >= first).map((p) => p.date)))].sort();
  const index = new Map(dates.map((d, i) => [d, i]));
  const n = dates.length;
  const value = new Array<number>(n).fill(0);
  const flow = new Array<number>(n).fill(0);
  const parts = new Map<string, BookPart>();
  for (const s of symbols) {
    const price = carried(series.get(s)!, dates);
    const added = new Array<number>(n).fill(0);
    for (const e of entries) if (e.symbol === s) added[index.get(e.entry)!] += e.quantity;
    const key = keyOf(s);
    const part = parts.get(key) ?? { value: new Array<number>(n).fill(0), flow: new Array<number>(n).fill(0) };
    parts.set(key, part);
    let held = 0;
    for (let i = 0; i < n; i++) {
      held += added[i];
      if (held === 0) continue;
      const v = held * price[i];
      const f = added[i] * price[i];
      value[i] += v;
      flow[i] += f;
      part.value[i] += v;
      part.flow[i] += f;
    }
  }
  return { ...empty, dates, value, flow, parts };
}

/**
 * Daily time-weighted returns of a value series with flows at the close: r(i) = (V(i) − F(i)) / V(i − 1) − 1, so money
 * put in never counts as a gain. One fewer than the dates; 0 where nothing was held the day before.
 */
export function twrDaily(value: readonly number[], flow: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < value.length; i++) out.push(value[i - 1] > 0 ? (value[i] - flow[i]) / value[i - 1] - 1 : 0);
  return out;
}

export type CashFlow = { date: string; amount: number };

const DAY_MS = 86_400_000;
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);

/**
 * The money-weighted return, annual: the rate r with Σ amount_k / (1 + r)^(days_k / 365) = 0, days counted from the
 * first flow (XIRR, act/365). Sign from the investor's side: money put in is negative, money taken out and the final
 * value positive. Solved by bisection on (−99.99 %, 10 000 %); NaN when the flows do not change sign or no root lies there.
 */
export function xirr(flows: readonly CashFlow[]): number {
  if (flows.length < 2) return NaN;
  const t0 = flows.reduce((m, f) => (f.date < m ? f.date : m), flows[0].date);
  const ts = flows.map((f) => daysBetween(t0, f.date) / 365);
  const npv = (r: number) => flows.reduce((a, f, k) => a + f.amount / (1 + r) ** ts[k], 0);
  let lo = -0.9999;
  let hi = 100;
  let flo = npv(lo);
  const fhi = npv(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return NaN;
  for (let k = 0; k < 300; k++) {
    const mid = (lo + hi) / 2;
    const fm = npv(mid);
    if (fm === 0) return mid;
    if (fm * flo < 0) hi = mid;
    else {
      lo = mid;
      flo = fm;
    }
    if (hi - lo < 1e-14) break;
  }
  return (lo + hi) / 2;
}

export const PERFORMANCE_PERIODS = ["1Y", "3Y", "5Y", "inception"] as const;
export type PerformancePeriod = (typeof PERFORMANCE_PERIODS)[number];

export type PeriodPerformance = {
  period: PerformancePeriod;
  /** false: the portfolio is younger than the period (every figure NaN; "since inception" covers it). */
  covered: boolean;
  start: string;
  end: string;
  days: number;
  /** Chained, over the whole period, and per year ((1 + TWR)^(365 / days) − 1). */
  twr: number;
  twrAnnual: number;
  /** XIRR, per year, and over the period ((1 + MWR)^(days / 365) − 1). */
  mwr: number;
  mwrPeriod: number;
  startValue: number;
  contributions: number;
  /** Always 0: the lots table records no sales. */
  withdrawals: number;
  endValue: number;
  /** endValue − startValue − contributions + withdrawals. */
  gain: number;
};

/**
 * One period of the book ending at its latest date. A period of N years starts at the book's last date on or before
 * windowStart(end, N); the value then counts as money put in at the start. "inception" starts at the first entry.
 */
export function periodPerformance(book: Book, period: PerformancePeriod): PeriodPerformance {
  const n = book.dates.length;
  const end = book.dates[n - 1] ?? "";
  const nan = (start: string): PeriodPerformance => ({
    period, covered: false, start, end, days: 0, twr: NaN, twrAnnual: NaN, mwr: NaN, mwrPeriod: NaN,
    startValue: NaN, contributions: NaN, withdrawals: 0, endValue: NaN, gain: NaN,
  });
  if (n < 2) return nan(book.dates[0] ?? "");
  let i0 = 0;
  if (period !== "inception") {
    const s = windowStart(end, period);
    if (book.dates[0] > s) return nan(s);
    for (let i = 0; i < n && book.dates[i] <= s; i++) i0 = i;
  }
  const r = twrDaily(book.value, book.flow).slice(i0);
  const twr = r.reduce((g, x) => g * (1 + x), 1) - 1;
  const days = daysBetween(book.dates[i0], end);
  const startValue = book.value[i0];
  let contributions = 0;
  const flows: CashFlow[] = [{ date: book.dates[i0], amount: -startValue }];
  for (let i = i0 + 1; i < n; i++) {
    if (book.flow[i] > 0) flows.push({ date: book.dates[i], amount: -book.flow[i] });
    contributions += book.flow[i];
  }
  const endValue = book.value[n - 1];
  flows.push({ date: end, amount: endValue });
  const mwr = xirr(flows);
  return {
    period,
    covered: true,
    start: book.dates[i0],
    end,
    days,
    twr,
    twrAnnual: days > 0 ? (1 + twr) ** (365 / days) - 1 : NaN,
    mwr,
    mwrPeriod: (1 + mwr) ** (days / 365) - 1,
    startValue,
    contributions,
    withdrawals: 0,
    endValue,
    gain: endValue - startValue - contributions,
  };
}

/** Money put in by calendar year (the lots entering in it, at their entry close), oldest first. */
export function contributionsByYear(book: Book): { year: string; amount: number }[] {
  const by = new Map<string, number>();
  book.dates.forEach((d, i) => {
    if (book.flow[i] > 0) by.set(d.slice(0, 4), (by.get(d.slice(0, 4)) ?? 0) + book.flow[i]);
  });
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([year, amount]) => ({ year, amount }));
}

export type MonthCell = { year: number; month: number; ret: number; partial: boolean };

/**
 * Calendar-month returns compounded from daily ones (`returns[i]` is the return into `dates[i + 1]`), every month the
 * series touches; `partial` marks the first and the last month when the series starts or ends inside them.
 */
export function monthlyGrid(dates: readonly string[], returns: readonly number[]): MonthCell[] {
  const cells: MonthCell[] = [];
  returns.forEach((r, i) => {
    const [y, m] = dates[i + 1].split("-").map(Number);
    const last = cells[cells.length - 1];
    if (last && last.year === y && last.month === m) last.ret = (1 + last.ret) * (1 + r) - 1;
    else cells.push({ year: y, month: m, ret: r, partial: false });
  });
  if (!cells.length) return cells;
  // whole first month: the series' first date is in an earlier month (its close is the month before's last)
  if (dates[0].slice(0, 7) === `${cells[0].year}-${String(cells[0].month).padStart(2, "0")}`) cells[0].partial = true;
  const lastDate = dates[dates.length - 1];
  const [y, m, d] = lastDate.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 0));
  // whole last month: no weekday after the last date within its month
  let weekdaysAfter = 0;
  for (let day = d + 1; day <= monthEnd.getUTCDate(); day++) if (new Date(Date.UTC(y, m - 1, day)).getUTCDay() % 6 !== 0) weekdaysAfter++;
  if (weekdaysAfter > 0) cells[cells.length - 1].partial = true;
  return cells;
}

/** Each year's return compounded from its months (partial months included, so a partial year is marked). */
export function yearReturns(cells: readonly MonthCell[]): { year: number; ret: number; partial: boolean }[] {
  const by = new Map<number, { ret: number; partial: boolean; months: number }>();
  for (const c of cells) {
    const y = by.get(c.year) ?? { ret: 0, partial: false, months: 0 };
    y.ret = (1 + y.ret) * (1 + c.ret) - 1;
    y.partial ||= c.partial;
    y.months++;
    by.set(c.year, y);
  }
  return [...by.entries()].sort(([a], [b]) => a - b).map(([year, y]) => ({ year, ret: y.ret, partial: y.partial || y.months < 12 }));
}
