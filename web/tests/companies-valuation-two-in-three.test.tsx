// @vitest-environment jsdom
// SPEC-0027 §4e, REQ-2736, REQ-2737 (AC-2738, AC-2739): the line "two in three" under Bear, Base and Bull, and the sentence beside a
// growth or a margin outside it, each in the engine's own words, wherever the specification puts them: the page, its phone view (the same
// components) and the PDF. On the INVENTED samples, whose answers the real rules and engine made.
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import Paper from "@/app/companies/lab/Paper";
import Scenarios from "@/app/companies/lab/Scenarios";
import ValuationBehind from "@/app/companies/ValuationBehind";
import ValuationSlider from "@/app/companies/ValuationSlider";
import { CasesTable } from "@/app/companies/ValuationValues";
import { sampleAnswer } from "@/e2e/valuation-sample";
import { readLabValuation } from "@/lib/companies/lab-ask";
import { readValuation, type Case, type Mine, type Valuation } from "@/lib/companies/valuation";
import { forPage } from "@/lib/companies/valuation-service";
import { outsideOf, reasonOf } from "@/lib/companies/valuation-words";

const LINE = "Of US companies of all sizes whose margins were about as steady and as high as ZZFORG's, two in three had a margin between 8% and 21% five years later. Of those whose revenue had grown about as fast and as steadily, two in three grew between 0% and 11% a year over the next five years. Each holds alone, not for both together: both at once held for about one in two.";
const ABOVE = "Above this range: at most about one in six such companies of all sizes did better.";
const GROWTH = `Over the first five years this is 30.3% a year on average. ${ABOVE}`;
const read = (ticker: string, mine: Mine = {}) => readValuation(sampleAnswer(ticker, mine));
const texts = (container: HTMLElement, id: string) => [...container.querySelectorAll(`[data-testid="${id}"]`)].map((one) => one.textContent);
const nothing = { refusedAt: () => null, onSet: () => {}, cleared: 0, stands: () => true, old: false };
const behind = (valuation: Valuation, which: Case, mine: Mine) => render(<ValuationBehind which={which} valuation={valuation} mine={mine} {...nothing} />).container;
const notes = (container: HTMLElement, field: string) => [...container.querySelectorAll(`[data-input="${field}"] [data-note]`)].map((one) => one.textContent);

afterEach(cleanup);

describe("the line two in three", () => {
  it("stands once under the three cases, after the sentence on the range", () => {
    const { container } = render(<CasesTable valuation={read("ZZFORG")} old={false} />);
    expect(texts(container, "valuation-two-in-three")).toEqual([LINE]);
    const range = container.querySelector('[data-testid="valuation-range"]')!;
    expect(range.nextElementSibling?.getAttribute("data-testid")).toBe("valuation-two-in-three");
  });
  it("stands in the lab's view Scenarios too, where the three cases stand side by side, after the sentence on the range", () => {
    const valuation = readLabValuation(forPage((JSON.parse(readFileSync(path.resolve(__dirname, "fixtures/valuation-lab-sample.json"), "utf8")) as { whole: object }).whole));
    expect(valuation.range).toMatch(/range/);
    const scenarios = (one: typeof valuation) => render(<Scenarios valuation={one} views={one.lab!.views!} bars={[]} old={false} />).container;
    const container = scenarios(valuation);
    expect(texts(container, "valuation-range")).toEqual([valuation.range]);
    expect(texts(container, "valuation-two-in-three")).toEqual([LINE]);
    expect(container.querySelector('[data-testid="valuation-range"]')!.nextElementSibling?.getAttribute("data-testid")).toBe("valuation-two-in-three");
    cleanup();
    const without = scenarios({ ...valuation, range: null, alike: null });
    expect([...texts(without, "valuation-range"), ...texts(without, "valuation-two-in-three")]).toEqual([]);
  });
  it("says in words when too few companies were counted, and is absent for a financial company and in an older answer", () => {
    expect(read("NOREVENUE").alike?.line).toBe("No comparison: too few companies like this one were counted.");
    expect(read("BANK").alike).toBeNull();
    const older = sampleAnswer("ZZFORG") as { two_in_three?: unknown };
    delete older.two_in_three;
    expect(readValuation(older).alike).toBeNull();
    expect(texts(render(<CasesTable valuation={readValuation(older)} old={false} />).container, "valuation-two-in-three")).toEqual([]);
  });
  it("is read strictly: a line that is no text, or a case that is not there, is refused", () => {
    for (const wrong of [{ line: 3, outside: { bear: {}, base: {}, bull: {} } }, { line: LINE, outside: { bear: {}, base: {} } }, { line: LINE, outside: { bear: { growth: 1 }, base: {}, bull: {} } }])
      expect(() => readValuation({ ...sampleAnswer("ZZFORG"), two_in_three: wrong })).toThrow();
  });
  it("changes nothing else the page reads", () => {
    const whole = sampleAnswer("ZZFORG") as { two_in_three?: unknown };
    const withIt = readValuation(whole);
    delete whole.two_in_three;
    expect({ ...withIt, alike: null }).toEqual(readValuation(whole));
  });
});

