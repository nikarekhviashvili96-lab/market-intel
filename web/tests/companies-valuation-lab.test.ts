// @vitest-environment node
// The valuation lab's figures on the site's side (D-772): what the calculation hands out beside its answer is passed on whole, read
// strictly, and asked for part by part; typed years travel under their case. The sample is the real calculation's own
// (tests/valuation_lab_sample.py, Python), of an invented company.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readLab, readLabParts, readValuation, Unreadable, type Lab } from "@/lib/companies/valuation";
import { readYears } from "@/lib/companies/valuation-address";
import { forPage, settingsOf, valuesOf } from "@/lib/companies/valuation-service";

const SAMPLE = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "valuation-lab-sample.json"), "utf8")) as { whole: Record<string, unknown> & { lab: unknown } };
const whole = () => structuredClone(SAMPLE.whole);
/** The lab as it arrives, loose enough for a test to spoil it. */
type Raw = { parts: string[]; views: { football_field: Record<string, unknown>[]; cases: object }; one_at_a_time: { base: { text: string } }; growth_by_margin: { rows: { value: unknown }[][] } };
const lab = () => whole().lab as Raw;
const cents = (text: string) => Math.round(Number(text.replace(/,/g, "").replace("\u2212", "-").replace("+", "")) * 100);

describe("the lab beside the answer", () => {
  it("is passed to the page whole, and the answer beside it stays the block's own", () => {
    const page = forPage(whole()) as { lab: unknown; answer: object };
    expect(page.lab).toEqual(SAMPLE.whole.lab);
    expect(() => readValuation(page)).not.toThrow();
    expect(JSON.stringify(page.answer)).not.toContain('"bridge"'); // the block's answer is cut as before
    const plain: Record<string, unknown> = whole();
    delete plain.lab;
    expect(forPage(plain)).not.toHaveProperty("lab");
  });

  it("reads every part, and the page can show the texts as they stand", () => {
    const read: Lab = readLab(lab());
    expect(read.parts).toEqual(["views", "one_at_a_time", "growth_by_margin"]);
    const views = read.views!;
    expect(views.return_on_capital_basis.name).toBe("average capital");
    expect(views).not.toHaveProperty("cost_and_growth_said"); // one rule since 2026-12-31: the table counts as the slider, and no note explains a difference
    for (const name of ["bear", "base", "bull"] as const) {
      const walk = views.cases[name]!.summary!;
      expect(walk.parts.map((part) => part.id)).toEqual(["years_first", "years_later", "terminal_value", "cash", "long_term_investments", "debt", "pension_deficit", "preferred_shares", "minority_interests"]);
      // as shown: the parts and the cent or two of their rounding are the value
      expect(walk.parts.reduce((sum, part) => sum + cents(part.per_share.text), 0) + cents(walk.rounding.text)).toBe(cents(walk.value.text));
      expect(views.cases[name]!.forecast!.years).toHaveLength(10);
    }
    expect(views.cases.base!.forecast!.years[0].growth_origin).toBe("mine");
    expect(views.history.years).toHaveLength(5);
    expect(views.football_field.map((bar) => bar.id)).toEqual(["dcf_cases", "dcf_cost_and_growth", "economic_profit", "peers_ev_to_ebitda", "peers_ev_to_ebit", "peers_price_to_earnings", "peers_ev_to_revenue", "own_multiples", "price_range_52_weeks", "analyst_targets"]);
    const base = views.scenarios.cases.base!.value!;
    expect(views.football_field[1].middle).toEqual(base);
    expect(read.growth_by_margin!.rows[2][2].value).toEqual(base);
    expect(read.one_at_a_time!.base).toEqual(base);
  });

  it.each<[string, (lab: Raw) => void]>([
    ["a number whose text is another number", (one) => (one.one_at_a_time.base.text = "1.00")],
    ["a bar with a range and a reason", (one) => (one.views.football_field[0].reason = "none")],
    ["a bar with neither", (one) => Object.assign(one.views.football_field[0], { low: null, middle: null, high: null })],
    ["a table of four rows", (one) => one.growth_by_margin.rows.pop()],
    ["a cell with no value and no reason", (one) => (one.growth_by_margin.rows[0][0].value = null)],
    ["a part that was not asked for", (one) => (one.parts = ["views"])],
    ["a part that is not one", (one) => (one.parts = ["views", "everything"])],
    ["a case that is not one", (one) => Object.assign(one.views.cases, { best: {} })],
  ])("%s is no lab", (_, spoil) => {
    const one = lab();
    spoil(one);
    expect(() => readLab(one)).toThrow(Unreadable);
  });

  it("a heavy part alone is a lab too", () => {
    expect(readLab({ parts: ["growth_by_margin"], growth_by_margin: lab().growth_by_margin }).growth_by_margin!.rows).toHaveLength(5);
  });
});

describe("what a request for the lab may say", () => {
  it("the parts are of the list, in its order, and at least one", () => {
    expect(readLabParts(["growth_by_margin", "views"])).toEqual(["views", "growth_by_margin"]);
    for (const raw of [[], ["all"], "views", null, [1], { views: true }]) expect(readLabParts(raw)).toBeNull();
  });
  it("the lab is asked with the searches, as the block is: the page reads the answer beside it strictly", () => {
    expect(settingsOf(["one_at_a_time"])).toEqual({ searches: true, lab: ["one_at_a_time"] });
    expect(settingsOf(null)).toEqual({ searches: true });
  });
  it("typed years are of one case, a driver, a year of the ten and a number, and travel under their case", () => {
    const years = readYears({ case: "base", years: { growth: { "3": "20", "10": "-4.5" }, margin: { "1": "19" } } });
    expect(years).toEqual({ case: "base", years: { growth: { "3": "20", "10": "-4.5" }, margin: { "1": "19" } } });
    expect(valuesOf({ base: { growth: "12" }, shared: { wacc_direct: "9" } }, years)).toEqual({ base: { growth: "12", years: years!.years }, shared: { wacc_direct: "9" } });
    expect(valuesOf({ base: { growth: "12" } }, null)).toEqual({ base: { growth: "12" } });
    expect(valuesOf({}, { case: "bull", years: {} })).toEqual({});
    for (const raw of [
      null, [], { years: { growth: { "3": "20" } } }, { case: "best", years: {} }, { case: "shared", years: {} }, { case: "base" }, { case: "base", years: { cash: { "3": "5" } } },
      { case: "base", years: { growth: { "0": "20" } } }, { case: "base", years: { growth: { "11": "20" } } }, { case: "base", years: { growth: { "03": "20" } } },
      { case: "base", years: { growth: { "3": 20 } } }, { case: "base", years: { growth: { "3": "1e3" } } }, { case: "base", years: { growth: "20" } }, { case: "base", years: {}, more: 1 },
    ])
      expect(readYears(raw)).toBeNull();
  });
});
