// @vitest-environment jsdom
// SPEC-0027 REQ-2735, AC-2737: beside Bear, Base and Bull stands the engine's one sentence on what their range is worth, once, wherever
// the three cases stand together: the block of the page (and its phone view, the same component) and the first view of the lab, which is
// also what the PDF prints. On the INVENTED samples, whose answers the real rules and engine made.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CasesTable, Values } from "@/app/companies/ValuationValues";
import { sampleAnswer } from "@/e2e/valuation-sample";
import { readValuation, type Mine } from "@/lib/companies/valuation";

const OWN = "The range from Bear to Bull comes from the company's own past, and in most cases it has been too narrow.";
const STAND_IN = "Part of this range comes from the industry or the market, not from the company's own past. Ranges made from companies' own past have been too narrow in most cases.";
const MINE = "Part of this range is your own figures. Ranges made from companies' own past have been too narrow in most cases.";
const read = (ticker: string, mine: Mine = {}) => readValuation(sampleAnswer(ticker, mine));
const lines = (container: HTMLElement) => [...container.querySelectorAll('[data-testid="valuation-range"]')].map((one) => one.textContent);

afterEach(cleanup);

describe("the sentence on the range", () => {
  it("is the engine's own, one of the three wordings", () => {
    expect(read("ZZFORG").range).toBe(OWN);
    expect(read("ZZLOSS").range).toBe(STAND_IN);
    expect(read("ZZLOSS", { bear: { margin: "5" } }).range).toBe(MINE);
    expect(read("ZZFORG", { bull: { margin: "25" } }).range).toBe(MINE);
  });
  it("stands once in the block of the page and once in the table the lab and the PDF show", () => {
    expect(lines(render(<Values valuation={read("ZZFORG")} old={false} />).container)).toEqual([OWN]);
    cleanup();
    expect(lines(render(<CasesTable valuation={read("ZZLOSS")} old={false} />).container)).toEqual([STAND_IN]);
  });
  it("is absent where the engine says none, and in an answer made before it existed", () => {
    const none = sampleAnswer("ZZFORG") as { answer: Record<string, unknown> };
    none.answer.range_line = null;
    expect(lines(render(<CasesTable valuation={readValuation(none)} old={false} />).container)).toEqual([]);
    delete none.answer.range_line;
    expect(readValuation(none).range).toBeNull();
  });
});
