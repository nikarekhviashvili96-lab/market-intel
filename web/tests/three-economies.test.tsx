// SPEC-0024 / PLAN-0015 T2, T3 — the Euro area, the United Kingdom and Japan on the country template of the owner's
// order of 2026-12-26: four key figures (inflation, the interest rate, unemployment, real GDP growth on a year), the
// chart of inflation against the interest rate with the currency's rate in the card beside it, the rest in a card.
// Made-up numbers; nothing here is a source's figure.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CountryView from "@/app/economy/CountryView";
import { COUNTRIES, COUNTRY_TABS, countryOf, type Country } from "@/lib/economy/countries";
import { rateDigitsOf } from "@/lib/economy/digits";
import type { SeriesData } from "@/lib/load-many";
import menu from "@/lib/menu.json";
import { menuOf } from "@/lib/menu-list";

type ChartProps = { testId: string; lines?: { name: string }[] };
vi.mock("@/app/components/lazy-charts", () => ({
  LinesChart: (p: ChartProps) => <div data-testid={p.testId} data-drawn={p.lines?.map((l) => l.name).join(" | ")} />,
  BarsLineChart: () => null,
}));
vi.mock("@/app/components/AppNav", () => ({ AccountLinks: () => null }));
afterEach(cleanup);

const NOW = new Date("2026-12-21T12:00:00Z");
const THREE = ["euro-area", "united-kingdom", "japan"].map((slug) => countryOf(slug)!);
const months = (from: string, n: number, step: number, value: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => {
    const [y, m] = from.split("-").map(Number);
    return { date: new Date(Date.UTC(y, m - 1 + i * step, 1)).toISOString().slice(0, 10), value: value(i) };
  });
type Row = { title: string; symbol: string; frequency: string; units?: string; points: { date: string; value: number }[] };
const one = (id: string, r: Row, shareable = false): [string, SeriesData] => [
  id,
  { row: { id, source_id: "sample", title: r.title, short_title: r.title, units: r.units ?? "Percent", unit_symbol: r.symbol, frequency: r.frequency, stale_after_business_days: 9999, credit_line: `Sample: ${id}` }, shareable, points: r.points, lastUpdate: null } as unknown as SeriesData,
];
const daily = (last: number) => [{ date: "2026-12-17", value: last - 0.01 }, { date: "2026-12-18", value: last }];
const JAPAN_SERIES = new Map([
  one("IMFCPIYOYJPN", { title: "Japan CPI, YoY", symbol: "%", frequency: "Monthly", points: months("2024-01-01", 35, 1, (i) => 2 + i / 100) }, true),
  one("IRSTCI01JPM156N", { title: "Japan call money rate", symbol: "%", frequency: "Monthly", points: months("2024-01-01", 35, 1, () => 0.48) }),
  one("LRHUTTTTJPM156S", { title: "Japan Unemployment Rate", symbol: "%", frequency: "Monthly", points: months("2024-01-01", 34, 1, (i) => (i === 33 ? 2.6 : 2.5)) }),
  // quarterly levels: Q3 2026 is 1.5 % above Q3 2025
  one("JPNRGDPEXP", { title: "Japan Real GDP", symbol: "", frequency: "Quarterly", units: "Billions of Chained 2015 Yen", points: months("2024-01-01", 11, 3, (i) => (i === 10 ? 101_500 : i === 6 ? 100_000 : 99_000 + i)) }),
  one("DEXJPUS", { title: "JPY per USD", symbol: "", frequency: "Daily", units: "Japanese Yen to One U.S. Dollar", points: daily(156.78) }),
  one("IRLTLT01JPM156N", { title: "Japan 10-Year Yield", symbol: "%", frequency: "Monthly", points: months("2026-01-01", 11, 1, () => 1.85) }),
]);
const tiles = (root: Element) =>
  [...root.querySelectorAll('[data-testid="tile"]')].map((t) => [t.getAttribute("title"), t.querySelector('[data-testid="tile-value"]')?.textContent, t.querySelector('[data-testid="tile-date"]')?.textContent]);
const draw = (entry: Country, series: Map<string, SeriesData>, role: "owner" | "viewer" = "owner") => render(<CountryView entry={entry} series={series} role={role} news={null} now={NOW} />).container;

