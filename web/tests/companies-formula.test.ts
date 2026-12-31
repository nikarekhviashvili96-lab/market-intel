// The formula panel's figures (the owner's order of 2026-12-31, D-762 point 4): "a test puts the shown figures into the shown formula and
// must get the shown result". Over EVERY calculated measure of the six INVENTED companies, in every period of the three views.
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FormulaPanel } from "@/app/companies/FormulaPanel";
import { companiesTables, withCompared, withQuarters } from "@/e2e/companies-sample";
import { evaluate, formulasOf, isCalculated, parseExpression, type Drawn, type Formula } from "@/lib/companies/formula";
import type { Stored } from "@/lib/companies/load";
import { buildShown, VIEWS, type View } from "@/lib/companies/periods";
import { buildPage } from "@/lib/companies/view";

const tables = withQuarters(withCompared(companiesTables()));
const registry = JSON.parse(readFileSync(path.resolve(__dirname, "../../ingest/companies/measures.json"), "utf8")) as { measures: { id: string; version: number; expression: string; short: string; tells: string; label: string }[] };
const names = new Map(tables.measure_names_current.map((n) => [n.measure_id, n]));

function company(ticker: string): Stored {
  const one = tables.company_list.find((c) => c.ticker === ticker) as unknown as Stored["company"];
  const of = <T,>(name: string) => tables[name].filter((row) => row.company_id === one.id) as T[];
  const rests = new Map<number, number[]>();
  for (const link of of<{ measure_id: number; figure_id: number }>("measure_figures")) rests.set(link.measure_id, [...(rests.get(link.measure_id) ?? []), link.figure_id]);
  return structuredClone({
    company: one, rests, reading: null, documents: of("documents"), figures: of("figures_current"), checks: of("checks_current"), measures: of("measures_current"), quarters: of("quarters_current"),
    definitions: tables.measure_definitions.map((d) => ({ ...d, short: names.get(d.id)?.short, tells: names.get(d.id)?.tells })), lines: tables.lines, industry: null,
  }) as unknown as Stored;
}
function formulas(stored: Stored, view: View): Record<string, Formula> {
  return formulasOf(stored, buildShown(stored, view));
}

const SIZES: Record<string, number> = { trillion: 1e12, billion: 1e9, million: 1e6 };
/** A figure read back from the text the panel shows, and how far the unrounded one can lie from it: "$128.53 billion", "17.6%", "none". */
function shownNumber(text: string): { value: number; within: number } {
  if (text === "none") return { value: 0, within: 0 };
  const found = /^(−?)(?:\$|[A-Z]{3} )?([\d,]+(?:\.(\d+))?)(%)?(?: (trillion|billion|million))?(?: times| shares)?$/.exec(text);
  if (!found) return { value: Number.NaN, within: Number.NaN };
  const size = found[4] ? 0.01 : (SIZES[found[5] ?? ""] ?? 1);
  return { value: (found[1] ? -1 : 1) * Number(found[2].replace(/,/g, "")) * size, within: 0.5 * 10 ** -(found[3]?.length ?? 0) * size };
}
/** The least and the most the shown formula can give, when each shown figure stands for all that are rounded to it. */
function range(tree: Drawn, shown: { value: number; within: number }[]): [number, number] {
  const ends = shown.map(({ value, within }) => [value - within, value + within]);
  const all = Array.from({ length: 2 ** shown.length }, (_, n) => evaluate(tree, ends.map((end, i) => end[(n >> i) & 1])));
  return [Math.min(...all), Math.max(...all)];
}
const COMPANIES = ["ZZTOOL", "ZZFORG", "ZZMILL", "ZZLOSS", "ZZGRID", "ZZVALE"];

