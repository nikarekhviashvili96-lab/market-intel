// PLAN-0017 T8 (SPEC-0026 REQ-2614, REQ-2615; AC-2614 to AC-2617): Compare on INVENTED companies — ZZTOOL and ZZBANK of
// tests/fixtures/companies-sample.json and ZZFORG, ZZMILL, ZZLOSS of companies-compare-sample.json, all as the job made them. What needs a
// browser is in e2e/companies-compare.spec.ts. The rule of "best" itself is held to tests/fixtures/companies_best.json by
// tests/companies-peers.test.tsx; here it is held that Compare asks that one rule and what it hands to it.
// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CompareView from "@/app/companies/compare/CompareView";
import { companiesTables, withCompared } from "@/e2e/companies-sample";
import { ANGLES, buildCompare, compareAddress, parseChoice, priceLines, warningsOf, type Choice, type Compare } from "@/lib/companies/compare";
import { loadCompared } from "@/lib/companies/load";
import { best } from "@/lib/companies/peer-rules";
import { compareHref } from "@/lib/companies/peers";

type Tables = Record<string, Record<string, unknown>[]>;
/** A data API over these rows, as far as the loader asks it. */
function api(tables: Tables, broken: string[] = []) {
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let ends = [0, Infinity];
    const query = {
      select: () => query,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), query),
      neq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] !== v)), query),
      in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), query),
      order: () => query,
      limit: (n: number) => ((ends = [0, n - 1]), query),
      range: (a: number, b: number) => ((ends = [a, b]), query),
      then: (done: (answer: unknown) => unknown) => Promise.resolve(broken.includes(table) ? { data: null, error: { message: "refused" } } : { data: rows.slice(ends[0], ends[1] + 1), error: null, count: rows.length }).then(done),
    };
    return query;
  };
  return { schema: () => ({ from }) } as never;
}
const tables = withCompared(companiesTables());
const FOUR = ["ZZTOOL", "ZZFORG", "ZZMILL", "ZZLOSS"];
async function compared(names: string[], period: Choice["period"] = "year") {
  const loaded = (await loadCompared(api(tables), names))!;
  return { loaded, compare: buildCompare(loaded.stored, period) };
}
const row = (compare: Compare, angle: Choice["angle"], id: string) => compare.angles[angle]!.find((r) => r.id === id)!;
const texts = (compare: Compare, angle: Choice["angle"], id: string) => row(compare, angle, id).cells.map((c) => c.text);
const marks = (compare: Compare, angle: Choice["angle"], id: string) => row(compare, angle, id).cells.map((c) => c.best);

describe("the address holds the view", () => {
  const choices: Choice[] = [
    { companies: ["ZZTOOL", "ZZFORG"], angle: "growth", period: "year" },
    { companies: ["ZZTOOL", "ZZFORG", "ZZMILL", "ZZLOSS"], angle: "price", period: "twelve" },
    { companies: ["BRK-B", "00000000-0000-4000-8000-0000c0000001"], angle: "industry", period: "year" },
  ];
  it.each(choices.map((c) => [compareAddress(c), c] as const))("%s opens what it was made from", (address, choice) => {
    const url = new URL(address, "https://site.test");
    expect(url.pathname).toBe("/companies/compare");
    expect(parseChoice(Object.fromEntries(url.searchParams))).toEqual({ choice, notes: [] });
  });
  it("the address that Peers links to is read, and so is the form's, one name at a time", () => {
    const href = new URL(compareHref(["A", "B", "C"], true)!, "https://site.test");
    expect(parseChoice(Object.fromEntries(href.searchParams)).choice).toEqual({ companies: ["A", "B", "C"], angle: "growth", period: "year" });
    expect(parseChoice({ companies: ["zztool", "brk.b"], angle: "debt", period: "twelve" }).choice).toEqual({ companies: ["ZZTOOL", "BRK-B"], angle: "debt", period: "twelve" });
  });
  it("a fifth company is refused with a sentence; a name twice counts once; what is no ticker is left out and said", () => {
    const five = parseChoice({ companies: "A,B,C,D,E,A" });
    expect(five.choice.companies).toEqual(["A", "B", "C", "D"]);
    expect(five.notes).toEqual(["Compare shows at most four companies: E was left out."]);
    expect(parseChoice({ companies: "A,<script>,B" })).toEqual({ choice: { companies: ["A", "B"], angle: "growth", period: "year" }, notes: ["One name in the address is not a company’s ticker and was left out."] });
  });
  it("an angle or a period that does not exist gives the first one and says so; no address at all says nothing", () => {
    const odd = parseChoice({ companies: "A,B", angle: "verdict", period: "decade" });
    expect([odd.choice.angle, odd.choice.period, odd.notes.length]).toEqual(["growth", "year", 2]);
    expect(parseChoice({})).toEqual({ choice: { companies: [], angle: "growth", period: "year" }, notes: [] });
  });
});

