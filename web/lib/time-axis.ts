// The time axis every chart over dates uses (owner, 2026-11-29): a real time scale in UTC milliseconds, with ticks on
// calendar boundaries — Jan 1 of a year for spans of two years or more (one label per year, never skipped or
// repeated), the first day of a quarter for shorter spans. Everything is UTC, so the reader's time zone can never move
// a date across a year or a month.

const DAY_MS = 86_400_000;
const DEFAULT_MAX_TICKS = 11;
/** How many month labels fit under a chart on a phone (375 px: a plot of about 250 px, a label of about 56 px). */
export const PHONE_MONTH_TICKS = 4;
const yearFormat = new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** "2026-11-14" → that day's midnight UTC in milliseconds. */
export function toTime(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export type TimeTicks = { ticks: number[]; format: (ms: number) => string; domain: [number, number] };

/**
 * Ticks for the span [from, to] (UTC ms). Two years or more: Jan 1 of each year inside the span — every year while
 * there are at most `maxTicks`, otherwise every 2nd, 5th or 10th year, aligned to multiples of the step so the same
 * years are labelled whatever the span. Shorter: the first day of each quarter inside the span ("Jan 2026"), thinned
 * the same way when there are more than fit.
 */
export function timeTicks(from: number, to: number, maxTicks = DEFAULT_MAX_TICKS): TimeTicks {
  const domain: [number, number] = [from, to];
  if (to - from >= 2 * 365 * DAY_MS) {
    const y0 = new Date(from).getUTCFullYear();
    const first = Date.UTC(y0, 0, 1) >= from ? y0 : y0 + 1;
    const last = new Date(to).getUTCFullYear();
    const years = last - first + 1;
    const step = [1, 2, 5, 10, 20, 50].find((s) => Math.ceil(years / s) <= maxTicks) ?? 100;
    const ticks: number[] = [];
    for (let y = first; y <= last; y++) if (step === 1 || y % step === 0) ticks.push(Date.UTC(y, 0, 1));
    return { ticks, format: (ms) => yearFormat.format(new Date(ms)), domain };
  }
  const start = new Date(from);
  let y = start.getUTCFullYear();
  let q = Math.floor(start.getUTCMonth() / 3);
  if (Date.UTC(y, q * 3, 1) < from) q += 1;
  const quarters: { t: number; n: number }[] = [];
  for (;;) {
    if (q > 3) {
      q = 0;
      y += 1;
    }
    const t = Date.UTC(y, q * 3, 1);
    if (t > to) break;
    quarters.push({ t, n: y * 4 + q });
    q += 1;
  }
  // a month label ("Jan 2026") is about twice as wide as a year: a narrow screen (a maximum under the default) holds
  // PHONE_MONTH_TICKS of them. Too many quarters: every 2nd (January and July) or every 4th (January), aligned, so
  // the same months are labelled whatever the span.
  const limit = maxTicks < DEFAULT_MAX_TICKS ? Math.min(maxTicks, PHONE_MONTH_TICKS) : maxTicks;
  const step = [1, 2, 4].find((s) => quarters.filter((k) => k.n % s === 0).length <= limit) ?? 4;
  const ticks = quarters.filter((k) => k.n % step === 0).map((k) => k.t).slice(0, Math.max(limit, 1));
  return { ticks, format: (ms) => monthFormat.format(new Date(ms)), domain };
}

/** Ticks for a list of ISO dates (oldest first); an empty list gets no ticks. */
export function timeTicksOf(dates: string[], maxTicks = 11): TimeTicks {
  if (dates.length === 0) return { ticks: [], format: (ms) => yearFormat.format(new Date(ms)), domain: [0, 1] };
  return timeTicks(toTime(dates[0]), toTime(dates[dates.length - 1]), maxTicks);
}
