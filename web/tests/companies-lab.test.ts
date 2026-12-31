import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readLabValuation } from "../lib/companies/lab-ask";
import { axis, field, isDrawn, isPoint, pieces, scale, waterfall } from "../lib/companies/lab-picture";
import { barName, METHODS, methodOf, partName, RAIL, TO_ONE_SHARE, wordsOf } from "../lib/companies/lab-words";
import type { Bar } from "../lib/companies/valuation";
import { FIELD_NAMES } from "../lib/companies/valuation-words";
import { forPage } from "../lib/companies/valuation-service";

const { whole } = JSON.parse(readFileSync(path.resolve(__dirname, "fixtures/valuation-lab-sample.json"), "utf8")) as { whole: object };
const got = readLabValuation(forPage(whole))!;
const views = got.lab!.views!;
const num = (exact: string) => ({ exact, text: exact.replace("-", "\u2212") });
const bar = (low: string | null, middle: string | null, high: string | null, kind = "calculation"): Bar =>
  ({ id: "x", low: low && num(low), middle: middle && num(middle), high: high && num(high), how: "", independent_of_dcf: false, kind, reason: low ? null : "No peers.", figures: {} }) as unknown as Bar;

describe("the answer of the lab", () => {
  it("reads the engine's own sample, with what the price implies", () => {
    expect(got.impliedAt).toMatchObject({ driver: "growth" });
    expect(got.lab!.one_at_a_time!.lines).toHaveLength(5);
    expect(views.football_field).toHaveLength(10);
  });
  it("is refused as a whole when it is not in the expected form", () => {
    expect(() => readLabValuation(null)).toThrow();
    expect(() => readLabValuation({ lab: {} })).toThrow();
  });
});

describe("places in the pictures", () => {
  it("draws a bar only with all three figures and no reason", () => {
    expect(isDrawn(bar("1", "2", "3"))).toBe(true);
    expect(isDrawn(bar(null, null, null))).toBe(false);
    expect(isPoint(bar("2", "2", "2") as never)).toBe(true);
  });
  it("sets bars and price on one scale, with room at both ends, below nought too", () => {
    const { bars, price } = field([bar("-10", "0", "10"), bar("0", "20", "40")] as never, num("50"), 10);
    expect(bars[0].low).toBeCloseTo(10);
    expect(price).toBeCloseTo(90);
    expect(bars[0].middle).toBeLessThan(bars[1].middle);
    expect(bars[1].low).toBeCloseTo(bars[0].middle);
  });
  it("does not fail on one value alone or on none", () => {
    expect(Number.isFinite(scale([5], 10)(5))).toBe(true);
    expect(field([], null, 10).bars).toEqual([]);
  });
  it("walks from part to part: a negative part goes down from where the last one ended", () => {
    const part = (id: string, value: string) => ({ id, per_share: num(value) });
    const { steps, value, zero } = waterfall([part("a", "60"), part("b", "-20")] as never, num("40"), num("50"), 90);
    expect(steps[0].up).toBe(true);
    expect(steps[1].up).toBe(false);
    expect(steps[1].to).toBeCloseTo(steps[0].end);
    expect(steps[1].end).toBeCloseTo(value.to);
    expect(value.from).toBeCloseTo(zero);
  });
  it("keeps a value below nought under the line", () => {
    const { value, zero } = waterfall([{ id: "a", per_share: num("-30") }] as never, num("-30"), num("10"), 90);
    expect(value.to).toBeCloseTo(zero);
    expect(value.from).toBeLessThan(zero);
  });
  it("breaks a line where a year has no figure", () => {
    expect(pieces([1, 2, null, 4]).map((one) => one.length)).toEqual([2, 1]);
  });
  it("gives an axis of round numbers around all values", () => {
    const marks = axis([3, 47]);
    expect(marks[0]).toBeLessThanOrEqual(3);
    expect(marks.at(-1)).toBeGreaterThanOrEqual(47);
  });
});

describe("names", () => {
  it("has every input of the page once in the rail", () => {
    const all = [...RAIL.flatMap(({ sliders, fields }) => [...sliders, ...fields]), ...TO_ONE_SHARE];
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(Object.keys(FIELD_NAMES).sort());
  });
  it("names every bar and part of the engine, and never shows an identifier", () => {
    for (const one of views.football_field) expect(barName(one)).not.toMatch(/_/);
    for (const part of views.cases.base!.summary!.parts) expect(partName(part.id)).not.toMatch(/_/);
    expect(wordsOf("a_new_figure")).not.toMatch(/_/);
  });
  it("gives each bar to a method he can choose, or to none", () => {
    for (const one of views.football_field) expect([null, ...METHODS]).toContain(methodOf(one));
  });
});

describe("the lab's own code", () => {
  it("formats and rounds no figure of the engine", () => {
    const folder = path.resolve(__dirname, "../app/companies/lab");
    const files = readdirSync(folder);
    expect(files.length).toBeGreaterThan(12);
    for (const file of files) {
      const code = readFileSync(path.join(folder, file), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(code, file).not.toMatch(/NumberFormat|toLocaleString|toPrecision|formatValue|companies\/words/);
      // the places of the lines and the width they are drawn in: no figure
      if (file !== "Charts.tsx") expect(code, file).not.toMatch(/toFixed|Math\.round|parseFloat|parseInt/);
    }
  });
});