describe("the warnings on year ends and fiscal years (AC-2615)", () => {
  it("names each year end when the months differ, and each year when the latest years differ", () => {
    expect(warningsOf([{ short: "A", month: 9, year: 2026 }, { short: "B", month: 12, year: 2026 }])).toEqual(["The fiscal years end in different months: A in September, B in December."]);
    expect(warningsOf([{ short: "A", month: 12, year: 2026 }, { short: "B", month: 12, year: 2025 }])).toEqual(["The latest filed fiscal years differ: A 2026, B 2025."]);
    expect(warningsOf([{ short: "A", month: 6, year: 2026 }, { short: "B", month: 6, year: 2026 }, { short: "C", month: 1, year: null }])).toEqual([]);
  });
  it("on the sample: June, June, December and September; 2026 and 2025; each column names its year", async () => {
    const { compare } = await compared(FOUR);
    expect(compare.warnings).toEqual([
      "The fiscal years end in different months: ZZTOOL in June, ZZFORG in June, ZZMILL in December, ZZLOSS in September.",
      "The latest filed fiscal years differ: ZZTOOL 2026, ZZFORG 2026, ZZMILL 2025, ZZLOSS 2026.",
    ]);
    expect(compare.columns.map((c) => c.period)).toEqual(["FY2026", "FY2026", "FY2025", "FY2026"]);
    expect((await compared(["ZZTOOL", "ZZFORG"])).compare.warnings).toEqual([]);
  });
  it("the last twelve months: the company with a later quarter names them, and one without is said to show its fiscal year", async () => {
    const { compare } = await compared(["ZZTOOL", "ZZFORG"], "twelve");
    expect(compare.columns.map((c) => c.period)).toEqual(["12m to Sep 2026", "FY2026"]);
    expect(compare.warnings).toEqual(["No quarterly report since the year end, so the last twelve months are the fiscal year: ZZFORG."]);
    expect(texts(compare, "profitability", "operating_margin")[0]).toBe("17.0%");
  });
});

