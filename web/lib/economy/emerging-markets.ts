// The five countries of the group "emerging-markets" (SPEC-0018 step B, PLAN-0010 T6). They have the same sources but
// for the central bank, so one small builder makes the five entries and they cannot drift apart; the template reads an
// entry and nothing else. The series are in the migration 20261225000400 (the dram's rate in 20261226002300); facts and terms:
// docs/domain/economy-central-asia-caucasus-sources.md.
import type { CaptionPart, ChartSpec, Country, CountryCode, GroupSpec, KeyTileSpec, PolicyRateSpec } from "./countries";

type Rate = { series: string; bank: string; currency: string; digits: number };
/** `iso`: the country's three letters in the ids of its IMF and World Bank series. `code`: its two letters on the stored
 *  headlines. `rate`: null while the central bank's rate is not stored — the page then has two key figures, and is not
 *  listed (lib/economy/listed.ts). */
/** `policy`: the policy rate read from the central bank's own page (SPEC-0018 REQ-1820, step B2): its series, that
 *  page's own source, and whether the page gives the day the rate is in force from (P2, P3, P5) or none (P1, P4). */
type Policy = { series: string; source: string; dated: PolicyRateSpec["dated"] };
type Source = { slug: string; name: string; iso: string; code: CountryCode; rate: Rate | null; policy: Policy };

const MONTHLY_YEARS = 10;
const ANNUAL_YEARS = 12;
const RATE_MONTHS = 14;
/** The fixed day the yearly figures and the policy rate are read from, and the policy rate is charted from: not a
 *  moving window, so a rate unchanged for years does not vanish (PLAN-0012 T5). The yearly figures share this read —
 *  they were read from 12 years back, which reached this same day while the plan was built; their chart still starts
 *  12 years back. */
const FIXED_DAY = "2015-01-01";
/** The key of a history chart's one line. */
const DRAWN = "value";

type History = { testId: string; title: string; series: string; unitSymbol: string; digits: number; about: CaptionPart[]; step?: true } & ({ months: number } | { since: string });
/** One key figure's history, alone on its chart. */
const history = ({ testId, title, series, unitSymbol, digits, about, step, ...from }: History): ChartSpec => ({
  kind: "lines",
  label: `${title}, history`,
  title,
  testId,
  from,
  unitSymbol,
  caption: [{ title: series }, ". ", ...about, ". Latest: ", { latest: series }, "."],
  lines: [{ key: DRAWN, series, transform: "raw", name: title, color: "var(--line-a)", digits, ...(step ? { step } : {}) }],
});

const figure = (base: string): KeyTileSpec => ({ kind: "series", base, derive: "raw" });
const rateFigure = ({ series, digits }: Rate): KeyTileSpec => ({ kind: "series", base: series, derive: "raw", digits });
const group = (label: string, tiles: GroupSpec["tiles"], charts: ChartSpec[]): GroupSpec => ({ label, title: label, look: "tiles", tiles, charts });

function entryOf({ slug, name, iso, code, rate, policy }: Source): Country {
  const policyFigure: PolicyRateSpec = { kind: "policy-rate", base: policy.series, source: policy.source, dated: policy.dated };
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
      // the policy rate rides in this read, for the owner alone: no read more than before, and none at all for a viewer
      { ids: [growth, jobs, growthAhead, cpiAhead], owner: [policy.series], since: FIXED_DAY },
      ...(rate ? [{ ids: [rate.series], months: RATE_MONTHS }] : []),
    ],
    // SPEC-0018 REQ-1804: inflation, GDP growth, the currency per US dollar, and — step B2, the owner's alone — the
    // policy rate as the fourth
    keyFigures: {
      label: `${name} key figures`,
      look: "tiles",
      tiles: [figure(cpi), figure(growth), ...(rate ? [rateFigure(rate)] : []), policyFigure],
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
      // the policy rate's history stands open in the page's data (PLAN-0012, deviations of 2026-12-25), each change a step
      group("Policy rate", [policyFigure], [
        history({ testId: "policy-history", title: "Policy rate", series: policy.series, since: FIXED_DAY, unitSymbol: "%", digits: 2, step: true, about: ["The rate after each stored change, since ", { firstDrawn: DRAWN }] }),
      ]),
    ],
    more:[group("IMF forecasts", [growthAhead, cpiAhead].flatMap((base) => ([0, 1] as const).map((ahead) => ({ kind: "forecast" as const, base, ahead }))), [])],
    news: { country: code, shown: 8, label: `${name} news` }, // SPEC-0018 REQ-1809: the newest 8
    credits: { series: [cpi, growth, jobs, growthAhead, cpiAhead, ...(rate ? [rate.series] : []), policy.series], fred: false },
  };
}

// The policy rates: the series and sources of the migration 20261225001000; which pages give an "in force from" date is
// SPEC-0018 REQ-1820 (P2, P3, P5 do; P1 and P4 give none).
const SOURCES: Source[] = [
  { slug: "kazakhstan", name: "Kazakhstan", iso: "KAZ", code: "kz", rate: { series: "NBKKZTUSD", bank: "National Bank of Kazakhstan", currency: "Tenge", digits: 2 }, policy: { series: "NBKPOLICYRATE", source: "nbkpolicy", dated: "read" } },
  { slug: "uzbekistan", name: "Uzbekistan", iso: "UZB", code: "uz", rate: { series: "CBUUZSUSD", bank: "Central Bank of Uzbekistan", currency: "Soum", digits: 2 }, policy: { series: "CBUPOLICYRATE", source: "cbupolicy", dated: "in force from" } },
  { slug: "kyrgyzstan", name: "Kyrgyzstan", iso: "KGZ", code: "kg", rate: { series: "NBKRKGSUSD", bank: "National Bank of the Kyrgyz Republic", currency: "Som", digits: 4 }, policy: { series: "NBKRPOLICYRATE", source: "nbkrpolicy", dated: "in force from" } },
  { slug: "armenia", name: "Armenia", iso: "ARM", code: "am", rate: { series: "CBAAMDUSD", bank: "Central Bank of Armenia", currency: "Dram", digits: 2 }, policy: { series: "CBAPOLICYRATE", source: "cbapolicy", dated: "read" } }, // the migration 20261226002300 (D-144)
  { slug: "azerbaijan", name: "Azerbaijan", iso: "AZE", code: "az", rate: { series: "CBARAZNUSD", bank: "Central Bank of Azerbaijan", currency: "Manat", digits: 4 }, policy: { series: "CBARPOLICYRATE", source: "cbarpolicy", dated: "in force from" } },
];

/** In the order of the country row (SPEC-0018 REQ-1803). */
export const EMERGING_MARKETS: readonly Country[] = SOURCES.map(entryOf);
