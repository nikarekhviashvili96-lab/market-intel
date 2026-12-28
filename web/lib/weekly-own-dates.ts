// "My own dates" of the Weekly letter (PLAN-0011, deviation of 2026-12-28; it changes SPEC-0020 REQ-2009): the owner's
// From and To, both days included. One check for the form and for the server; the job checks the stored dates a third
// time (ingest/weekly.py `_stored_period`). Pure: no database, no clock.
import { isoDate, ISSUE_DATE_FORMAT } from "./issues";
import { addDays } from "./newsletter-new-items";
import type { PortfolioSection } from "./weekly-issue";

/** ingest/weekly_facts.py `OWN_DAYS`. */
export const MIN_OWN_DAYS = 3;
export const MAX_OWN_DAYS = 31;
const ALLOWED = `Choose ${MIN_OWN_DAYS} to ${MAX_OWN_DAYS} days.`;

const long = (day: string) => ISSUE_DATE_FORMAT.format(new Date(`${day}T00:00:00Z`));

/** The form's line about what may be chosen; `lastClose`: the newest day with a stored close, null when not known. */
export function ownDatesRule(lastClose: string | null): string {
  return `${MIN_OWN_DAYS} to ${MAX_OWN_DAYS} days, both days counted.${lastClose ? ` “To” can be ${long(lastClose)} at the latest: closes are stored up to that day.` : ""}`;
}

/** The two days, or what is wrong with them in plain words. Both are outside input. `lastClose` undefined: not known
 *  here, so it is left to the server; null: the server looked and found no close. */
export function readOwnDates(from: unknown, to: unknown, lastClose: string | null | undefined): { from: string; to: string } | { error: string } {
  const [first, last] = [isoDate(from), isoDate(to)];
  if (!first) return { error: "“From” is not a date." };
  if (!last) return { error: "“To” is not a date." };
  if (first > last) return { error: "“From” is after “To”." };
  if (lastClose === null) return { error: "No closes are stored for the last two months, so no dates can be chosen." };
  if (lastClose !== undefined && last > lastClose) return { error: `“To” is too late: closes are stored up to ${long(lastClose)}.` };
  const days = (Date.parse(last) - Date.parse(first)) / 86_400_000 + 1;
  if (days < MIN_OWN_DAYS) return { error: `The period is too short: ${days} ${days === 1 ? "day" : "days"}. ${ALLOWED}` };
  if (days > MAX_OWN_DAYS) return { error: `The period is too long: ${days} days. ${ALLOWED}` };
  return { from: first, to: last };
}

/** Saturday to Friday: the days of one week as the job names it (ingest/weekly_facts.py `Week`). */
export const isWholeWeek = (start: string, end: string): boolean => new Date(`${end}T00:00:00Z`).getUTCDay() === 5 && addDays(end, -6) === start;

/** Is a stored letter about days that are no whole week? One whose period is not stored is taken for a week's. */
export const isOwnPeriod = (letter: { periodStart: string | null; periodEnd: string | null }): boolean =>
  letter.periodStart !== null && letter.periodEnd !== null && !isWholeWeek(letter.periodStart, letter.periodEnd);

/** What stands under "Your portfolio against its benchmark" there: the saved figures are one pair for each week
 *  (ADR-0107), so a week's return is never shown for other days. */
export const OWN_DATES_SECTION: PortfolioSection = { kind: "none", text: "No figures for these dates: the portfolio's return is worked out for whole weeks only." };
