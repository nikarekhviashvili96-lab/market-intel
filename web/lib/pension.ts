// The Pension Fund of Georgia's tiles on the Georgia page (SPEC-0012 REQ-1208). Every figure is the fund's own
// published number or plain arithmetic on it, done here — never a model: net assets in lari, participants as the
// fund's monthly statistics state them, and each portfolio's return worked out from its published daily unit price
// (the fund's own monthly return figures are published only in prose, and may differ by a few tenths of a point —
// docs/domain/georgia-sources.md). Missing data shows "—" (the tile's note), never a guess.
// Kept but unhooked: no country's entry uses these tiles since the owner took the Pension Fund out on 2026-12-25 (D-096).
import { isStale, easternDate } from "./business-days";
import { formatDate, formatPeriod, formatValue } from "./format";
import type { SeriesData } from "./load-many";
import { yearsBefore, type Point } from "./observations";
import { signed, signOf, type Change, type Tile } from "./overview";
import { lastOnOrBefore, monthsBefore } from "./transforms";

export const PORTFOLIOS = [
  { id: "PFGUNITCONS", name: "Conservative", color: "var(--chart-1)", dashed: false },
  { id: "PFGUNITBAL", name: "Balanced", color: "var(--chart-3)", dashed: false },
  // the light theme's orange is below 3:1 on white (dataviz validator): dashed, so colour is not its only mark
  { id: "PFGUNITDYN", name: "Dynamic", color: "var(--chart-2)", dashed: true },
] as const;
export const PENSION_IDS = ["PFGNAV", ...PORTFOLIOS.map((p) => p.id), "PFGPARTICIPANTS"];

/** 10_364_909_364.89 → "₾10.36bn"; 57_994_926 → "₾58.0m". */
export function formatLari(value: number): string {
  if (Math.abs(value) >= 1e9) return `₾${formatValue(value / 1e9, "", 2)}bn`;
  if (Math.abs(value) >= 1e6) return `₾${formatValue(value / 1e6, "", 1)}m`;
  return `₾${formatValue(value, "", 0)}`;
}

/** 1_797_000 → "1.797M" (the fund states participants to the thousand). */
export function formatPeople(value: number): string {
  return value >= 1e6 ? `${formatValue(value / 1e6, "", 3)}M` : `${formatValue(value / 1e3, "", 0)}K`;
}

/** The change in % from the last point on or before `from` to the latest; null when there is no such point. */
export function returnSince(points: Point[], from: string): number | null {
  const last = points.at(-1);
  const base = lastOnOrBefore(points, from);
  if (!last || !base || base.value <= 0 || base.date === last.date) return null;
  return (last.value / base.value - 1) * 100;
}

/** Year to date: from the last price of the previous year; a portfolio that started this year, from its start. */
export function ytdReturn(points: Point[]): number | null {
  const last = points.at(-1);
  if (!last) return null;
  const yearEnd = `${Number(last.date.slice(0, 4)) - 1}-12-31`;
  return points[0].date > yearEnd ? returnSince(points, points[0].date) : returnSince(points, yearEnd);
}

/** From the first published price, per year (compounded over the calendar days between the two prices). */
export function annualizedSinceStart(points: Point[]): number | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || first.value <= 0) return null;
  const days = (Date.parse(last.date) - Date.parse(first.date)) / 86_400_000;
  if (days < 365) return null; // a rate per year over less than a year says little
  return ((last.value / first.value) ** (365.25 / days) - 1) * 100;
}

const pct = (v: number | null) => (v === null ? "n/a" : signed(v, "%", 2));
const change = (label: string, text: string, short?: string): Change => ({ label, short, text, sign: signOf(text) });

/** Why a tile has no value (the same notes as the Overview's tiles), or null when it can show one. */
function blocked(s: SeriesData | undefined, role: "owner" | "viewer"): string | null {
  if (!s) return "Not in the registry";
  if (role === "viewer" && !s.shareable) return "This data is not available to viewers yet";
  return s.points.length ? null : "No data has been loaded yet";
}

function empty(id: string, title: string, note: string): Tile {
  return {
    key: `${id}-${title}`, title, ticker: null, logo: {}, href: `/series/${id}`, value: null, date: null, changes: [],
    spark: [], stale: false, note,
  };
}

