// Every number the Portfolio section shows about money (SPEC-0005 REQ-506, REQ-507): P&L, weights, day change and the
// performance lines, as pure functions over stored prices — tested in web/tests/portfolio-math.test.ts. Stored prices
// are closes adjusted for splits and dividends (ingest/prices.py), so the latest close is the real one and the
// history is total return. Dates are calendar dates "YYYY-MM-DD", which sort as text.
import type { Point } from "./observations";

export type Lot = { id: string; symbol: string; quantity: number; buyPrice: number; buyDate: string };
/** A recorded sale (SPEC-0015, `portfolio.sales`): quantity and price as the owner entered them — the real price of
 *  the day in the instrument's quote currency and the shares of the sale date. lib/wm/basis.ts puts them on the basis
 *  of the stored closes. */
export type Sale = { id: string; symbol: string; quantity: number; salePrice: number; saleDate: string };
/** Each ticker's prices, oldest first. */
export type History = Map<string, Point[]>;

export type LotRow = Lot & {
  marketValue: number | null;
  cost: number;
  pnl: number | null;
  pnlPct: number | null;
  dayChange: number | null;
};
export type HoldingRow = {
  symbol: string;
  quantity: number;
  avgBuyPrice: number;
  latestClose: number | null;
  latestDate: string | null;
  marketValue: number | null;
  cost: number;
  pnl: number | null;
  pnlPct: number | null;
  dayChange: number | null;
  /** % of the priced holdings' market value; null while the ticker has no price. */
  weight: number | null;
  lots: LotRow[];
};
export type Totals = {
  marketValue: number;
  cost: number;
  pnl: number;
  pnlPct: number | null;
  dayChange: number;
  dayChangePct: number | null;
  weight: number;
};
export type Summary = { holdings: HoldingRow[]; totals: Totals; unpriced: string[] };

const pct = (part: number, whole: number): number | null => (whole > 0 ? (part / whole) * 100 : null);

/** The newest close and the one before it. */
export function lastTwo(points: Point[] | undefined): { latest: Point | null; previous: Point | null } {
  if (!points?.length) return { latest: null, previous: null };
  return { latest: points[points.length - 1], previous: points.length > 1 ? points[points.length - 2] : null };
}

/** A ticker's 1D change from its last two closes: $ and %. */
export function dayMove(points: Point[] | undefined): { price: number | null; change: number | null; changePct: number | null } {
  const { latest, previous } = lastTwo(points);
  if (!latest) return { price: null, change: null, changePct: null };
  if (!previous) return { price: latest.value, change: null, changePct: null };
  const change = latest.value - previous.value;
  return { price: latest.value, change, changePct: pct(change, previous.value) };
}

/** One lot at the latest close. Day change: held at the previous close → quantity × (latest − previous); bought on
 * the latest close's date → quantity × (latest − buy price); bought after it → 0. */
export function valueLot(lot: Lot, points: Point[] | undefined): LotRow {
  const cost = lot.quantity * lot.buyPrice;
  const { latest, previous } = lastTwo(points);
  if (!latest) return { ...lot, cost, marketValue: null, pnl: null, pnlPct: null, dayChange: null };
  const marketValue = lot.quantity * latest.value;
  const pnl = marketValue - cost;
  let dayChange = 0;
  if (lot.buyDate === latest.date) dayChange = lot.quantity * (latest.value - lot.buyPrice);
  else if (lot.buyDate < latest.date && previous) dayChange = lot.quantity * (latest.value - previous.value);
  return { ...lot, cost, marketValue, pnl, pnlPct: pct(pnl, cost), dayChange };
}

