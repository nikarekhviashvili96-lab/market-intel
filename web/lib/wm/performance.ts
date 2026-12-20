// D-065 (owner's Batch 2) item 1: the portfolio's real past, from its lots — not today's mix applied to history.
// A "book" values every lot from the close of its buy date on (its entry), in US dollars from stored closes adjusted for
// dividends and splits; buying is money put in at that close. From the book: the time-weighted return (TWR, daily
// sub-periods chained) and the money-weighted return (MWR, the internal rate of return of the flows, XIRR on act/365).
// Pure functions, tested in web/tests/wm-batch2.test.ts.
//
// SPEC-0015 (PLAN-0003 T16, T17; tested in web/tests/sell-lots.test.ts): given the recorded sales and the price-basis
// data (`SellInput`), the book also takes sales — money leaving on the sale's landing date (REQ-1505, REQ-1512) — and
// every buy enters at the price the owner entered, not at the close (REQ-1508), both put on the basis of the stored
// closes by the one conversion function (lib/wm/basis.ts, REQ-1515). Money in and money out are carried separately.
// Without a `SellInput` the book is the one of D-065: buys only, each entering at its close.
import type { Point } from "../observations";
import type { Lot, Sale, Step } from "../portfolio-math";
import { convertEntry, type Basis } from "./basis";
import { windowStart } from "./series";

export type BookPart = { value: number[]; flow: number[]; inflow: number[]; outflow: number[] };
export type Book = {
  /** Every date any held ticker has a close, from the first entry on ("YYYY-MM-DD", ascending). */
  dates: string[];
  /** Value of what is held at the end of each date, at that date's close (each ticker's last close carried over its
   *  holidays); 0 on a day nothing is held. */
  value: number[];
  /** Net money on each date: `inflow − outflow` — positive for a buy, negative for a sale (REQ-1505). */
  flow: number[];
  /** Money put in on each date: the buys landing on it (at the entered price with a `SellInput`, else at the close). */
  inflow: number[];
  /** Money taken out on each date: the proceeds of the sales landing on it (0 or more). */
  outflow: number[];
  /** The cost actually paid for the buys landing on each date: entered quantity × entered price (REQ-1517) — what
   *  the owner reads as money put in. `inflow` is the same buys on the basis of the stored closes, which the returns
   *  use; the two are equal without a `SellInput` and for a lot whose day has raw close = adjusted close. */
  paid: number[];
  /** The proceeds actually received for the sales landing on each date: entered quantity × entered sale price. */
  received: number[];
  /** The same split by key (a ticker, or an asset class — `keyOf`). */
  parts: Map<string, BookPart>;
  /** Tickers left out: no stored close at all. */
  excluded: string[];
  /** Tickers with a lot bought before their first stored close: that lot enters at the first close. */
  early: string[];
  /** Tickers with a lot bought after their latest stored close: not in the book yet. */
  pending: string[];
  /** Tickers with a sale dated after their latest stored close: "sale pending" — the sale is not applied yet and the
   *  holding is unchanged (REQ-1512). */
  salePending: string[];
  /** Buys and sales left out as "adjusted basis unavailable" (REQ-1516): the ticker and the date, never a guess. */
  unavailable: { symbol: string; date: string }[];
  /** Tickers with a buy or sale left out because no US-dollar rate is in force on its date (REQ-1509). */
  noRate: string[];
};

