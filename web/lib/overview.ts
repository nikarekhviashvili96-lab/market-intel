// What the Overview page shows (SPEC-0002 REQ-105): the curve's tenors and the tile grid. A tile is a registry series,
// raw or with one derived figure from lib/transforms.ts; its title is the registry's short title plus the figure's
// suffix, its credit line the registry's.
import { isStale, easternDate } from "./business-days";
import { formatBp } from "./chart-math";
import { formatPeriod, formatPp, formatValue, MINUS, periodOf, trueMinus, withBracket } from "./format";
import { headlineOf } from "./headline";
import { logoProfileOf, type LogoProfile } from "./logos";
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

// The six ETFs, from Yahoo Finance with FMP as fallback (SPEC-0004, owner 2026-11-29, D-033; replaces D-032's SPY only)
export const ETFS = ["SPY", "QQQ", "IWM", "GLD", "TLT", "BNO"];

// The Overview's tiles in three groups, each under its own heading; the order inside a group is the reading order.
export const TILE_GROUPS: { title: string; tiles: TileDef[] }[] = [
  {
    title: "Markets",
    tiles: [...ETFS.map((base): TileDef => ({ base, derive: "price" })), { base: "VIXCLS", derive: "raw" }],
  },
  {
    title: "Rates",
    tiles: [
      { base: "DFF", derive: "raw" },
      { base: "DGS3MO", derive: "raw" },
      { base: "DGS2", derive: "raw" },
      { base: "DGS10", derive: "raw" },
      { base: "DGS30", derive: "raw" },
      { base: "DGS10", derive: "2s10s" },
    ],
  },
  {
    title: "Economy",
    tiles: [
      { base: "CPIAUCSL", derive: "yoy", suffix: "YoY" },
      { base: "CPILFESL", derive: "yoy", suffix: "YoY" },
      { base: "CP0000EZ19M086NEST", derive: "yoy", suffix: "YoY" },
      { base: "UNRATE", derive: "raw" },
      { base: "PAYEMS", derive: "change", suffix: "monthly change" },
      { base: "GDPC1", derive: "growth", suffix: "QoQ annualised" },
    ],
  },
];

export const TILES: TileDef[] = TILE_GROUPS.flatMap((g) => g.tiles);

export const DAILY_IDS = [...new Set([...TENORS.map(([id]) => id), "DFF", "VIXCLS", ...ETFS])];
export const SLOW_IDS = ["CPIAUCSL", "CPILFESL", "CP0000EZ19M086NEST", "UNRATE", "PAYEMS", "GDPC1"];

/** `short`: the label on a phone, where the long one would wrap ("vs prior:" for "vs prior decision:"). */
export type Change = { label: string; short?: string; text: string; sign: 1 | 0 | -1 | null };

export type Tile = {
  key: string;
  title: string;
  /** An ETF's ticker, for its logo (owner, 2026-12-08); null for an economic series. */
  ticker: string | null;
  /** What ties the ticker's logo to the company (lib/logos.ts logoProfileOf); empty for an economic series. */
  logo: LogoProfile;
  href: string;
  /** null when the reader may not see the series, or it has no data yet. */
  value: string | null;
  /** The latest observation's period: "Nov 27, 2026" for a daily figure, "Oct 2026" for a monthly one. */
  date: string | null;
  changes: Change[];
  spark: Point[];
  stale: boolean;
  note: string | null;
};

// The first change is against the observation before, named by the series' frequency (a monthly CPI has no "1D").
const PERIOD: Record<string, string> = { daily: "1D", monthly: "1M", quarterly: "1Q", annual: "vs prior year:", decision: "vs prior decision:" };

/** The label of the first change for a registry frequency. */
export function priorLabel(frequency: string): string {
  return PERIOD[periodOf(frequency)] ?? "Prior";
}

/** The sign a change is shown with, read from its text, so a change that rounds to zero is flat. */
export function signOf(text: string): Change["sign"] {
  if (text === "n/a") return null;
  if (text.startsWith("+")) return 1;
  return text.startsWith("-") || text.startsWith(MINUS) ? -1 : 0;
}

