// PLAN-0017 T8 (SPEC-0026 REQ-2614, REQ-2615; AC-2614 to AC-2617): Compare on INVENTED companies — ZZTOOL and ZZBANK of
// tests/fixtures/companies-sample.json and ZZFORG, ZZMILL, ZZLOSS of companies-compare-sample.json, all as the job made them. What needs a
// browser is in e2e/companies-compare.spec.ts. The rule of "best" itself is held to tests/fixtures/companies_best.json by
// tests/companies-peers.test.tsx; here it is held that Compare asks that one rule and what it hands to it.
// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { barAt } from "@/app/companies/compare/ComparePictures";
import CompareView from "@/app/companies/compare/CompareView";
import { companiesTables, withCompared, withOneOffGains } from "@/e2e/companies-sample";
import { compareLines } from "@/lib/compare";
import { ANGLES, buildCompare, closesWarning, compareAddress, NO_SHARED_DAY, OTHER_RULES, overNote, parseChoice, priceLines, warningsOf, type Choice, type Compare } from "@/lib/companies/compare";
import { oneUnit } from "@/lib/companies/words";
import { loadCompared } from "@/lib/companies/load";
import { best } from "@/lib/companies/peer-rules";
import { compareHref } from "@/lib/companies/peers";
import { SHORT_REASONS } from "@/lib/companies/words";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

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
const idOf = (ticker: string, of: Tables = tables) => of.company_list.find((c) => c.ticker === ticker)!.id as string;
async function compared(names: string[], period: Choice["period"] = "year", of: Tables = tables) {
  const loaded = (await loadCompared(api(of), names))!;
  return { loaded, compare: buildCompare(loaded.stored, period) };
}
const row = (compare: Compare, angle: Choice["angle"], id: string) => compare.angles[angle]!.find((r) => r.id === id)!;
const texts = (compare: Compare, angle: Choice["angle"], id: string) => row(compare, angle, id).cells.map((c) => c.text);
const marks = (compare: Compare, angle: Choice["angle"], id: string) => row(compare, angle, id).cells.map((c) => c.best);
/** The rows with the measures of one company changed. */
const changed = (ticker: string, change: (m: Record<string, unknown>) => Record<string, unknown>): Tables => ({ ...tables, measures_current: tables.measures_current.map((m) => (m.company_id === idOf(ticker) ? change(m) : m)) });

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
  it("a name twice counts once; what is no ticker is left out and said", () => {
    expect(parseChoice({ companies: "A,B,a,B" }).choice.companies).toEqual(["A", "B"]);
    expect(parseChoice({ companies: "A,<script>,B" })).toEqual({ choice: { companies: ["A", "B"], angle: "growth", period: "year" }, notes: ["One name in the address is not a company’s ticker and was left out."] });
  });
  it("four are taken AFTER unknown and doubled names are dropped: an unknown name takes nobody's place, a fifth company is refused with a sentence", async () => {
    const asked = parseChoice({ companies: `ZZNOPE,ZZTOOL,${idOf("ZZTOOL")},ZZFORG,ZZNOPE2,ZZMILL,ZZLOSS,ZZBANK` }).choice.companies;
    const loaded = (await loadCompared(api(tables), asked))!;
    expect(loaded.stored.map((s) => s.company.ticker)).toEqual(FOUR);
    expect([loaded.unknown, loaded.over]).toEqual([["ZZNOPE", "ZZNOPE2"], ["ZZBANK"]]);
    expect(overNote(loaded.over)).toBe("Compare shows at most four companies: ZZBANK was left out.");
    expect((await loadCompared(api(tables), ["ZZNOPE", ...FOUR]))!.over).toEqual([]);
  });
  it("an angle or a period that does not exist gives the first one and says so; no address at all says nothing", () => {
    const odd = parseChoice({ companies: "A,B", angle: "verdict", period: "decade" });
    expect([odd.choice.angle, odd.choice.period, odd.notes.length]).toEqual(["growth", "year", 2]);
    expect(parseChoice({})).toEqual({ choice: { companies: [], angle: "growth", period: "year" }, notes: [] });
  });
});