describe("the cells and the best figure (REQ-2615)", () => {
  it("net debt to EBITDA: more cash than debt may be the best; a failed check leaves the cell empty; a negative EBITDA is not meaningful", async () => {
    const { compare } = await compared(FOUR);
    expect(texts(compare, "debt", "net_debt_to_ebitda")).toEqual(["0.37×", "net cash", "check failed", "not meaningful"]);
    expect(marks(compare, "debt", "net_debt_to_ebitda")).toEqual([false, true, false, false]);
    expect(row(compare, "debt", "net_debt_to_ebitda").cells.map((c) => c.reason)).toEqual([null, null, "audit check failed", null]);
  });
  it("a margin: the highest; a multiple: the lowest; without a stored price the cell says so", async () => {
    const { compare } = await compared(FOUR);
    expect(marks(compare, "profitability", "operating_margin")).toEqual([false, true, false, false]);
    expect(texts(compare, "multiples", "ev_to_ebitda")).toEqual(["11.6×", "20.6×", "check failed", "no stored price"]);
    expect(marks(compare, "multiples", "ev_to_ebitda")).toEqual([true, false, false, false]);
  });
  it("every mark is what the one rule of “best” answers for the values shown, and no figure that rests on a failed check is shown", async () => {
    const { compare, loaded } = await compared(FOUR);
    const definitions = new Map(loaded.stored[0].definitions.map((d) => [d.id, d]));
    const failed = new Set(tables.measures_current.filter((m) => (m.failed_checks as string[]).length && m.value !== null && m.basis === "fiscal year").map((m) => `${m.company_id} ${m.measure_id} ${m.fiscal_year}`));
    let seen = 0;
    for (const rows of Object.values(compare.angles)) for (const r of rows!) {
      const asked = r.cells.map((c) => ({ value: c.value, failed: false, netCash: c.text === "net cash" }));
      expect(r.cells.flatMap((c, i) => (c.best ? [i] : [])), r.id).toEqual(best(definitions.get(r.id)!, asked));
      r.cells.forEach((c, i) => {
        const rests = failed.has(`${compare.columns[i].id} ${r.id} ${compare.columns[i].period!.slice(2)}`);
        if (rests) seen += 1;
        expect([r.id, i, rests ? c.reason : null], r.id).toEqual([r.id, i, rests ? "audit check failed" : null]);
        expect(c.reason === "audit check failed", r.id).toBe(rests);
      });
    }
    expect(seen).toBeGreaterThan(10);
    expect(compare.failed).toMatch(/^An audit check failed, so the figures that rest on it are left empty here: ZZTOOL, ZZFORG, ZZMILL, ZZLOSS \(the balance sheet balances\)\.$/);
  });
  it("a row without a figure for any of them is not shown, and every angle of §4a has its rows from the registry's places", async () => {
    const { compare } = await compared(FOUR);
    for (const rows of Object.values(compare.angles)) for (const r of rows!) expect(r.cells.some((c) => c.value !== null || c.text === "not meaningful"), r.id).toBe(true);
    expect(compare.angles.profitability!.map((r) => r.id)).toEqual(["operating_margin", "gross_margin", "ebitda_margin", "ebitda_margin_leases", "net_margin"]);
    expect(compare.angles.multiples!.map((r) => r.id)).toEqual(["ev_to_ebitda", "ev_to_revenue", "price_to_earnings", "free_cash_flow_yield"]);
    expect(compare.glance.map((g) => g.row.id)).toEqual(["operating_margin", "net_debt_to_ebitda", "ev_to_ebitda"]);
  });
  it("a bank beside an ordinary company: “does not fit this kind of company” in every cell of its column (AC-2617)", async () => {
    const { compare } = await compared(["ZZTOOL", "ZZBANK"]);
    const all = Object.values(compare.angles).flatMap((rows) => rows!);
    expect(all.length).toBeGreaterThan(12);
    expect(new Set(all.map((r) => r.cells[1].reason))).toEqual(new Set(["does not fit this kind of company"]));
    expect(all.some((r) => r.cells.some((c) => c.best))).toBe(false);
  });
  it("“Industry” only when all share a playbook", async () => {
    const same = (await compared(["ZZTOOL", "ZZFORG", "ZZMILL"])).compare;
    expect([same.industry, same.angles.industry!.length > 0]).toEqual(["Industrials and aerospace", true]);
    const other = (await compared(FOUR)).compare;
    expect([other.industry, other.angles.industry]).toEqual([null, undefined]);
  });
  it("a name the site does not have is told apart, and a database that does not answer gives nothing", async () => {
    expect((await compared(["ZZTOOL", "ZZNOPE"])).loaded.unknown).toEqual(["ZZNOPE"]);
    expect(await loadCompared(api(tables, ["company_list"]), FOUR)).toBeNull();
  });
});