/** What the book needs to take sales and entered prices (SPEC-0015). */
export type SellInput = {
  sales: readonly Sale[];
  /** The price-basis data of every ticker of a lot or sale, as the loader reads it (`loadPortfolios().basis`). */
  basis: Basis;
  /** Each ticker's stored closes in its OWN currency, for the conversion (the raw closes are in that currency).
   *  Leave out when `history` is already in the tickers' own currency (an all-USD portfolio). */
  local?: Map<string, readonly Point[]>;
  /** US dollars per one unit of the ticker's currency in force on a date; null: no rate. Leave out for 1 (USD). */
  usdRate?: (symbol: string, date: string) => number | null;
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
 *
 * With `sell` (SPEC-0015): every buy and sale goes through `convertEntry` — quantity in today's shares, price on the
 * basis of the stored closes. A buy's flow is that quantity × that price (REQ-1508), a sale's is its proceeds, taken
 * out on the sale's landing date (the first stored close on or after it, REQ-1512). A sale after the last stored close
 * is left out as "sale pending"; an entry that cannot be converted is left out and named in `unavailable` (REQ-1516) —
 * and when that ticker also has a sale, the whole ticker is left out, because the sale would have no lot to come from.
 * A day with a flow stays in the book even when nothing is held at its end (REQ-1511 item 1).
 */
export function buildBook(lots: readonly Lot[], history: Map<string, readonly Point[]>, keyOf: (symbol: string) => string = (s) => s, sell?: SellInput): Book {
  const excluded = new Set<string>();
  const early = new Set<string>();
  const pending = new Set<string>();
  const salePending = new Set<string>();
  const noRate = new Set<string>();
  const unavailable: { symbol: string; date: string }[] = [];
  const broken = new Set<string>(); // tickers with an entry left out for its basis or its rate
  /** One buy or sale in the book: `amount` is its money in the book's currency; null — a buy entering at the close. */
  type Landed = { symbol: string; quantity: number; entry: string; amount: number | null; sale: boolean; entered?: number };
  let entries: Landed[] = [];
  const closesOf = (symbol: string) => (history.get(symbol) ?? []).filter((p) => p.value > 0);
  const place = (symbol: string, quantity: number, price: number, date: string, sale: boolean): void => {
    const pts = closesOf(symbol);
    if (!pts.length) {
      excluded.add(symbol);
      return;
    }
    if (!sell) {
      const at = pts.find((p) => p.date >= date);
      if (!at) {
        pending.add(symbol);
        return;
      }
      if (date < pts[0].date) early.add(symbol);
      entries.push({ symbol, quantity, entry: at.date, amount: null, sale });
      return;
    }
    const converted = convertEntry({ quantity, price, date }, sell.local?.get(symbol) ?? pts, sell.basis[symbol]);
    if (converted.kind === "pending") {
      (sale ? salePending : pending).add(symbol);
      return;
    }
    if (converted.kind === "unavailable") {
      unavailable.push({ symbol, date: converted.date });
      broken.add(symbol);
      return;
    }
    const rate = sell.usdRate ? sell.usdRate(symbol, date) : 1;
    // no rate in force on the entry's date, or no US-dollar close on the day it lands on: no USD value, never a guess
    if (rate === null || !pts.some((p) => p.date === converted.landing)) {
      noRate.add(symbol);
      broken.add(symbol);
      return;
    }
    if (!sale && date < pts[0].date) early.add(symbol);
    // `entered`: the money as the owner entered it (cost paid, proceeds received), at the same rate — REQ-1517
    entries.push({ symbol, quantity: converted.quantity, entry: converted.landing, amount: converted.quantity * converted.price * rate, sale, entered: quantity * price * rate });
  };
  for (const l of lots) place(l.symbol, l.quantity, l.buyPrice, l.buyDate, false);
  const sold = new Set<string>();
  for (const s of sell?.sales ?? []) {
    sold.add(s.symbol);
    place(s.symbol, s.quantity, s.salePrice, s.saleDate, true);
  }
  entries = entries.filter((e) => !(broken.has(e.symbol) && sold.has(e.symbol)));
  unavailable.sort((a, b) => a.symbol.localeCompare(b.symbol) || a.date.localeCompare(b.date));
  const empty: Book = {
    dates: [], value: [], flow: [], inflow: [], outflow: [], paid: [], received: [], parts: new Map(),
    excluded: [...excluded].sort(), early: [...early].sort(), pending: [...pending].sort(),
    salePending: [...salePending].sort(), unavailable, noRate: [...noRate].sort(),
  };
  const buys = entries.filter((e) => !e.sale);
  if (!buys.length) return empty;
  const first = buys.reduce((m, e) => (e.entry < m ? e.entry : m), buys[0].entry);
  const symbols = [...new Set(buys.map((e) => e.symbol))].sort();
  const series = new Map(symbols.map((s) => [s, closesOf(s)]));
  const dates = [...new Set(symbols.flatMap((s) => series.get(s)!.filter((p) => p.date >= first).map((p) => p.date)))].sort();
  const index = new Map(dates.map((d, i) => [d, i]));
  const n = dates.length;
  const zeros = () => new Array<number>(n).fill(0);
  const value = zeros();
  const flow = zeros();
  const inflow = zeros();
  const outflow = zeros();
  const paidTotal = zeros();
  const receivedTotal = zeros();
  const parts = new Map<string, BookPart>();
  for (const s of symbols) {
    const price = carried(series.get(s)!, dates);
    const added = zeros();
    const removed = zeros();
    const paid = zeros();
    const received = zeros();
    let bought = 0;
    for (const e of entries) {
      if (e.symbol !== s) continue;
      const i = index.get(e.entry);
      if (i === undefined) continue; // a sale landing before the book's first buy: the database refuses it (REQ-1501)
      if (e.sale) {
        removed[i] += e.quantity;
        received[i] += e.amount ?? 0;
        receivedTotal[i] += e.entered ?? 0;
      } else {
        added[i] += e.quantity;
        paid[i] += e.amount ?? 0;
        paidTotal[i] += e.entered ?? 0;
        bought += e.quantity;
      }
    }
    // without a `SellInput` a buy enters at its close: the money put in is the quantity entering × that close
    if (!sell) {
      for (let i = 0; i < n; i++) {
        if (added[i] === 0) continue;
        paid[i] = added[i] * price[i];
        paidTotal[i] += paid[i];
      }
    }
    const key = keyOf(s);
    const part = parts.get(key) ?? { value: zeros(), flow: zeros(), inflow: zeros(), outflow: zeros() };
    parts.set(key, part);
    let held = 0;
    for (let i = 0; i < n; i++) {
      held += added[i] - removed[i];
      // sold in full: what floating-point arithmetic leaves of the quantity is nothing held
      if (Math.abs(held) <= 1e-12 * bought) held = 0;
      if (held === 0 && paid[i] === 0 && received[i] === 0) continue;
      const v = held === 0 ? 0 : held * price[i];
      value[i] += v;
      inflow[i] += paid[i];
      outflow[i] += received[i];
      flow[i] += paid[i] - received[i];
      part.value[i] += v;
      part.inflow[i] += paid[i];
      part.outflow[i] += received[i];
      part.flow[i] += paid[i] - received[i];
    }
  }
  return { ...empty, dates, value, flow, inflow, outflow, paid: paidTotal, received: receivedTotal, parts };
}

/**
 * Daily time-weighted returns of a value series with flows at the close: r(i) = (V(i) − F(i)) / V(i − 1) − 1, so money
 * put in never counts as a gain and money taken out never as a loss (F is negative for a sale). One fewer than the
 * dates. On the first day after a day with nothing held the money put in that day is the start (REQ-1508 a, REQ-1511
 * item 7): r = (V + money taken out that day) / money put in that day − 1, which is V / F − 1 when nothing was sold
 * that day; 0 when nothing was put in. `outflow` is the book's (leave it out for a series without sales).
 */
export function twrDaily(value: readonly number[], flow: readonly number[], outflow?: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < value.length; i++) out.push(value[i - 1] > 0 ? (value[i] - flow[i]) / value[i - 1] - 1 : startReturn(value[i], flow[i], outflow?.[i] ?? 0));
  return out;
}

