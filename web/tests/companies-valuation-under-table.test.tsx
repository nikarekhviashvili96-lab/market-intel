// @vitest-environment jsdom
// SPEC-0027 §4g (REQ-2731, REQ-2734; AC-2733, AC-2736): under the sensitivity table stand two lines that are no rule: the premium worked
// out under our own rules, and the margin half way to the newest year. On the INVENTED samples, whose answers the real rules and engine
// made. The page prints the engine's and the rules' own words; nothing else on it reads them.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Sensitivity } from "@/app/companies/ValuationPrice";
import { sampleAnswer } from "@/e2e/valuation-sample";
import { readValuation } from "@/lib/companies/valuation";

const PREMIUM = "With a premium worked out under our own rules: ";
const MARGIN = "With a margin half way to the newest year: ";
const read = (ticker: string) => readValuation(sampleAnswer(ticker));
const lines = (container: HTMLElement) => [...container.querySelectorAll('[data-testid="valuation-under-table"]')].map((one) => one.textContent ?? "");

afterEach(cleanup);

describe("the lines under the sensitivity table", () => {
  it("exactly one line of each, the premium first", () => {
    const { under, table, price } = read("ZZFORG");
    expect(under).toHaveLength(2);
    expect(under[0].startsWith(PREMIUM)).toBe(true);
    expect(under[1]).toMatch(/^With a margin half way to the newest year: \d+\.\d\d% in place of \d+\.\d\d%, Base would be [\d,]+\.\d\d dollars a share \([+\u2212]\d+\.\d% against Base\)\. Not our rule: in a test it was nearer for the first years only\.$/);
    expect(lines(render(<Sensitivity table={table!} price={price} old={false} under={under} />).container)).toEqual(under);
  });
  it("the premium is not available while the source's inputs of the month are not stored, and the line names them", () => {
    expect(read("ZZFORG").under[0]).toMatch(/^With a premium worked out under our own rules: not available \(the source's inputs of the month are not stored: .*the level of the S&P 500.*\)\.$/);
  });
  it("a company whose margin is a stand-in has no margin half way, with the reason", () => {
    expect(read("ZZLOSS").under[1]).toMatch(/^With a margin half way to the newest year: not available \(.+\)\.$/);
  });
  // What is proven here is the page's part: it reads nothing out of the lines. That the engine's values are the same with and without the
  // line is proven where the answer is made: tests/test_valuation_margin_line.py makes this very sample again with an engine that never
  // makes the line, and holds it against the stored one.
  it("neither line changes a value, a mark or a cell: the answer without them reads the same", () => {
    const whole = sampleAnswer("ZZFORG") as { premium_line?: string; answer: { margin_line?: string } };
    const withLines = readValuation(whole);
    delete whole.premium_line;
    delete whole.answer.margin_line;
    const without = readValuation(whole); // also an answer made before the lines existed
    expect(without.under).toEqual([]);
    expect({ ...withLines, under: [] }).toEqual(without);
    expect(lines(render(<Sensitivity table={without.table!} price={without.price} old={false} />).container)).toEqual([]);
  });
  it("no line without a table to stand under", () => {
    expect(read("BANK").under).toEqual([]);
    expect(MARGIN.length).toBeGreaterThan(0);
  });
});