/** Lots grouped by ticker (largest value first), weights over the priced holdings (they sum to 100), and totals. */
export function summarise(lots: Lot[], history: History): Summary {
  const bySymbol = new Map<string, LotRow[]>();
  for (const lot of lots) {
    const row = valueLot(lot, history.get(lot.symbol));
    bySymbol.set(lot.symbol, [...(bySymbol.get(lot.symbol) ?? []), row]);
  }
  const holdings: HoldingRow[] = [...bySymbol.entries()].map(([symbol, rows]) => {
    const quantity = rows.reduce((a, r) => a + r.quantity, 0);
    const cost = rows.reduce((a, r) => a + r.cost, 0);
    const { latest } = lastTwo(history.get(symbol));
    const priced = latest !== null;
    const marketValue = priced ? rows.reduce((a, r) => a + (r.marketValue ?? 0), 0) : null;
    const pnl = marketValue === null ? null : marketValue - cost;
    return {
      symbol,
      quantity,
      avgBuyPrice: cost / quantity,
      latestClose: latest?.value ?? null,
      latestDate: latest?.date ?? null,
      marketValue,
      cost,
      pnl,
      pnlPct: pnl === null ? null : pct(pnl, cost),
      dayChange: priced ? rows.reduce((a, r) => a + (r.dayChange ?? 0), 0) : null,
      weight: null,
      lots: [...rows].sort((a, b) => a.buyDate.localeCompare(b.buyDate)),
    };
  });
  const pricedRows = holdings.filter((h) => h.marketValue !== null);
  const marketValue = pricedRows.reduce((a, h) => a + (h.marketValue ?? 0), 0);
  const cost = pricedRows.reduce((a, h) => a + h.cost, 0);
  const dayChange = pricedRows.reduce((a, h) => a + (h.dayChange ?? 0), 0);
  for (const h of pricedRows) h.weight = marketValue > 0 ? ((h.marketValue ?? 0) / marketValue) * 100 : 0;
  holdings.sort((a, b) => (b.marketValue ?? -1) - (a.marketValue ?? -1) || a.symbol.localeCompare(b.symbol));
  return {
    holdings,
    totals: {
      marketValue,
      cost,
      pnl: marketValue - cost,
      pnlPct: pct(marketValue - cost, cost),
      dayChange,
      dayChangePct: pct(dayChange, marketValue - dayChange),
      weight: pricedRows.length ? pricedRows.reduce((a, h) => a + (h.weight ?? 0), 0) : 0,
    },
    unpriced: holdings.filter((h) => h.marketValue === null).map((h) => h.symbol),
  };
}

// ---------------------------------------------------------------- performance

export const PERIODS = ["1M", "3M", "6M", "1Y", "5Y", "10Y"] as const;
export type Period = (typeof PERIODS)[number];
const MONTHS: Record<Period, number> = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "5Y": 60, "10Y": 120 };

