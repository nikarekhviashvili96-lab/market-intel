// The entries of the Euro area, the United Kingdom and Japan (SPEC-0024, PLAN-0015 T2) are built here, so that the
// three cannot drift apart; each country's own file names its series and nothing else. The page is the country
// template of the owner's order of 2026-12-26 ("New design for the whole site", COUNTRY PAGES), which outranks the
// spec's older page: row 1 the four key figures of SPEC-0024 REQ-2402 — inflation, the interest rate, the unemployment
// rate, real GDP growth on a year; row 2 the chart of REQ-2403, inflation against the interest rate over 10 years, with
// the currency against the US dollar in the exchange-rate card beside it ("a figure appears once on a page", so the
// rate is no key figure); then what is left of REQ-2403 (core inflation, or the 10-year yield) in a card.
// The series are in the migrations 20261226001500, 20261226001600 and 20261226001700; facts and terms:
// docs/domain/fred.md. The pages are the owner's only (REQ-2405).
import type { Country, KeyTileSpec, LineSpec, Transform } from "./countries";

type Series = KeyTileSpec & { kind: "series" };

export type AdvancedEconomy = {
  slug: string;
  name: string;
  /** inflation on a year: the figure, and how its line is drawn from the same series */
  inflation: { tile: Series; transform: Transform };
  /** the interest rate, labelled as what it is by its registry title; `average`: daily values, drawn as each month's
   *  average. `name`: the line's name on the chart */
  rate: { tile: Series; name: string; average: boolean };
  unemployment: Series;
  growth: Series;
  /** the currency against the US dollar; `digits` where four decimals are not how it is quoted */
  currency: Series;
  /** core inflation (drawn on the chart too) or the 10-year government yield */
  other: { tile: Series; line?: { name: string; transform: Transform } };
};

const CHART_YEARS = 10;
/** a change on a year needs the year before the chart starts, and one month of margin */
const CHART_MONTHS = 12 * (CHART_YEARS + 1) + 1;
/** a figure with its change on a year and its 1-year line: quarterly and monthly values */
const FIGURE_MONTHS = 12 * 3;
const DAILY_MONTHS = 14;
export const MAIN_CHART = "inflation-rate-chart";
const PRICES = "Inflation and interest rates";

/** A percentage its publisher gives to one decimal (an unemployment rate), read as stored. */
export const oneDecimal = (base: string): Series => ({ kind: "series", base, derive: "raw", oneDecimal: true });
export const stored = (base: string, digits?: number): Series => ({ kind: "series", base, derive: "raw", ...(digits === undefined ? {} : { digits }) });
/** The change on a year of a stored level or index, in %. */
export const onYear = (base: string): Series => ({ kind: "series", base, derive: "yoy", suffix: "YoY" });

export function advancedEconomy({ slug, name, inflation, rate, unemployment, growth, currency, other }: AdvancedEconomy): Country {
  const charted = [inflation.tile.base, rate.tile.base, ...(other.line ? [other.tile.base] : [])];
  // a monthly figure that is not charted (a 10-year yield) needs the long window too: its newest month can be two behind
  const figures = [unemployment.base, growth.base, ...(other.line ? [] : [other.tile.base])];
  const daily = [currency.base];
  const key = [inflation.tile, rate.tile, unemployment, growth];
  const lines: LineSpec[] = [
    { key: "inflation", series: inflation.tile.base, transform: inflation.transform, name: "Inflation YoY", color: "var(--line-a)", digits: 1 },
    ...(other.line ? [{ key: "other", series: other.tile.base, transform: other.line.transform, name: other.line.name, color: "var(--line-c)", digits: 1 }] : []),
    { key: "rate", series: rate.tile.base, transform: rate.average ? ("monthly-average" as const) : ("raw" as const), name: rate.name, color: "var(--line-b)", dashed: true },
  ];
  return {
    slug,
    name,
    heading: name,
    description: `${name}: inflation against the interest rate, unemployment, growth and the currency against the US dollar.`,
    mark: "overview",
    ownerOnly: true,
    leaveOut: true,
    reads: [
      { ids: charted, months: CHART_MONTHS },
      { ids: figures, months: FIGURE_MONTHS },
      { ids: daily, months: DAILY_MONTHS },
    ],
    keyFigures: { label: `${name} key figures`, look: "tiles", tiles: key },
    mainChart: MAIN_CHART,
    exchangeRates: { label: "Exchange rates", tiles: [currency] },
    indicators: [
      {
        label: PRICES,
        title: PRICES,
        look: "tiles",
        tiles: [inflation.tile, rate.tile, other.tile],
        charts: [
          {
            kind: "lines",
            label: "Inflation and the interest rate",
            title: "Inflation vs the interest rate",
            testId: MAIN_CHART,
            from: { months: 12 * CHART_YEARS },
            unitSymbol: "%",
            caption: [
              { title: inflation.tile.base }, inflation.transform === "yoy" ? ", year-on-year %; " : "; ",
              ...(other.line ? [{ title: other.tile.base }, ", year-on-year %; "] : []),
              { title: rate.tile.base }, rate.average ? ", monthly average" : "", `. ${CHART_YEARS} years. Latest: inflation `, { plotted: "inflation" },
              ", interest rate ", { latest: rate.tile.base }, ".",
            ],
            lines,
          },
        ],
      },
      { label: "Labour market and growth", title: "Labour market and growth", look: "tiles", tiles: [unemployment, growth], charts: [] },
    ],
    more: [],
    news: null, // SPEC-0024 §3: no country news for these three
    credits: { series: [...charted, ...figures, ...daily], fred: true },
  };
}
