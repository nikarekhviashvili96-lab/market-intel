// What the chart page needs from the database (PLAN-0001 T7; ADR-0101): the registry row becomes the page's entry
// (REQ-002), the role and the sharing flag pick the page state (REQ-006), and the stale badge follows the
// 2-business-day rule (REQ-003, lib/business-days.ts).
import { easternDate, isStale } from "./business-days";
import { formatDate } from "./format";
import type { SeriesEntry } from "./registry";

/** A `core.series` row as the data API returns it. */
export type SeriesRow = {
  id: string;
  source_id: string;
  title: string;
  short_title: string;
  definition: string;
  units: string;
  unit_symbol: string;
  frequency: string;
  transformation: string;
  stale_after_business_days: number;
  credit_line: string;
  source_url: string;
  /** A ticker's logo profile (lib/logos.ts logoProfileOf); absent for an economic series. */
  website?: string | null;
  fund_family?: string | null;
  /** A ticker's own currency and kind ("INDEX" is shown in points); absent for an economic series. */
  currency?: string | null;
  instrument_type?: string | null;
};

export type AppRole = "owner" | "viewer" | null;
export type PageState = "no-role" | "not-shared" | "no-data" | "chart";

export function toEntry(row: SeriesRow): SeriesEntry {
  return {
    id: row.id,
    title: row.title,
    shortTitle: row.short_title,
    units: row.units,
    unitSymbol: row.unit_symbol,
    frequency: row.frequency,
    description: row.definition,
    creditLine: row.credit_line,
    sourceUrl: row.source_url,
  };
}

export function pageState(input: { role: AppRole; shareable: boolean; pointCount: number }): PageState {
  if (input.role === null) return "no-role";
  if (input.role === "viewer" && !input.shareable) return "not-shared";
  return input.pointCount === 0 ? "no-data" : "chart";
}

type StaleInput = {
  /** Newest observation date the reader may see, or null when the source is not shared with them. */
  latestDate: string | null;
  /** Newest `as_of` of the observations shown (ISO timestamp), or null. */
  lastUpdate: string | null;
  threshold: number;
  now: Date;
  /** Only for a viewer of a non-shareable source: did the source's last run fail? (`core.run_status`) */
  lastRunFailed?: boolean;
};

export function staleBadge(input: StaleInput): string | null {
  if (input.latestDate === null) {
    // A viewer of a non-shareable source may not see its dates (REQ-003, REQ-006): the only signal they get is
    // that the source's last run failed.
    return input.lastRunFailed ? "stale" : null;
  }
  if (!isStale(input.latestDate, easternDate(input.now), input.threshold)) return null;
  const update = input.lastUpdate ? formatDate(input.lastUpdate.slice(0, 10)) : "unknown";
  return `stale — last observation ${formatDate(input.latestDate)}, last successful update ${update}`;
}
