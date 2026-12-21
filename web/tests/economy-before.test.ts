// SPEC-0017 AC-1703 / PLAN-0004 T1: the "before" record (tests/fixtures/economy-before.json, written once from the
// two old pages by e2e/economy-record.spec.ts) holds every block PLAN-0004 §1 lists as read from the old pages' code,
// in the four states the spec names — owner and viewer, an ordinary day and a late one (a stale Pension Fund tile, a
// tile hidden from viewers, the empty Georgia news list). A record that missed a block would let its loss pass.
// Texts in the record are shapes (e2e/economy-record.ts shapeOf): digits "#", month names "Mon", no signs.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { shapeOf, STATE_NAMES, type PageRecord, type StateName } from "@/e2e/economy-record";
import { GEORGIA_CATEGORIES } from "@/lib/news-category";
import { regionOf } from "@/lib/news-regions";
import { FRED_API_NOTICE, FRED_TERMS_URL } from "@/lib/registry";

const BEFORE = (JSON.parse(readFileSync(path.resolve(__dirname, "fixtures/economy-before.json"), "utf-8")) as {
  states: Record<StateName, Record<"/markets/us-economy" | "/markets/georgia", PageRecord>>;
}).states;

const series = (ids: string[]) => ids.map((id) => `/series/${id}`);
const VIEWER_NOTE = "This data is not available to viewers yet";

