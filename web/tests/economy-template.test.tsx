// SPEC-0017 AC-1705 / PLAN-0004 T3 — "one template for every country": every country of lib/economy/countries.ts is
// drawn by the same component from its entry, with the blocks in the same order; a third, test-only entry — made of
// kinds that already exist: indicators, news and a "More" group — is drawn with no change to page code; and a search
// finds no country's name in the template's files. The sample data of the browser checks holds no US series, so the
// United States' chart captions and plotted lines are checked here, against the old page's own wording.
import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CountryView, { windowsOf } from "@/app/economy/CountryView";
import { COUNTRIES, countryOf, type Country } from "@/lib/economy/countries";
import type { LoadedFeed } from "@/lib/load-feed";
import type { SeriesData } from "@/lib/load-many";

type ChartProps = { testId: string; lines?: { name: string }[]; bars?: { name: string }; line?: { name: string } };
vi.mock("@/app/components/lazy-charts", () => ({
  LinesChart: (p: ChartProps) => <div data-testid={p.testId} data-drawn={p.lines?.map((l) => l.name).join(" | ")} />,
  BarsLineChart: (p: ChartProps) => <div data-testid={p.testId} data-drawn={`${p.bars?.name} | ${p.line?.name}`} />,
}));
// the footer's account links need the app's router; they are no part of the template
vi.mock("@/app/components/AppNav", () => ({ AccountLinks: () => null }));

afterEach(cleanup);

const NOW = new Date("2026-12-21T12:00:00Z");
const months = (from: string, n: number, value: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => {
    const [y, m] = from.split("-").map(Number);
    return { date: new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 10), value: value(i) };
  });
function one(id: string, short_title: string, frequency: string, points: { date: string; value: number }[], unit_symbol = "%"): [string, SeriesData] {
  const row = { id, source_id: "sample", title: short_title, short_title, units: "Percent", unit_symbol, frequency, stale_after_business_days: 9999, credit_line: `Sample: ${id}` };
  return [id, { row, shareable: true, points, lastUpdate: null } as unknown as SeriesData];
}
const blocks = (root: HTMLElement) => [...root.querySelectorAll("[data-block]")].map((e) => e.getAttribute("data-block"));

/** A country that does not exist, made only of what is already stored and of kinds that already exist. */
const TESTLAND: Country = {
  slug: "testland",
  name: "Testland",
  heading: "Testland",
  description: "A test-only country.",
  mark: "overview",
  reads: [{ ids: ["DGS10", "CPIAUCSL"], months: 24 }, { ids: ["PFGNAV", "PFGPARTICIPANTS"], since: "2019-01-01" }],
  indicators: [
    {
      label: "Testland rates",
      title: "Testland rates",
      look: "tiles",
      tiles: [{ kind: "series", base: "DGS10", derive: "raw" }, { kind: "series", base: "CPIAUCSL", derive: "yoy", suffix: "YoY" }],
      charts: [
        {
          kind: "lines",
          label: "Testland chart",
          title: "Rates in Testland",
          testId: "testland-chart",
          from: { months: 24 },
          unitSymbol: "%",
          caption: [{ title: "DGS10" }, " against prices. Latest: ", { latest: "DGS10" }, "."],
          lines: [
            { key: "rate", series: "DGS10", transform: "monthly-average", name: "Ten-year", color: "var(--chart-1)" },
            { key: "prices", series: "CPIAUCSL", transform: "yoy", name: "Prices", color: "var(--chart-2)" },
          ],
        },
      ],
    },
  ],
  more: [{ label: "Testland fund", title: "Testland fund", look: "tiles", tiles: [{ kind: "fund-net-assets" }, { kind: "fund-participants" }], charts: [] }],
  news: {
    region: "global", topics: "global", read: 10, shown: 2, label: "Testland news", heading: "Latest Testland news", all: "All Testland news →",
    empty: { viewer: "Testland news is not available to viewers yet.", owner: "No Testland news has been loaded yet." },
  },
  credits: { series: ["DGS10", "PFGNAV"], fred: true },
};
const TEST_SERIES = new Map([
  one("DGS10", "US 10-Year Treasury Yield", "Daily", [{ date: "2026-12-17", value: 4.1 }, { date: "2026-12-18", value: 4.2 }]),
  one("CPIAUCSL", "US CPI", "Monthly", months("2024-01-01", 35, (i) => 300 + i)),
  one("PFGNAV", "Fund net assets", "Daily", [{ date: "2026-12-17", value: 6.1e9 }, { date: "2026-12-18", value: 6.2e9 }], ""),
  one("PFGPARTICIPANTS", "Participants", "Monthly", months("2025-01-01", 23, (i) => 1_600_000 + i * 9_000), ""),
]);
const TEST_NEWS: LoadedFeed = {
  kind: "readable",
  role: "owner",
  sources: new Map(),
  items: ["Stocks rally as the central bank holds rates", "Oil falls on supply news", "A third headline that is not shown"].map((title, i) => ({
    link: `https://example.test/t/${i}`, title, publisher: "Sample Wire", category: "News", source_id: "finnhub", image_url: null,
    published_at: `2026-12-2${i}T08:00:00Z`,
  })),
};