describe("the formula of a measure, drawn from the program's own definition", () => {
  it("the stored expression is the registry's, letter for letter, and every one can be read", () => {
    expect(tables.measure_definitions).toHaveLength(registry.measures.length);
    for (const m of registry.measures) {
      expect(tables.measure_definitions.find((d) => d.id === m.id && d.version === m.version)?.expression, m.id).toBe(m.expression);
      expect(names.get(m.id)).toMatchObject({ short: m.short, tells: m.tells });
      expect(() => parseExpression(m.expression), m.id).not.toThrow();
    }
    for (const bad of ["revenue ^ 2", "revenue /", "(revenue", "revenue)", "a b", "f(a b)"]) expect(() => parseExpression(bad), bad).toThrow();
  });

  it("the shown figures in the shown formula give the shown result: every calculated measure, company, view and period", () => {
    const [drawn, not] = [new Set<string>(), new Map<string, Set<string>>()];
    let checked = 0;
    for (const ticker of COMPANIES) {
      const stored = company(ticker);
      for (const { id: view } of VIEWS) {
        for (const formula of Object.values(formulas(stored, view))) {
          for (const [period, at] of Object.entries(formula.at)) {
            if ("why" in at) {
              not.set(formula.id, (not.get(formula.id) ?? new Set()).add(`${ticker} ${view} ${period}: ${at.why}`));
              continue;
            }
            const where = `${ticker} ${view} ${formula.id} ${period}: ${at.parts.map((p) => p.text).join(" | ")} = ${at.result}`;
            const [figures, result] = [at.parts.map((p) => shownNumber(p.text)), shownNumber(at.result)];
            expect([...figures, result].every(({ value }) => Number.isFinite(value)), where).toBe(true);
            const [least, most] = range(formula.tree!, figures);
            expect(result.value, where).toBeGreaterThanOrEqual(least - result.within * 1.0001);
            expect(result.value, where).toBeLessThanOrEqual(most + result.within * 1.0001);
            drawn.add(`${view} ${formula.id}`);
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1500);
    // every calculated measure is drawn but the rate of tax, whose rule has several cases
    const calculated = registry.measures.filter((m) => isCalculated(parseExpression(m.expression))).map((m) => m.id);
    const without = ["operating_income_without_disposals", "customer_advances_share", "advertising_share"]; // no invented company has a figure for them
    expect(tables.measures_current.filter((m) => without.includes(String(m.measure_id)) && m.value !== null)).toEqual([]);
    expect(calculated.filter((id) => !drawn.has(`year ${id}`) && !drawn.has(`twelve ${id}`))).toEqual(["tax_rate_used", ...without]);
    expect([...not.keys()]).toEqual(["tax_rate_used"]);
  }, 60_000);

  it("the small line says “net cash” where the row does, and has no point where the multiple means nothing", () => {
    const stored = company("ZZTOOL");
    const set = (id: string, year: number, value: number) => { for (const m of stored.measures) if (m.measure_id === id && m.fiscal_year === year && m.basis === "fiscal year") m.value = value; };
    set("net_debt_to_ebitda", 2026, -0.5);
    set("net_debt", 2026, -400_000_000);
    set("net_debt_to_ebitda", 2025, -0.3);
    expect(formulas(stored, "year").net_debt_to_ebitda.history.slice(-2).map(({ text, value }) => [text, value])).toEqual([["no meaning", null], ["net cash", -0.5]]);
  });

  it("net debt to EBITDA below zero: the page's words stand beside the result, and nothing calls it low or high", () => {
    const stored = company("ZZTOOL");
    const of = (id: string) => stored.measures.find((m) => m.measure_id === id && m.fiscal_year === 2026 && m.basis === "fiscal year")!;
    const panel = (id: string) => {
      const { [id]: formula } = formulas(stored, "year");
      const [period, at] = Object.entries(formula.at).at(-1)!;
      if ("why" in at) throw new Error(at.why);
      window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
      const opened = { formula, period, ...at, notes: [], from: document.body };
      return new DOMParser().parseFromString(renderToStaticMarkup(createElement(FormulaPanel, { opened, reports: buildPage(stored).reports, onClose: () => {} })), "text/html");
    };
    const text = (doc: Document, id: string) => doc.querySelector(`[data-testid="${id}"]`)?.textContent;
    expect([text(panel("net_debt_to_ebitda"), "formula-said"), text(panel("net_debt_to_ebitda"), "formula-tells")]).toEqual([undefined, expect.stringMatching(/ Lower is better\.$/)]);
    of("net_debt").value = -0.5 * of("ebitda").value!;
    of("net_debt_to_ebitda").value = -0.5;
    const doc = panel("net_debt_to_ebitda");
    expect([text(doc, "formula-result"), text(doc, "formula-said")]).toEqual(["−0.50 times", "More cash than debt"]);
    expect(text(doc, "formula-tells")).not.toMatch(/is better/);
  });

  it("what the page sends to the browser for its formulas stays small", () => {
    const sizes = COMPANIES.flatMap((ticker) => VIEWS.map(({ id }) => JSON.stringify(formulas(company(ticker), id)).length));
    expect(Math.max(...sizes)).toBeLessThan(250_000); // letters, before the server packs them; 188,000 on 2026-12-31
  });

  it("the check can fail: one figure changed by two percent does not give the result", () => {
    const { tree, at } = formulas(company("ZZTOOL"), "year").return_on_operating_assets;
    const last = Object.values(at).at(-1)!;
    if ("why" in last) throw new Error(last.why);
    const figures = last.parts.map((p) => shownNumber(p.text));
    figures[0] = { ...figures[0], value: figures[0].value * 1.02 };
    const result = shownNumber(last.result);
    expect(range(tree!, figures)[0]).toBeGreaterThan(result.value + result.within);
  });

  it("what does not lead to the stored value, or was made with another definition, is not drawn and says why", () => {
    const stored = company("ZZTOOL");
    const id = "operating_margin";
    for (const m of stored.measures) if (m.measure_id === id && m.fiscal_year === 2026 && m.basis === "fiscal year") m.value = 0.5;
    for (const m of stored.measures) if (m.measure_id === id && m.fiscal_year === 2025 && m.basis === "fiscal year") m.measure_version = 99;
    const { at } = formulas(stored, "year")[id];
    expect(Object.values(at).slice(-2)).toEqual([{ why: "This figure was made with an earlier definition than the one of today." }, { why: "Our figures do not add up to exactly this result, so no formula is shown." }]);
    // before the job has stored the expression nothing is drawn, and before it has stored the names the exact one stands
    const old = company("ZZTOOL");
    old.definitions = old.definitions.map((d) => ({ ...d, short: undefined, tells: undefined }));
    expect(formulas(old, "year")[id]).toMatchObject({ short: "Operating margin", tells: null });
    old.definitions = old.definitions.map((d) => ({ ...d, expression: undefined }));
    expect(formulas(old, "year")).toEqual({});
  });
});
