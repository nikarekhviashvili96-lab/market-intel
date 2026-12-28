// "Magnificent 7" on the page Today (the owner's order of 2026-12-28, which replaces SPEC-0023 REQ-2306; PLAN-0008's
// deviation of that day): seven fixed companies with their last stored close, the day's change by the Watchlist page's
// own rule (lib/portfolio-math.ts dayMove) and the closes of the last month. Independent of every watchlist: the daily
// job always fetches the seven (ingest/__main__.py, ALWAYS_FETCHED).
import { easternDate, isStale } from "./business-days";
import type { Point } from "./observations";
import { dayMove } from "./portfolio-math";

export const SEVEN = [
  { symbol: "AAPL", name: "Apple" },
  { symbol: "MSFT", name: "Microsoft" },
  { symbol: "GOOGL", name: "Alphabet" },
  { symbol: "AMZN", name: "Amazon" },
  { symbol: "META", name: "Meta" },
  { symbol: "NVDA", name: "Nvidia" },
  { symbol: "TSLA", name: "Tesla" },
] as const;

/** The small line's days. */
const MONTH_DAYS = 31;
/** Days read: the month before the oldest close that still counts, and the close before it. */
export const SEVEN_WINDOW_DAYS = 45;

export type SevenRow = {
  symbol: string;
  name: string;
  /** the last stored close; null when there is none, or when it is stale by its registry rule */
  close: number | null;
  /** that close's change from the one before it, in percent */
  pct: number | null;
  /** the day of the last stored close, a stale one's too */
  date: string | null;
  /** current: a close of the card's day. older: still in date by the registry rule, of an earlier day. none: no price */
  state: "current" | "older" | "none";
  /** the last month's closes, up to `date` */
  line: Point[];
};
export type SevenCard = {
  rows: SevenRow[];
  /** the newest close among the seven that is not stale */
  day: string | null;
  /** the mean change of the `counted` companies that have one for `day` */
  average: number | null;
  counted: number;
};

const monthBefore = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - MONTH_DAYS * 86_400_000).toISOString().slice(0, 10);

/** The seven rows, the biggest rise of the card's day first; then those with an older close; then those without a price.
 *  Null when no close of any of the seven is stored for this reader. */
export function sevenCard(stored: ReadonlyMap<string, { points: Point[]; staleAfter: number }>, now: Date): SevenCard | null {
  const today = easternDate(now);
  const read = SEVEN.map(({ symbol, name }): SevenRow => {
    const { points = [], staleAfter = 0 } = stored.get(symbol) ?? {};
    const date = points.at(-1)?.date ?? null;
    if (!date || isStale(date, today, staleAfter)) return { symbol, name, close: null, pct: null, date, state: "none", line: [] };
    const { price, changePct } = dayMove(points);
    const from = monthBefore(date);
    return { symbol, name, close: price, pct: changePct, date, state: "current", line: points.filter((p) => p.date >= from) };
  });
  if (read.every((r) => r.date === null)) return null;
  const day = read.reduce<string | null>((newest, r) => (r.state !== "none" && r.date && (!newest || r.date > newest) ? r.date : newest), null);
  const rows = read.map((r): SevenRow => (r.state === "current" && r.date !== day ? { ...r, state: "older" } : r));
  const counted = rows.flatMap((r) => (r.state === "current" && r.pct !== null ? [r.pct] : []));
  // a change of another day is not the day's: it stands under all of the day's. The sort keeps the list's order for equals
  const group = (r: SevenRow) => (r.pct === null ? 2 : r.state === "older" ? 1 : 0);
  rows.sort((a, b) => group(a) - group(b) || (b.pct ?? 0) - (a.pct ?? 0));
  return { rows, day, average: counted.length ? counted.reduce((sum, p) => sum + p, 0) / counted.length : null, counted: counted.length };
}
