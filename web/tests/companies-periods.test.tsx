// "Periods never mix" (SPEC-0026, the owner's order of 2026-12-31): the switch Annual, Quarterly, Last 12 months on a company's page and in
// Compare, on INVENTED companies: ZZTOOL of companies-sample.json, ZZMILL of companies-compare-sample.json, and ZZGRID and ZZVALE of
// companies-quarters-sample.json, all as the job made them. What needs a browser is in e2e/companies-periods.spec.ts.
// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import CompanyView from "@/app/companies/CompanyView";
import { Bars } from "@/app/companies/compare/ComparePictures";
import CompareView from "@/app/companies/compare/CompareView";
import { companiesTables, withCompared, withQuarters } from "@/e2e/companies-sample";
import { buildCompare, compareAddress, NONE_NEAR, parseChoice, type AngleId } from "@/lib/companies/compare";
import { loadCompany, loadCompared, type QuarterRow, type Stored } from "@/lib/companies/load";
import { buildShown, parseView, VIEWS, type Sheet, type View } from "@/lib/companies/periods";
import { ASSUMES, buildQuarters, match, NO_QUARTERS, NO_VALUE, QUARTERS_UNREAD } from "@/lib/companies/quarters";
import { formatDate } from "@/lib/format";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

type Tables = Record<string, Record<string, unknown>[]>;
const asked: string[] = [];
function api(tables: Tables, broken: string[] = []) {
  const from = (table: string) => {
    asked.push(table);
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
const tables = withQuarters(withCompared(companiesTables()));
const stored = async (ticker: string, quarterly = true, of: Tables = tables, broken: string[] = []): Promise<Stored> => {
  const found = await loadCompany(api(of, broken), { ticker }, quarterly);
  if (found.is !== "company") throw new Error(`${ticker}: ${found.is}`);
  return structuredClone(found.stored);
};
const sheetOf = (s: Stored, view: View): Sheet => {
  const { sheet } = buildShown(s, view);
  if (!sheet || typeof sheet === "string") throw new Error(String(sheet));
  return sheet;
};
const parsed = (node: React.ReactElement) => new DOMParser().parseFromString(renderToStaticMarkup(node), "text/html");
const draw = (s: Stored, view: View) => parsed(<CompanyView {...buildShown(s, view)} />);
const heads = (table: Element | null) => [...table!.querySelectorAll("thead th")].slice(1).map((th) => [...th.querySelectorAll("span")].map((el) => el.textContent).join(" "));
const rowOf = (rows: Sheet["measures"], id: string) => rows.find((r) => r.id === id)!;
const EIGHT = ["Q4 FY2024", "Q1 FY2025", "Q2 FY2025", "Q3 FY2025", "Q4 FY2025", "Q1 FY2026", "Q2 FY2026", "Q3 FY2026"];

describe("the quarters of two companies side by side", () => {
  const { cases } = JSON.parse(readFileSync(path.resolve(__dirname, "../../tests/fixtures/companies_quarters_match.json"), "utf8")) as { cases: { name: string; first: string[]; other: string[]; beside: (string | null)[] }[] };
  it.each(cases.map((one) => [one.name, one] as const))("%s", (_, { first, other, beside }) => expect(match(first, other)).toEqual(beside));
  it("the cases are those the program is held to", () => expect(cases.length).toBeGreaterThan(10));
});

describe("the switch", () => {
  it("three names, Annual first; what the address does not know is Annual", () => {
    expect(VIEWS.map((v) => v.title)).toEqual(["Annual", "Quarterly", "Last 12 months"]);
    expect([undefined, "decade", "", "quarter", ["twelve", "year"]].map((raw) => parseView(raw))).toEqual(["year", "year", "year", "quarter", "twelve"]);
  });
  it.each(["year", "quarter", "twelve"] as const)("on a company's page it stands under the head, and its links carry the choice: %s", async (view) => {
    const nav = draw(await stored("ZZGRID"), view).querySelector('nav[aria-label="Period"]')!;
    expect([...nav.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["year", "quarter", "twelve"].map((id) => `/companies/ZZGRID?period=${id}`));
    expect(nav.querySelector('[aria-current="page"]')!.textContent).toBe(VIEWS.find((v) => v.id === view)!.title);
  });
  it.each(["year", "quarter", "twelve"] as const)("the small card \"Valuation\" stands once, after the cash and with its entry in the line of sections: %s", async (view) => {
    const doc = parsed(<CompanyView {...buildShown(await stored("ZZGRID"), view)} valuation={<p>the card</p>} />);
    expect(doc.querySelectorAll("#valuation")).toHaveLength(1);
    expect(doc.querySelector("#valuation")!.textContent).toBe("the card");
    const line = [...doc.querySelectorAll("[data-testid=section-line] a")].map((a) => a.getAttribute("href"));
    expect(line.slice(line.indexOf("#cash"), line.indexOf("#cash") + 2)).toEqual(["#cash", "#valuation"]);
    expect(doc.querySelector("#cash")!.compareDocumentPosition(doc.querySelector("#valuation")!) & 4, "after the cash").toBeTruthy();
    expect(draw(await stored("ZZGRID"), view).querySelector("#valuation, a[href='#valuation']"), "none where it is switched off").toBeNull();
  });
  it("a company without stored quarters has the card in Quarterly too", async () => {
    const doc = parsed(<CompanyView {...buildShown(await stored("ZZTOOL"), "quarter")} valuation={<p>the card</p>} />);
    expect(doc.querySelector("[data-testid=no-quarters]")).not.toBeNull();
    expect(doc.querySelectorAll("#valuation")).toHaveLength(1);
  });
  it("the quarters are read only when they are asked for", async () => {
    asked.length = 0;
    expect((await stored("ZZGRID", false)).quarters).toBeUndefined();
    expect(asked).not.toContain("quarters_current");
    expect((await stored("ZZGRID")).quarters!.length).toBeGreaterThan(700);
  });
});

describe("no column of one kind beside another", () => {
  it("Annual: fiscal years only, each with the day it ended; the twelve months are nowhere, behind a tap neither", async () => {
    const [s, tool] = [await stored("ZZGRID"), await stored("ZZTOOL")];
    const { page } = buildShown(tool, "year");
    expect(page.twelve).toBeNull();
    expect(JSON.stringify([page.tiles, page.charts, page.main, page.more.measures, page.more.priced, page.notTheBusiness])).not.toMatch(/twelve months, to|12 months to/i);
    const doc = draw(tool, "year");
    for (const table of doc.querySelectorAll("table:not([aria-label='Segments']):not([aria-label^='Peers']):not([aria-label='Cash river, every flow of the year']):not([aria-label='Cash river, every point of the year'])")) for (const head of heads(table)) expect(head).toMatch(/^20\d\d [A-Z][a-z]{2} \d+, 20\d\d$/);
    expect(heads(doc.querySelector('table[aria-label="All measures"]')).at(-1)).toBe("2026 Jun 30, 2026");
    expect(draw(s, "year").body.textContent).not.toMatch(/Q\d FY/);
  });
  it("Quarterly: quarters only, the last eight, the newest at the right, each with the day it ended", async () => {
    const doc = draw(await stored("ZZGRID"), "quarter");
    const all = [...doc.querySelectorAll("table")];
    expect(all.length).toBeGreaterThan(5);
    for (const table of all) for (const head of heads(table)) expect(head).toMatch(/^Q[1-4] FY20\d\d [A-Z][a-z]{2} \d+, 20\d\d$/);
    expect(heads(doc.querySelector('table[aria-label="Business"]')).map((h) => h.slice(0, 9))).toEqual(EIGHT);
    expect(heads(doc.querySelector('table[aria-label="Business"]')).at(-1)).toBe("Q3 FY2026 Sep 30, 2026");
    expect(doc.querySelector('[data-testid="annual-only"]')!.textContent).toContain("The segments, Peers, the summary");
    for (const id of ["summary", "peers", "revenue-picture", "segments"]) expect(doc.querySelector(`[data-testid="${id}"]`), id).toBeNull();
  });
  it("Last 12 months: one column; where no quarterly report followed the year, it is the fiscal year and says so", async () => {
    const doc = draw(await stored("ZZGRID"), "twelve");
    for (const table of doc.querySelectorAll("table")) expect(heads(table)).toEqual(["12 months Sep 30, 2026"]);
    expect(doc.querySelector('[data-testid="period-said"]')!.textContent).toBe("The last twelve months, to Sep 30, 2026, and nothing else.");
    const mill = draw(await stored("ZZMILL"), "twelve");
    expect(mill.querySelector('[data-testid="period-said"]')!.textContent).toBe("No quarterly report since the year end, so the last twelve months are the fiscal year that ended Dec 31, 2025.");
    for (const table of mill.querySelectorAll("table")) expect(heads(table)).toEqual(["2025 Dec 31, 2025"]);
  });
  it("Last 12 months: what is written is what is stored for the twelve months, the cash too", async () => {
    const s = await stored("ZZGRID");
    const sheet = sheetOf(s, "twelve");
    for (const row of [...sheet.business, ...sheet.quality, ...sheet.cash, ...sheet.measures, ...sheet.priced!.rows]) {
      const m = s.measures.find((one) => one.measure_id === row.id && one.basis === "last twelve months" && one.segment === null)!;
      expect(row.cells.map((c) => c.value), row.id).toEqual([m.value]);
      expect(row.details.map((d) => d.period)).toEqual(["Last twelve months, to Sep 30, 2026"]);
    }
    expect(sheet.cash.length).toBeGreaterThan(4);
  });
});

describe("a quarter's figures", () => {
  it("every shown value is the stored one of that quarter, and every empty one gives the stored reason", async () => {
    const s = await stored("ZZGRID");
    const sheet = sheetOf(s, "quarter");
    const at = new Map(s.quarters!.map((q) => [`${q.kind} ${q.item_id} ${q.quarter_end}`, q]));
    let [seen, empty] = [0, 0];
    const check = (kind: string, rows: Sheet["measures"], ends: string[]) => {
      for (const row of rows) row.cells.forEach((c, i) => {
        const q = at.get(`${kind} ${row.id} ${ends[i]}`)!;
        expect([c.value, c.reason], `${row.id} ${ends[i]}`).toEqual([q.value, q.reason]);
        if (c.value === null) empty++;
        else seen++;
      });
    };
    const ends = sheet.periods.map((p) => p.end);
    check("measure", [...sheet.business, ...sheet.quality, ...sheet.cash, ...sheet.measures, ...sheet.industry.flatMap((i) => i.rows)], ends);
    check("measure", sheet.priced!.rows, ends.slice(-1));
    for (const { rows } of sheet.statements) check("line", rows, ends);
    expect(seen).toBeGreaterThan(400);
    expect(empty).toBeGreaterThan(20);
  });
  it("“calculated” stands at the figure, and the panel says how it was made, once", async () => {
    const s = await stored("ZZGRID");
    const revenue = rowOf(sheetOf(s, "quarter").business, "revenue_shown");
    expect(revenue.cells.map((c) => c.calculated)).toEqual([true, false, false, false, true, false, false, false]);
    const cells = [...draw(s, "quarter").querySelectorAll('table[aria-label="Business"] [data-row="revenue_shown"] td')];
    expect(cells.map((td) => td.querySelector("[data-calculated]")?.textContent!.trim() ?? null)).toEqual(["calculated", null, null, null, "calculated", null, null, null]);
    const fourth = revenue.details.find((d) => d.period === "Quarter 4 of fiscal 2025, ended Dec 31, 2025")!;
    expect(fourth.notes).toEqual(["Calculated, because no report gives it for this quarter: revenue, Oct 1, 2025 to Dec 31, 2025: the fiscal year less its first nine months."]);
    expect(fourth.from.map(([line]) => line)).toEqual(["Revenue (Jan 1, 2025 to Dec 31, 2025)", "Revenue (Jan 1, 2025 to Sep 30, 2025)"]);
    expect(revenue.details.map((d) => d.period)[0], "the newest first").toBe("Quarter 3 of fiscal 2026, ended Sep 30, 2026");
  });
  it("a figure that rests on the assumption of no second change carries the mark, in the short table too, and its panel opens the two amounts (SPEC-0027 §4o)", async () => {
    const s = await stored("ZZGRID");
    const note = "capital expenditure: assumes no second change within the year: 1,040 million less 730 million, both read as Capex, both as later reports give them (filed 2027-02-09 and 2026-10-30); the first reports give 300 million";
    const end = "2025-12-31";
    const marked = s.quarters!.filter((q) => q.quarter_end === end && q.value !== null && (q.item_id === "revenue_shown" || q.item_id === "operating_margin"));
    expect(marked.map((q) => q.item_id).sort()).toEqual(["operating_margin", "revenue_shown"]);
    for (const q of marked) q.notes = [...q.notes, note]; // as the job writes it: at the figure and at a measure made of it
    const business = sheetOf(s, "quarter").business;
    for (const id of ["revenue_shown", "operating_margin"]) {
      const row = rowOf(business, id);
      expect(row.cells.map((c) => c.assumes ?? false), id).toEqual([false, false, false, false, true, false, false, false]);
      const panel = row.details.find((d) => d.period === "Quarter 4 of fiscal 2025, ended Dec 31, 2025")!;
      expect(panel.notes, id).toContain("Capital expenditure: assumes no second change within the year: 1,040 million less 730 million, both read as Capex, both as later reports give them (filed Feb 9, 2027 and Oct 30, 2026); the first reports give 300 million.");
    }
    for (const view of ["quarter"] as const) {
      const cells = [...draw(s, view).querySelectorAll('table[aria-label="Business"] [data-row="revenue_shown"] td')];
      expect(cells.map((td) => td.querySelector("[data-assumes]")?.textContent!.trim() ?? null)).toEqual([null, null, null, null, ASSUMES, null, null, null]);
      expect(cells[4].querySelector("button")!.getAttribute("aria-label") ?? cells[4].textContent).toContain(ASSUMES);
    }
    expect(ASSUMES).toBe("assumes no second change within the year");
  });
  it("a quarter of a year that was restated stays empty, with the reason and what it means", async () => {
    const cash = rowOf(sheetOf(await stored("ZZGRID"), "quarter").cash, "cash_from_business");
    expect(cash.cells.map((c) => (c.value === null ? c.text : null))).toEqual([null, null, null, "not calculated", "not calculated", null, null, "not calculated"]); // the last: the year before it was restated
    expect(cash.details[3].text).toContain("not calculated: the earlier part of the year was restated after it was first reported");
  });
  it("“restated” and a failed audit check are marked as for years", async () => {
    const s = await stored("ZZGRID");
    const doc = draw(s, "quarter");
    const td = (label: string, id: string, i: number) => doc.querySelectorAll(`table[aria-label="${label}"] [data-row="${id}"] td`)[i];
    expect(td("All measures", "research_share", 1).textContent).toContain("restated");
    expect(td("Business", "operating_margin", 6).textContent).toContain("†");
    expect(td("Business", "operating_margin", 7).textContent).not.toContain("†");
    expect(doc.querySelector('[data-testid="failed-note"]')!.textContent).toBe("† Audit check failed: the balance sheet balances.");
    expect(doc.querySelector('p[data-testid="failed-check"]')!.textContent).toMatch(/^An audit check failed: “the balance sheet balances” does not hold at Jun 30, 2026, off by \$24 million\. /);
  });
  it("what is not of the quarter itself says so at the row's name; growth is against the same quarter of the year before", async () => {
    const s = await stored("ZZGRID");
    const doc = draw(s, "quarter");
    const over = (label: string, id: string) => doc.querySelector(`table[aria-label="${label}"] [data-row="${id}"] [data-over]`)?.textContent;
    expect(over("Quality and debt", "return_on_operating_assets")).toBe("over the last twelve months");
    expect(over("Quality and debt", "net_debt_to_ebitda")).toBe("over the last twelve months");
    expect(over("Quality and debt", "net_debt")).toBe("at the quarter’s end");
    expect(over("Business", "revenue_growth")).toBe("against the same quarter of the year before");
    expect(over("Business", "operating_margin")).toBeUndefined();
    expect(doc.querySelector('section[aria-label="Business"]')!.textContent).toContain("Growth is against the same quarter of the year before.");
    // each row's words are those of its stored basis
    for (const row of sheetOf(s, "quarter").measures) {
      const basis = s.quarters!.find((q) => q.item_id === row.id && q.kind === "measure")!.basis;
      if (basis !== "quarter") expect(row.over, row.id).toBe(basis === "last twelve months" ? "over the last twelve months" : "at the quarter’s end");
    }
  });
  it("the large figures are those of the newest quarter; the change is on the same quarter a year before", async () => {
    const { tiles } = sheetOf(await stored("ZZGRID"), "quarter");
    expect(tiles.map((t) => [t.row.id, t.text, t.change])).toEqual([
      ["revenue_shown", "$5.32bn", "Up 11.5% on the same quarter a year before"], ["operating_margin", "16.7%", "15.5% in Q3 FY2025"],
      ["return_on_operating_assets", "20.0%", "17.1% in Q3 FY2025"], ["free_cash_flow", "Not calculated", null], ["net_debt_to_ebitda", "0.39×", "0.43× in Q3 FY2025"],
    ]);
    expect(tiles.map((t) => [t.from, t.to])[0]).toEqual(["Q4 FY2024", "Q3 FY2026"]);
  });
  it("with a quarter missing between them the large figure still compares with the same quarter of the year before", async () => {
    const s = await stored("ZZGRID");
    s.quarters = s.quarters!.filter((q) => q.quarter_end !== "2026-03-31");
    expect(sheetOf(s, "quarter").tiles[1].change).toBe("15.5% in Q3 FY2025");
  });
  it("a count of shares stands without any growth", async () => {
    const lines = sheetOf(await stored("ZZGRID"), "quarter").statements.flatMap((one) => one.rows);
    const shares = lines.filter((row) => /shares/.test(row.id));
    expect(shares.length).toBeGreaterThan(0);
    for (const row of shares) expect(JSON.stringify(row)).not.toMatch(/growth|%/i);
  });
});

describe("no quarters", () => {
  const said = (s: Stored) => {
    const doc = draw(s, "quarter");
    expect([doc.querySelectorAll("table").length, doc.querySelectorAll('[data-testid="tile"]').length], "no empty table").toEqual([0, 0]);
    expect(doc.querySelector('nav[aria-label="Period"]')).not.toBeNull();
    return doc.querySelector('[data-testid="no-quarters"]')!.textContent;
  };
  it("a company read before this change; quarters that could not be read; no value in any quarter: one sentence each", async () => {
    expect(said(await stored("ZZMILL"))).toContain("Quarters come with the next reading.");
    expect(said(await stored("ZZGRID", true, tables, ["quarters_current"]))).toContain("The quarters cannot be shown now: they could not be read.");
    const s = await stored("ZZGRID");
    for (const q of s.quarters!) Object.assign(q, { value: null, reason: "not published by the company", calculated: null });
    expect(said(s)).toContain("No quarter of this company has a figure that can be shown.");
    expect(buildQuarters(s)).toBeNull();
  });
});

describe("Compare", () => {
  const TWO = ["ZZGRID", "ZZVALE"];
  const compared = async (names: string[], view: View = "quarter", of: Tables = tables, broken: string[] = []) => {
    const loaded = (await loadCompared(api(of, broken), names, 4, new Date(), view === "quarter"))!;
    return { loaded, compare: buildCompare(loaded.stored, view) };
  };
  const page = async (names: string[], angle: AngleId = "growth", of: Tables = tables) => {
    const { loaded, compare } = await compared(names, "quarter", of);
    return parsed(<CompareView compare={compare} choice={{ companies: names, angle, period: "quarter" }} companies={loaded.companies} notes={[]} />);
  };
  const without = (ticker: string, change: (q: QuarterRow) => boolean): Tables => {
    const id = tables.company_list.find((c) => c.ticker === ticker)!.id;
    return { ...tables, quarters_current: tables.quarters_current.filter((q) => q.company_id !== id || change(q as unknown as QuarterRow)) };
  };

  it("the address takes the quarter", () => {
    const address = compareAddress({ companies: TWO, angle: "debt", period: "quarter" });
    expect(parseChoice(Object.fromEntries(new URL(address, "https://site.test").searchParams))).toEqual({ choice: { companies: TWO, angle: "debt", period: "quarter" }, notes: [] });
  });
  it("the first company's quarters lead, each other's nearest stands beside, with both dates", async () => {
    const { compare } = await compared(TWO);
    expect(compare.columns.map((c) => [c.period, c.ends])).toEqual([["Q3 FY2026", "Sep 30, 2026"], ["Q3 FY2027", "Oct 31, 2026"]]);
    const [growth] = compare.quarters!.angles.growth!;
    expect(growth.places.map((p) => p.ends)).toEqual([
      ["2026-09-30", "2026-10-31"], ["2026-06-30", "2026-07-31"], ["2026-03-31", "2026-04-30"], ["2025-12-31", "2026-01-31"],
      ["2025-09-30", "2025-10-31"], ["2025-06-30", "2025-07-31"], ["2025-03-31", "2025-04-30"], ["2024-12-31", "2025-01-31"],
    ]);
    const turned = (await compared([...TWO].reverse())).compare;
    expect([turned.quarters!.lead, turned.quarters!.angles.growth![0].places[0].ends]).toEqual(["Invented Vale Machines’", ["2026-10-31", "2026-09-30"]]);
  });
  it("every figure of every place is the stored one of that company's own quarter, or empty with its reason", async () => {
    const { compare, loaded } = await compared(TWO);
    let seen = 0;
    for (const over of Object.values(compare.quarters!.angles)) for (const { row, places } of over!) for (const place of places) place.row.cells.forEach((cell, i) => {
      const q = loaded.stored[i].quarters!.find((one) => one.kind === "measure" && one.item_id === row.id && one.quarter_end === place.ends[i])!;
      if (cell.value === null) return expect(cell.reason === "audit check failed" ? q.failed_checks.length : cell.reason === q.reason, `${row.id} ${place.end}`).toBeTruthy();
      expect(cell.value, `${row.id} ${place.end}`).toBe(q.value);
      expect(cell.detail.period).toContain(formatDate(q.quarter_end));
      seen++;
    });
    expect(seen).toBeGreaterThan(200);
  });
  it("on the page: the heading names the first company and the 45 days, and says what growth is against; the day of each figure stands at it", async () => {
    const doc = await page(TWO);
    expect(doc.querySelector('section[aria-label="Growth"]')!.textContent).toContain("matched to Invented Grid Works’ quarters, at most 45 days apart. Growth is against the same quarter of the year before.");
    expect(doc.querySelector('section[aria-label="The last quarters"]')!.textContent).toContain("Matched to Invented Grid Works’ quarters, at most 45 days apart");
    const first = doc.querySelector('[data-quarters="revenue_growth"] [data-place="2026-09-30"]')!;
    expect([...first.querySelectorAll("[data-day]")].map((el) => el.textContent!.trim())).toEqual(["Sep 30, 2026", "Oct 31, 2026"]);
    expect([...doc.querySelectorAll('[data-testid="compare-table"] thead [data-ends]')].map((el) => el.textContent)).toEqual(["Sep 30, 2026", "Oct 31, 2026"]);
    expect(doc.querySelectorAll('[data-quarters="revenue_growth"] [data-place]')).toHaveLength(8);
    expect(doc.querySelector('[data-testid="compare-table"] [data-row="revenue_growth"] [data-over]')!.textContent).toBe("against the same quarter of the year before");
    expect((await page(TWO, "debt")).querySelector('[data-testid="compare-table"] [data-row="net_debt_to_ebitda"] [data-over]')!.textContent).toBe("over the last twelve months");
  });
  it("no quarter within 45 days: the place is empty and says so", async () => {
    const { compare } = await compared(TWO, "quarter", without("ZZVALE", (q) => q.quarter_end !== "2026-10-31"));
    expect(compare.columns[1]).toMatchObject({ period: null, ends: null });
    const cell = compare.angles.growth![0].cells[1];
    expect([cell.value, cell.reason, cell.detail.text]).toEqual([null, NONE_NEAR, "No quarter end within 45 days of ZZGRID’s Sep 30, 2026."]);
    expect(compare.quarters!.angles.growth![0].places[1].ends).toEqual(["2026-06-30", "2026-07-31"]);
  });
  it("the cards on top say what a figure is over; a place names whose quarter it is; a figure made by the job says so in the bars", async () => {
    const doc = await page(TWO, "growth");
    const card = doc.querySelector('[data-glance="net_debt_to_ebitda"]')!.textContent!;
    expect(card).toContain("over the last twelve months");
    expect(doc.querySelector('[data-quarters="revenue_growth"] [data-place="2026-09-30"]')!.textContent).toContain("ZZGRID Q3 FY2026");
    const { compare } = await compared(TWO);
    const row = Object.values(compare.angles).flat().find((one) => one!.cells.some((cell) => cell.note?.includes("calculated")));
    expect(parsed(<Bars row={row!} columns={compare.columns} />).body.textContent).toContain("calculated");
    const q4 = without("ZZGRID", (q) => q.quarter_end < "2026-01-01");
    const tiles = draw(await stored("ZZGRID", true, q4), "quarter").querySelectorAll('[data-testid="tile"]');
    expect([...tiles].some((tile) => tile.textContent!.includes("calculated"))).toBe(true);
  });
  it("a check that fails in an older quarter only is named under the table all the same", async () => {
    const { compare } = await compared(TWO);
    const older = Object.values(compare.quarters!.angles).flat().some((one) => one!.places.slice(1).some((place) => place.row.cells.some((cell) => cell.reason === "audit check failed")));
    expect([older, compare.failed !== null]).toEqual([true, true]);
  });
  it("the others are matched against all their stored quarters, also when they have more than eight", async () => {
    const id = tables.company_list.find((c) => c.ticker === "ZZVALE")!.id;
    const newer = tables.quarters_current.filter((q) => q.company_id === id && q.quarter_end === "2026-10-31").map((q) => ({ ...q, id: `${q.id}-later`, quarter_end: "2027-01-31", quarter_start: "2026-11-01", quarter: 4 }));
    const { compare } = await compared(TWO, "quarter", { ...tables, quarters_current: [...tables.quarters_current, ...newer] });
    expect(compare.quarters!.angles.growth![0].places.at(-1)!.ends).toEqual(["2024-12-31", "2025-01-31"]);
    expect(compare.quarters!.angles.growth![0].places).toHaveLength(8);
  });
  it("a company without quarters is empty and named; the first one that has them leads; none at all: the sentence and no table", async () => {
    const { compare } = await compared(["ZZMILL", ...TWO]);
    expect(compare.warnings).toContain(`${NO_QUARTERS}: ZZMILL.`);
    expect(compare.quarters!.lead).toBe("Invented Grid Works’");
    expect(compare.angles.growth![0].cells.map((c) => c.reason)).toEqual([NO_QUARTERS, null, null]);
    const doc = await page(["ZZMILL", "ZZTOOL"]);
    expect([doc.querySelectorAll("table").length, doc.querySelector('[data-testid="compare-warning"]')!.textContent]).toEqual([0, `${NO_QUARTERS}: ZZMILL, ZZTOOL.`]);
    expect((await compared(TWO, "quarter", tables, ["quarters_current"])).compare.warnings).toEqual([`${QUARTERS_UNREAD}: ZZGRID, ZZVALE.`]);
    const empty = { ...tables, quarters_current: tables.quarters_current.map((q) => ({ ...q, value: null, reason: "not published by the company" })) };
    expect((await compared(TWO, "quarter", empty)).compare.warnings).toEqual([`${NO_VALUE}: ZZGRID, ZZVALE.`]);
  });
  it("Annual and the last twelve months: each company's own end, and no quarter", async () => {
    const year = (await compared(TWO, "year")).compare;
    expect([year.quarters, year.columns.map((c) => [c.period, c.ends])]).toEqual([null, [["FY2025", "Dec 31, 2025"], ["FY2026", "Jan 31, 2026"]]]);
    const twelve = (await compared(TWO, "twelve")).compare;
    expect([twelve.quarters, twelve.columns.map((c) => [c.period, c.ends])]).toEqual([null, [["12 months", "Sep 30, 2026"], ["12 months", "Oct 31, 2026"]]]);
  });
});
