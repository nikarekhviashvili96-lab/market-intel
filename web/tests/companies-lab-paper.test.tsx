// @vitest-environment jsdom
// "Save as PDF" for the whole valuation (SPEC-0028 REQ-2852), on the INVENTED samples: every view that has figures stands in the printed
// document in the order of the tabs, with every assumption, its source and the owner's changes; what is left out says so in one line.
import { cleanup, render, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { aside } from "../app/companies/lab/Field";
import { hasFlow } from "../app/companies/lab/MoneyFlow";
import Paper from "../app/companies/lab/Paper";
import { cssText, paperViews } from "../lib/companies/lab-paper";
import { readLabValuation } from "../lib/companies/lab-ask";
import { isDrawn } from "../lib/companies/lab-picture";
import { isMultiple, methodOf, RAIL, TAB_NAMES, TABS, TO_ONE_SHARE } from "../lib/companies/lab-words";
import { CASES, type Case, type Mine } from "../lib/companies/valuation";
import { FIELD_NAMES, reasonOf } from "../lib/companies/valuation-words";
import { forPage } from "../lib/companies/valuation-service";

const read = (name: string) => readLabValuation(forPage((JSON.parse(readFileSync(path.resolve(__dirname, `fixtures/${name}.json`), "utf8")) as { whole: object }).whole));
const typed = read("valuation-lab-sample"); // growth of Base typed as 12%; no multiples
const full = read("valuation-lab-bars-sample"); // every bar drawn

function paper(valuation = typed, { which = "base" as Case, mine = { base: { growth: "12" } } as Mine, year = null as string | null, version = "ab12cd34" as string | null, bars = valuation.lab!.views!.football_field } = {}) {
  const { container } = render(<Paper name="Invented Forge" ticker="ZZFORG" day="Jan 1, 2027" version={version} methods={["dcf", "implied"]} valuation={valuation} which={which} mine={mine} bars={bars} multiples={valuation.lab!.views!.football_field.filter(isMultiple)} year={year} />);
  return container.querySelector<HTMLElement>("[data-lab-paper]")!;
}
const viewsOf = (el: HTMLElement) => [...el.querySelectorAll("[data-paper-view]")].map((one) => one.getAttribute("data-paper-view"));

afterEach(cleanup);

describe("the valuation on paper", () => {
  it("holds every view that has figures, in the order of the tabs, under the tab's name", () => {
    const el = paper(full, { mine: {} });
    const wanted = TABS.filter((tab) => tab !== "monte-carlo");
    expect(viewsOf(el)).toEqual(wanted);
    for (const tab of wanted) expect(el.querySelector(`[data-paper-view="${tab}"] h2`)!.textContent).toBe(TAB_NAMES[tab]);
    expect(el.querySelector("[data-testid=lab-left-out]")!.textContent).toContain("Monte Carlo");
  });
  it("says in one line which view is left out and why", () => {
    const el = paper();
    expect(viewsOf(el)).not.toContain("multiples");
    const lines = [...el.querySelectorAll("[data-testid=lab-left-out] li")].map((one) => one.textContent);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^Multiples: /);
    expect(lines[1]).toMatch(/^Monte Carlo: /);
  });
  it("peers that were not chosen stay under Multiples, as behind the tab, though the company's own multiple has no figures", () => {
    const only = structuredClone(full);
    const field = only.lab!.views!.football_field;
    Object.assign(field.find(({ id }) => id === "own_multiples")!, { low: null, middle: null, high: null, reason: "No multiple of its own is stored." });
    const el = paper(only, { mine: {}, bars: field.filter((bar) => methodOf(bar) !== "peers") });
    expect([...el.querySelectorAll("[data-paper-view=multiples] [data-bar]")].map((one) => one.getAttribute("data-bar"))).toEqual(field.filter(isMultiple).map(({ id }) => id));
    expect(el.querySelector("[data-testid=lab-left-out]")!.textContent).not.toContain("Multiples");
  });
  it("a case without a value leaves out what it has no figures for", () => {
    const none = structuredClone(typed);
    const its = none.lab!.views!.cases.bear!;
    Object.assign(its, { summary: null, forecast: null, cost_of_capital: null, discounting: null });
    none.lab!.views!.history.years = [];
    const { views, out } = paperViews(none, "bear", none.lab!.views!.football_field.filter(isMultiple), hasFlow(none.lab!.views!, "bear"));
    expect(views).toEqual(["summary", "scenarios", "sensitivity"]);
    expect(out.map(({ tab }) => tab)).toEqual(["forecast", "wacc", "dcf", "multiples", "monte-carlo", "money-flow"]);
    for (const { why } of out) expect(why).toMatch(/^[A-Z].*\.$/);
    expect(viewsOf(paper(none, { which: "bear", mine: {} }))).toEqual(views);
  });
  it.each(CASES)("%s: every assumption with its figure, why and source; what he changed is marked with the suggestion", (which) => {
    const el = paper(typed, { which });
    const table = el.querySelector<HTMLElement>("[data-testid=lab-paper-assumptions]")!;
    for (const field of [...RAIL.flatMap(({ sliders, fields }) => [...sliders, ...fields]), ...TO_ONE_SHARE]) {
      const row = table.querySelector<HTMLElement>(`[data-assumption="${field}"]`)!;
      const { why, source } = reasonOf(field, which, typed);
      expect(row.textContent).toContain(FIELD_NAMES[field].name);
      expect(row.textContent).toContain(why);
      expect(row.textContent).toContain(source);
      expect(row.textContent!.includes("changed by me")).toBe(which === "base" && field === "growth");
    }
    if (which === "base") expect(table.querySelector("[data-assumption=growth]")!.textContent).toMatch(/12\.0%.*8\.2%/);
    expect(el.querySelector("[data-testid=lab-changed]")!.textContent).toContain("Revenue growth at the start, Base: 12%");
  });
  it("names the day, the price with its day, the case and the version", () => {
    const about = paper().querySelector<HTMLElement>("[data-testid=lab-paper-about]")!;
    for (const one of ["Jan 1, 2027", "$195.20", "Feb 27, 2026", "ab12cd34"]) expect(about.textContent).toContain(one);
    cleanup();
    expect(paper(typed, { version: null }).querySelector("[data-testid=lab-paper-about]")!.textContent).toContain("not known");
  });
  it("has nothing to press, and nothing that speaks of a press", () => {
    const el = paper(full, { mine: {} });
    const left = [...el.querySelectorAll("button, input, select, [role=tab], [role=slider], summary")].filter((one) => !one.closest(".print\\:hidden"));
    expect(left.map((one) => one.textContent)).toEqual([]);
    expect(el.textContent).not.toMatch(/\bpress\b/i);
  });
  it("every line under \"Before you read the values\" is there, and every multiple of its own", () => {
    const el = paper(full, { mine: {} });
    expect(el.querySelector("[data-testid=lab-before]")!.textContent).not.toMatch(/\d more$/);
    const bars = full.lab!.views!.football_field.filter(isDrawn).filter(({ id }) => id.startsWith("peers_"));
    const view = within(el.querySelector<HTMLElement>("[data-paper-view=multiples]")!);
    expect(view.getAllByTestId("lab-bar-working")).toHaveLength(bars.length + 1);
    for (const { how } of bars) expect(view.getAllByText(how).length).toBeGreaterThan(0);
  });
  it("the money flow stands still on the year chosen, and on the first without one", () => {
    const at = (year: string | null) => { const key = paper(typed, { year }).querySelector("[data-testid=money-flow]")!.getAttribute("data-year"); cleanup(); return key; };
    const first = at(null)!;
    const el = paper(typed);
    expect(el.querySelectorAll("[data-paper-view=money-flow] [data-river-year]")).toHaveLength(1);
    cleanup();
    expect(first).toBeTruthy();
    const third = first.replace("1", "3");
    expect(third).not.toBe(first);
    expect(at(third)).toBe(third);
  });
  it("without a chosen year one line says which year is shown and why; with one there is no such line", () => {
    const line = "Forecast year 1 is shown; to print another, open Money flow on that year.";
    expect(paper(typed).querySelector("[data-paper-view=money-flow]")!.textContent).toContain(line);
    cleanup();
    expect(paper(typed, { year: "y1" }).textContent).not.toContain("to print another");
  });
  it("a wide table is split by years: no table has more than seven columns", () => {
    const el = paper(full, { mine: {} });
    for (const row of el.querySelectorAll("table tr")) expect(row.children.length, row.textContent!).toBeLessThanOrEqual(8);
    const heads = [...el.querySelectorAll("[data-paper-view=forecast] table thead th")].map((one) => one.textContent);
    for (let year = 1; year <= 10; year += 1) expect(heads).toContain(`year ${year}`);
  });
  it("a figure beside a bar steps out of the price line's way, and stays where the line is far", () => {
    // 300 px wide, a bar that ends at 50%: the figure stands from 158 to 206; the line at 60% (180 px) would run through it
    expect(aside("left", 50, 8, 60, 300, "240.00")).toEqual({ marginLeft: 31.5 });
    expect(aside("right", 50, 8, 40, 300, "240.00")).toEqual({ marginRight: 30 });
    expect(aside("left", 50, 8, 90, 300, "240.00")).toEqual({});
    expect(aside("left", 50, 8, null, 300, "240.00")).toEqual({});
  });
  it("a company's name cannot leave the text of the sheet's head", () => {
    expect(cssText('A"; } </style> \\ B')).toMatch(/^"[A-Za-z0-9 \\]*"$/);
    expect(cssText("Oil, Inc.")).toBe('"Oil\\2c  Inc\\2e "');
  });
});
