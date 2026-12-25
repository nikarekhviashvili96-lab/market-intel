// Georgia's entry (SPEC-0017 REQ-1704): what the Georgia tab of Markets showed before the move (SPEC-0012 REQ-1208), in the owner's order of
// 2026-12-12 — the National Bank of Georgia's tiles, Geostat's tiles with inflation against the policy rate, and the
// five newest Georgia headlines of the four topics with the link to News → Georgia. The Pension Fund of Georgia was
// taken out on the owner's decision of 2026-12-25 (D-096; lib/retired-series.ts).
import { GEORGIA_TOPICS_NOTE } from "@/lib/news-category";
import type { Country } from "./countries";

export const GEORGIA: Country = {
  slug: "georgia",
  name: "Georgia",
  heading: "Georgia",
  description: `The National Bank of Georgia's rates, Geostat's economy figures and the latest Georgia news. The news here ${GEORGIA_TOPICS_NOTE.replace("Shows", "shows")}`,
  mark: "georgia",
  reads: [
    // the policy rate from well before the chart starts, so its first month carries the rate then in force
    { ids: ["NBGPOLICYRATE", "GEOSTATCPIYOY"], months: 12 * 12 },
    { ids: ["NBGGELUSD", "NBGGELEUR"], months: 14 },
    { ids: ["GEOSTATUNEMP", "GEOSTATGDPYOY"], months: 12 * 3 },
  ],
  // SPEC-0018 REQ-1802: policy rate, CPI, GDP, GEL/USD. The fifth candidate (Geostat's unemployment rate) is part A3,
  // postponed, and is not in the list.
  keyFigures: {
    label: "Georgia key figures",
    look: "tiles",
    tiles: [
      { kind: "series", base: "NBGPOLICYRATE", derive: "raw" },
      { kind: "series", base: "GEOSTATCPIYOY", derive: "raw" },
      { kind: "series", base: "GEOSTATGDPYOY", derive: "raw" },
      { kind: "series", base: "NBGGELUSD", derive: "raw" },
    ],
  },
  indicators: [
    {
      label: "National Bank of Georgia",
      title: "National Bank of Georgia",
      look: "tiles",
      tiles: [
        { kind: "series", base: "NBGPOLICYRATE", derive: "raw" },
        { kind: "series", base: "NBGGELUSD", derive: "raw" },
        { kind: "series", base: "NBGGELEUR", derive: "raw" },
      ],
      charts: [],
    },
    {
      label: "Geostat",
      title: "Geostat",
      look: "tiles",
      tiles: [
        { kind: "series", base: "GEOSTATCPIYOY", derive: "raw" },
        { kind: "series", base: "GEOSTATUNEMP", derive: "raw" },
        { kind: "series", base: "GEOSTATGDPYOY", derive: "raw" },
      ],
      charts: [
        {
          kind: "lines",
          label: "Inflation and the policy rate",
          title: "Inflation vs the policy rate",
          testId: "georgia-chart",
          from: { months: 12 * 10 },
          unitSymbol: "%",
          caption: [
            { title: "GEOSTATCPIYOY" }, ", %; ", { title: "NBGPOLICYRATE" },
            ", the rate in force at each month's end. 10 years. Latest: CPI ", { plotted: "cpi" }, ", policy rate decision ",
            { lastDate: "NBGPOLICYRATE" }, ".",
          ],
          lines: [
            { key: "cpi", series: "GEOSTATCPIYOY", transform: "raw", name: "CPI YoY", color: "var(--chart-1)", digits: 1 },
            { key: "rate", series: "NBGPOLICYRATE", transform: { step: "monthly", until: "GEOSTATCPIYOY" }, name: "Policy rate", color: "var(--chart-3)", dashed: true, step: true },
          ],
        },
      ],
    },
  ],
  more: [],
  news: {
    region: "georgia",
    topics: "georgia",
    // the page shows four topics only (owner, 2026-12-20), so some of the newest are left out after the read — for
    // the owner and a viewer alike
    read: 40,
    shown: 5,
    label: "Georgia news",
    // under the block heading "Important news", so it does not read as a second title (owner, 2026-12-25)
    heading: "More Georgia news",
    all: "All Georgia news →",
    empty: { viewer: "Georgia news is not available to viewers yet.", owner: "No Georgia news has been loaded yet." },
  },
  credits: {
    series: ["NBGPOLICYRATE", "NBGGELUSD", "NBGGELEUR", "GEOSTATCPIYOY", "GEOSTATUNEMP", "GEOSTATGDPYOY"],
    fred: false,
  },
};
