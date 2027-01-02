// @vitest-environment jsdom
// The mark of a stand-in (the owner's order of 2027-01-01, D-785 point 4): "A fallback is marked in one plain sentence beside the field ...
// The same mark stands at the result, so that I do not take it for as good as the others." On the INVENTED samples, whose answers the real
// rules and engine made: ZZLOSS is in losses (its margin is the industry's), NOGROUP has no industry (its beta is the market's), ZZFORG has
// every input of its own.
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import Scenarios from "@/app/companies/lab/Scenarios";
import Strip from "@/app/companies/lab/Strip";
import { CasesTable } from "@/app/companies/ValuationValues";
import { sampleAnswer } from "@/e2e/valuation-sample";
import { readLabValuation } from "@/lib/companies/lab-ask";
import { readValuation, type Mine } from "@/lib/companies/valuation";
import { forPage } from "@/lib/companies/valuation-service";
import { noValue, reasonOf, SAY, weakLines, weakShort } from "@/lib/companies/valuation-words";

const INDUSTRY = "Weak: the company's own figures give no usable value, so this is the average of its industry.";
const MARKET = "Weak: no industry is confirmed for this company, so this is the average of the market.";
const read = (ticker: string, mine: Mine = {}) => readValuation(sampleAnswer(ticker, mine));
const lab = readLabValuation(forPage((JSON.parse(readFileSync(path.resolve(__dirname, "fixtures/valuation-lab-sample.json"), "utf8")) as { whole: object }).whole));
const marked = { ...lab, weak: { bear: [{ id: "margin", sentence: INDUSTRY }], base: [], bull: [{ id: "margin", sentence: INDUSTRY }] } };

afterEach(cleanup);

describe("beside the field", () => {
  it("a stand-in says the owner's sentence before its reason, in every case that uses it", () => {
    for (const which of ["bear", "base", "bull"] as const) expect(reasonOf("margin", which, read("ZZLOSS")).why).toMatch(new RegExp(`^${INDUSTRY.replace(".", "\\.")} This company's own margins give no target; `));
    expect(reasonOf("beta_unlevered", "base", read("NOGROUP")).why.startsWith(`${MARKET} No industry group is named for NOGROUP; `)).toBe(true);
  });
  it("an input of the company's own carries no mark", () => {
    expect(reasonOf("margin", "base", read("ZZFORG")).why).not.toContain("Weak");
    expect(reasonOf("growth", "base", read("ZZLOSS")).why).not.toContain("Weak");
    expect(read("ZZFORG").weak).toEqual({ bear: [], base: [], bull: [] });
  });
  it("a figure he typed takes the mark away, in the case he typed it for and in no other", () => {
    const mine = read("ZZLOSS", { bear: { margin: "5" } });
    expect(reasonOf("margin", "bear", mine).why).not.toContain("Weak");
    expect(reasonOf("margin", "bull", mine).why.startsWith(INDUSTRY)).toBe(true);
    expect(mine.weak.bear).toEqual([]);
    expect(mine.weak.bull).toEqual([{ id: "margin", sentence: INDUSTRY }]);
  });
});

