// The United States' entry (SPEC-0017 REQ-1704): what the US Economy tab of Markets showed before the move (SPEC-0002 REQ-106) — the four key
// figures, inflation against the Fed funds rate over 10 years, monthly payroll change with the unemployment rate over
// 5 years, and FRED's notice. No news list and nothing for "More for this country" (REQ-1705).
import { US_KEY_TILES } from "@/lib/overview";
import type { Country } from "./countries";

const IDS = ["CPIAUCSL", "CPILFESL", "DFF", "PAYEMS", "UNRATE"];
const KEY = US_KEY_TILES.map((def) => ({ kind: "series" as const, ...def }));

export const UNITED_STATES: Country = {
  slug: "united-states",
  name: "United States",
  heading: "US Economy",
  description: "Inflation against the policy rate, and the labour market.",
  mark: "us-economy",
  reads: [{ ids: IDS, months: 12 * 11 + 1 }],
  // SPEC-0018 REQ-1802: the four it showed before — CPI year on year, Fed funds rate, unemployment rate, payrolls
  // monthly change
  keyFigures: { label: "US Economy key figures", look: "figures", tiles: KEY },
  indicators: [
    {
      label: "US Economy key figures",
      look: "figures",
      tiles: KEY,
      charts: [
        {
          kind: "lines",
          label: "Inflation and the Fed funds rate",
          title: "Inflation vs the Fed funds rate",
          testId: "inflation-chart",
          from: { months: 12 * 10 },
          unitSymbol: "%",
          caption: [
            { title: "CPIAUCSL" }, " and ", { title: "CPILFESL" }, ", year-on-year %; ", { title: "DFF" },
            ", monthly average. 10 years. Latest: CPI ", { plotted: "cpi" }, ", Fed funds ", { latest: "DFF" }, ".",
          ],
          lines: [
            { key: "cpi", series: "CPIAUCSL", transform: "yoy", name: "CPI YoY", color: "var(--chart-1)", digits: 1 },
            { key: "core", series: "CPILFESL", transform: "yoy", name: "Core CPI YoY", color: "var(--chart-2)", digits: 1 },
            { key: "ff", series: "DFF", transform: "monthly-average", name: "Fed funds", color: "var(--chart-3)", dashed: true },
          ],
        },
        {
          kind: "bars-line",
          label: "Payrolls and unemployment",
          title: "Payrolls and unemployment",
          testId: "labour-chart",
          from: { months: 12 * 5 },
          caption: [{ title: "PAYEMS" }, ", change on the month in thousands; ", { title: "UNRATE" }, ", %. 5 years. Latest: ", { latest: "PAYEMS" }, "."],
          bars: { key: "jobs", series: "PAYEMS", transform: "difference", name: "Payrolls change", unitSymbol: "K", color: "var(--bar-fill)" },
          line: { key: "unrate", series: "UNRATE", transform: "raw", name: "Unemployment rate", unitSymbol: "%", color: "var(--chart-2)", digits: 1 },
        },
      ],
    },
  ],
  more: [],
  news: null,
  credits: { series: IDS, fred: true },
};
