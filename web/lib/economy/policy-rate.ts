// The policy rate read from a central bank's own page (SPEC-0018 REQ-1820, step B2; PLAN-0012 T5): which series these
// are, how the figure's date reads, and THE rule for its "stale" mark — one rule in one place, used by the country
// page's tile and by the series' own page. Such a rate is stored once per value (a rate unchanged for a year has one
// row a year old), so the registry's rule — the age of the newest observation — would call a rate read this morning
// stale. The rule here is the age of the last accepted read of the bank's page: the newest successful run of that
// page's own source (`core.last_success`).
// The entries name series a viewer may not see: this file is read on the server and must not be imported by a file of
// the browser's (as lib/economy/digits.ts).
import { formatDate } from "@/lib/format";
import { COUNTRIES, type Country, type PolicyRateSpec } from "./countries";

/** Stale when the last accepted read is more than this many calendar days old (REQ-1820; PLAN-0012 §4). */
export const POLICY_STALE_DAYS = 3;

/** The policy rate an entry names among its key figures; undefined for a country whose rate is an ordinary series. */
export function policyOf(entry: Country): PolicyRateSpec | undefined {
  return entry.keyFigures.tiles.find((t): t is PolicyRateSpec => t.kind === "policy-rate");
}

const RATES = new Map(COUNTRIES.flatMap((c) => policyOf(c) ?? []).map((p) => [p.base, p] as const));

/** The same by the series' id, for its own page; undefined for every other series. */
export const policyRateOf = (seriesId: string): PolicyRateSpec | undefined => RATES.get(seriesId);

const dayOf = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

/** `lastRead`: when the bank's page last gave an accepted read (an ISO time), or null when none is known. Calendar
 *  days, counted on the UTC calendar. A read that is not known is not a fresh one. */
export function policyStale(lastRead: string | null, now: Date): boolean {
  if (!lastRead) return true;
  const days = (dayOf(now.toISOString()) - dayOf(lastRead)) / 86_400_000;
  return !(days <= POLICY_STALE_DAYS);
}

/** The figure's date: the day the rate is in force from where the bank's page gives it (the observation's date), else
 *  the day of the last accepted read, said as the date of reading. `lastRead` null: the runs could not be read just
 *  now, so that day is not known — said so, never guessed. */
export function policyDate(dated: PolicyRateSpec["dated"], observationDate: string, lastRead: string | null): string {
  if (dated !== "read") return `in force from ${formatDate(observationDate)}`;
  return lastRead ? `read ${formatDate(lastRead.slice(0, 10))}` : "last read not known";
}

/** The badge of the series' own page, by the same rule; null when the rate is not stale. `failed`: the runs could not
 *  be read just now — which is not the same as "never read". */
export function policyStaleBadge(lastRead: string | null, now: Date, failed = false): string | null {
  if (!policyStale(lastRead, now)) return null;
  if (lastRead) return `stale — last accepted read ${formatDate(lastRead.slice(0, 10))}`;
  return failed ? "stale — the last accepted read could not be checked" : "stale — no accepted read is known";
}