/** The return of a day that starts with nothing held: what is left plus what came out, over what went in. */
function startReturn(value: number, flow: number, outflow: number): number {
  const inflow = flow + outflow;
  return inflow > 0 ? (value + outflow) / inflow - 1 : 0;
}

/**
 * The return of the book's own first day (REQ-1508 a): V / F − 1, the gap between the entered price and that day's
 * close — 0 when every first-day lot was entered at its close. `twrDaily` starts at the second day, so a
 * since-inception TWR chains this in front of it.
 */
export function entryReturn(book: Pick<Book, "value" | "flow" | "outflow">): number {
  return book.value.length ? startReturn(book.value[0], book.flow[0], book.outflow[0]) : 0;
}

/** The book's time-weighted line as daily steps for the charts (lib/portfolio-math.ts `lineFromSteps`): the entry
 *  day's own return first, then `twrDaily`. Empty for an empty book. */
export function bookSteps(book: Pick<Book, "dates" | "value" | "flow" | "outflow">): Step[] {
  if (!book.dates.length) return [];
  const daily = twrDaily(book.value, book.flow, book.outflow);
  return book.dates.map((date, i) => ({ date, ret: i === 0 ? entryReturn(book) : daily[i - 1] }));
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
  /** Where the period starts from: since inception the money put in on the first day (REQ-1508 a — the value of that
   *  day when every first lot entered at its close); for a window the book's value at the window's start. */
  startValue: number;
  /** Money put in after the start: the buys' inflows (REQ-1511 item 4). */
  contributions: number;
  /** Money taken out: the sales' proceeds in the period (REQ-1506); 0 without sales. */
  withdrawals: number;
  endValue: number;
  /** endValue − startValue − contributions + withdrawals. */
  gain: number;
  /** The same money as the owner reads it (REQ-1517: cost paid, never the adjusted cost). `start`: since inception
   *  the cost paid for the first day's lots, for a window the value at its start; `putIn`: the cost paid for the buys
   *  after the start; `takenOut`: the proceeds received; `priceGain` = endValue − start − putIn + takenOut;
   *  `adjustments` = gain − priceGain, "Dividends and adjustments (approx.)" — what the price adjustment adds, its own
   *  line. So priceGain + adjustments is `gain`, the total gain the returns are measured on. */
  paid: { start: number; putIn: number; takenOut: number; priceGain: number; adjustments: number };
  /** The cash flows the MWR is solved on, from the investor's side: the start and every buy negative, every sale and
   *  the end value positive, oldest first (REQ-1506). Empty when the period is not covered. */
  flows: CashFlow[];
};

/**
 * One period of the book ending at its latest date. A period of N years starts at the book's last date on or before
 * windowStart(end, N); the value then counts as money put in at the start. "inception" starts at the first entry: the
 * money put in that day is the start, so the first day's own return (`entryReturn`) is part of the TWR and of the gain.
 * The MWR is NaN when no yearly rate lies inside the solver's bound — the page prints "—" (a three-day book).
 */
