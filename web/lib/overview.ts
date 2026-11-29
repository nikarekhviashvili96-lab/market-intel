// What the Overview page shows (SPEC-0002 REQ-105): the curve's tenors and the tile grid. A tile is a registry series,
// raw or with one derived figure from lib/transforms.ts; its title is the registry's short title plus the figure's
// suffix, its credit line the registry's.
import { isStale, easternDate } from "./business-days";
import { formatBp } from "./chart-math";
import { digitsFor, formatDate, formatValue } from "./format";
import { yearsBefore, type Point } from "./observations";
import type { SeriesData } from "./load-many";
import { annualizedGrowth, changes, difference, percentChanges, spread, yoy } from "./transforms";

export const TENORS = [
  ["DGS1MO", "1M"],
  ["DGS3MO", "3M"],
  ["DGS6MO", "6M"],
  ["DGS1", "1Y"],
  ["DGS2", "2Y"],
  ["DGS3", "3Y"],
  ["DGS5", "5Y"],
  ["DGS7", "7Y"],
  ["DGS10", "10Y"],
  ["DGS20", "20Y"],
  ["DGS30", "30Y"],
] as const;

// "price": an ETF's adjusted close in dollars, its changes in % (SPEC-0003 REQ-305)
type Derive = "raw" | "yoy" | "growth" | "change" | "2s10s" | "price";
export type TileDef = { base: string; derive: Derive; suffix?: string };

// SPY only: the owner keeps the FMP plan that covers it (D-032, 2026-11-29)
export const ETFS = ["SPY"];

export const TILES: TileDef[] = [
  ...ETFS.map((base): TileDef => ({ base, derive: "price" })),
  { base: "DGS3MO", derive: "raw" },
  { base: "DGS2", derive: "raw" },
  { base: "DGS10", derive: "raw" },
  { base: "DGS30", derive: "raw" },
  { base: "DGS10", derive: "2s10s" },
  { base: "DFF", derive: "raw" },
  { base: "VIXCLS", derive: "raw" },
  { base: "CPIAUCSL", derive: "yoy", suffix: "YoY" },
  { base: "CPILFESL", derive: "yoy", suffix: "YoY" },
  { base: "CP0000EZ19M086NEST", derive: "yoy", suffix: "YoY" },
  { base: "UNRATE", derive: "raw" },
  { base: "PAYEMS", derive: "change", suffix: "monthly change" },
  { base: "GDPC1", derive: "growth", suffix: "QoQ annualised" },
];

export const DAILY_IDS = [...new Set([...TENORS.map(([id]) => id), "DFF", "VIXCLS", ...ETFS])];
export const SLOW_IDS = ["CPIAUCSL", "CPILFESL", "CP0000EZ19M086NEST", "UNRATE", "PAYEMS", "GDPC1"];

export type Tile = {
  key: string;
  title: string;
  href: string;
  /** null when the reader may not see the series, or it has no data yet. */
  value: string | null;
  date: string | null;
  changes: { label: string; text: string }[];
  spark: Point[];
  stale: boolean;
  note: string | null;
};

const PERIOD: Record<string, string> = { daily: "1D", monthly: "1M", quarterly: "1Q" };

export function buildTile(def: TileDef, data: Map<string, SeriesData>, role: "owner" | "viewer", now: Date): Tile {
  const base = data.get(def.base);
  const key = `${def.base}-${def.derive}`;
  const title = base
    ? def.derive === "2s10s"
      ? "US 2s10s Spread (10Y − 2Y)"
      : def.suffix
        ? `${base.row.short_title}, ${def.suffix}`
        : base.row.short_title
    : def.base;
  const empty = (note: string): Tile => ({
    key, title, href: `/series/${def.base}`, value: null, date: null, changes: [], spark: [], stale: false, note,
  });
  if (!base) return empty("Not in the registry");
  if (role === "viewer" && !base.shareable) return empty("This data is not available to viewers yet");

  const points = derive(def, data);
  if (points.length === 0) return empty("No data has been loaded yet");
  const latest = points[points.length - 1];
  const raw = base.points[base.points.length - 1];
  // Rates and percentages change in basis points; payrolls in thousands; any other index in its own unit.
  const digits = def.derive === "raw" ? digitsFor(base.row.units) : 2; // an exchange rate: 4 places
  const thousands = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v).toLocaleString("en-US")}K`;
  const inBp = def.derive !== "change" && (base.row.unit_symbol === "%" || def.derive !== "raw");
  const pct = (v: number | null) => (v === null ? "n/a" : `${v > 0 ? "+" : ""}${formatValue(v, "%")}`);
  const show = (v: number) =>
    def.derive === "price" ? `$${formatValue(v, "")}`
    : def.derive === "2s10s" ? formatBp(Math.round(v * 100))
    : def.derive === "change" ? thousands(v)
    : formatValue(v, def.derive === "raw" ? base.row.unit_symbol : "%", digits);
  const delta = (v: number | null) =>
    v === null ? "n/a"
    : inBp ? formatBp(Math.round(v * 100))
    : def.derive === "change" ? thousands(v)
    : `${v > 0 ? "+" : ""}${formatValue(v, "", digits)}`;
  const c = def.derive === "price" ? percentChanges(points) : changes(points);
  const text = (v: number | null) => (def.derive === "price" ? pct(v) : delta(v));
  const period = PERIOD[base.row.frequency.split(",")[0].trim().toLowerCase()] ?? "Prior";
  const cutoff = yearsBefore(latest.date, 1);
  return {
    key,
    title,
    href: `/series/${def.base}`,
    value: show(latest.value),
    date: formatDate(latest.date),
    changes: [
      { label: period, text: text(c.previous) },
      { label: "1Y", text: text(c.oneYear) },
    ],
    spark: points.filter((p) => p.date >= cutoff),
    stale: isStale(raw.date, easternDate(now), base.row.stale_after_business_days),
    note: null,
  };
}

function derive(def: TileDef, data: Map<string, SeriesData>): Point[] {
  const pts = data.get(def.base)?.points ?? [];
  switch (def.derive) {
    case "raw":
    case "price":
      return pts;
    case "yoy":
      return yoy(pts);
    case "growth":
      return annualizedGrowth(pts, 4);
    case "change":
      return difference(pts);
    case "2s10s":
      return spread(pts, data.get("DGS2")?.points ?? []);
  }
}
