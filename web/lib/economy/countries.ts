// The Economy section's countries (SPEC-0017 REQ-1703): one entry per country, and the one page
// app/economy/[country]/page.tsx draws every country from its entry. An entry is data only — which stored series are
// tiles and charts, which stored news is shown — and says nothing about the order of the page, which is the template's. A
// tile or a line names a KIND (code that already exists and knows no country); adding a country means adding an entry here, not page code.
// Whether this list should become a table is asked when phase 2 adds countries (intent §5), not here.
import type { SignalSection } from "@/app/components/SignalMark";
import type { CategoryName, Region } from "@/lib/news-category";
import type { TileDef } from "@/lib/overview";
import type { PORTFOLIOS } from "@/lib/pension";
import { EMERGING_MARKETS } from "./emerging-markets";
import { EURO_AREA } from "./euro-area";
import { GEORGIA } from "./georgia";
import { JAPAN } from "./japan";
import { UNITED_KINGDOM } from "./united-kingdom";
import { UNITED_STATES } from "./united-states";

/** A tile: a registry series (lib/overview.ts buildTile), or one of the fund tiles of lib/pension.ts. These can stand in
 *  the key line; a forecast cannot. */
/** A policy rate read from a central bank's own page (SPEC-0018 REQ-1820): the owner's alone. `source`: that page's
 *  own source, whose newest successful run is the last accepted read. `dated`: what the figure's date is — the day the
 *  rate is "in force from" where the page gives it, else the day it was last "read" (lib/economy/policy-rate.ts). */
export type PolicyRateSpec = { kind: "policy-rate"; base: string; source: string; dated: "in force from" | "read" };

export type KeyTileSpec =
  | ({ kind: "series" } & TileDef)
  | PolicyRateSpec
  | { kind: "fund-net-assets" }
  | { kind: "fund-portfolio-return"; portfolio: (typeof PORTFOLIOS)[number]["id"] }
  | { kind: "fund-participants" };
/** `forecast`: one year's value of a series of forecasts, labelled as one: this calendar year's (`ahead` 0) or the next. */
export type TileSpec = KeyTileSpec | { kind: "forecast"; base: string; ahead: 0 | 1 };

/** What is drawn of a series (lib/transforms.ts, lib/pension.ts): as stored; its change on a year in %; its average
 *  per month; its change on the period before; the last point of each week; or the value in force at each month's
 *  end, up to the newest month of another series. */
export type Transform = "raw" | "yoy" | "monthly-average" | "difference" | "weekly" | { step: "monthly"; until: string };

export type LineSpec = {
  key: string;
  series: string;
  transform: Transform;
  name: string;
  color: string;
  dashed?: boolean;
  step?: boolean;
  digits?: number;
};

/** A caption is plain text and facts read from the data: a series' registry title; the period of its newest value;
 *  the newest month a line of this chart draws; the date of its newest value; the newest date among several series; the
 *  date of the first value a line of this chart draws; how long a time the line covers ("10 years", "7 months"). */
export type CaptionPart =
  | string
  | { title: string }
  | { latest: string }
  | { plotted: string }
  | { lastDate: string }
  | { newestDate: readonly string[] }
  | { firstDrawn: string }
  | { spanDrawn: string };

export type ChartSpec = {
  /** the chart's name for a screen reader, and for the browser checks */
  label: string;
  title: string;
  testId: string;
  caption: CaptionPart[];
  /** how far back the chart starts: so many months before today, or a fixed day */
  from: { months: number } | { since: string };
} & (
  | { kind: "lines"; unitSymbol: string; lines: LineSpec[] }
  | { kind: "bars-line"; bars: LineSpec & { unitSymbol: string }; line: LineSpec & { unitSymbol: string } }
);

/** A group of tiles with its charts. `look`: full tiles under a heading, or the short row of key figures. */
export type GroupSpec = { label: string; title?: string; look: "tiles" | "figures"; tiles: TileSpec[]; charts: ChartSpec[] };

/** The countries the feeds run assigns headlines to (ingest/country_news.py; the check of markets.feed_items). */
export type CountryCode = "kz" | "uz" | "kg" | "am" | "az";

/** The stored news a country shows, of the last 30 days (SPEC-0018 REQ-1809), `shown` at most; `label` names the block.
 *  Either a region of lib/news-regions.ts (its sources and credit line): how many of the newest are read, and the
 *  existing topic filter (lib/news-category.ts) applied after the read, `only` some of its topics where the entry says
 *  so. Or the headlines the feeds run stored for one `country` (lib/load-country-news.ts), with no filter here. */
