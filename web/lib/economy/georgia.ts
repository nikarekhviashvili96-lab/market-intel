// Georgia's entry (SPEC-0017 REQ-1704): what the Georgia tab of Markets showed before the move (SPEC-0012 REQ-1208), in the owner's order of
// 2026-12-12 — the National Bank of Georgia's tiles, Geostat's tiles with inflation against the policy rate, the
// Pension Fund of Georgia's tiles and its three portfolios' unit prices, and the five
// newest Georgia headlines of two topics (SPEC-0018 REQ-1809: the owner, 2026-12-22, "Georgia's page news: Economy &
// finance and Banking only"; News → Georgia keeps all four) with the link to News → Georgia.
import type { CategoryName } from "@/lib/news-category";
import { PORTFOLIOS } from "@/lib/pension";
import type { Country } from "./countries";

const TOPICS: readonly CategoryName[] = ["Economy & finance", "Banking"];
const PENSION_START = "2019-01-01"; // the fund's first published day is 2019-01-07: the whole history

export const GEORGIA: Country = {
  slug: "georgia",
  name: "Georgia",
  heading: "Georgia",
  description: `The National Bank of Georgia's rates, Geostat's economy figures, the Pension Fund of Georgia and the latest Georgia news. The news here shows two topics only: ${TOPICS.join(", ")}.`,
  mark: "georgia",
  reads: [
    // the policy rate from well before the chart starts, so its first month carries the rate then in force
    { ids: ["NBGPOLICYRATE", "GEOSTATCPIYOY"], months: 12 * 12 },
    { ids: ["NBGGELUSD", "NBGGELEUR", "NBGGELGBP"], months: 14 },
    { ids: ["GEOSTATUNEMP", "GEOSTATGDPYOY"], months: 12 * 3 },
    { ids: ["PFGNAV", ...PORTFOLIOS.map((p) => p.id)], since: PENSION_START },
    { ids: ["PFGPARTICIPANTS"], months: 26 },
  ],
  // The owner's order of 2026-12-26: "Georgia: policy rate, inflation, real GDP growth, unemployment" (it replaces
  // SPEC-0018 REQ-1802's policy rate, CPI, GDP, GEL/USD).
  keyFigures: {
    label: "Georgia key figures",
    look: "tiles",
    tiles: [
      { kind: "series", base: "NBGPOLICYRATE", derive: "raw" },
      { kind: "series", base: "GEOSTATCPIYOY", derive: "raw" },
      { kind: "series", base: "GEOSTATGDPYOY", derive: "raw" },
      { kind: "series", base: "GEOSTATUNEMP", derive: "raw" },
    ],
  },
  mainChart: "georgia-chart",
  // the order: "exchange rates in one card one third (Georgia: dollar, euro, pound)"
  exchangeRates: {
    label: "Exchange rates",
    tiles: [
      { kind: "series", base: "NBGGELUSD", derive: "raw" },
      { kind: "series", base: "NBGGELEUR", derive: "raw" },
      { kind: "series", base: "NBGGELGBP", derive: "raw" },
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
            { key: "cpi", series: "GEOSTATCPIYOY", transform: "raw", name: "CPI YoY", color: "var(--line-a)", digits: 1 },
            { key: "rate", series: "NBGPOLICYRATE", transform: { step: "monthly", until: "GEOSTATCPIYOY" }, name: "Policy rate", color: "var(--line-b)", dashed: true, step: true },
          ],
        },
      ],
    },
  ],
  more: [
    {
      label: "Pension Fund of Georgia",
      title: "Pension Fund of Georgia",
      look: "tiles",
      tiles: [
        { kind: "fund-net-assets" },
        ...PORTFOLIOS.map((p) => ({ kind: "fund-portfolio-return" as const, portfolio: p.id })),
        { kind: "fund-participants" },
      ],
      charts: [
        {
          kind: "lines",
          label: "The three pension portfolios",
          title: "Unit price of each pension portfolio",
          testId: "pension-chart",
          from: { since: PENSION_START },
          unitSymbol: "",
          caption: [
            "Lari per unit, each portfolio starting at 10 (Conservative on Jan 7, 2019; Balanced and Dynamic on Aug 7, 2023); weekly, as the fund publishes it. Returns on the tiles are worked out here from these prices, so they can differ slightly from the fund's own monthly figures. Latest: ",
            { newestDate: PORTFOLIOS.map((p) => p.id) },
            ".",
          ],
          lines: PORTFOLIOS.map((p) => ({ key: p.id, series: p.id, transform: "weekly" as const, name: p.name, color: p.color, dashed: p.dashed })),
        },
      ],
    },
  ],
  news: {
    region: "georgia",
    topics: "georgia",
    only: TOPICS,
    // most of the newest are of other topics and are left out after the read — for the owner and a viewer alike — so
    // many more are read than shown: as many as News → Georgia reads, which is then the same kept answer
    read: 200,
    shown: 5,
    label: "Georgia news",
    // under the block heading "Important news", so it does not read as a second title (owner, 2026-12-25)
    heading: "More Georgia news",
    all: "All Georgia news →",
  },
  credits: {
    series: ["NBGPOLICYRATE", "NBGGELUSD", "NBGGELEUR", "NBGGELGBP", "GEOSTATCPIYOY", "GEOSTATUNEMP", "GEOSTATGDPYOY", "PFGNAV", "PFGPARTICIPANTS"],
    fred: false,
  },
};