describe("the three entries", () => {
  it("the country row reads Georgia, United States, Euro area, United Kingdom, Japan, then the group", () => {
    expect(COUNTRIES.slice(0, 5).map((c) => c.slug)).toEqual(["georgia", "united-states", "euro-area", "united-kingdom", "japan"]);
    expect(COUNTRY_TABS).toEqual([
      ["/economy/georgia", "Georgia"], ["/economy/united-states", "United States"], ["/economy/euro-area", "Euro area"],
      ["/economy/united-kingdom", "United Kingdom"], ["/economy/japan", "Japan"],
    ]);
  });

  it("the menu: the three tabs between United States and Emerging Markets, the owner's alone, for the page's sake", () => {
    const economy = menu.sections.find((s) => s.name === "Economy")!;
    expect(economy.tabs.map((t) => t.name)).toEqual(["Georgia", "United States", "Euro area", "United Kingdom", "Japan", "Emerging Markets"]);
    for (const t of economy.tabs.slice(2, 5)) expect([t.href, t.sees, t.why], t.name).toEqual([`/economy/${t.name.toLowerCase().replace(" ", "-")}`, "owner", "page"]);
    const seen = (role: string) => menuOf(role).find((s) => s.name === "Economy")!.tabs.map(([, name]) => name);
    expect(seen("viewer"), "a viewer's row is unchanged").toEqual(["Georgia", "United States", "Emerging Markets"]);
    expect(seen("owner")).toEqual(["Georgia", "United States", "Euro area", "United Kingdom", "Japan", "Emerging Markets"]);
  });

  it("each names inflation, the interest rate, unemployment and GDP growth as key figures, one exchange rate, and is the owner's only", () => {
    const key = (c: Country) => c.keyFigures.tiles.map((t) => (t.kind === "series" ? `${t.base} ${t.derive}` : t.kind));
    expect(THREE.map(key)).toEqual([
      ["CP0000EZCCM086NEST yoy", "ECBDFR raw", "ECBUNEMPEA raw", "CLVMNACSCAB1GQEA yoy"],
      ["IMFCPIYOYGBR raw", "IUDSOIA raw", "LRHUTTTTGBM156S raw", "NGDPRSAXDCGBQ yoy"],
      ["IMFCPIYOYJPN raw", "IRSTCI01JPM156N raw", "LRHUTTTTJPM156S raw", "JPNRGDPEXP yoy"],
    ]);
    expect(THREE.map((c) => c.exchangeRates?.tiles.map((t) => t.base))).toEqual([["DEXUSEU"], ["DEXUSUK"], ["DEXJPUS"]]);
    for (const c of THREE) {
      expect([c.ownerOnly, c.leaveOut, c.group, c.news], c.slug).toEqual([true, true, undefined, null]);
      // "A figure appears once on a page": the rate of the card is no key figure and stands in no group
      const rate = c.exchangeRates!.tiles[0].base;
      expect([...c.keyFigures.tiles, ...c.indicators.flatMap((g) => g.tiles)].filter((t) => "base" in t && t.base === rate), c.slug).toEqual([]);
      // what is drawn is what is read, and credited
      const read = c.reads.flatMap((r) => r.ids);
      const drawn = new Set([...c.indicators.flatMap((g) => [...g.tiles.map((t) => ("base" in t ? t.base : "")), ...g.charts.flatMap((ch) => (ch.kind === "lines" ? ch.lines.map((l) => l.series) : []))]), rate]);
      expect([...drawn].sort(), c.slug).toEqual([...read].sort());
      expect(new Set(read).size, `${c.slug}: each series is read once`).toBe(read.length);
      expect([...c.credits.series].sort(), c.slug).toEqual([...read].sort());
      expect(c.credits.fred, `${c.slug}: FRED's notice`).toBe(true);
    }
  });

  it("every series of the three is a row of the migrations", () => {
    const dir = path.resolve(__dirname, "../../supabase/migrations");
    const sql = readdirSync(dir).filter((f) => f.includes("spec0024")).map((f) => readFileSync(path.join(dir, f), "utf-8")).join("\n");
    const registered = new Set([...sql.matchAll(/\(\s*'([A-Z0-9]+)',\s*'(?:fred-third-party|ecbdata|imf)'/g)].map((m) => m[1]));
    expect(registered.size, "the check itself: 15 + 1 + 2 rows").toBe(18);
    expect([...new Set(THREE.flatMap((c) => c.reads.flatMap((r) => r.ids)))].sort()).toEqual([...registered].sort());
  });

  it("an exchange rate has four decimals by standing in the card; the yen's own two win", () => {
    expect(["DEXUSEU", "DEXUSUK", "DEXJPUS"].map(rateDigitsOf)).toEqual([4, 4, 2]);
  });

  it("a monthly 10-year yield is read far enough back for its change on a year, even when its newest month is two behind", () => {
    // on 5 January the newest stored month may still be November: its year-ago value is 14 months and 4 days back
    for (const [slug, id] of [["united-kingdom", "IRLTLT01GBM156N"], ["japan", "IRLTLT01JPM156N"]] as const) {
      const read = countryOf(slug)!.reads.find((r) => r.ids.includes(id))!;
      expect("months" in read ? read.months : 0).toBeGreaterThanOrEqual(24);
    }
  });
});

describe("the three on the template", () => {
  it("Japan: four key figures with their periods, GDP as the change on a year of quarterly values, unemployment to one decimal", () => {
    const root = draw(countryOf("japan")!, JAPAN_SERIES);
    const key = root.querySelector('[data-block="key"]')!;
    expect(tiles(key)).toEqual([
      ["Japan CPI, YoY", "2.3%", "Nov 2026"],
      ["Japan call money rate", "0.48%", "Nov 2026"],
      ["Japan Unemployment Rate", "2.6%", "Oct 2026"],
      ["Japan Real GDP, YoY", "1.5%", "Q3 2026"],
    ]);
    // one decimal, and its change in percentage points, as the other unemployment rates of the site
    const jobs = key.querySelectorAll('[data-testid="tile"]')[2];
    expect(jobs.textContent).toContain("pp");
    expect(jobs.textContent).not.toContain("bp");
  });

  it("Japan: the chart two thirds; beside it the yen per dollar with two decimals and, under it, the 10-year yield; every figure once", () => {
    const root = draw(countryOf("japan")!, JAPAN_SERIES);
    expect(within(root.querySelector('[data-testid="main-chart"]') as HTMLElement).getByRole("region").getAttribute("aria-label")).toBe("Inflation and the interest rate");
    expect(screen.getByTestId("inflation-rate-chart").getAttribute("data-drawn")).toBe("Inflation YoY | Call money rate");
    const beside = root.querySelector('[data-testid="beside-main"]')!;
    expect([...beside.querySelectorAll("section[aria-label]")].map((s) => s.getAttribute("aria-label"))).toEqual(["Exchange rates", "Inflation and interest rates"]);
    expect(tiles(beside)).toEqual([["JPY per USD", "156.78", "Dec 18, 2026"], ["Japan 10-Year Yield", "1.85%", "Nov 2026"]]);
    const all = [...root.querySelectorAll('[data-testid="tile"]')].map((t) => t.getAttribute("href"));
    expect(all.length).toBe(6);
    expect(new Set(all).size, "no figure twice").toBe(6);
    // nothing is left for a row under the chart
    expect([...root.querySelectorAll('[data-block="data"] [data-row]')].map((r) => r.getAttribute("data-row"))).toEqual(["main"]);
    expect(root.querySelector('[data-testid="sources"]')!.textContent).toContain("Sample: DEXJPUS.");
    expect(root.querySelector("footer")!.textContent).toContain("FRED");
    expect(screen.getByText("No country news in the last 30 days")).toBeTruthy();
  });

  it("an exchange rate without digits of its own has four decimals, whatever the words of its unit", () => {
    const euro = new Map([one("DEXUSEU", { title: "USD per EUR", symbol: "", frequency: "Daily", units: "U.S. Dollars to One Euro", points: daily(1.0876) })]);
    const root = draw(countryOf("euro-area")!, euro);
    expect(tiles(root)).toEqual([["USD per EUR", "1.0876", "Dec 18, 2026"]]);
  });

  it("a series with nothing stored is not drawn: no empty tile, no chart, no credit line", () => {
    const some = new Map([...JAPAN_SERIES].filter(([id]) => id !== "IMFCPIYOYJPN" && id !== "IRLTLT01JPM156N"));
    const root = draw(countryOf("japan")!, some);
    expect(tiles(root).map(([title]) => title)).toEqual(["Japan call money rate", "Japan Unemployment Rate", "Japan Real GDP, YoY", "JPY per USD"]);
    expect(root.querySelector('[data-testid="main-chart"]'), "the chart needs both of its lines").toBeNull();
    for (const words of ["Not in the registry", "No data has been loaded", "not available to viewers"]) expect(root.textContent).not.toContain(words);
    expect(root.querySelector("footer")!.textContent).not.toContain("IMFCPIYOYJPN");
  });
});