describe("at the result", () => {
  it("the sentence once, with the input it is said of; the cases are named where it is not all three", () => {
    expect(weakLines(read("ZZLOSS"))).toEqual([`${INDUSTRY} Input: Operating margin reached.`]);
    expect(weakLines(read("ZZLOSS", { bear: { margin: "5" } }))).toEqual([`${INDUSTRY} Input: Operating margin reached (Base and Bull).`]);
    expect(weakLines(read("ZZLOSS", { bear: { margin: "5" }, bull: { margin: "12" } }))).toEqual([`${INDUSTRY} Input: Operating margin reached (Base).`]);
    expect(weakLines(read("NOGROUP"))).toEqual([`${MARKET} Input: Beta without debt.`]);
    expect(weakLines(read("ZZFORG"))).toEqual([]);
    expect(weakLines(read("ZZLOSS", { bear: { margin: "5" } }), "bear")).toEqual([]);
    expect(weakLines(read("ZZLOSS"), "bear")).toEqual([`${INDUSTRY} Input: Operating margin reached.`]);
  });
  it("an answer made before the marks existed is read, without a mark", () => {
    const old = sampleAnswer("ZZLOSS") as Record<string, unknown>;
    delete old.weak;
    expect(readValuation(old).weak).toEqual({ bear: [], base: [], bull: [] });
  });
  it("the table of the three values carries it under the values, and nothing for a company without a stand-in", () => {
    const { container } = render(<CasesTable valuation={read("ZZLOSS")} old={false} />);
    expect([...container.querySelectorAll('[data-testid="valuation-weak"]')].map((one) => one.textContent)).toEqual([`${INDUSTRY} Input: Operating margin reached.`]);
    cleanup();
    expect(render(<CasesTable valuation={read("ZZFORG")} old={false} />).container.querySelector('[data-testid="valuation-weak"]')).toBeNull();
  });
  it("the strip says it in short for the case shown, and not for a case that uses none", () => {
    expect(weakShort(marked, "bear")).toBe("Weak: Operating margin reached is a stand-in, not this company's own figure.");
    const shown = (which: "bear" | "base") => render(<Strip valuation={{ ...marked }} which={which} implied={false} old={false} />).container.querySelector('[data-testid="lab-strip-weak"]');
    expect(shown("bear")!.textContent).toBe("Weak: Operating margin reached is a stand-in, not this company's own figure.");
    cleanup();
    expect(shown("base")).toBeNull();
  });
  it("a missing tax rate takes the US statutory rate, which is no average: the strip and Scenarios call it a stand-in", () => {
    const STATUTORY = "Weak: the company's own figures give no usable value, so this is the US statutory rate.";
    const taxed = { ...lab, weak: { bear: [{ id: "tax_start", sentence: STATUTORY }], base: [{ id: "tax_start", sentence: STATUTORY }, { id: "margin", sentence: INDUSTRY }], bull: [] } };
    expect(weakShort(taxed, "bear")).toBe("Weak: Tax rate on profit, year 1 is a stand-in, not this company's own figure.");
    expect(weakShort(taxed, "base")).toBe("Weak: Tax rate on profit, year 1 and Operating margin reached are stand-ins, not this company's own figures.");
    const strip = render(<Strip valuation={taxed} which="bear" implied={false} old={false} />).container.querySelector('[data-testid="lab-strip-weak"]')!;
    expect(strip.textContent).not.toMatch(/average/);
    cleanup();
    const { container } = render(<Scenarios valuation={taxed} views={taxed.lab!.views!} bars={[]} old={false} />);
    const marks = [...container.querySelectorAll('[data-assumption="tax_start"] [data-weak]')].map((one) => one.textContent);
    expect(marks).toEqual(["Weak: a stand-in", "Weak: a stand-in"]);
    expect(container.querySelector('[data-assumption="margin"] [data-weak]')!.textContent).toBe("Weak: a stand-in");
  });
  it("Scenarios marks the figure in the cases that use it and says the sentence under the table", () => {
    const { container } = render(<Scenarios valuation={marked} views={marked.lab!.views!} bars={[]} old={false} />);
    const cells = [...container.querySelectorAll('[data-assumption="margin"] td')].map((one) => one.querySelector("[data-weak]") !== null);
    expect(cells).toEqual([true, false, true]);
    expect(container.querySelector('[data-testid="lab-scenarios-weak"]')!.textContent).toBe(`${INDUSTRY} Input: Operating margin reached (Bear and Bull).`);
    cleanup();
    expect(render(<Scenarios valuation={lab} views={lab.lab!.views!} bars={[]} old={false} />).container.querySelector("[data-weak]")).toBeNull();
  });
});

describe("the empty states that the rules no longer make", () => {
  it("a company in losses lacks no value, and the old words for it are gone", () => {
    expect(noValue(read("ZZLOSS"))).toEqual([]);
    expect(Object.keys(SAY)).not.toContain("losses");
  });
});