export type NewsSpec =
  | { region: Region; topics: Region; only?: readonly CategoryName[]; read: number; shown: number; label: string; heading: string; all: string }
  | { country: CountryCode; shown: number; label: string };

/** The groups of countries that share one tab: the address's last part (/economy/<group>) and the tab's name. */
export const GROUP_NAMES = { "emerging-markets": "Emerging Markets" } as const;
export type CountryGroup = keyof typeof GROUP_NAMES;

export type Country = {
  /** the address: /economy/<slug> */
  slug: string;
  /** the tab's label */
  name: string;
  /** the page's title and description line */
  heading: string;
  description: string;
  /** the lit cell of the mark beside the title */
  mark: SignalSection;
  /** the group the country belongs to: its page is there only for a reader who sees at least three of its key figures
   *  (lib/economy/listed.ts), and it has no tab of its own. Without it: a tab of its own, always there. */
  group?: CountryGroup;
  /** the page is the owner's alone (SPEC-0024 REQ-2405): for anyone else its address is "not found", asked on the
   *  server before the page's frame is sent (app/economy/[country]/page.tsx); its tab is the owner's in lib/menu.json */
  ownerOnly?: true;
  /** a figure's period is followed by its frequency: "Nov 2026, monthly" */
  frequency?: true;
  /** a figure that is not stored, or that the reader may not see, is left out whole: tile, chart and credit line;
   *  without it the place stays, with a note */
  leaveOut?: true;
  /** the page's one read of series, window by window: the same windows as before the move, so what is kept between
   *  requests (lib/cached.ts) is shared with every other page that asks for them. `owner`: series of the same window
   *  that are asked for only when the reader is the owner (a policy rate: SPEC-0018 REQ-1820) — a viewer's read does
   *  not name them at all */
  reads: ({ ids: string[]; owner?: string[] } & ({ months: number } | { since: string }))[];
  /** The key line at the top of the page (SPEC-0018 REQ-1801, REQ-1802): an ordered list of candidates, each a tile that one of
   *  the groups below also names; the line shows the first KEY_LINE of them, and a figure drawn there is not drawn a
   *  second time in its group. `look`: full tiles, or the short row of key figures — as the page drew them before. */
  keyFigures: { label: string; look: "tiles" | "figures"; tiles: KeyTileSpec[] };
  /** The chart that stands two thirds wide in the page's second row (the owner's order of 2026-12-26: "Row 2: the main
   *  chart two thirds"): the `testId` of one of the charts the groups below name (SPEC-0018 §9a "The main chart": the
   *  entry names it). */
  mainChart: string;
  /** The card beside the main chart: "exchange rates in one card one third". Each is an exchange rate by being listed
   *  here — it shows four decimals unless it says otherwise, whatever the words of its unit — and is not drawn a second
   *  time in its group. A rate that is not in the page's data is left out. Without the field (a country whose exchange
   *  rate is a key figure, or that has none) the next cards of its data stand there (SPEC-0018 §9a). */
  exchangeRates?: { label: string; tiles: (KeyTileSpec & { kind: "series" })[] };
  /** The page's data, every group open on it: `indicators`, then `more`. Where the data, the news and the other blocks
   *  stand is the template's (app/economy/CountryView.tsx), the same for every country; an entry has no say in it. */
  indicators: GroupSpec[];
  /** the groups only this country has, drawn after the others; may be empty */
  more: GroupSpec[];
  news: NewsSpec | null;
  /** whose credit lines the footer shows, and whether FRED's notice belongs under them */
  credits: { series: string[]; fred: boolean };
};

/** How many of an entry's key-figure candidates the key line shows (SPEC-0018 REQ-1801: "the first four"). */
export const KEY_LINE = 4;

/** In the order of the country row (the owner's order of 2026-12-26: "Georgia, United States, Euro area, United
 *  Kingdom, Japan, Emerging Markets"), then each group's countries in the order of its row. */
export const COUNTRIES: readonly Country[] = [GEORGIA, UNITED_STATES, EURO_AREA, UNITED_KINGDOM, JAPAN, ...EMERGING_MARKETS];

/** The Economy section's tabs and Today's quick links: [address, name] of every country outside a group, in the list's
 *  order; the menu's list (lib/menu.json) names the same. */
export const COUNTRY_TABS: readonly (readonly [string, string])[] = COUNTRIES.filter((c) => !c.group).map((c) => [`/economy/${c.slug}`, c.name] as const);

/** The entry an address names; anything that is not in the list has none. */
export function countryOf(slug: string, countries: readonly Country[] = COUNTRIES): Country | undefined {
  return countries.find((c) => c.slug === slug);
}
