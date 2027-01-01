// SPEC-0027 §4d, rule A (REQ-2708, AC-2732): beside "Return on new capital" stands the engine's own sentence for the case: where the
// return starts and how it falls, or why new investment earns exactly its cost. On the INVENTED samples, whose answers the real rules
// and engine made: ZZFORG has five yearly returns above its cost; ZZLOSS, in losses, has none above it.
import { describe, expect, it } from "vitest";
import { sampleAnswer } from "@/e2e/valuation-sample";
import { readValuation, type Mine } from "@/lib/companies/valuation";
import { reasonOf } from "@/lib/companies/valuation-words";

const read = (ticker: string, mine: Mine = {}) => readValuation(sampleAnswer(ticker, mine));
const why = (ticker: string, which: "bear" | "base" | "bull" = "base", mine: Mine = {}) => reasonOf("return_new_capital", which, read(ticker, mine)).why;

describe("the sentence beside the return on new capital", () => {
  it("names the three candidates, the cost and that two of the figures are judgements, with every slot filled", () => {
    const said = why("ZZFORG");
    expect(said).toMatch(/^Starts at \d+\.\d\d%, the lowest of this company's own middle return of five years \(\d+\.\d\d%\), the forecast's year 10 \(\d+\.\d\d%\) and the limit of 30%; the part above the cost of capital \(\d+\.\d\d%\) halves every 5 years\. The 5 years and the 30% are judgements\. Year 16 earns \d+\.\d\d%, year 21 \d+\.\d\d%\.$/);
    expect(said).not.toMatch(/[{}]|undefined|null/);
  });
  it("is each case's own", () => {
    const valuation = read("ZZFORG");
    expect(new Set((["bear", "base", "bull"] as const).map((which) => valuation.cases![which].returnWhy)).size).toBeGreaterThan(1);
  });
  it("says that new investment earns exactly its cost only where that is so, with the reason", () => {
    expect(why("ZZLOSS")).toMatch(/^New investment earns exactly its cost: /);
    expect(why("ZZFORG")).not.toContain("earns exactly its cost");
  });
  it("stays the start when he types his own return, which is then held for ever", () => {
    const mine = read("ZZFORG", { shared: { return_new_capital: "12" } });
    expect(mine.cases!.base.inputs.return_new_capital.origin).toBe("mine");
    expect(reasonOf("return_new_capital", "base", mine).why).toMatch(/^Starts at /);
  });
  it("an answer made before the rule is read, with the sentence it had", () => {
    const old = sampleAnswer("ZZFORG") as { answer: { cases: Record<string, Record<string, unknown>> } };
    for (const one of Object.values(old.answer.cases)) delete one.return_rule;
    expect(readValuation(old).cases!.base.returnWhy).toBeNull();
    expect(reasonOf("return_new_capital", "base", readValuation(old)).why).toBe("New investment earns exactly its cost: growth after year 10 adds no value.");
  });
});
