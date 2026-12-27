// SPEC-0018 step B / PLAN-0010 T6–T7: the five countries of the group "emerging-markets" and the three things only
// their entries ask of the template — a period with its frequency, a labelled forecast, and leaving out what is not
// stored or not visible to the reader. The template learns nothing about any of the five.
import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CountryView from "@/app/economy/CountryView";
import { COUNTRIES, COUNTRY_TABS, countryOf, type Country, type TileSpec } from "@/lib/economy/countries";
import type { SeriesData } from "@/lib/load-many";

type ChartProps = { testId: string; lines?: { name: string }[] };
vi.mock("@/app/components/lazy-charts", () => ({
  LinesChart: (p: ChartProps) => <div data-testid={p.testId} />,
  BarsLineChart: (p: ChartProps) => <div data-testid={p.testId} />,
}));
vi.mock("@/app/components/AppNav", () => ({ AccountLinks: () => null }));
afterEach(cleanup);

const NOW = new Date("2026-12-21T12:00:00Z");
const FIVE = COUNTRIES.filter((c) => c.group === "emerging-markets");
// the dram's rate came by a migration of its own (D-144)
const MIGRATION = ["20261225000400_spec0018_emerging_markets_figures.sql", "20261226002300_spec0018_armenia_rate.sql"].map((name) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", name), "utf-8")).join("\n");
/** The registry rows of the migration: id → source, short title, units, symbol, frequency, credit line. */
const REGISTRY = new Map(
  [...MIGRATION.matchAll(/\('([A-Z0-9]+)', '([a-z]+)', '([^']*)', '([^']*)',\s*'[^']*',\s*'([^']*)', '([^']*)', '([^']*)', 'none', (\d+),\s*'([^']*)'/g)].map((m) => [
    m[1],
    { id: m[1], source_id: m[2], title: m[3], short_title: m[4], units: m[5], unit_symbol: m[6], frequency: m[7], stale_after_business_days: Number(m[8]), credit_line: m[9] },
  ]),
);
const SHAREABLE = new Set(["imf", "wbdata", "nbk"]);
const FORECAST = /^IMFWEO/;
const seriesOf = (t: TileSpec) => ("base" in t ? t.base : t.kind);
const groupsOf = (c: Country) => [...c.indicators, ...c.more];
const linesOf = (c: Country) => groupsOf(c).flatMap((g) => g.charts).map((ch) => (ch.kind === "lines" ? ch.lines : [ch.bars, ch.line]).map((l) => l.series));

function points(id: string): { date: string; value: number }[] {
  if (FORECAST.test(id)) return [2025, 2026, 2027, 2028].map((y) => ({ date: `${y}-01-01`, value: y - 2020 + 0.5 }));
  switch (REGISTRY.get(id)?.frequency) {
    case "Annual":
      return [2023, 2024, 2025].map((y) => ({ date: `${y}-01-01`, value: y - 2020 }));
    case "Monthly":
      return Array.from({ length: 14 }, (_, i) => ({ date: new Date(Date.UTC(2025, 9 + i, 1)).toISOString().slice(0, 10), value: 5 + i / 10 }));
    default:
      return [{ date: "2026-12-17", value: 512.3 }, { date: "2026-12-18", value: 513.4 }];
  }
}
/** What is stored for an entry, but `without` some series; a viewer gets no values of a source that is not shareable. */
function stored(entry: Country, role: "owner" | "viewer" = "owner", without: string[] = []): Map<string, SeriesData> {
  return new Map(
    entry.reads.flatMap((r) => r.ids).map((id) => {
      const row = REGISTRY.get(id)!;
      const shareable = SHAREABLE.has(row.source_id);
      return [id, { row, shareable, points: without.includes(id) || (role === "viewer" && !shareable) ? [] : points(id), lastUpdate: null } as unknown as SeriesData];
    }),
  );
}
const draw = (entry: Country, role: "owner" | "viewer", series = stored(entry, role)) => render(<CountryView entry={entry} series={series} role={role} news={null} now={NOW} />).container;
const tilesIn = (root: Element) => [...root.querySelectorAll('[data-testid="tile"]')];
const hrefs = (root: Element) => tilesIn(root).map((t) => t.getAttribute("href"));

describe("five entries on the one template (T6)", () => {
  it("Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan, after the two countries that have a tab of their own", () => {
    expect(FIVE.map((c) => [c.slug, c.name])).toEqual([
      ["kazakhstan", "Kazakhstan"], ["uzbekistan", "Uzbekistan"], ["kyrgyzstan", "Kyrgyzstan"], ["armenia", "Armenia"], ["azerbaijan", "Azerbaijan"],
    ]);
    expect(COUNTRIES.slice(-5)).toEqual(FIVE);
    expect(COUNTRY_TABS.map(([, name]) => name), "a country of a group has no tab of its own").toEqual(["Georgia", "United States", "Euro area", "United Kingdom", "Japan"]);
  });

  it("every series of an entry is in the migration, is read once, and stands in one group only", () => {
    expect(REGISTRY.size, "the check itself: the migrations' rows were read").toBe(30);
    const all = FIVE.flatMap((c) => c.reads.flatMap((r) => r.ids));
    expect(new Set(all).size, "no two entries share a series").toBe(all.length);
    expect([...all].sort()).toEqual([...REGISTRY.keys()].sort());
    for (const c of FIVE) {
      // with what is read for the owner alone: the policy rate (PLAN-0012 T5; its rows are the migration 20261225001000)
      const read = c.reads.flatMap((r) => [...r.ids, ...(r.owner ?? [])]);
      expect(c.reads.flatMap((r) => r.owner ?? []), `${c.slug}: the owner's alone`).toEqual([c.keyFigures.tiles.map(seriesOf)[3]]);
      const tiles = groupsOf(c).flatMap((g) => g.tiles);
      expect(new Set(tiles.map((t) => JSON.stringify(t))).size, `${c.slug}: no figure twice`).toBe(tiles.length);
      expect([...new Set([...tiles.map(seriesOf), ...linesOf(c).flat()])].sort(), `${c.slug}: what is drawn is what is read`).toEqual([...read].sort());
      expect([...c.credits.series].sort(), `${c.slug}: the credits of its own series`).toEqual([...read].sort());
      // the spec's order: inflation, GDP growth, the currency per US dollar
      const key = c.keyFigures.tiles.map(seriesOf);
      expect(key.slice(0, 2).map((id) => id.slice(0, -3)), c.slug).toEqual(["IMFCPIYOY", "WBGDPGROWTH"]);
      expect(key.length, c.slug).toBe(4);
      expect(key[2], `${c.slug}: the third is its central bank's rate`).toMatch(/^[A-Z]{3,4}[A-Z]{3}USD$/);
      expect(key[3], `${c.slug}: the fourth is the policy rate (step B2)`).toMatch(/^[A-Z]{3,4}POLICYRATE$/);
      expect(c.keyFigures.tiles[3].kind, c.slug).toBe("policy-rate");
      // one history chart per key figure, each of that figure alone
      expect(linesOf(c), c.slug).toEqual(key.map((id) => [id]));
    }
  });

  it("a forecast is never a key figure and never a line of any chart — for every country of the list", () => {
    for (const c of COUNTRIES) {
      expect(c.keyFigures.tiles.filter((t) => (t as TileSpec).kind === "forecast" || FORECAST.test(seriesOf(t))), c.slug).toEqual([]);
      expect(linesOf(c).flat().filter((id) => FORECAST.test(id)), c.slug).toEqual([]);
      const plain = groupsOf(c).flatMap((g) => g.tiles).filter((t) => t.kind !== "forecast" && FORECAST.test(seriesOf(t)));
      expect(plain, `${c.slug}: a forecast series is drawn only as a forecast`).toEqual([]);
    }
  });
});

describe("what the five ask of the template (T7)", () => {
  it("every figure has its period with its frequency, a rate its day, a percentage one decimal", () => {
    const root = draw(countryOf("kazakhstan")!, "owner");
    const shown = tilesIn(root).map((t) => [t.getAttribute("title"), t.querySelector('[data-testid="tile-value"]')?.textContent, t.querySelector('[data-testid="tile-date"]')?.textContent]);
    expect(shown).toEqual([
      ["Kazakhstan CPI, YoY", "6.3%", "Nov 2026, monthly"],
      ["Kazakhstan Real GDP growth", "5.0%", "2025, annual"],
      ["KZT per USD", "513.40", "Dec 18, 2026, daily"],
      ["Kazakhstan Unemployment, modelled ILO estimate", "5.0%", "2025, annual"],
      // the first two years from the current one on, not 2025's estimate and not the far years
      ["Kazakhstan Real GDP growth, IMF forecast", "6.5%", "IMF forecast 2026, annual"],
      ["Kazakhstan Real GDP growth, IMF forecast", "7.5%", "IMF forecast 2027, annual"],
      ["Kazakhstan Inflation, IMF forecast", "6.5%", "IMF forecast 2026, annual"],
      ["Kazakhstan Inflation, IMF forecast", "7.5%", "IMF forecast 2027, annual"],
    ]);
    expect(root.querySelector('[data-block="key"]')!.textContent).not.toContain("forecast");
    // a forecast has no change and no 1-year line: it is one value for one year
    for (const t of tilesIn(root).filter((x) => x.textContent!.includes("IMF forecast 20"))) expect(t.textContent).not.toMatch(/1Y|vs prior/);
  });

  it("a caption names the rate's first stored day and as many years as are drawn", () => {
    const kz = countryOf("kazakhstan")!;
    const captionIn = (root: Element, id: string) => root.querySelector(`[data-testid="${id}"]`)!.closest('[data-slot="card"]')!.textContent;
    const series = stored(kz);
    const years = (n: number) => Array.from({ length: n }, (_, i) => ({ date: `${2026 - n + i}-01-01`, value: 4 }));
    series.get("WBGDPGROWTHKAZ")!.points = years(10);
    const root = draw(kz, "owner", series);
    expect(captionIn(root, "rate-history")).toContain("Official rate. Since Dec 17, 2026. Latest: Dec 18, 2026.");
    expect(captionIn(root, "growth-history")).toContain("Percent change from the year before; 10 years. Latest: 2025.");
    expect(captionIn(root, "inflation-history"), "fourteen months are stored").toContain("Percent change from a year earlier; 14 months. Latest: Nov 2026.");
    cleanup();
    series.get("WBGDPGROWTHKAZ")!.points = years(1);
    series.get("IMFCPIYOYKAZ")!.points = Array.from({ length: 119 }, (_, i) => ({ date: new Date(Date.UTC(2017, i, 1)).toISOString().slice(0, 10), value: 5 }));
    const later = draw(kz, "owner", series);
    expect(captionIn(later, "growth-history")).toContain("; 1 year. Latest: 2025.");
    expect(captionIn(later, "inflation-history"), "119 months, January 2017 to November 2026").toContain("; 10 years. Latest: Nov 2026.");
  });

  it("the two older pages keep their text: no frequency after a period", () => {
    const geo = countryOf("georgia")!;
    const row = { id: "GEOSTATCPIYOY", source_id: "geostat", title: "x", short_title: "Georgia CPI, YoY", units: "Percent", unit_symbol: "%", frequency: "Monthly", stale_after_business_days: 9999, credit_line: "Geostat" };
    const root = draw(geo, "owner", new Map([["GEOSTATCPIYOY", { row, shareable: true, points: points("IMFCPIYOYKAZ").length ? [{ date: "2026-11-01", value: 4 }] : [], lastUpdate: null } as unknown as SeriesData]]));
    expect(root.querySelector('[data-testid="tile-date"]')?.textContent).toBe("Nov 2026");
    expect(root.textContent, "and still say that a figure is missing").toContain("Not in the registry");
  });

  it("what is not stored is not drawn: no tile, no note, no link, no chart, no credit line", () => {
    const kz = countryOf("kazakhstan")!;
    const root = draw(kz, "owner", stored(kz, "owner", ["NBKKZTUSD", "WBUNEMPKAZ", "IMFWEOCPIFKAZ"]));
    expect(hrefs(root)).toEqual(["/series/IMFCPIYOYKAZ", "/series/WBGDPGROWTHKAZ", "/series/IMFWEOGDPFKAZ", "/series/IMFWEOGDPFKAZ"]);
    expect(root.innerHTML).not.toMatch(/NBKKZTUSD|National Bank of Kazakhstan|KZT|No data|not available|Not in the registry/);
    expect(root.querySelector("footer")!.textContent).toContain("Consumer Price Index");
    // nothing stored at all: the blocks stay in their order, with no figure and no empty box
    cleanup();
    const bare = draw(kz, "owner", new Map());
    expect(tilesIn(bare)).toEqual([]);
    expect(bare.querySelectorAll('[data-block="data"] > *').length).toBe(0);
  });

  it("a viewer's page holds nothing of a source that is not shareable; the owner's page has it", () => {
    for (const [slug, id, bank] of [["uzbekistan", "CBUUZSUSD", "Central Bank of Uzbekistan"], ["kyrgyzstan", "NBKRKGSUSD", "National Bank of the Kyrgyz Republic"], ["armenia", "CBAAMDUSD", "Central Bank of Armenia"], ["azerbaijan", "CBARAZNUSD", "Central Bank of Azerbaijan"]] as const) {
      const entry = countryOf(slug)!;
      const owner = draw(entry, "owner").innerHTML;
      expect(owner, slug).toContain(`/series/${id}`);
      expect(owner, slug).toContain(`Source: ${bank}`);
      cleanup();
      const viewer = draw(entry, "viewer").innerHTML;
      expect(viewer, slug).not.toContain(id);
      expect(viewer, slug).not.toContain(bank);
      expect(viewer, `${slug}: no note in its place`).not.toContain("not available to viewers");
      cleanup();
    }
  });

  it("a late figure keeps its place with the stale badge", () => {
    const kz = countryOf("kazakhstan")!;
    const series = stored(kz);
    series.get("NBKKZTUSD")!.points = [{ date: "2026-11-30", value: 500 }, { date: "2026-12-01", value: 501 }];
    const late = tilesIn(draw(kz, "owner", series)).filter((t) => t.textContent!.includes("stale"));
    expect(late.map((t) => t.getAttribute("href"))).toEqual(["/series/NBKKZTUSD"]);
  });
});
