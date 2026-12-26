// The home page "Today" (SPEC-0016 REQ-1631): what each block picks out of what the source pages' own functions
// return. Nothing here computes a number — every figure is built by the page it links to (lib/overview.ts buildTile,
// lib/portfolio-summary.ts usdSummary, the stored digest, lib/radar-query.ts applyRadar); these helpers only choose
// and order. Tested in web/tests/today.test.ts.
import { trueMinus } from "./format";
import { HEADLINES_CREDIT } from "./registry";
import { SECTION_KEYS, SECTION_TITLE, type Digest, type SectionKey } from "./load-digest";
import type { Instrument } from "./load-portfolio";
import { TILE_GROUPS, type Tile, type TileDef } from "./overview";

const TBILISI = "Asia/Tbilisi";

/** The calendar day in Tbilisi of a moment: "2026-12-14". */
export function tbilisiDay(when: Date | string): string {
  // en-CA writes a date as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: TBILISI, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(when));
}

/** "Monday, December 14" in Tbilisi — the line under the page's title. */
export function tbilisiLongDate(now: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: TBILISI, weekday: "long", month: "long", day: "numeric" }).format(now);
}

// ---------------------------------------------------------------- the head

const CITIES = [["Tbilisi", TBILISI], ["London", "Europe/London"], ["New York", "America/New_York"]] as const;

/** The time in the three cities at one moment, "18:42" (SPEC-0023 REQ-2302). */
export function cityTimes(now: Date): { city: string; time: string }[] {
  return CITIES.map(([city, timeZone]) => ({
    city,
    time: new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now),
  }));
}

// ---------------------------------------------------------------- digest

/** `cites`: the link of the headline the point names as its cause, or null. */
export type DigestPoint = { section: SectionKey; title: string; text: string; cites: string | null };

/** The digest's four short points (SPEC-0023 REQ-2307), in the digest's own order, each with the short text the
 *  Overview's digest card shows — as that card shows it, a hyphen before a number as the minus sign (DESIGN.md
 *  "Figures"). */
export function digestPoints(digest: Digest): DigestPoint[] {
  const { sections, engine } = digest.body;
  return SECTION_KEYS.map((section) => {
    const { text, cause_id } = sections[section];
    const cites = cause_id && Object.hasOwn(engine.causes ?? {}, cause_id) ? engine.causes[cause_id].link : null;
    return { section, title: SECTION_TITLE[section], text: trueMinus(text), cites };
  });
}

/** The digest's headline as the Overview's digest card shows it: the stored words, the minus sign for a hyphen sign. */
export function digestHeadline(digest: Digest): string {
  return trueMinus(digest.body.headline);
}

/** Was this digest written today, Tbilisi time? Otherwise the block says there is none yet today. */
export function writtenToday(digest: Digest, now: Date): boolean {
  return tbilisiDay(digest.createdAt) === tbilisiDay(now);
}

// ---------------------------------------------------------------- markets

export const MARKET_TILES = 5;
/** The Overview's first group — the markets. */
export const MARKETS_GROUP: { title: string; tiles: TileDef[] } = TILE_GROUPS[0];
/** The series the markets block reads: the whole group's, so the first five are the Overview's first five. */
export const MARKET_IDS: string[] = [...new Set(MARKETS_GROUP.tiles.map((t) => t.base))];

/** Five markets: the first five tiles of the Overview's Markets group, as `tileGroups` built them. */
export function marketTiles(groups: readonly { title: string; tiles: Tile[] }[]): Tile[] {
  return (groups.find((g) => g.title === MARKETS_GROUP.title)?.tiles ?? []).slice(0, MARKET_TILES);
}

// ---------------------------------------------------------------- radar

/** The Radar's newest items, whatever their day (SPEC-0023 §10 A10). */
export const RADAR_SHOWN = 3;
/** How many are read: a few more, should the Radar's own rules leave one out. */
export const RADAR_READ = 12;

/** The calendar day before a "YYYY-MM-DD" day. */
export function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/** The items published today or yesterday, Tbilisi time, in the order given (the Radar's: newest first). No page uses
 *  it since the block shows the newest items whatever their day; kept with its tests (PLAN-0008, deviations). */
export function publishedLately<T extends { published_at: string }>(items: readonly T[], now: Date): T[] {
  const today = tbilisiDay(now);
  const days = new Set([today, dayBefore(today)]);
  return items.filter((it) => days.has(tbilisiDay(it.published_at)));
}

// ---------------------------------------------------------------- portfolio

/**
 * The portfolio whose day change Today shows (owner, 2026-12-20 — PLAN-0003 T24): the one flagged "Show on Today",
 * or none. The database keeps at most one flagged per account; should a list ever hold two, the first is taken.
 * With none flagged there is no portfolio block — never the first portfolio as a stand-in.
 */
export function todayPortfolio<T extends { showOnToday: boolean }>(portfolios: readonly T[]): T | null {
  return portfolios.find((p) => p.showOnToday) ?? null;
}

/** The block reads this many days of closes — the day change needs each holding's last two. */
export const RECENT_CLOSES_DAYS = 45;

/** The holdings whose recent window holds fewer than two closes (a ticker that has not traded lately, or a new one):
 *  their closes are read over the Portfolios page's full window instead, so the day change is the page's own. */
export function needOlderCloses(symbols: readonly string[], instruments: ReadonlyMap<string, Pick<Instrument, "points">>): string[] {
  return symbols.filter((s) => (instruments.get(s)?.points.length ?? 0) < 2);
}

/** Today's line of sources: each credit once, in the order given, and the headlines' source last when a stored
 *  headline or a story's picture is on this reader's page (the Overview's footer names it under the same condition). */
export function todayCredits(credits: readonly string[], headlineShown: boolean): string[] {
  return [...new Set([...credits, ...(headlineShown ? [HEADLINES_CREDIT] : [])].filter(Boolean))];
}