describe("price over time (REQ-2614)", () => {
  const columns = [["a", "AAA"], ["b", "BBB"], ["c", null]].map(([id, ticker], place) => ({ id: id!, key: id!, short: ticker ?? "No ticker", name: "Invented", ticker, href: "/", place, period: null, periodName: null }));
  const closes = new Map([
    ["AAA", [{ date: "2026-11-02", value: 50 }, { date: "2026-11-03", value: 55 }, { date: "2026-11-04", value: 60 }]],
    ["BBB", [{ date: "2026-11-03", value: 200 }, { date: "2026-11-04", value: 190 }]],
  ]);
  it("every line starts at 100 on the first day all of them have; a company without a stored close says so", () => {
    const { lines, row } = priceLines(columns, closes);
    expect(lines!.start).toBe("2026-11-03");
    expect(lines!.lines.map((l) => [l.short, l.points[0][1], l.last])).toEqual([["AAA", 100, 109.09], ["BBB", 100, 95]]);
    expect(row.cells.map((c) => [c.text, c.reason])).toEqual([["109.1", null], ["95.0", null], ["no stored price", "no stored price"]]);
  });
  it("no close at all: no line, and every cell says why", () => {
    const { lines, row } = priceLines(columns, new Map());
    expect([lines, row.cells.every((c) => c.reason === "no stored price")]).toEqual([null, true]);
  });
});

describe("the page", () => {
  async function page(names: string[], angle: Choice["angle"]) {
    const { loaded, compare } = await compared(names);
    const choice: Choice = { companies: names, angle, period: "year" };
    return new DOMParser().parseFromString(renderToStaticMarkup(<CompareView compare={compare} choice={choice} companies={loaded.companies} notes={[]} />), "text/html");
  }
  it("each angle: one chart and one table; the best figure carries the word “best”; no cell is blank or a bare dash (AC-2614, AC-2616)", async () => {
    for (const { id } of ANGLES.filter((a) => a.place)) {
      const doc = await page(FOUR, id);
      expect([id, doc.querySelectorAll('[data-testid="compare-chart"]').length, doc.querySelectorAll('[data-testid="compare-table"]').length]).toEqual([id, 1, 1]);
      for (const cell of doc.querySelectorAll('[data-testid="compare-table"] td')) expect(cell.querySelector("[data-value], [data-reason]")?.textContent, id).toMatch(/[a-z0-9]/i);
      for (const mark of doc.querySelectorAll("[data-best]")) expect(mark.textContent).toBe("best");
    }
    const debt = await page(FOUR, "debt");
    expect(debt.querySelectorAll('[data-row="net_debt_to_ebitda"] [data-best]').length).toBe(1);
  });
  it("every link of the page carries the whole choice; a company keeps its colour on every angle", async () => {
    const doc = await page(FOUR, "debt");
    const links = [...doc.querySelectorAll('nav[aria-label="Angle"] a, nav[aria-label="Period"] a, [data-testid="compare-glance"] a')].map((a) => a.getAttribute("href")!);
    expect(links.length).toBeGreaterThan(8);
    for (const href of links) expect(href).toMatch(/^\/companies\/compare\?companies=ZZTOOL,ZZFORG,ZZMILL,ZZLOSS&angle=[a-z]+&period=(year|twelve)$/);
    expect(doc.querySelector('nav[aria-label="Angle"] [aria-current="page"]')?.textContent).toBe("Debt");
    expect([...doc.querySelectorAll('nav[aria-label="Angle"] a')].map((a) => a.textContent)).not.toContain("Industry");
    for (const angle of ["growth", "multiples"] as const) {
      const other = await page(FOUR, angle);
      expect([...other.querySelectorAll('[data-testid="compare-table"] thead [data-swatch]')].map((s) => s.getAttribute("data-swatch"))).toEqual(["0", "1", "2", "3"]);
      expect([...other.querySelectorAll('[data-testid="compare-chart"] [data-swatch]')].map((s) => s.getAttribute("data-swatch"))).toEqual(["0", "1", "2", "3"]);
    }
  });
  it("fewer than two companies: the page asks for two and offers the choice", async () => {
    const doc = await page(["ZZTOOL"], "growth");
    expect(doc.querySelector('[data-testid="compare-few"]')?.textContent).toBe("Choose at least two companies to compare.");
    expect(doc.querySelector('[data-testid="compare-choose"]')?.hasAttribute("open")).toBe(true);
    expect(doc.querySelector('[data-testid="compare-table"]')).toBeNull();
  });
});