describe("the sentence beside a number outside it", () => {
  // a start of 75%: 3 + 72 x 0.7^t over five years is 30.26% a year on average, by hand; a start of 12% is 6.4% and inside
  const mine: Mine = { base: { growth: "75" } };
  it("stands at the case's field under Assumptions, and at no other field or case", () => {
    const valuation = read("ZZFORG", mine);
    const base = behind(valuation, "base", mine);
    expect(notes(base, "growth")).toContain(GROWTH);
    expect(notes(base, "margin")).not.toContain(ABOVE);
    cleanup();
    expect(notes(behind(valuation, "bull", mine), "growth")).not.toContain(GROWTH);
    cleanup();
    expect(notes(behind(read("ZZFORG", { bull: { margin: "25" } }), "bull", { bull: { margin: "25" } }), "margin")).toContain(ABOVE);
  });
  it("stands under the slider; a number inside carries none", () => {
    const valuation = read("ZZFORG", mine);
    const slide = (which: Case) => render(<ValuationSlider slider="growth" own={null} suggestion={null} refused={null} onSet={() => {}} cleared={0} stands={() => true} outside={outsideOf(valuation, which, "growth")} />).container;
    expect(texts(slide("base"), "valuation-outside")).toEqual([GROWTH]);
    cleanup();
    expect(texts(slide("bull"), "valuation-outside")).toEqual([]);
  });
  it("stands in the PDF under that case's assumption, and the line under the three cases", () => {
    const sampled = readLabValuation(forPage((JSON.parse(readFileSync(path.resolve(__dirname, "fixtures/valuation-lab-sample.json"), "utf8")) as { whole: object }).whole));
    // the sample's own 12% lies inside: the engine's sentence is put there, and the place of it is what is tested
    const valuation = { ...sampled, alike: { ...sampled.alike!, outside: { ...sampled.alike!.outside, base: { growth: GROWTH } } } };
    const { container } = render(<Paper name="Invented Forge" ticker="ZZFORG" day="Jan 1, 2027" version={null} methods={["dcf"]} valuation={valuation} which="base" mine={mine} bars={[]} multiples={[]} year={null} />);
    expect(texts(container, "valuation-two-in-three")).toEqual([LINE]);
    expect(texts(container, "valuation-outside")).toEqual([GROWTH]);
    const path5 = container.querySelector('[data-testid="lab-paper-assumptions"] [data-assumption="growth"]')!.nextElementSibling!;
    expect(path5.textContent).toBe(valuation.cases!.base.growthLine);
    expect(path5.nextElementSibling!.textContent).toBe(GROWTH);
  });
});

describe("the path of growth (SPEC-0027 §4b, §4m; AC-2740, AC-2761)", () => {
  const mine: Mine = { base: { growth: "12" } };
  it("beside the slider of growth stand years 1, 5 and 10 and the average of years 1 to 5, in the engine's words, and its name says it is the start", () => {
    const valuation = read("ZZFORG", mine);
    const line = valuation.cases!.base.growthLine; // 3 + 9 x 0.7^t, by hand: 9.3, 4.5, 3.3 and 6.5 on average
    expect(line).toBe("Year 1: 9.3% \u00b7 year 5: 4.5% \u00b7 year 10: 3.3% \u00b7 years 1 to 5 on average: 6.5%");
    const { container } = render(<ValuationSlider slider="growth" own="12" suggestion={null} refused={null} onSet={() => {}} cleared={0} stands={() => true} path={line} />);
    expect(texts(container, "valuation-path")).toEqual([line]);
    expect(container.textContent).toContain("Revenue growth at the start");
    cleanup();
    expect(notes(behind(valuation, "base", mine), "growth")[0]).toBe(line);
    expect(notes(behind(valuation, "base", mine), "margin")).not.toContain(line);
  });
  it("the reason of growth says how it goes on, with the growth for ever of the case", () => {
    expect(reasonOf("growth", "base", read("ZZFORG", mine)).why).toMatch(/Each year growth keeps seven tenths of its distance to the growth for ever \(3\.00%\)\.$/);
    expect(reasonOf("margin", "base", read("ZZFORG", mine)).why).not.toContain("seven tenths");
  });
  it("the line for a steady company stands once under the three values and in the view Scenarios; an older answer has neither line", () => {
    const valuation = read("ZZFORG");
    expect(valuation.steady).toMatch(/^Growth here has been steady: .* nine tenths .* so Base stays as it is\.$/);
    expect(texts(render(<CasesTable valuation={valuation} old={false} />).container, "valuation-steady")).toEqual([valuation.steady]);
    cleanup();
    expect(read("ZZFORG", mine).steady).toBeNull();
    const older = sampleAnswer("ZZFORG") as { answer: { steady_line?: unknown; cases: Record<string, { growth_line?: unknown; growth_why?: unknown }> } };
    delete older.answer.steady_line;
    for (const one of Object.values(older.answer.cases)) {
      delete one.growth_line;
      delete one.growth_why;
    }
    const had = readValuation(older);
    expect([had.steady, had.cases!.base.growthLine, had.cases!.base.growthWhy]).toEqual([null, null, null]);
  });
});
