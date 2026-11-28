// US business days and the stale rule (SPEC-0001 REQ-003). The holidays are computed from the statutory rule
// (5 U.S.C. 6103 and OPM's observance rule) and checked against OPM's lists in tests; facts and sources in
// docs/domain/us-business-days.md. Dates are ISO strings (YYYY-MM-DD) handled in UTC so the machine's zone never
// shifts a day.

const DAY_MS = 86_400_000;

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function utc(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

/** The n-th given weekday (0 = Sunday) of a month; n = -1 for the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
  if (n > 0) {
    const first = utc(year, month, 1);
    const offset = (weekday - first.getUTCDay() + 7) % 7;
    return utc(year, month, 1 + offset + (n - 1) * 7);
  }
  const last = utc(year, month + 1, 0);
  const offset = (last.getUTCDay() - weekday + 7) % 7;
  return utc(year, month, last.getUTCDate() - offset);
}

/** Saturday → the Friday before, Sunday → the Monday after (OPM). */
function observed(d: Date): Date {
  const wd = d.getUTCDay();
  if (wd === 6) return new Date(d.getTime() - DAY_MS);
  if (wd === 0) return new Date(d.getTime() + DAY_MS);
  return d;
}

/** Observed federal holidays that fall in the calendar year (a Saturday New Year's Day lands on 31 Dec before). */
export function federalHolidays(year: number): Set<string> {
  const days: Date[] = [];
  for (const y of [year, year + 1]) {
    days.push(
      observed(utc(y, 1, 1)),
      nthWeekday(y, 1, 1, 3), // Birthday of Martin Luther King, Jr.
      nthWeekday(y, 2, 1, 3), // Washington's Birthday
      nthWeekday(y, 5, 1, -1), // Memorial Day
      observed(utc(y, 6, 19)), // Juneteenth
      observed(utc(y, 7, 4)), // Independence Day
      nthWeekday(y, 9, 1, 1), // Labor Day
      nthWeekday(y, 10, 1, 2), // Columbus Day
      observed(utc(y, 11, 11)), // Veterans Day
      nthWeekday(y, 11, 4, 4), // Thanksgiving Day
      observed(utc(y, 12, 25)), // Christmas Day
    );
  }
  return new Set(days.map(iso).filter((d) => d.startsWith(`${year}-`)));
}

const holidayCache = new Map<number, Set<string>>();

export function isBusinessDay(date: string): boolean {
  const d = new Date(`${date}T00:00:00Z`);
  const wd = d.getUTCDay();
  if (wd === 0 || wd === 6) return false;
  const year = d.getUTCFullYear();
  if (!holidayCache.has(year)) holidayCache.set(year, federalHolidays(year));
  return !holidayCache.get(year)!.has(date);
}

/** Business days strictly after `latest` and strictly before `today` (today's value is published at 4:15 pm). */
export function businessDayLag(latest: string, today: string): number {
  let count = 0;
  const end = new Date(`${today}T00:00:00Z`).getTime();
  for (let t = new Date(`${latest}T00:00:00Z`).getTime() + DAY_MS; t < end; t += DAY_MS) {
    if (isBusinessDay(iso(new Date(t)))) count += 1;
  }
  return count;
}

export function isStale(latest: string, today: string, thresholdBusinessDays: number): boolean {
  return businessDayLag(latest, today) > thresholdBusinessDays;
}

/** Today's date in US Eastern time, where H.15 is published. */
export function easternDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