export function periodPerformance(book: Book, period: PerformancePeriod): PeriodPerformance {
  const n = book.dates.length;
  const end = book.dates[n - 1] ?? "";
  const nan = (start: string): PeriodPerformance => ({
    period, covered: false, start, end, days: 0, twr: NaN, twrAnnual: NaN, mwr: NaN, mwrPeriod: NaN,
    startValue: NaN, contributions: NaN, withdrawals: 0, endValue: NaN, gain: NaN, flows: [],
    paid: { start: NaN, putIn: NaN, takenOut: 0, priceGain: NaN, adjustments: NaN },
  });
  if (n < 2) return nan(book.dates[0] ?? "");
  const inception = period === "inception";
  let i0 = 0;
  if (!inception) {
    const s = windowStart(end, period);
    if (book.dates[0] > s) return nan(s);
    for (let i = 0; i < n && book.dates[i] <= s; i++) i0 = i;
  }
  const r = twrDaily(book.value, book.flow, book.outflow).slice(i0);
  const twr = r.reduce((g, x) => g * (1 + x), inception ? 1 + entryReturn(book) : 1) - 1;
  const days = daysBetween(book.dates[i0], end);
  const startValue = inception ? book.inflow[0] : book.value[i0];
  let contributions = 0;
  let withdrawals = 0;
  let putIn = 0;
  let takenOut = 0;
  const flows: CashFlow[] = [{ date: book.dates[i0], amount: -startValue }];
  // since inception a sale on the first day itself is in the period; a window starts after its first day's flows
  for (let i = inception ? 0 : i0 + 1; i < n; i++) {
    if (i > i0) putIn += book.paid[i];
    takenOut += book.received[i];
    if (i > i0 && book.inflow[i] > 0) {
      flows.push({ date: book.dates[i], amount: -book.inflow[i] });
      contributions += book.inflow[i];
    }
    if (book.outflow[i] > 0) {
      flows.push({ date: book.dates[i], amount: book.outflow[i] });
      withdrawals += book.outflow[i];
    }
  }
  const endValue = book.value[n - 1];
  flows.push({ date: end, amount: endValue });
  const mwr = xirr(flows);
  const gain = endValue - startValue - contributions + withdrawals;
  const paidStart = inception ? book.paid[0] : startValue;
  const priceGain = endValue - paidStart - putIn + takenOut;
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
    withdrawals,
    endValue,
    gain,
    flows,
    paid: { start: paidStart, putIn, takenOut, priceGain, adjustments: gain - priceGain },
  };
}

const byYear = (dates: readonly string[], amounts: readonly number[]): { year: string; amount: number }[] => {
  const by = new Map<string, number>();
  dates.forEach((d, i) => {
    if (amounts[i] > 0) by.set(d.slice(0, 4), (by.get(d.slice(0, 4)) ?? 0) + amounts[i]);
  });
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([year, amount]) => ({ year, amount }));
};

/** Money put in by calendar year (the buys landing in it — inflows only, REQ-1511 item 5), oldest first. */
export const contributionsByYear = (book: Book): { year: string; amount: number }[] => byYear(book.dates, book.inflow);

/** Money taken out by calendar year (the proceeds of the sales landing in it), oldest first; empty without sales. */
export const withdrawalsByYear = (book: Book): { year: string; amount: number }[] => byYear(book.dates, book.outflow);

/** The same two lists as the owner reads them (REQ-1517): the cost paid for the buys and the proceeds received for
 *  the sales landing in each calendar year — what the Analytics tab prints. */
export const paidByYear = (book: Book): { year: string; amount: number }[] => byYear(book.dates, book.paid);
export const receivedByYear = (book: Book): { year: string; amount: number }[] => byYear(book.dates, book.received);

export type MonthCell ={ year: number; month: number; ret: number; partial: boolean };

/**
 * Calendar-month returns compounded from daily ones (`returns[i]` is the return into `dates[i + 1]`), every month the
 * series touches; `partial` marks the first and the last month when the series starts or ends inside them.
 * `first` is the return of `dates[0]` itself — the book's entry day (`entryReturn`, REQ-1508 a): when it is not 0 it
 * counts in the month of `dates[0]`, so the months and the years chain to the since-inception TWR. With 0 (every
 * first lot entered at its close, or a series that is not a book) the grid is exactly the one without it.
 */
export function monthlyGrid(dates: readonly string[], returns: readonly number[], first = 0): MonthCell[] {
  const cells: MonthCell[] = [];
  if (first !== 0 && dates.length) {
    const [y, m] = dates[0].split("-").map(Number);
    cells.push({ year: y, month: m, ret: first, partial: false });
  }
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
