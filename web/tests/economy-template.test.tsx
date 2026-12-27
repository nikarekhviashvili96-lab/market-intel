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
import { policyDate, policyOf, policyRateOf, policyStale, policyStaleBadge } from "@/lib/economy/policy-rate";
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
/** The page's parts, top to bottom, as the template draws them — for any country (the owner's order of 2026-12-25). */
// The owner's order of 2026-12-26: "then news, then sources" — the calendar line stands after the news, so that the
// sources end the page (SPEC-0018 REQ-1801).
const PARTS = ["DIVkey", "DIVdata", "DIVnews", "DIVcalendar", "FOOTER"];
const parts = (root: HTMLElement) => [...root.children].map((e) => e.tagName + (e.getAttribute("data-block") ?? e.querySelector("[data-block]")?.getAttribute("data-block") ?? ""));
/** Anything a block could be folded away in, or hidden by. */
const FOLDS = 'details, summary, [hidden], [aria-hidden="true"] section, [aria-expanded], .hidden, .sr-only section';
/** Headings that existed only for the fold: gone with it. */
const FOLD_HEADINGS = ["More data", "More for this country"];
function nothingFolded(root: HTMLElement, where: string) {
  expect(root.querySelectorAll(FOLDS).length, `${where}: nothing is folded`).toBe(0);
  for (const words of FOLD_HEADINGS) expect(root.textContent, `${where}: "${words}" is gone`).not.toContain(words);
}