describe("the warnings (AC-2615)", () => {
  it("one line names each company's year end when the months differ, or the latest years", () => {
    expect(warningsOf([{ short: "A", end: "2026-09-30" }, { short: "B", end: "2026-12-31" }])).toEqual(["Fiscal years end at different times: A September 2026, B December 2026."]);
    expect(warningsOf([{ short: "A", end: "2026-12-31" }, { short: "B", end: "2025-12-31" }])).toEqual(["Fiscal years end at different times: A December 2026, B December 2025."]);
    expect(warningsOf([{ short: "A", end: "2026-06-30" }, { short: "B", end: "2026-06-28" }, { short: "C", end: null }])).toEqual([]);
  });
  it("on the sample: one line for June, June, December 2025 and September; each column names its year", async () => {
    const { compare } = await compared(FOUR);
    expect(compare.warnings).toEqual(["Fiscal years end at different times: ZZTOOL June 2026, ZZFORG June 2026, ZZMILL December 2025, ZZLOSS September 2026."]);
    expect(compare.columns.map((c) => c.period)).toEqual(["FY2026", "FY2026", "FY2025", "FY2026"]);
    expect((await compared(["ZZTOOL", "ZZFORG"])).compare.warnings).toEqual([]);
  });
  it("the last twelve months: the company with a later quarter names them, and one without is said to show its fiscal year", async () => {
    const { compare } = await compared(["ZZTOOL", "ZZFORG"], "twelve");
    expect(compare.columns.map((c) => c.period)).toEqual(["12 months", "FY2026"]);
    expect(compare.columns.map((c) => c.ends)).toEqual(["Sep 30, 2026", "Jun 30, 2026"]);
    expect(compare.warnings).toEqual(["No quarterly report since the year end, so the last twelve months are the fiscal year: ZZFORG."]);
    expect(texts(compare, "profitability", "operating_margin")[0]).toBe("17.0%");
  });
  it("multiples from closes of different days: one line names each day; closes of one day, or a multiple hidden behind a failed check, say nothing", async () => {
    expect(closesWarning([{ short: "A", days: ["2026-12-24"] }, { short: "B", days: ["2026-12-23"] }, { short: "C", days: [] }])).toEqual(["The market multiples use stored closes of different days: A Dec 24, 2026, B Dec 23, 2026."]);
    expect(closesWarning([{ short: "A", days: ["2026-12-24"] }, { short: "B", days: ["2026-12-24"] }])).toEqual([]);
    // ZZMILL's close is of Dec 23, but its multiples are not shown: a check failed behind them
    expect((await compared(FOUR)).compare.warnings.join(" ")).not.toContain("closes");
    const other = changed("ZZFORG", (m) => (m.close_day ? { ...m, close_day: "2026-12-18" } : m));
    expect((await compared(["ZZTOOL", "ZZFORG"], "year", other)).compare.warnings).toEqual(["The market multiples use stored closes of different days: ZZTOOL Dec 24, 2026, ZZFORG Dec 18, 2026."]);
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
  it("growth: two companies without a failed check have their figure, the higher is the best", async () => {
    const { compare } = await compared(FOUR);
    expect(texts(compare, "growth", "revenue_growth")).toEqual(["check failed", "11.5%", "check failed", "8.7%"]);
    expect(marks(compare, "growth", "revenue_growth")).toEqual([false, true, false, false]);
    expect(compare.glance.map((g) => g.row.id)).toEqual(["operating_margin", "revenue_growth", "net_debt_to_ebitda", "ev_to_ebitda"]);
  });
  it("the amounts of one row stand in one unit, that of the largest", async () => {
    expect(texts((await compared(FOUR)).compare, "debt", "net_debt")).toEqual(["0.78bn", "−3.50bn", "check failed", "0.78bn"]);
    expect([783e6, -3.501e9].map(oneUnit([783e6, -3.501e9])!)).toEqual(["0.78bn", "−3.50bn"]);
    expect([783e6, 12e6].map(oneUnit([783e6, 12e6])!)).toEqual(["783M", "12M"]);
    expect(oneUnit([450_000, 1200])).toBeNull();
    // an amount too small for the row's unit is written in its own: it never reads as zero, and a true zero stays one
    expect([3.5e9, 4e6, -4e6, 0].map(oneUnit([3.5e9, 4e6])!)).toEqual(["3.50bn", "4.0M", "−4.0M", "0.00bn"]);
    expect([680e9, 40e6].map(oneUnit([680e9, 40e6])!)).toEqual(["680.0bn", "40M"]);
    expect([12e6, 450_000].map(oneUnit([12e6, 450_000])!)).toEqual(["12M", "450,000"]);
  });
  it("every mark is what the one rule of “best” answers for the values shown; no figure that rests on a failed check is shown; every reason is of the fixed list", async () => {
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
        expect(c.reason === "audit check failed", r.id).toBe(rests);
        if (c.reason !== null) expect(Object.keys(SHORT_REASONS), `${r.id}: ${c.reason}`).toContain(c.reason);
      });
    }
    expect(seen).toBeGreaterThan(10);
    expect(compare.failed).toBe("An audit check failed, so the figures that rest on it are left empty here: ZZTOOL, ZZMILL (the balance sheet balances).");
  });
  it("a row whose figures were made with two versions of the measure marks no best, and each figure's window says so", async () => {
    const two = changed("ZZFORG", (m) => (m.measure_id === "operating_margin" ? { ...m, measure_version: 2 } : m));
    const later = { ...two, measure_definitions: [...two.measure_definitions, { ...two.measure_definitions.find((d) => d.id === "operating_margin")!, version: 2 }] };
    const { compare } = await compared(["ZZTOOL", "ZZFORG", "ZZLOSS"], "year", later);
    expect(marks(compare, "profitability", "operating_margin")).toEqual([false, false, false]);
    for (const cell of row(compare, "profitability", "operating_margin").cells) expect(cell.detail.notes[0]).toBe("No best is marked in this row: the figures were made with different versions of this measure’s definition (ZZTOOL version 1, ZZFORG version 2, ZZLOSS version 1).");
    // the row beside it, of one version, keeps its mark and says nothing of versions
    expect(marks(compare, "profitability", "gross_margin").filter(Boolean).length).toBe(1);
    expect(row(compare, "profitability", "gross_margin").cells.flatMap((c) => c.detail.notes).join(" ")).not.toContain("versions");
  });
  it("a row without a figure for any of them is not shown, and every angle of §4a has its rows from the registry's places", async () => {
    const { compare } = await compared(FOUR);
    for (const rows of Object.values(compare.angles)) for (const r of rows!) expect(r.cells.some((c) => c.value !== null || c.text === "not meaningful"), r.id).toBe(true);
    expect(compare.angles.profitability!.map((r) => r.id)).toEqual(["operating_margin", "gross_margin", "ebitda_margin", "ebitda_margin_leases", "net_margin"]);
    expect(compare.angles.multiples!.map((r) => r.id)).toEqual(["ev_to_ebitda", "ev_to_revenue", "price_to_earnings", "free_cash_flow_yield"]);
  });
  it("a bank beside an ordinary company: “does not fit this kind of company” in every cell of its column (AC-2617)", async () => {
    const { compare } = await compared(["ZZTOOL", "ZZBANK"]);
    const all = Object.values(compare.angles).flatMap((rows) => rows!);
    expect(all.length).toBeGreaterThan(12);
    expect(new Set(all.map((r) => r.cells[1].reason))).toEqual(new Set(["does not fit this kind of company"]));
    expect(all.some((r) => r.cells.some((c) => c.best))).toBe(false);
  });
  it("a company that files under other accounting rules is no bank: its cells say “not covered yet”, with their own sentence", async () => {
    const other = { ...tables, company_list: tables.company_list.map((c) => (c.ticker === "ZZFORG" ? { ...c, accounting_rules: "ifrs" } : c)) };
    const { compare } = await compared(["ZZTOOL", "ZZFORG"], "year", other);
    const cells = Object.values(compare.angles).flatMap((rows) => rows!.map((r) => r.cells[1]));
    expect(new Set(cells.map((c) => `${c.text} | ${c.reason} | ${c.detail.text}`))).toEqual(new Set([`not covered yet | ${OTHER_RULES} | Not covered yet: it files under other accounting rules.`]));
    expect(cells.map((c) => c.detail.text).join(" ")).not.toContain("bank");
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
  const columns = [["a", "AAA"], ["b", "BBB"], ["c", null], ["d", "DDD"]].map(([id, ticker], place) => ({ id: id!, key: id!, short: ticker ?? "No ticker", name: "Invented", ticker, href: "/", place, period: null, periodName: null, ends: null }));
  const days = (from: number, to: number, value: (day: number) => number) => Array.from({ length: to - from + 1 }, (_, i) => ({ date: `2026-11-${String(from + i).padStart(2, "0")}`, value: value(from + i) }));
  it("every line starts at 100 on the first day all of them have; a company without a stored close says so", () => {
    const closes = new Map([["AAA", [{ date: "2026-11-02", value: 50 }, { date: "2026-11-03", value: 55 }, { date: "2026-11-04", value: 60 }]], ["BBB", [{ date: "2026-11-03", value: 200 }, { date: "2026-11-04", value: 190 }]]]);
    const { lines, row: price } = priceLines(columns.slice(0, 3), closes);
    expect(lines!.start).toBe("2026-11-03");
    expect(lines!.lines.map((l) => [l.short, l.points[0][1], l.last, l.day, l.older])).toEqual([["AAA", 100, 109.09, "2026-11-04", false], ["BBB", 100, 95, "2026-11-04", false]]);
    expect(price.cells.map((c) => [c.text, c.reason, c.note])).toEqual([["109.1", null, undefined], ["95.0", null, undefined], ["no stored price", "no stored price", undefined]]);
  });
  it("a line that ends early carries its OWN last day, in the cell, its window and the picture, never the newest day of another line", () => {
    const closes = new Map([["AAA", days(2, 10, (d) => 50 + d)], ["BBB", days(2, 20, () => 200)]]);
    const { lines, row: price } = priceLines(columns.slice(0, 2), closes);
    expect([lines!.start, lines!.end]).toEqual(["2026-11-02", "2026-11-20"]);
    expect(lines!.lines.map((l) => [l.short, l.day, l.older])).toEqual([["AAA", "2026-11-10", true], ["BBB", "2026-11-20", false]]);
    const [early, live] = price.cells;
    expect([early.note, live.note]).toEqual(["last stored close Nov 10, 2026", undefined]);
    expect([early.detail.period, live.detail.period]).toEqual(["AAA: Nov 2, 2026 to Nov 10, 2026", "BBB: Nov 2, 2026 to Nov 20, 2026"]);
    expect(early.detail.notes[0]).toBe("Last stored close Nov 10, 2026: its line ends there, before the newest of the others (Nov 20, 2026).");
    expect(JSON.stringify(early)).not.toContain("to Nov 20");
  });
  it("without a day shared by all, the line that ends earliest is left out, not the live one with fewer closes; it says that its closes share no day", () => {
    // AAA stopped on Nov 10 after nine closes; BBB began on Nov 12 and has four; DDD has none
    const closes = new Map([["AAA", days(2, 10, () => 50)], ["BBB", days(12, 15, (d) => 100 + d)]]);
    const { lines, row: price } = priceLines([columns[0], columns[1], columns[3]], closes);
    expect(lines!.lines.map((l) => l.short)).toEqual(["BBB"]);
    expect(price.cells.map((c) => [c.text, c.reason])).toEqual([["no shared day", NO_SHARED_DAY], ["102.7", null], ["no stored price", "no stored price"]]);
    expect(price.cells[0].detail.text).toBe("No close on a day shared with the others: its closes are stored, but its line cannot start at 100 on the same day as theirs.");
  });
  it("the page Today keeps its own rule: there the line with the fewest closes is left out", () => {
    const funds = [{ id: "AAA", points: days(2, 10, () => 50) }, { id: "BBB", points: days(12, 15, () => 100) }];
    expect(compareLines(funds, "1M").missing).toEqual(["BBB"]);
    expect(compareLines(funds, "1M", "earliest").missing).toEqual(["AAA"]);
  });
  it("no close at all: no line, and every cell says why", () => {
    const { lines, row: price } = priceLines(columns, new Map());
    expect([lines, price.cells.every((c) => c.reason === "no stored price")]).toEqual([null, true]);
  });
});

describe("the bars", () => {
  it("a bar starts at zero and grows away from it; the thinnest bar of a figure below zero grows to the LEFT of zero", () => {
    expect(barAt(50, 0, 100)).toEqual({ zero: 0, left: 0, width: 50 });
    expect(barAt(-50, -100, 100)).toEqual({ zero: 50, left: 25, width: 25 });
    const thin = barAt(-0.01, -100, 100);
    expect([thin.width, thin.left + thin.width]).toEqual([1, thin.zero]);
    // −0.1% beside 50%: the zero line leaves room for the thinnest bar, and the largest one still ends at the edge
    const [low, high] = [barAt(-0.001, -0.001, 0.5), barAt(0.5, -0.001, 0.5)];
    expect([low.left, low.width, low.zero]).toEqual([0, 1, 1]);
    expect([high.left, high.width, high.zero]).toEqual([1, 99, 1]);
    const up = barAt(0.01, -100, 100);
    expect([up.width, up.left]).toEqual([1, up.zero]);
  });
});

describe("the page", () => {
  async function page(names: string[], angle: Choice["angle"]) {
    const { loaded, compare } = await compared(names);
    const choice: Choice = { companies: names, angle, period: "year" };
    return new DOMParser().parseFromString(renderToStaticMarkup(<CompareView compare={compare} choice={choice} companies={loaded.companies} notes={[]} />), "text/html");
  }
  const TABLE = '[data-testid="compare-table"]';
  it("each angle: one chart and one table; the best figure carries the word “best”; no cell is blank or a bare dash (AC-2614, AC-2616)", async () => {
    for (const { id } of ANGLES.filter((a) => a.place)) {
      const doc = await page(FOUR, id);
      expect([id, doc.querySelectorAll('[data-testid="compare-chart"]').length, doc.querySelectorAll(TABLE).length]).toEqual([id, 1, 1]);
      for (const cell of doc.querySelectorAll("table td")) expect(cell.querySelector("[data-value], [data-reason]")?.textContent, id).toMatch(/[a-z0-9]/i);
      for (const mark of doc.querySelectorAll("[data-best]")) expect(mark.textContent).toBe("best");
    }
    const debt = await page(FOUR, "debt");
    expect(debt.querySelectorAll(`${TABLE} [data-row="net_debt_to_ebitda"] [data-best]`).length).toBe(1);
  });
  it("every company has its tile: on its card and in the head of each table", async () => {
    const doc = await page(FOUR, "debt");
    expect([...doc.querySelectorAll('[data-testid="compare-companies"] li')].map((li) => li.querySelectorAll("[data-logo]").length)).toEqual([1, 1, 1, 1]);
    for (const table of [TABLE, '[data-testid="compare-table-narrow"]']) expect(doc.querySelectorAll(`${table} thead [data-logo]`).length, table).toBe(4);
  });
  it("three or four companies: a phone gets the table whose names stand on lines of their own, with the same cells; two companies keep the one table", async () => {
    const four = await page(FOUR, "debt");
    const narrow = four.querySelector('[data-testid="compare-table-narrow"]')!;
    expect([narrow.className.includes("sm:hidden"), four.querySelector(TABLE)!.className.includes("max-sm:hidden")]).toEqual([true, true]);
    const cells = (table: Element) => [...table.querySelectorAll("td")].map((td) => td.textContent);
    expect(cells(narrow)).toEqual(cells(four.querySelector(TABLE)!));
    expect([...narrow.querySelectorAll("tbody th")].every((th) => th.getAttribute("colspan") === "4")).toBe(true);
    const two = await page(["ZZTOOL", "ZZFORG"], "debt");
    expect([two.querySelector('[data-testid="compare-table-narrow"]'), two.querySelector(TABLE)!.className.includes("max-sm:hidden")]).toEqual([null, false]);
  });
  it("every link of the page carries the whole choice; a company keeps its colour on every angle", async () => {
    const doc = await page(FOUR, "debt");
    const links = [...doc.querySelectorAll('nav[aria-label="Angle"] a, nav[aria-label="Period"] a, [data-testid="compare-glance"] a')].map((a) => a.getAttribute("href")!);
    expect(links.length).toBe(13);
    for (const href of links) expect(href).toMatch(/^\/companies\/compare\?companies=ZZTOOL,ZZFORG,ZZMILL,ZZLOSS&angle=[a-z]+&period=(year|quarter|twelve)$/);
    expect(doc.querySelector('nav[aria-label="Angle"] [aria-current="page"]')?.textContent).toBe("Debt");
    expect([...doc.querySelectorAll('nav[aria-label="Angle"] a')].map((a) => a.textContent)).not.toContain("Industry");
    for (const angle of ["growth", "multiples"] as const) {
      const other = await page(FOUR, angle);
      expect([...other.querySelectorAll(`${TABLE} thead [data-swatch]`)].map((s) => s.getAttribute("data-swatch"))).toEqual(["0", "1", "2", "3"]);
      expect([...other.querySelectorAll('[data-testid="compare-chart"] [data-swatch]')].map((s) => s.getAttribute("data-swatch"))).toEqual(["0", "1", "2", "3"]);
    }
  });
  it("the small picture of the open angle is left out on a phone, where the chart stands directly under it; the others stay", async () => {
    const doc = await page(FOUR, "debt");
    expect([...doc.querySelectorAll("[data-glance]")].map((a) => [a.getAttribute("data-glance"), a.className.includes("max-sm:hidden")])).toEqual([["operating_margin", false], ["revenue_growth", false], ["net_debt_to_ebitda", true], ["ev_to_ebitda", false]]);
  });
  it("fewer than two companies: the search field and one sentence, and nothing stands there that needs a choice first", async () => {
    for (const names of [[], ["ZZTOOL"]]) {
      const doc = await page(names, "growth");
      expect(doc.querySelector('[data-testid="compare-few"]')!.textContent).toBe("Choose two to four companies to compare.");
      expect(doc.querySelector('[data-testid="compare-choose"] input[role="combobox"]')).not.toBeNull();
      expect([...doc.querySelectorAll('[data-testid="compare-companies"] li')].map((li) => li.getAttribute("data-company"))).toEqual(names);
      expect([doc.querySelector("details"), doc.querySelector('nav[aria-label="Period"]'), doc.querySelector(TABLE)]).toEqual([null, null, null]);
    }
  });
  it("each chosen company is taken away by its own link, which keeps the rest of the address; with four the field makes room for a sentence", async () => {
    const doc = await page(FOUR, "debt");
    const away = [...doc.querySelectorAll('[data-testid="compare-companies"] a[aria-label^="Take "]')];
    expect(away.map((a) => a.getAttribute("href"))).toEqual(FOUR.map((name) => compareAddress({ companies: FOUR.filter((one) => one !== name), angle: "debt", period: "year" })));
    expect([doc.querySelector('[data-testid="compare-choose"]'), doc.querySelector('[data-testid="compare-full"]')?.textContent]).toEqual([null, "Four companies are the most: take one away to choose another."]);
  });
});

describe("companies read for a comparison only (the owner's order of 2026-12-30)", () => {
  const NOW = new Date("2026-12-29T18:00:00Z");
  const wish = (id: string, ticker: string, minutes: number) => ({ id, ticker, created_at: new Date(NOW.getTime() - minutes * 60_000).toISOString(), for_comparison: true });
  const only = (ticker: string): Tables => ({ ...tables, company_list: tables.company_list.map((c) => (c.ticker === ticker ? { ...c, for_comparison: true } : c)) });
  it("one is found by its name and compared, and is not among those offered from his list", async () => {
    const loaded = (await loadCompared(api(only("ZZMILL")), ["ZZTOOL", "ZZMILL"], 4, NOW))!;
    expect(loaded.stored.map((one) => one.company.ticker)).toEqual(["ZZTOOL", "ZZMILL"]);
    expect(loaded.companies.map((one) => one.ticker)).not.toContain("ZZMILL");
    expect(loaded.companies.map((one) => one.ticker)).toContain("ZZTOOL");
  });
  it("one on its way keeps its place in the address; without an answer in time, and after a failed reading, the page says so", async () => {
    const readings = [...tables.readings, { id: 900, addition_id: "w-3", company_id: null, ended_at: NOW.toISOString(), outcome: "failed", detail: "The SEC has no figures in structured form for this company." }];
    const of = { ...tables, readings, additions: [wish("w-1", "ZZNEW", 2), wish("w-2", "ZZLATE", 16), wish("w-3", "ZZFAIL", 3)], listings_current: [{ ticker: "ZZNEW", name: "INVENTED NEW CORP" }] };
    const loaded = (await loadCompared(api(of), ["ZZNEW", "ZZTOOL", "ZZLATE", "ZZFAIL", "ZZNOPE"], 4, NOW))!;
    expect([loaded.order, loaded.unknown, loaded.over]).toEqual([["ZZNEW", "ZZTOOL", "ZZLATE", "ZZFAIL"], ["ZZNOPE"], []]);
    expect(loaded.waiting).toEqual([
      { ticker: "ZZNEW", name: "INVENTED NEW CORP", text: "Reading, a few minutes. It shows here by itself.", left: 13 * 60_000 },
      { ticker: "ZZLATE", name: null, text: "No answer came within 15 minutes: the reading failed, did not start, or still waits behind another one.", left: null },
      { ticker: "ZZFAIL", name: null, text: "Could not be read. The SEC has no figures in structured form for this company.", left: null },
    ]);
    const html = renderToStaticMarkup(<CompareView compare={buildCompare(loaded.stored, "year")} choice={{ companies: loaded.order, angle: "growth", period: "year" }} companies={loaded.companies} waiting={loaded.waiting} notes={[]} />);
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector('[data-testid="compare-few"]')!.textContent).toContain("opens here by itself");
    expect([...doc.querySelectorAll("[data-waiting]")].map((li) => [li.getAttribute("data-waiting"), li.querySelector("button")?.getAttribute("aria-label") ?? null])).toEqual([["ZZNEW", null], ["ZZLATE", "Try again: ZZLATE"], ["ZZFAIL", "Try again: ZZFAIL"]]);
  });
  it("one that the reading found under another ticker is that company", async () => {
    const readings = [...tables.readings, { id: 901, addition_id: "w-1", company_id: idOf("ZZMILL"), ended_at: NOW.toISOString(), outcome: "already on the site", detail: null }];
    const loaded = (await loadCompared(api({ ...tables, readings, additions: [wish("w-1", "ZZMILLP", 2)] }), ["ZZMILLP", "ZZTOOL", "ZZMILL"], 4, NOW))!;
    expect([loaded.order, loaded.waiting]).toEqual([["ZZMILL", "ZZTOOL"], []]);
  });
});

