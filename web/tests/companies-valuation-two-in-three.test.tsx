// @vitest-environment jsdom
// SPEC-0027 §4e, REQ-2736, REQ-2737 (AC-2738, AC-2739; AC-2762): the line "two in three" under Bear, Base and Bull, and the sentence beside a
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
import { outsideOf } from "@/lib/companies/valuation-words";

const LINE = "Of US companies of all sizes whose margins were about as steady and as high as ZZFORG's, two in three had a margin between 8% and 21% five years later. Of those whose revenue had grown about as fast and as steadily, two in three grew between 0% and 11% a year over the next five years. Each holds alone, not for both together: both at once held for about one in two.";
const ABOVE = "Above this range: at most about one in six such companies of all sizes did better.";
const GROWTH = `Over the first five years this is 12.0% a year on average. ${ABOVE}`;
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
  it("changes nothing else the page reads, and no line for a steady company stands (AC-2762)", () => {
    const whole = sampleAnswer("ZZFORG") as { two_in_three?: unknown };
    const withIt = readValuation(whole);
    delete whole.two_in_three;
    expect({ ...withIt, alike: null }).toEqual(readValuation(whole));
    expect(JSON.stringify(withIt)).not.toContain("nine tenths");
  });
});

describe("the sentence beside a number outside it", () => {
  const mine: Mine = { base: { growth: "12" } };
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
    const valuation = readLabValuation(forPage((JSON.parse(readFileSync(path.resolve(__dirname, "fixtures/valuation-lab-sample.json"), "utf8")) as { whole: object }).whole));
    const { container } = render(<Paper name="Invented Forge" ticker="ZZFORG" day="Jan 1, 2027" version={null} methods={["dcf"]} valuation={valuation} which="base" mine={mine} bars={[]} multiples={[]} year={null} />);
    expect(texts(container, "valuation-two-in-three")).toEqual([LINE]);
    expect(texts(container, "valuation-outside")).toEqual([GROWTH]);
    expect(container.querySelector('[data-testid="lab-paper-assumptions"] [data-assumption="growth"]')!.nextElementSibling!.textContent).toBe(GROWTH);
  });
});