/** A country that does not exist, made only of what is already stored and of kinds that already exist. */
const TESTLAND: Country = {
  slug: "testland",
  name: "Testland",
  heading: "Testland",
  description: "A test-only country.",
  mark: "overview",
  reads: [{ ids: ["DGS10", "CPIAUCSL"], months: 24 }, { ids: ["PFGNAV", "PFGPARTICIPANTS"], since: "2019-01-01" }],
  // its own key figures: one from each of its two groups
  keyFigures: { label: "Testland key figures", look: "tiles", tiles: [{ kind: "series", base: "CPIAUCSL", derive: "yoy", suffix: "YoY" }, { kind: "fund-net-assets" }] },
  mainChart: "testland-chart",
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
  it("draws a third, test-only country in the one order — key figures, all the data open, news, sources, the calendar line — from its entry alone", () => {
    const { container } = render(<CountryView entry={TESTLAND} series={TEST_SERIES} role="owner" news={TEST_NEWS} now={NOW} />);
    const hrefs = (root: Element, selector: string) => [...root.querySelectorAll(selector)].map((t) => t.getAttribute("href"));
    // the owner's order of 2026-12-25: the key line, every group and chart, the news, the sources, the calendar line
    expect(blocks(container)).toEqual(["key", "data", "news", "calendar"]);
    expect(parts(container), "the page's parts, top to bottom").toEqual(PARTS);
    nothingFolded(container, "Testland");
    expect([...container.querySelectorAll("h2")].map((h) => h.textContent)).toEqual([
      // row 2: the main chart, and beside it — the entry has no exchange-rate card — its groups' figure cards
      "Rates in Testland", "Testland rates", "Testland fund", "Important news", "Latest Testland news", "Calendar",
    ]);
    // the key line: the entry's own candidates, in the entry's order, each named with the group it comes from
    const line = container.querySelector('[data-block="key"]')!;
    expect(line.querySelector("section")?.getAttribute("aria-label")).toBe("Testland key figures");
    expect(hrefs(line, '[data-testid="tile"]')).toEqual(["/series/CPIAUCSL", "/series/PFGNAV"]);
    expect([...line.querySelectorAll('[data-testid="tile-value"]')].map((v) => v.textContent)).toEqual(["3.7%", "₾6.20bn"]);
    expect([...line.querySelectorAll("[data-group]")].map((e) => e.getAttribute("data-group"))).toEqual(["Testland rates", "Testland fund"]);
    // no caption names the source beside a key figure any more: "sources go in one small line at the end of the page"
    expect(container.querySelectorAll('[data-testid="tile-source"]').length).toBe(0);
    // a figure of the key line is not drawn a second time in its group: every figure is on the page once
    expect(hrefs(container, '[data-testid="tile"]')).toEqual(["/series/CPIAUCSL", "/series/PFGNAV", "/series/DGS10", "/series/PFGPARTICIPANTS"]);
    const rates = within(screen.getByRole("region", { name: "Testland rates" }));
    expect(rates.getAllByTestId("tile").map((t) => t.getAttribute("href"))).toEqual(["/series/DGS10"]);
    expect(rates.getAllByTestId("tile-value").map((v) => v.textContent)).toEqual(["4.20%"]);
    const chart = screen.getByRole("region", { name: "Testland chart" });
    expect(chart.textContent).toContain("US 10-Year Treasury Yield against prices. Latest: Dec 18, 2026.");
    expect(screen.getByTestId("testland-chart").getAttribute("data-drawn")).toBe("Ten-year | Prices");
    const fund = within(screen.getByRole("region", { name: "Testland fund" }));
    expect(fund.getAllByTestId("tile").map((t) => t.getAttribute("title"))).toEqual(["Pension participants"]);
    expect(fund.getAllByTestId("tile-value").map((v) => v.textContent)).toEqual(["1.798M"]);
    expect(screen.getByText("No calendar yet")).toBeTruthy();
    const news = within(screen.getByRole("region", { name: "Testland news" }));
    expect(news.getAllByRole("listitem").length).toBe(2);
    expect(news.getByRole("link", { name: "All Testland news →" }).getAttribute("href")).toBe("/news/global");
    expect(screen.queryByText(/No country news/)).toBeNull();
    // the credit lines of the entry's series, the news region's, and FRED's notice because the entry asks for it
    // in one small line, each once
    expect(container.querySelectorAll('footer [data-testid="sources"]').length).toBe(1);
    const sourcesLine = container.querySelector('footer [data-testid="sources"]')!;
    expect([...sourcesLine.querySelectorAll("p")].map((e) => e.textContent).slice(0, 2)).toEqual(["Sample: DGS10.", "Sample: PFGNAV."]);
    expect(sourcesLine.className.split(/\s+/), "the credit lines run on in one line").toContain("[&>p]:inline");
    expect(container.querySelector("footer")?.textContent).toContain("Sample: DGS10.");
    expect(container.querySelector("footer")?.textContent).toContain("Finnhub");
    expect(container.querySelector("footer")?.textContent).toContain("FRED");
  });

  // The owner's order of 2026-12-26, COUNTRY PAGES, and review finding C2 of the three-economies figures.
  it("row 2 and the exchange-rate card: four decimals by being listed there, never green or red, once on the page; a rate that is not stored is left out", () => {
    const rate = (id: string, units: string, values: number[]): [string, SeriesData] => {
      const [key, data] = one(id, id, "Daily", values.map((value, i) => ({ date: `2026-12-${17 + i}`, value })), "");
      return [key, { ...data, row: { ...data.row, units } } as SeriesData];
    };
    const entry: Country = {
      ...TESTLAND,
      exchangeRates: { label: "Exchange rates", tiles: [{ kind: "series", base: "RATEA", derive: "raw" }, { kind: "series", base: "RATEB", derive: "raw", digits: 2 }, { kind: "series", base: "RATEMISSING", derive: "raw" }] },
      indicators: [{ ...TESTLAND.indicators[0], tiles: [...TESTLAND.indicators[0].tiles, { kind: "series", base: "RATEA", derive: "raw" }] }],
    };
    // a unit without the word "per": the old rule gave such a rate two decimals
    const series = new Map([...TEST_SERIES, rate("RATEA", "U.S. Dollars to One Euro", [1.0412, 1.0437]), rate("RATEB", "Units of money", [512.3, 513.4])]);
    const { container } = render(<CountryView entry={entry} series={series} role="owner" news={TEST_NEWS} now={NOW} />);
    const row = container.querySelector('[data-row="main"]')!;
    expect(row.querySelector('[data-testid="main-chart"] section')?.getAttribute("aria-label")).toBe("Testland chart");
    const card = within(row.querySelector('[data-testid="beside-main"]') as HTMLElement).getByRole("region", { name: "Exchange rates" });
    expect(within(card).getAllByTestId("tile").map((t) => t.getAttribute("href"))).toEqual(["/series/RATEA", "/series/RATEB"]);
    expect(within(card).getAllByTestId("tile-value").map((v) => v.textContent)).toEqual(["1.0437", "513.40"]);
    expect(container.querySelectorAll('[href="/series/RATEA"]').length, "a figure appears once on a page").toBe(1);
    // every change on the page: the neutral ink, whatever its sign, and no coloured dot on a 1-year line
    const changes = [...container.querySelectorAll('[data-testid="economy-change"]')];
    expect(changes.length).toBeGreaterThan(3);
    expect(changes.some((c) => c.getAttribute("data-sign") === "1")).toBe(true);
    expect(container.innerHTML).not.toMatch(/text-up|text-down|bg-up|bg-down|var\(--up\)|var\(--down\)/);
    expect(container.querySelectorAll('[data-testid="spark-dot"]').length).toBe(0);
    // with its sign in the words
    expect(within(card).getAllByTestId("economy-change")[0].textContent).toContain("+0.0025");
  });

  it("the key line shows the first four candidates of an entry that names more, and a group left without a figure draws only its charts", () => {
    const five: Country = {
      ...TESTLAND,
      keyFigures: {
        ...TESTLAND.keyFigures,
        tiles: [{ kind: "fund-participants" }, { kind: "series", base: "DGS10", derive: "raw" }, { kind: "fund-net-assets" }, { kind: "series", base: "CPIAUCSL", derive: "yoy", suffix: "YoY" }, { kind: "series", base: "UNRATE", derive: "raw" }],
      },
    };
    const { container } = render(<CountryView entry={five} series={TEST_SERIES} role="owner" news={TEST_NEWS} now={NOW} />);
    const line = container.querySelector('[data-block="key"]')!;
    expect([...line.querySelectorAll('[data-testid="tile"]')].map((t) => t.getAttribute("href"))).toEqual(["/series/PFGPARTICIPANTS", "/series/DGS10", "/series/PFGNAV", "/series/CPIAUCSL"]);
    expect(container.querySelectorAll('[data-testid="tile"]').length, "nothing twice, and no fifth").toBe(4);
    expect(screen.queryByRole("region", { name: "Testland rates" }), "no empty group").toBeNull();
    expect(screen.queryByRole("region", { name: "Testland fund" }), "no empty group").toBeNull();
    expect(screen.getByRole("region", { name: "Testland chart" })).toBeTruthy();
  });

  it("says so when the test-only country has no news to show: one sentence, the same for the owner and a viewer", () => {
    for (const role of ["owner", "viewer"] as const) {
      render(<CountryView entry={TESTLAND} series={TEST_SERIES} role={role} news={{ ...TEST_NEWS, items: [] }} now={NOW} />);
      const news = within(screen.getByRole("region", { name: "Testland news" }));
      expect(news.getByText("No country news in the last 30 days"), role).toBeTruthy(); // SPEC-0018 REQ-1809, step C
      expect(news.getByRole("link", { name: "All Testland news →" }), role).toBeTruthy();
      cleanup();
    }
  });

  it("the list finds a country by its address, and nothing for an address that is not in it", () => {
    expect(countryOf("testland", [...COUNTRIES, TESTLAND])).toBe(TESTLAND);
    expect(countryOf("testland")).toBeUndefined();
    expect(countryOf("france")).toBeUndefined();
    expect(COUNTRIES.map((c) => c.slug)).toEqual(["georgia", "united-states", "euro-area", "united-kingdom", "japan", "kazakhstan", "uzbekistan", "kyrgyzstan", "armenia", "azerbaijan"]); // SPEC-0018 REQ-1803
    expect(windowsOf(TESTLAND, "2026-12-21")).toEqual([
      { ids: ["DGS10", "CPIAUCSL"], since: "2024-12-21" },
      { ids: ["PFGNAV", "PFGPARTICIPANTS"], since: "2019-01-01" },
    ]);
  });

  it("draws every country of the list with the same blocks in the same order, every group and chart open", () => {
    for (const entry of COUNTRIES) {
      for (const role of ["owner", "viewer"] as const) {
        const where = `${entry.slug}, ${role}`;
        // an entry that leaves out what is not stored (step B) is drawn with everything stored; the others keep a
        // missing figure's place, so nothing need be stored for them
        const series = entry.leaveOut ? new Map(entry.reads.flatMap((r) => r.ids).map((id) => one(id, id, "Annual", [{ date: "2025-01-01", value: 1 }, { date: "2026-01-01", value: 2 }, { date: "2027-01-01", value: 3 }]))) : new Map();
        const { container } = render(<CountryView entry={entry} series={series} role={role} news={entry.news ? { ...TEST_NEWS, items: [] } : null} now={NOW} />);
        // the place of "What is happening" is empty: the key line is the first thing drawn, with its figures
        expect(parts(container), where).toEqual(PARTS);
        expect(blocks(container), where).toEqual(["key", "data", "news", "calendar"]);
        nothingFolded(container, where);
        // (a policy rate is the owner's alone and is not in what every reader's read asks for: nothing of it is stored
        // here, so it is left out, tile and chart — its own cases are below)
        const policyIds = new Set(entry.reads.flatMap((r) => r.owner ?? []));
        expect(container.firstElementChild?.querySelectorAll('[data-testid="tile"], [data-testid="key-figure"]').length, `${where}: the key line`).toBe(entry.keyFigures.tiles.filter((t) => t.kind !== "policy-rate").length);
        if (!entry.group) expect(entry.keyFigures.tiles.length, `${where}: four figures`).toBe(4);
        expect(container.lastElementChild?.tagName, `${where}: the sources end the page`).toBe("FOOTER");
        expect(container.lastElementChild?.previousElementSibling?.textContent, `${where}: the calendar line stands before them`).toBe("CalendarNo calendar yet");
        // a group whose every figure stands in the key line has no heading of its own left, only its charts
        const above = new Set(entry.keyFigures.tiles.map((t) => JSON.stringify(t)));
        // the named parts, top to bottom: the key line (when it is full tiles), the groups and charts, then the news list
        // (the exchange-rate card is one more named card where its rate is stored: SPEC-0024's three entries)
        const rates = entry.exchangeRates && entry.exchangeRates.tiles.some((t) => series.has(t.base)) ? [entry.exchangeRates.label] : [];
        const drawn = [...rates, ...[...entry.indicators, ...entry.more].flatMap((g) => [...(g.look === "tiles" && g.tiles.some((t) => !above.has(JSON.stringify(t))) ? [g.label] : []), ...g.charts.filter((c) => c.kind !== "lines" || c.lines.every((l) => !policyIds.has(l.series))).map((c) => c.label)])];
        const labels = (root: Element) => [...root.querySelectorAll("section[aria-label]")].map((s) => s.getAttribute("aria-label"));
        // the key line is a named region for every country now; the cards of the data block stand in rows (the main
        // chart first), so their order is the rows', and every one of them is there exactly once
        const all = labels(container);
        expect(all[0], where).toBe(entry.keyFigures.label);
        if (entry.news) expect(all.at(-1), where).toBe(entry.news.label);
        const inData = labels(container.querySelector('[data-block="data"]')!);
        expect([...inData].sort(), `${where}: every group and chart is in the data block, once`).toEqual([...drawn].sort());
        expect(all.length, where).toBe(1 + drawn.length + (entry.news ? 1 : 0));
        const main = [...entry.indicators, ...entry.more].flatMap((g) => g.charts).find((c) => c.testId === entry.mainChart);
        expect(main, `${where}: the entry's main chart is one of its charts`).toBeTruthy();
        if (inData.includes(main!.label)) expect(inData[0], `${where}: the main chart opens the data`).toBe(main!.label);
        cleanup();
      }
    }
    // the owner's order of 2026-12-26: "Georgia: policy rate, inflation, real GDP growth, unemployment"
    const candidates = (slug: string) => countryOf(slug)!.keyFigures.tiles.map((t) => (t.kind === "series" ? t.base : t.kind));
    expect(candidates("georgia")).toEqual(["NBGPOLICYRATE", "GEOSTATCPIYOY", "GEOSTATGDPYOY", "GEOSTATUNEMP"]);
    // "exchange rates in one card one third (Georgia: dollar, euro, pound)"
    expect(countryOf("georgia")!.exchangeRates?.tiles.map((t) => t.base)).toEqual(["NBGGELUSD", "NBGGELEUR", "NBGGELGBP"]);
    expect(candidates("united-states")).toEqual(["CPIAUCSL", "DFF", "UNRATE", "PAYEMS"]);
  });

  // The owner, 2026-12-25: one order "for every country, now and later". The order is the template's; an entry has no
  // word in it. A new field on an entry is a decision to make here, in the open, not a way to move or fold a block.
  it("no entry can reorder or fold the page: it has no field for it, and one that tries is drawn like every other", () => {
    // `mainChart` (the order of 2026-12-26; SPEC-0018 §9a "The main chart": the entry names which of its charts is the
    // main one) chooses among the entry's own charts; it moves no block.
    const FIELDS = ["credits", "description", "heading", "indicators", "keyFigures", "mainChart", "mark", "more", "name", "news", "reads", "slug"];
    // which series are the exchange rates of the card beside the main chart ("exchange rates in one card one third")
    const RATES = ["exchangeRates"];
    // PLAN-0010 T6-T7: the group a country belongs to, and two choices about a figure's text and presence. None of
    // them moves or folds a block.
    const CHOICES = ["frequency", "group", "leaveOut"];
    // PLAN-0015 T2: a page that is the owner's alone, which leaves out what is not stored. Neither moves or folds a block.
    const OWNERS = ["leaveOut", "ownerOnly"];
    const GROUP_FIELDS = ["charts", "label", "look", "tiles", "title"];
    for (const entry of COUNTRIES) {
      expect(Object.keys(entry).sort(), `${entry.slug}: the fields of an entry`).toEqual([...FIELDS, ...(entry.group ? CHOICES : []), ...(entry.ownerOnly ? OWNERS : []), ...(entry.exchangeRates ? RATES : [])].sort());
      for (const g of [...entry.indicators, ...entry.more]) expect(Object.keys(g).filter((k) => !GROUP_FIELDS.includes(k)), `${entry.slug}, ${g.label}`).toEqual([]);
    }
    const fold = { closed: true, folded: true, open: false, hidden: true, collapsed: true };
    const tries = {
      ...Object.fromEntries(Object.entries(TESTLAND).reverse()), // its fields the other way round
      ...fold,
      order: ["calendar", "news", "data", "key"],
      blocks: ["news"],
      indicators: TESTLAND.indicators.map((g) => ({ ...g, ...fold })),
    } as unknown as Country;
    const html = (entry: Country) => {
      const { container } = render(<CountryView entry={entry} series={TEST_SERIES} role="owner" news={TEST_NEWS} now={NOW} />);
      expect(parts(container)).toEqual(PARTS);
      nothingFolded(container, "an entry that tries");
      const out = container.innerHTML;
      cleanup();
      return out;
    };
    expect(html(tries)).toBe(html(TESTLAND));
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
    const { container } = render(<CountryView entry={us} series={series} role="owner" news={null} now={NOW} />);
    const caption = (name: string) => screen.getByRole("region", { name }).querySelector('[data-slot="card-description"]')?.textContent;
    expect(caption("Inflation and the Fed funds rate")).toBe(
      "US CPI and US Core CPI, year-on-year %; Fed Funds Rate, monthly average. 10 years. Latest: CPI Nov 2026, Fed funds Dec 18, 2026.",
    );
    expect(caption("Payrolls and unemployment")).toBe("US Nonfarm Payrolls, change on the month in thousands; US Unemployment Rate, %. 5 years. Latest: Nov 2026.");
    expect(screen.getByTestId("inflation-chart").getAttribute("data-drawn")).toBe("CPI YoY | Core CPI YoY | Fed funds");
    expect(screen.getByTestId("labour-chart").getAttribute("data-drawn")).toBe("Payrolls change | Unemployment rate");
    expect(within(screen.getByRole("region", { name: "US Economy key figures" })).getAllByTestId("tile").length).toBe(4);
    // PLAN-0005 T10: the empty news line and its link to News — the owner's menu has that section
    const none = screen.getByText("No country news in the last 30 days");
    expect([...none.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["News", "/news/global"]]);
    expect(screen.queryByText(/No country news yet|Markets → News/)).toBeNull();
    nothingFolded(container, "united-states");
    // a viewer, whose menu has no News: the same sentence, and no link into a section hidden from them
    cleanup();
    const viewer = render(<CountryView entry={us} series={series} role="viewer" news={null} now={NOW} />);
    const sentence = screen.getByText("No country news in the last 30 days");
    expect(sentence.querySelectorAll("a").length).toBe(0);
    expect([...viewer.container.querySelectorAll("a")].map((a) => a.getAttribute("href")).filter((h) => h?.startsWith("/news")), "no link to News anywhere on a viewer's page").toEqual([]);
  });

  // SPEC-0018 step B2 (PLAN-0012 T5; REQ-1820, REQ-1806; AC-1825): the policy rate, the owner's alone.
  describe("the policy rate: its date, its stale mark, and nothing of it for a viewer", () => {
    const READ = "2026-12-20T03:10:00Z"; // the last accepted read: one day before NOW
    const stored = (entry: Country, rate: [string, SeriesData]) =>
      new Map([...entry.reads.flatMap((r) => r.ids).map((id) => one(id, id, "Annual", [{ date: "2025-01-01", value: 1 }, { date: "2026-01-01", value: 2 }])), rate]);
    const rateOf = (id: string, points: { date: string; value: number }[]): [string, SeriesData] => {
      const [key, data] = one(id, `${id} short title`, "Per decision", points);
      // the registry's rule (3 business days) would call every one of these rows stale: it is not the rule used
      return [key, { ...data, shareable: false, row: { ...data.row, stale_after_business_days: 3, credit_line: `Sample: ${id} credit` } } as SeriesData];
    };
    const tile = (root: HTMLElement, id: string) => root.querySelector(`[data-block="key"] [data-testid="tile"][href="/series/${id}"]`);

    it("a rate whose page gives no date reads \"read\" with the last accepted read; one that gives it reads \"in force from\"; a row two years old is still shown", () => {
      const kz = countryOf("kazakhstan")!;
      const first = render(<CountryView entry={kz} series={stored(kz, rateOf("NBKPOLICYRATE", [{ date: "2024-11-29", value: 15.75 }]))} role="owner" news={null} policyRead={READ} now={NOW} />);
      const kzTile = tile(first.container, "NBKPOLICYRATE")!;
      expect(kzTile, "the fourth key figure").toBeTruthy();
      expect(first.container.querySelectorAll('[data-block="key"] [data-testid="tile"]').length).toBe(4);
      expect(kzTile.querySelector('[data-testid="tile-value"]')?.textContent).toBe("15.75%");
      expect(kzTile.querySelector('[data-testid="tile-date"]')?.textContent).toBe("read Dec 20, 2026");
      expect(kzTile.textContent, "read a day ago: not stale, whatever the row's own date").not.toContain("stale");
      // its history chart stands in the page's data, drawn from the fixed day, and its credit line among the sources
      expect(screen.getByTestId("policy-history")).toBeTruthy();
      expect(first.container.querySelector('footer [data-testid="sources"]')?.textContent).toContain("Sample: NBKPOLICYRATE credit.");
      cleanup();

      const uz = countryOf("uzbekistan")!;
      const second = render(<CountryView entry={uz} series={stored(uz, rateOf("CBUPOLICYRATE", [{ date: "2024-11-04", value: 14 }]))} role="owner" news={null} policyRead={READ} now={NOW} />);
      expect(tile(second.container, "CBUPOLICYRATE")?.querySelector('[data-testid="tile-date"]')?.textContent).toBe("in force from Nov 4, 2024");
      expect(tile(second.container, "CBUPOLICYRATE")?.querySelector('[data-testid="tile-value"]')?.textContent).toBe("14.00%");
    });

    it("stale when the last accepted read is more than 3 calendar days old — by that rule alone", () => {
      const am = countryOf("armenia")!;
      const series = stored(am, rateOf("CBAPOLICYRATE", [{ date: "2026-12-19", value: 7.25 }]));
      const draw = (policyRead: string | null) => {
        const { container } = render(<CountryView entry={am} series={series} role="owner" news={null} policyRead={policyRead} now={NOW} />);
        const t = tile(container, "CBAPOLICYRATE");
        const out = t ? { date: t.querySelector('[data-testid="tile-date"]')?.textContent, stale: /stale/.test(t.textContent ?? "") } : null;
        cleanup();
        return out;
      };
      expect(draw("2026-12-18T23:59:00Z"), "3 days").toEqual({ date: "read Dec 18, 2026", stale: false });
      expect(draw("2026-12-17T00:01:00Z"), "4 days").toEqual({ date: "read Dec 17, 2026", stale: true });
      expect(policyStale("2026-12-21T11:00:00Z", NOW)).toBe(false);
      expect(policyStale(null, NOW), "no accepted read is known").toBe(true);
      // with no accepted read ever, the figure is absent (REQ-1820, REQ-1806): three figures, no empty place
      expect(draw(null)).toBeNull();
      // but a read of the runs that FAILED is not "never read" (review C2): the stored rate keeps its place and its
      // value, marked stale, and says that the day of the last read is not known
      const { container } = render(<CountryView entry={am} series={series} role="owner" news={null} policyRead={null} policyReadFailed now={NOW} />);
      const kept = tile(container, "CBAPOLICYRATE")!;
      expect(kept.querySelector('[data-testid="tile-value"]')?.textContent).toBe("7.25%");
      expect(kept.querySelector('[data-testid="tile-date"]')?.textContent).toBe("last read not known");
      expect(kept.textContent).toContain("stale");
      cleanup();
      // a viewer gets nothing of it in that case either
      const viewer = render(<CountryView entry={am} series={series} role="viewer" news={null} policyRead={null} policyReadFailed now={NOW} />);
      expect(tile(viewer.container, "CBAPOLICYRATE")).toBeNull();
      expect(policyStaleBadge(null, NOW, true)).toBe("stale — the last accepted read could not be checked");
      // where the page gives the day the rate is in force from, that day is still the figure's date
      expect(policyDate("in force from", "2026-11-04", null)).toBe("in force from Nov 4, 2026");
    });

    it("a viewer gets no tile, no chart, no credit line and no id of it — even if rows of it reached the template", () => {
      const kz = countryOf("kazakhstan")!;
      const [id, data] = rateOf("NBKPOLICYRATE", [{ date: "2026-12-01", value: 15.75 }]);
      // worse than the database would answer: the rows are there and are marked shareable
      const series = stored(kz, [id, { ...data, shareable: true }]);
      const { container } = render(<CountryView entry={kz} series={series} role="viewer" news={null} policyRead={READ} now={NOW} />);
      expect(container.querySelectorAll('[data-block="key"] [data-testid="tile"]').length, "three figures").toBe(3);
      for (const words of ["NBKPOLICYRATE", "15.75", "policy-history", "Policy rate", "read Dec"]) expect(container.innerHTML, `a viewer's page holds "${words}"`).not.toContain(words);
      // and the page's one read of series does not ask for it: the id is in the owner's windows alone
      const asked = (owner: boolean) => windowsOf(kz, "2026-12-21", owner).flatMap((w) => w.ids);
      expect(asked(false)).not.toContain("NBKPOLICYRATE");
      expect(asked(true)).toContain("NBKPOLICYRATE");
      expect(windowsOf(kz, "2026-12-21", true).find((w) => w.ids.includes("NBKPOLICYRATE"))?.since, "from the fixed day, not a moving window").toBe("2015-01-01");
      expect(windowsOf(kz, "2026-12-21", true).length, "no window more than a viewer's").toBe(windowsOf(kz, "2026-12-21", false).length);
    });

    it("each of the five entries names its rate, its page's source and how its date reads", () => {
      const named = ["kazakhstan", "uzbekistan", "kyrgyzstan", "armenia", "azerbaijan"].map((slug) => policyOf(countryOf(slug)!));
      expect(named.map((p) => [p?.base, p?.source, p?.dated])).toEqual([
        ["NBKPOLICYRATE", "nbkpolicy", "read"],
        ["CBUPOLICYRATE", "cbupolicy", "in force from"],
        ["NBKRPOLICYRATE", "nbkrpolicy", "in force from"],
        ["CBAPOLICYRATE", "cbapolicy", "read"],
        ["CBARPOLICYRATE", "cbarpolicy", "in force from"],
      ]);
      expect(policyOf(countryOf("georgia")!)).toBeUndefined();
      expect(policyRateOf("CBAPOLICYRATE")?.source).toBe("cbapolicy");
      expect(policyRateOf("NBGPOLICYRATE"), "Georgia's rate keeps the registry's rule").toBeUndefined();
      // the series page's badge: the same rule, in words
      expect(policyStaleBadge("2026-12-20T03:10:00Z", NOW)).toBeNull();
      expect(policyStaleBadge("2026-12-17T03:10:00Z", NOW)).toBe("stale — last accepted read Dec 17, 2026");
      expect(policyStaleBadge(null, NOW)).toBe("stale — no accepted read is known");
    });
  });

  it("a search finds no country's name in the template's files", () => {
    const files = ["app/economy/[country]/page.tsx", "app/economy/CountryView.tsx"];
    const names = [...new Set(COUNTRIES.flatMap((c) => [c.slug, c.name, c.heading]))];
    expect(names.length).toBeGreaterThanOrEqual(8);
    const others = [/\bU\.?S\.?A?\b/, /\bAmerica/i, /\bGeorgian?\b/i, /\bTbilisi\b/i, /\blari\b/i, /\bdollar/i, /\bGeostat\b/i, /\bNBG\b/i, /\bKazakh/i, /\bUzbek/i, /\bKyrgyz/i, /\bArmenia/i, /\bAzerbaijan/i];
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
