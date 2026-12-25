// The period of a generated issue (SPEC-0022 REQ-2201, REQ-2202): "Since my last issue", "From - to" and one past month,
// each worked out on the server as one pair of UTC days, both included. What the browser sends is outside input: a
// choice's name, two dates or a month, checked by an exact pattern, as real dates and against the rules; a start of
// "Since my last issue" is never taken from it. Pure.
import { isoDate, ISSUE_DATE_FORMAT } from "./issues";
import { addDays, newFor, utcDay, type Earlier, type Period, type StoredItem } from "./newsletter-new-items";

export const MAX_DAYS = 92;
export const LAST_DAYS = 30;

export type PastMonth = { month: string; label: string; partial: boolean };
export type Older = { count: number; from: string };
export type Since = Period & { noEarlierIssue: boolean; older: Older | null };
export type Resolved = Since | { error: string };

const long = (day: string) => ISSUE_DATE_FORMAT.format(new Date(`${day}T00:00:00Z`));

/** "From January 3 to January 14, 2027". */
export function periodWords(start: string, end: string): string {
  if (start === end) return `${long(end)} only`;
  const first = start.slice(0, 4) === end.slice(0, 4) ? long(start).replace(/, \d{4}$/, "") : long(start);
  return `From ${first} to ${long(end)}`;
}

export function olderLine({ count, from }: Older): string {
  return count === 1
    ? `1 older item, from ${long(from)}, is in no issue and is not in this one. Use 'From - to' for it.`
    : `${count} older items, from ${long(from)} on, are in no issue and are not in this one. Use 'From - to' for them.`;
}

/** The first day of the good issue whose period starts earliest, or null. */
export const earliestDay = (issues: readonly Earlier[]): string | null => issues.reduce<string | null>((min, i) => (min === null || i.start < min ? i.start : min), null);

/** The earliest day that holds an item no good issue has had, looked for from the later of today minus 91 and the first
 *  day of the earliest issue; today alone when there is none. The same whether the box is ticked or not. */
export function sinceMyLastIssue(items: readonly StoredItem[], issues: readonly Earlier[], today: string): Since {
  const earliest = earliestDay(issues);
  if (earliest === null) return { start: addDays(today, 1 - LAST_DAYS), end: today, noEarlierIssue: true, older: null };
  const isNew = newFor(items, issues);
  const reach = addDays(today, 1 - MAX_DAYS);
  const floor = earliest > reach ? earliest : reach;
  let start = today;
  const older: string[] = [];
  for (const item of items) {
    const day = utcDay(item.publishedAt);
    // each item is judged as if the period began on its own day: where a period starts decides how far back a copy counts
    if (day < earliest || day > today || (day >= floor && day >= start) || !isNew(item, day)) continue;
    if (day >= floor) start = day;
    else older.push(day);
  }
  return { start, end: today, noEarlierIssue: false, older: older.length ? { count: older.length, from: older.sort()[0] } : null };
}

/** The months that have ended and hold stored items, newest first. "Partial": the oldest stored item of an institution
 *  now on the Radar (`ids`) is later than the month's first day (SPEC-0019 REQ-1904 a). */
export function pastMonths(dates: readonly { sourceId: string; publishedAt: string }[], today: string, ids: readonly string[]): PastMonth[] {
  const oldest = new Map<string, string>();
  const months = new Set<string>();
  for (const { sourceId, publishedAt } of dates) {
    const day = utcDay(publishedAt);
    if (day.slice(0, 7) < today.slice(0, 7)) months.add(day.slice(0, 7));
    if (day < (oldest.get(sourceId) ?? "9999")) oldest.set(sourceId, day);
  }
  return [...months].sort().reverse().map((month) => ({
    month,
    label: long(`${month}-01`).replace(" 1,", ""),
    partial: ids.some((id) => (oldest.get(id) ?? "") > `${month}-01`),
  }));
}

/** The pair of days a request means, or what is wrong with it in plain words. */
export function resolveChoice(asked: unknown, known: { items: readonly StoredItem[]; issues: readonly Earlier[]; today: string; months: readonly PastMonth[] }): Resolved {
  const sent = (typeof asked === "object" && asked !== null ? asked : {}) as Record<string, unknown>;
  const { today } = known;
  const exactly = (start: string, end: string): Since => ({ start, end, noEarlierIssue: false, older: null });
  if (sent.choice === "since") return sinceMyLastIssue(known.items, known.issues, today);
  if (sent.choice === "month") {
    const month = known.months.find((m) => m.month === sent.month)?.month;
    if (!month) return { error: "This month is not on the list." };
    return exactly(`${month}-01`, addDays(`${addDays(`${month}-01`, 31).slice(0, 7)}-01`, -1));
  }
  if (sent.choice !== "range") return { error: "Choose a period." };
  const from = isoDate(sent.from);
  const to = isoDate(sent.to);
  if (!from) return { error: "The first date is not a date." };
  if (!to) return { error: "The second date is not a date." };
  if (to > today) return { error: "The second date cannot be later than today." };
  if (from > to) return { error: "The first date cannot be later than the second." };
  if (addDays(from, MAX_DAYS - 1) < to) return { error: `A period can hold at most ${MAX_DAYS} days.` };
  return exactly(from, to);
}