function base(id: string, title: string, s: SeriesData, now: Date): Omit<Tile, "value" | "changes"> {
  const latest = s.points[s.points.length - 1];
  return {
    key: `${id}-${title}`,
    title,
    ticker: null,
    logo: {},
    href: `/series/${id}`,
    date: formatPeriod(latest.date, s.row.frequency),
    spark: s.points.filter((p) => p.date >= yearsBefore(latest.date, 1)),
    stale: isStale(latest.date, easternDate(now), s.row.stale_after_business_days),
    note: null,
  };
}

/** Net assets: the latest value in lari, its change over a month and a year in %. */
export function netAssetsTile(data: Map<string, SeriesData>, role: "owner" | "viewer", now: Date): Tile {
  const s = data.get("PFGNAV");
  const title = "Pension Fund net assets";
  const note = blocked(s, role);
  if (!s || note) return empty("PFGNAV", title, note ?? "Not in the registry");
  const last = s.points[s.points.length - 1];
  return {
    ...base("PFGNAV", title, s, now),
    value: formatLari(last.value),
    changes: [
      change("1M", pct(returnSince(s.points, monthsBefore(last.date, 1)))),
      change("1Y", pct(returnSince(s.points, yearsBefore(last.date, 1)))),
    ],
  };
}

/** A portfolio's return this year from its unit price, with its last month and its yearly rate since it started. */
export function portfolioTile(
  portfolio: (typeof PORTFOLIOS)[number],
  data: Map<string, SeriesData>,
  role: "owner" | "viewer",
  now: Date,
): Tile {
  const s = data.get(portfolio.id);
  const title = `${portfolio.name} portfolio, YTD`;
  const note = blocked(s, role);
  if (!s || note) return empty(portfolio.id, title, note ?? "Not in the registry");
  const last = s.points[s.points.length - 1];
  const ytd = ytdReturn(s.points);
  return {
    ...base(portfolio.id, title, s, now),
    value: ytd === null ? "—" : pct(ytd),
    changes: [
      change("1M", pct(returnSince(s.points, monthsBefore(last.date, 1)))),
      change("Since start, p.a.", pct(annualizedSinceStart(s.points)), "p.a."),
    ],
  };
}

/** Participants: the fund's latest monthly count, its change over a month and over a year (in people). */
export function participantsTile(data: Map<string, SeriesData>, role: "owner" | "viewer", now: Date): Tile {
  const s = data.get("PFGPARTICIPANTS");
  const title = "Pension participants";
  const note = blocked(s, role);
  if (!s || note) return empty("PFGPARTICIPANTS", title, note ?? "Not in the registry");
  const last = s.points[s.points.length - 1];
  const diff = (from: string) => {
    const b = lastOnOrBefore(s.points, from);
    if (!b || b.date === last.date) return "n/a";
    const d = Math.round((last.value - b.value) / 1000);
    return d === 0 ? "0K" : `${d > 0 ? "+" : "−"}${formatValue(Math.abs(d), "", 0)}K`;
  };
  return {
    ...base("PFGPARTICIPANTS", title, s, now),
    value: formatPeople(last.value),
    changes: [change("1M", diff(monthsBefore(last.date, 1))), change("1Y", diff(yearsBefore(last.date, 1)))],
  };
}

/** A daily series thinned to the last published point of each week (weeks start on Monday) — eight years of daily
 *  prices are ~2,000 points per line, more than a chart 300–1,200 px wide can show; the latest point is always kept. */
export function weekly(points: Point[]): Point[] {
  const week = (iso: string) => {
    const t = Date.parse(`${iso}T00:00:00Z`);
    const day = (new Date(t).getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
    return Math.floor((t - day * 86_400_000) / 86_400_000);
  };
  return points.filter((p, i) => i === points.length - 1 || week(points[i + 1].date) !== week(p.date));
}

/** The latest date any unit price was published, for the chart's caption. */
export function latestPriceDate(data: Map<string, SeriesData>): string | null {
  const dates = PORTFOLIOS.map((p) => data.get(p.id)?.points.at(-1)?.date).filter((d): d is string => Boolean(d));
  return dates.length ? formatDate(dates.sort().at(-1)!) : null;
}