describe("one template for every country", () => {
  it("draws a third, test-only country — indicators, a More group, the calendar line and news — from its entry alone", () => {
    const { container } = render(<CountryView entry={TESTLAND} series={TEST_SERIES} role="owner" news={TEST_NEWS} now={NOW} />);
    expect(blocks(container)).toEqual(["indicators", "more", "calendar", "news"]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Indicators", "Testland rates", "Rates in Testland", "More for this country", "Testland fund", "Calendar", "News", "Latest Testland news",
    ]);
    const rates = within(screen.getByRole("region", { name: "Testland rates" }));
    expect(rates.getAllByTestId("tile").map((t) => t.getAttribute("href"))).toEqual(["/series/DGS10", "/series/CPIAUCSL"]);
    expect(rates.getAllByTestId("tile-value").map((v) => v.textContent)).toEqual(["4.20%", "3.7%"]);
    const chart = screen.getByRole("region", { name: "Testland chart" });
    expect(chart.textContent).toContain("US 10-Year Treasury Yield against prices. Latest: Dec 18, 2026.");
    expect(screen.getByTestId("testland-chart").getAttribute("data-drawn")).toBe("Ten-year | Prices");
    const fund = within(screen.getByRole("region", { name: "Testland fund" }));
    expect(fund.getAllByTestId("tile").map((t) => t.getAttribute("title"))).toEqual(["Pension Fund net assets", "Pension participants"]);
    expect(fund.getAllByTestId("tile-value").map((v) => v.textContent)).toEqual(["₾6.20bn", "1.798M"]);
    expect(screen.getByText("No calendar yet")).toBeTruthy();
    const news = within(screen.getByRole("region", { name: "Testland news" }));
    expect(news.getAllByRole("listitem").length).toBe(2);
    expect(news.getByRole("link", { name: "All Testland news →" }).getAttribute("href")).toBe("/news/global");
    expect(screen.queryByText(/No country news yet/)).toBeNull();
    // the credit lines of the entry's series, the news region's, and FRED's notice because the entry asks for it
    expect(container.querySelector("footer")?.textContent).toContain("Sample: DGS10.");
    expect(container.querySelector("footer")?.textContent).toContain("Finnhub");
    expect(container.querySelector("footer")?.textContent).toContain("FRED");
  });

  it("says so when the test-only country has no news to show: the viewer's and the owner's sentence", () => {
    const view = (role: "owner" | "viewer") => render(<CountryView entry={TESTLAND} series={TEST_SERIES} role={role} news={{ ...TEST_NEWS, items: [] }} now={NOW} />);
    view("owner");
    expect(screen.getByText("No Testland news has been loaded yet.")).toBeTruthy();
    cleanup();
    view("viewer");
    expect(screen.getByText("Testland news is not available to viewers yet.")).toBeTruthy();
  });

  it("the list finds a country by its address, and nothing for an address that is not in it", () => {
    expect(countryOf("testland", [...COUNTRIES, TESTLAND])).toBe(TESTLAND);
    expect(countryOf("testland")).toBeUndefined();
    expect(countryOf("france")).toBeUndefined();
    expect(COUNTRIES.map((c) => c.slug)).toEqual(["georgia", "united-states"]); // SPEC-0018 REQ-1803
    expect(windowsOf(TESTLAND, "2026-12-21")).toEqual([
      { ids: ["DGS10", "CPIAUCSL"], since: "2024-12-21" },
      { ids: ["PFGNAV", "PFGPARTICIPANTS"], since: "2019-01-01" },
    ]);
  });

  it("draws every country of the list with the blocks in the same order, More only where the entry has one", () => {
    const order: Record<string, (string | null)[]> = {};
    for (const entry of COUNTRIES) {
      const { container } = render(<CountryView entry={entry} series={new Map()} role="owner" news={entry.news ? { ...TEST_NEWS, items: [] } : null} now={NOW} />);
      order[entry.slug] = blocks(container);
      // the intro's place is empty: Indicators is the first thing drawn
      expect(container.firstElementChild?.getAttribute("data-block"), entry.slug).toBe("indicators");
      // the moved blocks keep their names and their depth under the page (the old pages' browser checks read them so)
      const sections = [...container.querySelectorAll(":scope > section, :scope > div > section")].map((s) => s.getAttribute("aria-label"));
      expect(sections, entry.slug).toEqual([...entry.indicators, ...entry.more].flatMap((g) => [...(g.look === "tiles" ? [g.label] : []), ...(g.charts.length === 1 ? g.charts.map((c) => c.label) : [])]).concat(entry.news ? [entry.news.label] : []));
      cleanup();
    }
    expect(order).toEqual({ "united-states": ["indicators", "calendar", "news"], georgia: ["indicators", "more", "calendar", "news"] });
  });

  it("the United States' charts keep the old page's captions and plotted series", () => {
    const us = countryOf("united-states")!;
    const monthly = (id: string, title: string) => one(id, title, "Monthly", months("2024-01-01", 35, (i) => 300 + i));
    const series = new Map([
      monthly("CPIAUCSL", "US CPI"),
      monthly("CPILFESL", "US Core CPI"),
      one("DFF", "Fed Funds Rate", "Daily", [{ date: "2026-12-17", value: 3.6 }, { date: "2026-12-18", value: 3.6 }]),
      monthly("PAYEMS", "US Nonfarm Payrolls"),
      monthly("UNRATE", "US Unemployment Rate"),
    ]);
    render(<CountryView entry={us} series={series} role="owner" news={null} now={NOW} />);
    const caption = (name: string) => screen.getByRole("region", { name }).querySelector('[data-slot="card-description"]')?.textContent;
    expect(caption("Inflation and the Fed funds rate")).toBe(
      "US CPI and US Core CPI, year-on-year %; Fed Funds Rate, monthly average. 10 years. Latest: CPI Nov 2026, Fed funds Dec 18, 2026.",
    );
    expect(caption("Payrolls and unemployment")).toBe("US Nonfarm Payrolls, change on the month in thousands; US Unemployment Rate, %. 5 years. Latest: Nov 2026.");
    expect(screen.getByTestId("inflation-chart").getAttribute("data-drawn")).toBe("CPI YoY | Core CPI YoY | Fed funds");
    expect(screen.getByTestId("labour-chart").getAttribute("data-drawn")).toBe("Payrolls change | Unemployment rate");
    expect(within(screen.getByRole("list", { name: "US Economy key figures" })).getAllByTestId("key-figure").length).toBe(4);
    expect(screen.getByText("No country news yet").querySelector("a")?.getAttribute("href")).toBe("/news/global");
    expect(screen.queryByText("More for this country")).toBeNull();
  });

  it("a search finds no country's name in the template's files", () => {
    const files = ["app/economy/[country]/page.tsx", "app/economy/CountryView.tsx"];
    const names = [...new Set(COUNTRIES.flatMap((c) => [c.slug, c.name, c.heading]))];
    expect(names.length).toBeGreaterThanOrEqual(4);
    const others = [/\bU\.?S\.?A?\b/, /\bAmerica/i, /\bGeorgian?\b/i, /\bTbilisi\b/i, /\blari\b/i, /\bdollar/i, /\bGeostat\b/i, /\bNBG\b/i];
    for (const file of files) {
      const text = readFileSync(path.resolve(__dirname, "..", file), "utf-8");
      expect(text.length, file).toBeGreaterThan(500);
      for (const name of names) expect(text.toLowerCase().includes(name.toLowerCase()), `${file} names "${name}"`).toBe(false);
      for (const word of others) expect(word.test(text), `${file} matches ${word}`).toBe(false);
      // and no branch on which country it is: the entry's address and name are never compared
      expect(/\.(slug|name|heading)\s*[!=]==/.test(text), `${file} compares a country's address or name`).toBe(false);
    }
  });
});