describe("a period whose profit holds a large one-off gain (the owner's order of 2026-12-30)", () => {
  const gains = withCompared(withOneOffGains(companiesTables()));
  const notesOf = (compare: Compare, angle: Choice["angle"], id: string) => row(compare, angle, id).cells.map((cell) => cell.detail.notes.join(" "));
  it("price to earnings and net margin say behind the tap that they rest on it, for that company alone", async () => {
    const { compare } = await compared(["ZZTOOL", "ZZFORG"], "twelve", gains);
    for (const [angle, id] of [["multiples", "price_to_earnings"], ["profitability", "net_margin"]] as const) {
      const [tool, other] = notesOf(compare, angle, id);
      expect(tool, id).toContain("Net income of the twelve months to Sep 30, 2026 includes $1.45 billion from outside the business itself, before tax: this figure rests on it.");
      expect(other, id).not.toContain("rests on it");
    }
  });
  it("so does the operating margin of a fiscal year with a gain on a sale", async () => {
    const { compare } = await compared(["ZZTOOL", "ZZFORG"], "year", gains);
    const [tool, other] = notesOf(compare, "profitability", "operating_margin");
    expect(tool).toContain("Operating income of fiscal 2026 may include a gain of $860 million on things the company sold: this figure rests on it.");
    expect(other).not.toContain("rests on it");
  });
});
