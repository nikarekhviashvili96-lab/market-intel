// "open" or "closed" beside a city's time on the page Today (SPEC-0023 REQ-2302, AC-2304), from a small table kept by
// hand and copied from each exchange's own pages — the source, the reading date and how to add the next year are in
// docs/domain/market-hours.md. A date or a market the table does not cover gets no word: never a wrong "open".
// No outside call. From 1 October of the last year entered, web/tests/market-hours.test.ts fails until the next is.

type Calendar = {
  timeZone: string;
  /** The first and last date the table covers. */
  from: string;
  to: string;
  opens: string;
  closes: string;
  /** Weekdays without trading. */
  closed: ReadonlySet<string>;
  /** Early closes: the date → the local time trading ends. */
  early: Readonly<Record<string, string>>;
};

const on = (time: string, days: string[]) => Object.fromEntries(days.map((d) => [d, time]));

export const CALENDARS: Partial<Record<string, Calendar>> = {
  "New York": {
    timeZone: "America/New_York",
    from: "2026-01-01",
    to: "2028-12-31",
    opens: "09:30",
    closes: "16:00",
    closed: new Set([
      "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
      "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
      "2028-01-17", "2028-02-21", "2028-04-14", "2028-05-29", "2028-06-19", "2028-07-04", "2028-09-04", "2028-11-23", "2028-12-25",
    ]),
    early: on("13:00", ["2026-11-27", "2026-12-24", "2027-11-26", "2028-07-03", "2028-11-24"]),
  },
  London: {
    timeZone: "Europe/London",
    from: "2026-12-24", // the exchange's page lists only days still to come
    to: "2028-12-31",
    opens: "08:00",
    closes: "16:30",
    closed: new Set([
      "2026-12-25", "2026-12-28",
      "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
      "2028-01-03", "2028-04-14", "2028-04-17", "2028-05-01", "2028-05-29", "2028-08-28", "2028-12-25", "2028-12-26",
    ]),
    early: on("12:30", ["2026-12-24", "2026-12-31", "2027-12-24", "2027-12-31", "2028-12-22", "2028-12-29"]),
  },
};

export function marketWord(city: string, now: Date): "open" | "closed" | null {
  const c = CALENDARS[city];
  if (!c) return null;
  const part = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: c.timeZone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  const day = `${part.year}-${part.month}-${part.day}`;
  if (day < c.from || day > c.to) return null;
  if (part.weekday === "Sat" || part.weekday === "Sun" || c.closed.has(day)) return "closed";
  const time = `${part.hour}:${part.minute}`;
  return time >= c.opens && time < (c.early[day] ?? c.closes) ? "open" : "closed";
}

/** Is it time to enter the next year? From 1 October of the table's last year. */
export function calendarDue(lastDay: string, today: string): boolean {
  return today >= `${lastDay.slice(0, 4)}-10-01`;
}
