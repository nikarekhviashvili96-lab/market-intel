// The five countries of the group "emerging-markets" (SPEC-0018 step B, PLAN-0010 T6). They have the same sources but
// for the central bank, so one small builder makes the five entries and they cannot drift apart; the template reads an
// entry and nothing else. The series are in the migration 20261225000400 (the dram's rate in 20261226002300); facts and terms:
// docs/domain/economy-central-asia-caucasus-sources.md.
import type { CaptionPart, ChartSpec, Country, CountryCode, GroupSpec, KeyTileSpec } from "./countries";

type Rate = { series: string; bank: string; currency: string; digits: number };
/** `iso`: the country's three letters in the ids of its IMF and World Bank series. `code`: its two letters on the stored
 *  headlines. `rate`: null while the central bank's rate is not stored — the page then has two key figures, and is not
 *  listed (lib/economy/listed.ts). */
type Source = { slug: string; name: string; iso: string; code: CountryCode; rate: Rate | null };

const MONTHLY_YEARS = 10;
const ANNUAL_YEARS = 12;
const RATE_MONTHS = 14;
/** The key of a history chart's one line. */
const DRAWN = "value";

type History = { testId: string; title: string; series: string; months: number; unitSymbol: string; digits: number; about: CaptionPart[] };
/** One key figure's history, alone on its chart. */
const history = ({ testId, title, series, months, unitSymbol, digits, about }: History): ChartSpec => ({
  kind: "lines",
  label: `${title}, history`,
  title,
  testId,
  from: { months },
  unitSymbol,
  caption: [{ title: series }, ". ", ...about, ". Latest: ", { latest: series }, "."],
  lines: [{ key: DRAWN, series, transform: "raw", name: title, color: "var(--line-a)", digits }],
});

const figure = (base: string): KeyTileSpec => ({ kind: "series", base, derive: "raw" });
const rateFigure = ({ series, digits }: Rate): KeyTileSpec => ({ kind: "series", base: series, derive: "raw", digits });
const group = (label: string, tiles: GroupSpec["tiles"], charts: ChartSpec[]): GroupSpec => ({ label, title: label, look: "tiles", tiles, charts });

function entryOf({ slug, name, iso, code, rate }: Source): Country {
  const [cpi, growth, jobs, growthAhead, cpiAhead] = ["IMFCPIYOY", "WBGDPGROWTH", "WBUNEMP", "IMFWEOGDPF", "IMFWEOCPIF"].map((family) => family + iso);
  const imf = history({ testId: "inflation-history", title: "Inflation", series: cpi, months: 12 * MONTHLY_YEARS, unitSymbol: "%", digits: 1, about: ["Percent change from a year earlier; ", { spanDrawn: DRAWN }] });
  const worldBank = history({ testId: "growth-history", title: "Real GDP growth", series: growth, months: 12 * ANNUAL_YEARS, unitSymbol: "%", digits: 1, about: ["Percent change from the year before; ", { spanDrawn: DRAWN }] });
  return {
    slug,
    name,
    heading: name,
    description: `${name}'s inflation, economic growth, currency and unemployment, with the IMF's forecasts.`,
    mark: "overview",
    group: "emerging-markets",
    frequency: true,
    leaveOut: true,
    reads: [
      { ids: [cpi], months: 12 * MONTHLY_YEARS },
      { ids: [growth, jobs, growthAhead, cpiAhead], months: 12 * ANNUAL_YEARS },
      ...(rate ? [{ ids: [rate.series], months: RATE_MONTHS }] : []),
    ],
    // SPEC-0018 REQ-1804: inflation, GDP growth, the currency per US dollar; the policy rate joins in step B2
    keyFigures: {
      label: `${name} key figures`,
      look: "tiles",
      tiles: [figure(cpi), figure(growth), ...(rate ? [rateFigure(rate)] : [])],
    },
    // SPEC-0018 §9a: no policy rate is drawn here yet, so the main chart is the first key figure's history; the
    // exchange rate stays a key figure, so there is no exchange-rate card and the next cards stand beside the chart
    mainChart: imf.testId,
    indicators: [
      group("International Monetary Fund", [figure(cpi)], [imf]),
      group("World Bank", [figure(growth), figure(jobs)], [worldBank]),
      ...(rate
        ? [
            group(rate.bank, [rateFigure(rate)], [
              history({ testId: "rate-history", title: `${rate.currency} per US dollar`, series: rate.series, months: RATE_MONTHS, unitSymbol: "", digits: rate.digits, about: ["Official rate. Since ", { firstDrawn: DRAWN }] }),
            ]),
          ]
        : []),
    ],
    more: [group("IMF forecasts", [growthAhead, cpiAhead].flatMap((base) => ([0, 1] as const).map((ahead) => ({ kind: "forecast" as const, base, ahead }))), [])],
    news: { country: code, shown: 8, label: `${name} news` }, // SPEC-0018 REQ-1809: the newest 8
    credits: { series: [cpi, growth, jobs, growthAhead, cpiAhead, ...(rate ? [rate.series] : [])], fred: false },
  };
}

const SOURCES: Source[] = [
  { slug: "kazakhstan", name: "Kazakhstan", iso: "KAZ", code: "kz", rate: { series: "NBKKZTUSD", bank: "National Bank of Kazakhstan", currency: "Tenge", digits: 2 } },
  { slug: "uzbekistan", name: "Uzbekistan", iso: "UZB", code: "uz", rate: { series: "CBUUZSUSD", bank: "Central Bank of Uzbekistan", currency: "Soum", digits: 2 } },
  { slug: "kyrgyzstan", name: "Kyrgyzstan", iso: "KGZ", code: "kg", rate: { series: "NBKRKGSUSD", bank: "National Bank of the Kyrgyz Republic", currency: "Som", digits: 4 } },
  { slug: "armenia", name: "Armenia", iso: "ARM", code: "am", rate: { series: "CBAAMDUSD", bank: "Central Bank of Armenia", currency: "Dram", digits: 2 } }, // the migration 20261226002300 (D-144)
  { slug: "azerbaijan", name: "Azerbaijan", iso: "AZE", code: "az", rate: { series: "CBARAZNUSD", bank: "Central Bank of Azerbaijan", currency: "Manat", digits: 4 } },
];

/** In the order of the country row (SPEC-0018 REQ-1803). */
export const EMERGING_MARKETS: readonly Country[] = SOURCES.map(entryOf);
