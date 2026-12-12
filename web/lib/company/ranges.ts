// The company page's price chart (SPEC-0011 REQ-1112): eight ranges, each with its return on its tab, in the
// listing's own currency and — where an official rate is stored — in US dollars. Pure functions, tested in
// web/tests/company-ranges.test.ts. Every return is the latest price over the range's base close, minus one; a range
// whose history does not reach back far enough has no return ("—"), never one over a shorter period.
import type { ChartPoint, ChartSeries } from "./parse";

export const RANGE_KEYS = ["1D", "5D", "1M", "6M", "YTD", "1Y", "5Y", "All"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];
/** Which of the four downloaded series a range draws from. */
export type SeriesKey = "1d" | "5d" | "daily" | "monthly";

export type Range = {
  key: RangeKey;
  series: SeriesKey;
  /** The first time (ms) drawn; the base close is the point at or just before it. */
  from: number;
  base: number | null;
  /** A fraction: 0.05 = +5 %; null without a base. */
  ret: number | null;
  usdBase: number | null;
  usdRet: number | null;
};

export type ChartData = {
  currency: string;
  /** The latest price (local) and in USD. */
  last: number | null;
  usdLast: number | null;
  previousClose: number | null;
  series: Record<SeriesKey, { local: ChartPoint[]; usd: ChartPoint[] | null }>;
  ranges: Range[];
};

/** USD per one unit of the currency on a date ("YYYY-MM-DD"), or null (lib/fx.ts rateOn). */
export type RateAt = (date: string) => number | null;

const DAY = 86_400_000;
export const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/** `date` moved back by whole months, the day clamped to the month's length ("2026-03-31", 1 → "2026-02-28"). */
export function monthsBefore(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 - months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}

/** The last point on or before a date, or null. */
function atOrBefore(points: ChartPoint[], date: string): ChartPoint | null {
  let found: ChartPoint | null = null;
  for (const p of points) {
    if (dayOf(p.t) <= date) found = p;
    else break;
  }
  return found;
}

function toUsd(points: ChartPoint[], rate: RateAt): ChartPoint[] {
  return points.flatMap((p) => {
    const r = rate(dayOf(p.t));
    return r === null ? [] : [{ t: p.t, v: p.v * r }];
  });
}

/** The monthly history after its last break of six months or more with no price: Yahoo keeps an older line under some
 *  symbols (BGEO.L: 2006–2007 in other units, then nothing until the 2012 listing), and "All" starts where the
 *  unbroken history does. */
export function sinceLastGap(points: ChartPoint[], gapDays = 183): ChartPoint[] {
  let start = 0;
  for (let i = 1; i < points.length; i++) if (points[i].t - points[i - 1].t > gapDays * DAY) start = i;
  return start ? points.slice(start) : points;
}

const ret = (last: number | null, base: number | null) => (last !== null && base !== null && base > 0 ? last / base - 1 : null);

/**
 * The eight ranges from Yahoo's four chart answers (1 day of 5-minute prices, 5 days of 30-minute prices, 5 years of
 * daily closes, all history monthly), the latest price and the previous close. `rate` gives USD per unit (null: no USD
 * view — the currency is USD, or no rate is stored); `today` is the date the latest price is valued at.
 */
export function buildChart(
  input: { d1: ChartSeries | null; d5: ChartSeries | null; daily: ChartSeries | null; monthly: ChartSeries | null },
  quote: { currency: string; price: number | null; previousClose: number | null },
  rate: RateAt | null,
  today: string,
): ChartData {
  const local = {
    "1d": input.d1?.points ?? [],
    "5d": input.d5?.points ?? [],
    daily: input.daily?.points ?? [],
    monthly: sinceLastGap(input.monthly?.points ?? []),
  } satisfies Record<SeriesKey, ChartPoint[]>;
  const usdOn = quote.currency === "USD" ? null : rate;
  const series = Object.fromEntries(
    (Object.keys(local) as SeriesKey[]).map((k) => [k, { local: local[k], usd: usdOn ? toUsd(local[k], usdOn) : null }]),
  ) as ChartData["series"];

  const lastPoint = local.daily.at(-1) ?? local["1d"].at(-1) ?? null;
  const last = quote.price ?? lastPoint?.v ?? null;
  const usdToday = usdOn ? usdOn(today) : null;
  const usdLast = quote.currency === "USD" ? last : last !== null && usdToday !== null ? last * usdToday : null;
  const previousClose = quote.previousClose ?? input.d1?.previousClose ?? null;
  const daily = local.daily;
  const usdAt = (v: number | null, date: string | null) => {
    if (quote.currency === "USD") return v;
    const r = usdOn && date ? usdOn(date) : null;
    return v === null || r === null ? null : v * r;
  };
  const make = (key: RangeKey, s: SeriesKey, from: number, base: number | null, baseDate: string | null): Range => {
    const usdBase = usdAt(base, baseDate);
    return { key, series: s, from, base, ret: ret(last, base), usdBase, usdRet: ret(usdLast, usdBase) };
  };

  const ranges: Range[] = [];
  // 1D: against the previous session's close, valued at the rate in force on that session's date
  const session = local["1d"][0] ? dayOf(local["1d"][0].t) : lastPoint ? dayOf(lastPoint.t) : today;
  const prevSession = [...daily].reverse().find((p) => dayOf(p.t) < session) ?? null;
  ranges.push(make("1D", "1d", local["1d"][0]?.t ?? 0, previousClose, prevSession ? dayOf(prevSession.t) : session));
  // 5D: against the close before the first of the five sessions
  const first5 = local["5d"][0] ?? null;
  const before5 = first5 ? [...daily].reverse().find((p) => dayOf(p.t) < dayOf(first5.t)) ?? null : null;
  ranges.push(make("5D", "5d", first5?.t ?? 0, before5?.v ?? null, before5 ? dayOf(before5.t) : null));
  // calendar ranges on the daily closes: the base is the last close on or before the start date
  const end = lastPoint ? dayOf(lastPoint.t) : today;
  const starts: [RangeKey, string][] = [
    ["1M", monthsBefore(end, 1)],
    ["6M", monthsBefore(end, 6)],
    ["YTD", `${Number(end.slice(0, 4)) - 1}-12-31`],
    ["1Y", monthsBefore(end, 12)],
    ["5Y", monthsBefore(end, 60)],
  ];
  for (const [key, start] of starts) {
    const base = atOrBefore(daily, start);
    // no close within ten days before the start: the history is too short for this range
    const ok = base !== null && Date.parse(`${start}T00:00:00Z`) - base.t < 10 * DAY + DAY;
    ranges.push(make(key, "daily", base?.t ?? Date.parse(`${start}T00:00:00Z`), ok ? base.v : null, ok ? dayOf(base.t) : null));
  }
  // All: the first monthly close
  const firstMonth = local.monthly[0] ?? null;
  ranges.push(make("All", "monthly", firstMonth?.t ?? 0, firstMonth?.v ?? null, firstMonth ? dayOf(firstMonth.t) : null));
  return { currency: quote.currency, last, usdLast, previousClose, series, ranges };
}