describe("the record of the old pages holds every block of PLAN-0004 §1", () => {
  it("has the four states, each with both pages", () => {
    expect(Object.keys(BEFORE).sort()).toEqual([...STATE_NAMES].sort());
    for (const state of STATE_NAMES) expect(Object.keys(BEFORE[state]).sort()).toEqual(["/markets/georgia", "/markets/us-economy"]);
  });

  for (const state of STATE_NAMES) {
    it(`/markets/us-economy as ${state}: header, four key figures, two charts with captions, FRED's notice`, () => {
      const r = BEFORE[state]["/markets/us-economy"];
      expect(r.header).toEqual({ title: "US Economy", description: "Inflation against the policy rate, and the labour market." });
      expect(r.figures.map((f) => f.href)).toEqual(series(["CPIAUCSL", "DFF", "UNRATE", "PAYEMS"]));
      for (const f of r.figures) {
        expect(f.group).toBe("US Economy key figures");
        expect(f.label).not.toBe("");
        expect(f.text.length, `${f.href}: a value or a note`).toBeGreaterThan(f.label.length);
      }
      expect(r.charts.map((c) => c.title)).toEqual(["Inflation vs the Fed funds rate", "Payrolls and unemployment"]);
      expect(r.charts[0].caption).toContain("year-on-year %");
      expect(r.charts[0].caption).toContain("# years. Latest: CPI");
      expect(r.charts[1].caption).toContain("change on the month in thousands");
      expect(r.charts[1].caption).toContain("# years. Latest:");
      for (const c of r.charts) expect(c.series.length > 0 || Boolean(c.empty), `${c.title}: plotted series or its empty line`).toBe(true);
      // no news, no calendar, no stale badge
      expect(r.lists).toEqual([]);
      expect(r.figures.some((f) => f.stale)).toBe(false);
      expect(r.credits).toContain(shapeOf(FRED_API_NOTICE));
      expect(r.links).toContain(FRED_TERMS_URL);
      expect(r.seriesLinks).toEqual(series(["CPIAUCSL", "DFF", "PAYEMS", "UNRATE"]));
    });

    it(`/markets/georgia as ${state}: header, the three tile groups, two charts, the news block, the sources`, () => {
      const r = BEFORE[state]["/markets/georgia"];
      const viewer = state.startsWith("viewer");
      const late = state.endsWith("late");
      expect(r.header.title).toBe("Georgia");
      expect(r.header.description).toContain(`shows four topics only: ${GEORGIA_CATEGORIES.map((c) => c.name).join(", ")}.`);

      const group = (name: string) => r.figures.filter((f) => f.group === name);
      expect(group("National Bank of Georgia").map((f) => f.href)).toEqual(series(["NBGPOLICYRATE", "NBGGELUSD", "NBGGELEUR"]));
      expect(group("Geostat").map((f) => f.href)).toEqual(series(["GEOSTATCPIYOY", "GEOSTATUNEMP", "GEOSTATGDPYOY"]));
      const pension = group("Pension Fund of Georgia");
      expect(pension.map((f) => f.href)).toEqual(series(["PFGNAV", "PFGUNITCONS", "PFGUNITBAL", "PFGUNITDYN", "PFGPARTICIPANTS"]));
      expect(pension.map((f) => f.label)).toEqual([
        "Pension Fund net assets", "Conservative portfolio, YTD", "Balanced portfolio, YTD", "Dynamic portfolio, YTD", "Pension participants",
      ]);
      expect(r.figures.length).toBe(11);
      expect(r.seriesLinks.length).toBe(11);

      // a tile hidden from viewers: the National Bank's source is not shareable in the sample data
      for (const f of group("National Bank of Georgia")) expect(f.text.includes(VIEWER_NOTE), `${state} ${f.href}`).toBe(viewer);
      expect(r.figures.some((f) => f.value !== null), "some tile shows a value").toBe(true);
      // a stale Pension Fund tile on the late day, and no stale badge on an ordinary one
      expect(r.figures.filter((f) => f.stale).map((f) => f.href)).toEqual(late ? ["/series/PFGNAV"] : []);
      if (late) expect(pension[0].text).toContain("stale");

      expect(r.charts.map((c) => c.title)).toEqual(["Inflation vs the policy rate", "Unit price of each pension portfolio"]);
      expect(r.charts.map((c) => c.label)).toEqual(["Inflation and the policy rate", "The three pension portfolios"]);
      expect(r.charts[0].caption).toContain("the rate in force at each month's end. # years. Latest: CPI");
      expect(r.charts[0].series).toEqual(["CPI YoY", "Policy rate"]);
      expect(r.charts[1].caption).toContain("Lari per unit, each portfolio starting at #");
      expect(r.charts[1].series).toEqual(["Conservative", "Balanced", "Dynamic"]);

      expect(r.lists.length).toBe(1);
      const news = r.lists[0];
      expect({ label: news.label, heading: news.heading }).toEqual({ label: "Georgia news", heading: "Latest Georgia news" });
      expect(news.links).toEqual([{ text: "All Georgia news →", href: "/markets/news?region=georgia" }]);
      const credit = `${shapeOf(regionOf("georgia").credit)}.`;
      if (viewer) {
        // the news sources are not shareable: the viewer's sentence, on either day
        expect(news.empty).toBe("Georgia news is not available to viewers yet.");
        expect(news.headlines).toEqual([]);
        expect(r.credits).not.toContain(credit);
      } else if (late) {
        expect(news.empty).toBe("No Georgia news has been loaded yet.");
        expect(news.headlines).toEqual([]);
        expect(r.credits).not.toContain(credit);
      } else {
        expect(news.empty).toBeNull();
        expect(news.headlines.length).toBe(5);
        const topics = GEORGIA_CATEGORIES.map((c) => c.name as string);
        for (const h of news.headlines) {
          expect(topics, h.title).toContain(h.topic);
          expect(h.href).toMatch(/^https:\/\/example\.test\/georgia\//);
          expect(h.publisher).not.toBe("");
          expect(h.published).toMatch(/^\d{4}-\d\d-\d\dT/);
        }
        expect(r.credits).toContain(credit);
      }
      // the sources footer: Geostat's and the Pension Fund's lines for everyone, the National Bank's too (the registry
      // is readable by a viewer), and no FRED notice
      expect(r.credits.filter((c) => c.startsWith("Sample:")).length).toBe(3);
      expect(r.credits).not.toContain(shapeOf(FRED_API_NOTICE));
    });
  }
});
