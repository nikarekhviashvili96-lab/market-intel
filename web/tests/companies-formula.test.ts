// The formula panel (the owner's order of 2026-12-31, point 4; PICTURES ONLY, D-762): "the formula and the figures come from the same
// definition the program calculates with …; a test puts the shown figures into the shown formula and must get the shown result." On
// MICROSOFT's rows as the real job made them (tests/fixtures/companies-msft-sample.json), and on the registry file itself.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { companiesTables, expressionsOf, withMicrosoft } from "@/e2e/companies-sample";
import { buildFormula, evaluate, parseExpression, shownNumber, type Formula } from "@/lib/companies/formula";
import type { Stored } from "@/lib/companies/load";

const tables = withMicrosoft(companiesTables());
const registry = JSON.parse(readFileSync(path.resolve(__dirname, "../../ingest/companies/measures.json"), "utf8")) as { measures: { id: string; version: number; expression: string }[] };

function microsoft(): Stored {
  const company = tables.company_list.find((c) => c.ticker === "MSFT") as unknown as Stored["company"];
  const of = <T,>(name: string) => tables[name].filter((row) => row.company_id === company.id) as T[];
  const rests = new Map<number, number[]>();
  for (const link of of<{ measure_id: number; figure_id: number }>("measure_figures")) rests.set(link.measure_id, [...(rests.get(link.measure_id) ?? []), link.figure_id]);
  return { company, rests, reading: null, documents: of("documents"), figures: of("figures_current"), checks: of("checks_current"), measures: of("measures_current"), definitions: tables.measure_definitions, lines: tables.lines, industry: null } as unknown as Stored;
}
const expressions = expressionsOf(tables.measure_definitions);
const CAPITAL = "return_on_operating_assets";

describe("the formula of a ratio, drawn from the program's own definition", () => {
  it("the expression the panel draws is the registry's own, letter for letter, for every measure", () => {
    expect(expressions.size).toBeGreaterThan(50);
    for (const [key, expression] of expressions) {
      const [id, version] = key.split(" ");
      const own = registry.measures.find((m) => m.id === id && m.version === Number(version));
      if (own) expect(expression, key).toBe(own.expression);
    }
    expect(expressions.get(`${CAPITAL} 3`)).toBe(registry.measures.find((m) => m.id === CAPITAL)!.expression);
  });

  it("every expression of the registry can be read; a sign the language does not have is refused", () => {
    for (const m of registry.measures) expect(() => parseExpression(m.expression), m.id).not.toThrow();
    expect(() => parseExpression("revenue ^ 2")).toThrow();
    expect(() => parseExpression("revenue /")).toThrow();
    expect(parseExpression("a * (1 - b()) / average(c)")).toEqual({
      is: "op", op: "/",
      left: { is: "op", op: "*", left: { is: "name", name: "a" }, right: { is: "op", op: "-", left: { is: "number", value: 1 }, right: { is: "call", fn: "b", args: [] } } },
      right: { is: "call", fn: "average", args: [{ is: "name", name: "c" }] },
    });
  });

  it("Microsoft's return on capital: the shown figures in the shown formula give the shown result, and the stored ones the stored value", () => {
    const stored = microsoft();
    const formula = buildFormula(stored, expressions, CAPITAL) as Formula;
    expect(typeof formula).toBe("object");
    expect(formula.parts.map((p) => p.kind)).toEqual(["line", "measure", "measure", "measure"]);
    // each part is a stored row: the line is a figure the measure rests on, the others are measures of their own
    const row = stored.measures.find((m) => m.measure_id === CAPITAL && m.basis === "fiscal year" && m.value !== null && formula.period.includes(String(m.fiscal_year)))!;
    expect(formula.value).toBe(row.value);
    expect(stored.figures.filter((f) => stored.rests.get(row.id)!.includes(f.id)).map((f) => f.value)).toContain(formula.parts[0].value);
    for (const part of formula.parts.slice(1)) expect(stored.measures.map((m) => m.value), part.label).toContain(part.value);
    // the stored values of the parts, in the definition's formula: the stored value
    expect(evaluate(formula.tree, formula.parts.map((p) => p.value))).toBeCloseTo(row.value!, 8);
    // the figures as the panel writes them, read back from its text: the result as the panel writes it (a percent with one decimal)
    const shown = evaluate(formula.tree, formula.parts.map((p) => shownNumber(p.text)));
    expect(Math.abs(shown - shownNumber(formula.result))).toBeLessThan(0.001);
    // a wrong figure does not give it: the check can fail
    expect(Math.abs(evaluate(formula.tree, formula.parts.map((p, i) => shownNumber(p.text) * (i ? 1 : 1.02))) - shownNumber(formula.result))).toBeGreaterThan(0.001);
    expect(formula.history).toHaveLength(5);
    expect(formula.history.at(-1)!.text).toBe(formula.result);
  });

  it("a figure is read back from its text as the page writes it", () => {
    expect(shownNumber("$128.53 billion")).toBeCloseTo(128.53e9, 0);
    expect(shownNumber("−$720 million")).toBeCloseTo(-720e6, 0);
    expect(shownNumber("17.6%")).toBeCloseTo(0.176, 10);
    expect(shownNumber("−4.3%")).toBeCloseTo(-0.043, 10);
  });

  it("what cannot be drawn says why, and never shows a guess", () => {
    const stored = microsoft();
    expect(buildFormula(stored, new Map(), CAPITAL)).toBe("The stored definition does not hold the formula yet.");
    expect(buildFormula(stored, expressions, "revenue_growth_five_years")).toMatch(/cannot show yet|no stored/);
    const none = { ...stored, measures: stored.measures.map((m) => (m.measure_id === "tax_rate_used" ? { ...m, value: null, reason: "not reported by the company" } : m)) };
    expect(buildFormula(none, expressions, CAPITAL)).toBe("“Tax rate used” has no stored value for this year.");
  });
});
