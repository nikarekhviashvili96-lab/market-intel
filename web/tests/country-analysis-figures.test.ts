// SPEC-0018 REQ-1810 / PLAN-0014 T3 — the job (ingest/analysis_facts.py) reads the page's figures from
// lib/economy/analysis.json. This test keeps that list equal to the pages' own entries: the figures a page shows as
// stored, and no other, with the decimals the page writes them with.
import { describe, expect, it } from "vitest";
import analysis from "@/lib/economy/analysis.json";
import { COUNTRIES, type Country, type TileSpec } from "@/lib/economy/countries";
import { headlineOf } from "@/lib/headline";
import { GEORGIA_CATEGORIES } from "@/lib/news-category";
import { PORTFOLIOS } from "@/lib/pension";
import { regionOf } from "@/lib/news-regions";

type Figure = { id: string; digits: number };
type Listed = { slug: string; name: string; key: string[]; figures: Figure[]; forecasts: Figure[]; notGiven: string[]; news: string };
const listed = Object.values(analysis.countries) as Listed[];
const listedOf = (c: Country) => listed.find((l) => l.slug === c.slug)!;
/** The pages of PLAN-0015 have no analysis: SPEC-0018 REQ-1810 names the seven pages it is written for. */
const NOT_WRITTEN = ["euro-area", "japan", "united-kingdom"];
const WRITTEN = COUNTRIES.filter((c) => !NOT_WRITTEN.includes(c.slug));

const seriesOf = (t: TileSpec): string => {
  if ("base" in t) return t.base;
  if (t.kind === "fund-net-assets") return "PFGNAV";
  if (t.kind === "fund-participants") return "PFGPARTICIPANTS";
  return PORTFOLIOS.find((p) => p.id === t.portfolio)!.id;
};
const sorted = (ids: Iterable<string>) => [...new Set(ids)].sort();
/** An exchange rate is the only listed figure without a "%". */
const digitsOf = (id: string, digits?: number) =>
  /(USD|EUR)$/.test(id) ? headlineOf(id, "one per other", "", digits).digits : headlineOf(id, "Percent", "%").digits;

describe("the figures a country's analysis is written from", () => {
  it("names the seven country pages, each once", () => {
    expect(Object.keys(analysis.countries)).toEqual(["kz", "uz", "kg", "am", "az", "ge", "us"]);
    expect(sorted(listed.map((l) => l.slug))).toEqual(sorted(WRITTEN.map((c) => c.slug)));
    // every other page is named here, so a new country page must either get its list or be added on purpose
    expect(sorted(COUNTRIES.map((c) => c.slug).filter((s) => !listed.some((l) => l.slug === s)))).toEqual(NOT_WRITTEN);
  });

  it.each(WRITTEN.map((c) => [c.name, c] as const))("%s: exactly the figures its page shows as stored", (_, c) => {
    const l = listedOf(c);
    const everyTile = [...c.keyFigures.tiles, ...[...c.indicators, ...c.more].flatMap((g) => g.tiles)];
    // A policy rate read from a central bank's own page (PLAN-0012 T5) is the owner's alone and joined the page after
    // this list was decided: the job's list does not name it anywhere — it is neither read by the job nor given to the
    // writer, and is not part of the 18-month rule. Giving it would be a decision of its own, not a side effect.
    const policy = everyTile.filter((t) => t.kind === "policy-rate").map(seriesOf);
    for (const id of policy) expect(JSON.stringify(analysis), `${id} is not in the job's list`).not.toContain(id);
    const tiles = everyTile.filter((t) => t.kind !== "policy-rate");
    const key = c.keyFigures.tiles.filter((t) => t.kind !== "policy-rate");
    const asStored = tiles.filter((t) => t.kind === "series" && t.derive === "raw");
    const forecasts = tiles.filter((t) => t.kind === "forecast");
    const other = tiles.filter((t) => t.kind !== "forecast" && !asStored.includes(t));
    expect(l.name).toBe(c.name);
    expect(l.key).toEqual(key.map(seriesOf));
    expect(sorted(l.figures.map((f) => f.id))).toEqual(sorted(asStored.map(seriesOf)));
    expect(sorted(l.forecasts.map((f) => f.id))).toEqual(sorted(forecasts.map(seriesOf)));
    expect(sorted(l.notGiven)).toEqual(sorted(other.map(seriesOf)));
    // a series drawn both as stored and changed would be given as a raw value beside a change of it
    expect(l.notGiven.filter((id) => [...l.figures, ...l.forecasts].some((f) => f.id === id))).toEqual([]);
    for (const f of [...l.figures, ...l.forecasts]) {
      const tile = tiles.find((t) => seriesOf(t) === f.id)!;
      expect(f.digits, f.id).toBe(digitsOf(f.id, tile.kind === "series" ? tile.digits : undefined));
    }
  });

  it("the news each page's own block draws from", () => {
    for (const c of WRITTEN) {
      const l = listedOf(c);
      if (!c.news) expect(l.news).toBe("none");
      else if ("region" in c.news) {
        expect(l.news).toBe("georgia");
        expect(c.news.only).toEqual(analysis.georgiaNews.topics);
        expect(analysis.georgiaNews.sources).toEqual(regionOf(c.news.region).sources);
      } else expect(l.news).toBe("country");
    }
  });

  it("Georgia's two topics are the page's own rules, letter for letter, and the first two that are tried", () => {
    const rules = GEORGIA_CATEGORIES.slice(0, 2);
    expect(rules.map((r) => r.name)).toEqual(analysis.georgiaNews.topics);
    expect(analysis.georgiaNews.english).toEqual(rules.map((r) => r.rules[0].source));
    expect(analysis.georgiaNews.georgian).toEqual(rules.map((r) => r.rules[1].source));
  });

  it("FRED's figures are withheld from the writer (PLAN-0014 section 5, line 5)", () => {
    expect(analysis.withheldSources).toEqual(["fred", "fred-third-party"]);
  });
});