/** The first date of a period ending on `latest`: "2026-11-30", "1M" → "2026-10-30" (the 31st of a short month → its last day). */
export function periodStart(latest: string, period: Period): string {
  const [y, m, d] = latest.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 - MONTHS[period], 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

/** A ticker = 100 at its first close on or after `start`. */
export function normalise(points: Point[] | undefined, start: string): Point[] {
  const inPeriod = (points ?? []).filter((p) => p.date >= start);
  if (!inPeriod.length || inPeriod[0].value <= 0) return [];
  const base = inPeriod[0].value;
  return inPeriod.map((p) => ({ date: p.date, value: (100 * p.value) / base }));
}

export type Missing = { symbol: string; firstDate: string | null };

/** The stored 10 years start a day or two after a 10Y period's first date (the job runs the morning after the last
 * close, and weekends and holidays have none), so a first close within this many days counts as on time. */
export const MISSING_SLACK_DAYS = 7;

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
export type PortfolioLine = { points: Point[]; missing: Missing[] };

/** The close on `date`, or the last one before it (a holiday of one fund); undefined before the ticker's first close. */
function priceOn(points: Point[], date: string, from: { i: number }): number | undefined {
  while (from.i + 1 < points.length && points[from.i + 1].date <= date) from.i++;
  return points[from.i] && points[from.i].date <= date ? points[from.i].value : undefined;
}

/** The tickers whose stored closes start after they are needed in a period from `start` (their first buy, when later),
 *  or that have none: the note under the performance chart names them. */
export function missingHistory(lots: readonly Lot[], history: History, start: string): Missing[] {
  const missing: Missing[] = [];
  for (const s of [...new Set(lots.map((l) => l.symbol))].sort()) {
    const points = history.get(s) ?? [];
    const firstBuy = lots.filter((l) => l.symbol === s).map((l) => l.buyDate).sort()[0];
    const needed = firstBuy > start ? firstBuy : start;
    if (!points.length) missing.push({ symbol: s, firstDate: null });
    else if (points[0].date > addDays(needed, MISSING_SLACK_DAYS)) missing.push({ symbol: s, firstDate: points[0].date });
  }
  return missing;
}

/** One day of the book's time-weighted line (lib/wm/performance.ts `bookSteps`): the return into `date`; the first
 *  step is the book's own first day, whose return is the gap between the entered price and that day's close. */
export type Step = { date: string; ret: number };

/**
 * The time-weighted line of the book with sales and entered prices (SPEC-0015), from its daily steps: 100 at the
 * first step on or after `start`, each later step chained. A sale or a buy is a flow inside its step's return and
 * never moves the line. When the period reaches back to the book's first day, 100 is the money put in that day, so
 * that day's own point is 100 × (1 + its return) — 100 when the lot was entered at the close — and the last point is
 * the time-weighted return since inception, the Analytics tab's figure.
 */
export function lineFromSteps(steps: readonly Step[], start: string): Point[] {
  const out: Point[] = [];
  let index = 100;
  steps.forEach((s, i) => {
    if (s.date < start) return;
    // the period's first day is the base, except the book's own first day, which already has a return
    if (out.length || i === 0) index *= 1 + s.ret;
    out.push({ date: s.date, value: index });
  });
  return out;
}

/**
 * The portfolio's time-weighted line, 100 at the first close on or after `start` at which something priced is held.
 * Each day's return uses the quantities held at the previous close: return(d) = Σ q·P(d) / Σ q·P(d−1) − 1 over the
 * lots held at d−1 whose ticker has a close on both days. A lot counts from the close of its buy date, so buying is a
 * cash flow and never moves the line; a ticker without a close on a day it is held is left out of that day and is
 * named in `missing` (its first stored close, or null when it has none).
 */
export function portfolioLine(lots: Lot[], history: History, start: string): PortfolioLine {
  const symbols = [...new Set(lots.map((l) => l.symbol))].sort();
  const missing = missingHistory(lots, history, start);
  const dates = [...new Set(symbols.flatMap((s) => (history.get(s) ?? []).map((p) => p.date)))].sort();
  const cursors = new Map(symbols.map((s) => [s, { i: 0 }]));
  const heldAt = (date: string) => {
    const q = new Map<string, number>();
    for (const l of lots) if (l.buyDate <= date) q.set(l.symbol, (q.get(l.symbol) ?? 0) + l.quantity);
    return q;
  };
  const out: Point[] = [];
  let index: number | null = null;
  let prevDate: string | null = null;
  let prevPrices = new Map<string, number>();
  for (const date of dates) {
    const prices = new Map<string, number>();
    for (const s of symbols) {
      const p = priceOn(history.get(s) ?? [], date, cursors.get(s)!);
      if (p !== undefined) prices.set(s, p);
    }
    if (date >= start) {
      if (index === null) {
        const held = heldAt(date);
        if ([...held.keys()].some((s) => prices.has(s))) index = 100;
      } else if (prevDate !== null) {
        let before = 0;
        let after = 0;
        for (const [s, q] of heldAt(prevDate)) {
          const p0 = prevPrices.get(s);
          const p1 = prices.get(s);
          if (p0 === undefined || p1 === undefined) continue;
          before += q * p0;
          after += q * p1;
        }
        if (before > 0) index *= after / before;
      }
      if (index !== null) out.push({ date, value: index });
    }
    prevDate = date;
    prevPrices = prices;
  }
  return { points: out, missing };
}

/** Lines keyed by name → one row per date for the chart ({ date, A: 101.2, B: null, … }). */
export function mergeLines(lines: { key: string; points: Point[] }[]): Record<string, string | number | null>[] {
  const rows = new Map<string, Record<string, string | number | null>>();
  for (const { key, points } of lines) {
    for (const p of points) {
      const row = rows.get(p.date) ?? { date: p.date };
      row[key] = p.value;
      rows.set(p.date, row);
    }
  }
  return [...rows.values()]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((r) => Object.fromEntries([["date", r.date], ...lines.map((l) => [l.key, r[l.key] ?? null])]));
}