/** A signed value: 0.0006 → "+0.0006", a value that rounds to zero → "0.0000" (never "-0.0000"). */
export function signed(v: number, unit: string, digits: number): string {
  const t = formatValue(v, unit, digits);
  if (/^[-−]?0(\.0+)?\D*$/.test(t)) return t.replace(/^[-−]/, "");
  return `${v > 0 ? "+" : ""}${t}`;
}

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
  const ticker = def.derive === "price" ? def.base : null;
  const logo = ticker ? logoProfileOf(base?.row) : {};
  // an ETF's tile opens its company page for the owner (SPEC-0011 REQ-1118); that page's sources are owner-only, so a
  // viewer keeps the series chart
  const href = ticker && role === "owner" ? `/company/${encodeURIComponent(ticker)}` : `/series/${def.base}`;
  const empty = (note: string): Tile => ({
    key, title, ticker, logo, href, value: null, date: null, changes: [], spark: [], stale: false, note,
  });
  if (!base) return empty("Not in the registry");
  if (role === "viewer" && !base.shareable) return empty("This data is not available to viewers yet");

  const points = derive(def, data);
  if (points.length === 0) return empty("No data has been loaded yet");
  const latest = points[points.length - 1];
  const raw = base.points[base.points.length - 1];
  // lib/headline.ts: a derived percent change or a one-decimal headline changes in pp, a rate in bp, an index or an
  // exchange rate in its own unit; payrolls in thousands; an ETF in % of its price.
  const head =
    def.derive === "raw" ? headlineOf(def.base, base.row.units, base.row.unit_symbol) : { digits: 1, change: "pp" };
  const thousands = (v: number) => {
    const r = Math.round(v);
    return `${r > 0 ? "+" : ""}${trueMinus(r.toLocaleString("en-US"))}K`;
  };
  const show = (v: number) =>
    def.derive === "price" ? `$${formatValue(v, "")}`
    : def.derive === "2s10s" ? formatBp(Math.round(v * 100))
    : def.derive === "change" ? thousands(v)
    : formatValue(v, def.derive === "raw" ? base.row.unit_symbol : "%", head.digits);
  const delta = (v: number | null) =>
    v === null ? "n/a"
    : def.derive === "price" ? signed(v, "%", 2)
    : def.derive === "2s10s" ? formatBp(Math.round(v * 100))
    : def.derive === "change" ? thousands(v)
    : head.change === "pp" ? formatPp(v)
    : head.change === "bp" ? formatBp(Math.round(v * 100))
    : signed(v, "", head.digits);
  const c = def.derive === "price" ? percentChanges(points) : changes(points);
  const change = (label: string, v: number | null): Change => {
    const text = delta(v);
    return { label, ...(label === PERIOD.decision ? { short: "vs prior:" } : {}), text, sign: signOf(text) };
  };
  const cutoff = yearsBefore(latest.date, 1);
  const first = change(priorLabel(base.row.frequency), c.previous);
  // an ETF's 1D change in dollars and in percent (D-039, owner 2026-12-08): "+$1.23 (+0.45%)"
  if (def.derive === "price" && c.previous !== null && points.length > 1) {
    const dollars = signed(latest.value - points[points.length - 2].value, "", 2).replace(/^([+\-−]?)/, "$1$");
    first.text = withBracket(dollars, first.text); // "−$7.86 (−1.11%)": the sign before the dollar, a space before the bracket
  }
  return {
    key,
    title,
    ticker,
    logo,
    href,
    value: show(latest.value),
    date: formatPeriod(latest.date, base.row.frequency),
    changes: [first, change("1Y", c.oneYear)],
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

// The key numbers of the Overview's collapsible blocks (SPEC-0016 REQ-1632): the same figures, built by the same
// buildTile, as the full pages show (US Economy's strip, Georgia's tiles), so a number on the Overview is the number on
// the page it links to.
export const US_KEY_TILES: TileDef[] = [
  { base: "CPIAUCSL", derive: "yoy", suffix: "YoY" },
  { base: "DFF", derive: "raw" },
  { base: "UNRATE", derive: "raw" },
  { base: "PAYEMS", derive: "change", suffix: "monthly change" },
];
export const GEORGIA_KEY_TILES: TileDef[] = [
  { base: "NBGPOLICYRATE", derive: "raw" },
  { base: "NBGGELUSD", derive: "raw" },
  { base: "GEOSTATCPIYOY", derive: "raw" },
  { base: "GEOSTATUNEMP", derive: "raw" },
];

/** The windows the Georgia page reads for these four series (app/markets/georgia/page.tsx), so the numbers match. */
export function georgiaKeyWindows(today: string, monthsBefore: (d: string, n: number) => string): { ids: string[]; since: string }[] {
  return [
    { ids: ["NBGPOLICYRATE", "GEOSTATCPIYOY"], since: monthsBefore(today, 12 * 12) },
    { ids: ["NBGGELUSD"], since: monthsBefore(today, 14) },
    { ids: ["GEOSTATUNEMP"], since: monthsBefore(today, 12 * 3) },
  ];
}

/** The Overview's tile groups as the page shows them: every tile built by `buildTile`; an ETF tile without data is
 *  left out, not shown empty (owner, 2026-11-29), and a group left with no tile is dropped. The Overview page and the
 *  home page's markets block (lib/today.ts, SPEC-0016 REQ-1631) both read their tiles from here. */
export function tileGroups(
  data: Map<string, SeriesData>,
  role: "owner" | "viewer",
  now: Date,
  groups: readonly { title: string; tiles: TileDef[] }[] = TILE_GROUPS,
): { title: string; tiles: Tile[] }[] {
  return groups.map((g) => ({
    title: g.title,
    tiles: g.tiles
      .map((def) => ({ def, tile: buildTile(def, data, role, now) }))
      .filter(({ def, tile }) => def.derive !== "price" || tile.value !== null)
      .map(({ tile }) => tile),
  })).filter((g) => g.tiles.length > 0);
}

/** How far back the Overview reads its daily series (a tile's 1Y change and its sparkline need a year and a little). */
export const DAILY_WINDOW_DAYS = 400;

/** The date `days` before `now`, "YYYY-MM-DD" (UTC) — the first observation date of a read. */
export function daysBefore(now: Date, days: number): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
}
