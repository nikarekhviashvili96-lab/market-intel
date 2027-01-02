// The list of companies as an overview (the owner's orders of 2026-12-30; SPEC-0026 REQ-2625) on the invented companies: what a cell says, the order
// and the filters with their address, the marks for Compare, and what loading costs. In a browser: e2e/companies.spec.ts.
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CompanyList from "@/app/companies/CompanyList";
import { companiesTables, listMeasures, withCompared } from "@/e2e/companies-sample";
import { buildOverview, type Overview } from "@/lib/companies/build-overview";
import { loadList, loadListFigures, type ListFigures, type Listed } from "@/lib/companies/load";
import { arrange, choicesOf, compareMarked, LIST_MEASURES, parseView, SORTS, viewAddress, type OverviewRow } from "@/lib/companies/overview";
import type { Trait } from "@/lib/companies/traits";

// the hook of the framework stays behind on purpose: the rows follow the address itself
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const NOW = new Date("2026-12-29T18:00:00Z");
const tables = withCompared(companiesTables());
const sheet = () => structuredClone({ companies: tables.company_list, readings: [], wishes: [], industries: tables.industries_current }) as unknown as Listed;
const figures = (): ListFigures => ({
  results: new Map(listMeasures(tables.measures_current).map((row) => [row.company_id, structuredClone(row.results)])) as ListFigures["results"],
  definitions: tables.measure_definitions as unknown as ListFigures["definitions"],
  closes: new Map([["ZZTOOL", [{ date: "2026-12-27", value: 100 }, { date: "2026-12-28", value: 98 }]], ["ZZFORG", [{ date: "2026-12-28", value: 40 }]]]),
});
const overview = (listed = sheet(), of = figures()) => buildOverview(listed, of, NOW);
const rowOf = (made: Overview, ticker: string) => made.rows.find((row) => row.ticker === ticker)!;
const show = (made: Overview | null) => render(<CompanyList overview={made} />);
const cell = (ticker: string, column: string) => document.querySelector(`[data-company="${ticker}"] [data-column="${column}"]`)!;
let pushed: string[] = [];

beforeEach(() => {
  window.history.replaceState(null, "", "/companies");
  pushed = [];
  HTMLDialogElement.prototype.showModal ??= () => {}; // the DOM of the tests has no dialogs
  const push = window.history.pushState.bind(window.history);
  vi.spyOn(window.history, "pushState").mockImplementation((state, title, address) => { pushed.push(String(address)); push(state, title, address); });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("what a row says", () => {
  it("the figures are the stored ones of the latest fiscal year, the revenue line has five years at most", () => {
    const tool = rowOf(overview(), "ZZTOOL");
    const stored = (id: string) => {
      const all = tables.measures_current.filter((m) => m.company_id === tool.id && m.measure_id === id && m.basis === "fiscal year" && m.segment === null) as { fiscal_year: number; value: number }[];
      return Number(all.reduce((a, b) => (b.fiscal_year > a.fiscal_year ? b : a)).value);
    };
    expect([tool.revenue.value, tool.growth.value, tool.margin.value, tool.capital.value]).toEqual(LIST_MEASURES.map(stored));
    expect(tool.revenues.length).toBeGreaterThan(1);
    expect(tool.revenues.length).toBeLessThanOrEqual(5);
    expect(tool.revenues.at(-1)!.value).toBe(tool.revenue.value);
  });
  it("the line is the last five fiscal years: a missing one is not filled up with an older one", () => {
    const of = figures();
    const id = rowOf(overview(), "ZZTOOL").id;
    const one = of.results!.get(id)!.find((r) => r.id === "revenue_shown")!;
    of.results!.set(id, [2019, 2020, 2022, 2023, 2024, 2025].map((year) => ({ ...one, year, end: `${year}-12-31`, value: year })));
    expect(rowOf(overview(sheet(), of), "ZZTOOL").revenues.map((p) => p.value)).toEqual([2022, 2023, 2024, 2025]);
  });
  it("the price is the last stored close and its change is on the one before; one close alone has no change; none says so", () => {
    const made = overview();
    expect([rowOf(made, "ZZTOOL").price, rowOf(made, "ZZTOOL").day, rowOf(made, "ZZTOOL").change]).toEqual([98, "2026-12-28", expect.closeTo(-2)]);
    expect([rowOf(made, "ZZFORG").price, rowOf(made, "ZZFORG").change]).toEqual([40, null]);
    show(made);
    expect(cell("ZZTOOL", "price").textContent).toContain("Dec 28");
    expect([cell("ZZFORG", "change").textContent, cell("ZZMILL", "price").textContent, cell("ZZMILL", "change").textContent]).toEqual(["Day’s changeone close only", "Priceno stored price", "Day’s changeno stored price"]);
  });
  it("a missing figure says so in words, never 0 or a dash, and its reason opens", () => {
    const of = figures();
    const id = rowOf(overview(), "ZZTOOL").id;
    of.results!.set(id, of.results!.get(id)!.map((r) => (r.id === "operating_margin" ? { ...r, value: null, reason: "not reported by the company", detail: null } : r)));
    const made = overview(sheet(), of);
    show(made);
    const said = cell("ZZTOOL", "margin").querySelector("[data-missing]")!;
    expect(said.textContent).toMatch(/[a-z]{3}/);
    fireEvent.click(said.closest("button")!);
    expect(screen.getByTestId("explain").textContent).toContain("Not reported by the company.");
  });
  it("a failed audit check stands beside its figure", () => {
    const of = figures();
    const id = rowOf(overview(), "ZZTOOL").id;
    of.results!.set(id, of.results!.get(id)!.map((r) => ({ ...r, failed: r.id === "revenue_growth" ? ["the balance sheet balances"] : [] })));
    show(overview(sheet(), of));
    expect([cell("ZZTOOL", "growth").textContent!.includes("check failed"), cell("ZZTOOL", "margin").textContent!.includes("check failed")]).toEqual([true, false]);
  });
  it("a bank shows no measure, even a stored one; other rules are not covered yet; an unread view says so", () => {
    const all = figures();
    all.results!.set(rowOf(overview(), "ZZBANK").id, all.results!.get(rowOf(overview(), "ZZTOOL").id)!);
    const bank = rowOf(overview(sheet(), all), "ZZBANK");
    expect([bank.sector.title, bank.growth.text, bank.margin.text, bank.capital.text]).toEqual(["Bank", "does not fit", "does not fit", "does not fit"]);
    expect([bank.revenue.value, bank.revenues]).toEqual([null, []]);
    const listed = sheet();
    listed.companies.find((c) => c.ticker === "ZZTOOL")!.accounting_rules = "ifrs";
    expect(rowOf(overview(listed, figures()), "ZZTOOL").revenues).toEqual([]); // its own rules, no line of figures either
    const of = { ...figures(), results: null, closes: null };
    const made = overview(listed, of);
    expect(rowOf(made, "ZZTOOL").margin).toMatchObject({ value: null, detail: { text: "Not covered yet." } });
    expect(rowOf(made, "ZZMILL").margin).toMatchObject({ value: null, detail: { text: "Could not be read." } });
  });
  it("the group is the stored one; without one the accounting rules tell it, as before", () => {
    const listed = sheet();
    const id = (ticker: string) => listed.companies.find((c) => c.ticker === ticker)!.id;
    const group = (value: string): Trait => ({ trait: "group", value, standing: "set", source: "It reports to the SEC on form 20-F.", created_at: "2027-01-02T12:00:00Z" });
    listed.traits = new Map([[id("ZZTOOL"), { group: group("other") }], [id("ZZFORG"), { group: group("us") }]]);
    listed.companies.find((c) => c.ticker === "ZZFORG")!.accounting_rules = "other";
    const made = overview(listed);
    expect([rowOf(made, "ZZTOOL").group.id, rowOf(made, "ZZFORG").group.id, rowOf(made, "ZZMILL").group.id]).toEqual(["other", "us", "us"]);
  });
  it("the country with its flag; registered elsewhere is said; one not known yet says so", () => {
    const made = overview();
    expect(rowOf(made, "ZZTOOL").country).toMatchObject({ id: "US", title: "United States", registered: null });
    expect(rowOf(made, "ZZTOOL").country!.flag).not.toBeNull();
    expect(rowOf(made, "ZZMILL").country).toMatchObject({ id: "IE", title: "Ireland", flag: { code: "ie" }, registered: "Bermuda" });
    const before = sheet(); // as the view answers before the migration has run
    for (const company of before.companies) { delete company.business_country; delete company.registered_country; }
    show(overview(before));
    expect(cell("ZZTOOL", "country").textContent).toBe("Countrynot known yet");
    expect(screen.queryByRole("combobox", { name: "Country" }), "one choice only").toBeNull();
  });
  it("the names of the measures are the ones the view in the database gives", () => {
    const file = path.resolve(__dirname, "../../supabase/migrations/20261231000200_spec0026_overview.sql");
    expect(readFileSync(file, "utf8")).toContain(`m.measure_id in (${LIST_MEASURES.map((id) => `'${id}'`).join(", ")})`);
  });
});

describe("the order and the filters", () => {
  const { rows } = overview();
  const at = (query: string) => parseView(new URLSearchParams(query), rows);
  it("every column sorts both ways and what is missing stands last in both", () => {
    for (const { id, of } of SORTS) for (const way of ["asc", "desc"] as const) {
      const values = arrange(rows, { ...at(""), sort: id, way }).map(of as (row: OverviewRow) => string | number | null);
      const there = values.filter((v) => v !== null);
      expect(values.slice(0, there.length), `${id} ${way}: the missing last`).toEqual(there);
      const sorted = [...there].sort((a, b) => (typeof a === "number" ? a - Number(b) : String(a).localeCompare(String(b))));
      expect(there, `${id} ${way}`).toEqual(way === "asc" ? sorted : sorted.reverse());
    }
    expect(arrange(rows, { ...at(""), sort: "growth", way: "asc" }).at(-1)!.growth.value).toBeNull();
  });
  it("filters work together; one with a single choice is none", () => {
    expect(choicesOf(rows, "group"), "all of them are US companies").toEqual([]);
    const some: OverviewRow[] = rows.map((row, i) => (i === 0 ? { ...row, group: { id: "other", title: "Other" }, country: null } : row));
    expect(choicesOf(some, "group").map((c) => c.id)).toEqual(["other", "us"]);
    expect(choicesOf(some, "country").at(-1)!.id).toBe("unknown");
    const view = { ...parseView(null, some), group: "us", country: "IE" };
    expect(arrange(some, view).map((row) => row.ticker)).toEqual(["ZZMILL"]);
    expect(arrange(some, { ...view, group: "other" })).toEqual([]);
  });
  it("the address holds the choice, and a strange one counts for nothing", () => {
    for (const query of ["", "sort=growth", "sort=margin&way=asc&country=IE", "way=desc&sector=financial-bank"]) expect(viewAddress(at(query))).toBe(query ? `/companies?${query}` : "/companies");
    expect(at("sort=constructor&way=up&group=x&sector=<b>&country=XX")).toEqual(at(""));
  });
  it("a press on a heading sorts and says so; a second turns it; filters go into the address and Show all takes them out", () => {
    const heading = (name: string) => screen.getByRole("columnheader", { name: new RegExp(name) });
    show(overview());
    expect(heading("Company").getAttribute("aria-sort")).toBe("ascending");
    fireEvent.click(within(heading("Operating margin")).getByRole("button"));
    fireEvent.change(screen.getByRole("combobox", { name: "Country" }), { target: { value: "IE" } });
    expect(pushed).toEqual(["/companies?sort=margin", "/companies?sort=margin&country=IE"]);
    expect([heading("Operating margin").getAttribute("aria-sort"), screen.getAllByTestId("company-row").length, screen.getByTestId("companies-count").textContent]).toEqual(["descending", 1, "1 of 5 companies"]);
    fireEvent.click(within(heading("Operating margin")).getByRole("button"));
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(pushed.slice(2)).toEqual(["/companies?sort=margin&way=asc&country=IE", "/companies?sort=margin&way=asc"]);
    expect(heading("Operating margin").getAttribute("aria-sort")).toBe("ascending");
    window.history.replaceState(null, "", "/companies"); // Back
    fireEvent.popState(window);
    expect([heading("Company").getAttribute("aria-sort"), heading("Operating margin").getAttribute("aria-sort")]).toEqual(["ascending", "none"]);
  });
});

describe("marking for Compare", () => {
  it("two to four; the button says how many; a fifth stays unmarked and why is said", async () => {
    show(overview());
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect((screen.getByRole("button", { name: "Compare" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => fireEvent.click(boxes[0]));
    expect((screen.getByRole("button", { name: "Compare 1" }) as HTMLButtonElement).disabled).toBe(true);
    for (const box of boxes.slice(1)) fireEvent.click(box);
    expect(boxes.map((box) => box.checked)).toEqual([true, true, true, true, false]);
    expect(screen.getByTestId("companies-marked").textContent).toContain("Four companies can be compared at most");
    const tickers = screen.getAllByTestId("company-row").slice(0, 4).map((row) => row.dataset.company!);
    expect(screen.getByRole("link", { name: "Compare 4" }).getAttribute("href")).toBe(compareMarked(tickers));
    fireEvent.click(boxes[1]);
    expect([screen.getByRole("link", { name: "Compare 3" }) !== null, screen.getByTestId("companies-marked").textContent!.startsWith("Marked: ")]).toEqual([true, true]);
  });
});

describe("what loading costs", () => {
  it("200 companies cost the same reads as one but the closes, one read a hundred", async () => {
    const reads: string[] = [];
    const answer = (table: string) => {
      const data = table === "company_list" ? Array.from({ length: 200 }, (_, i) => ({ ...tables.company_list[0], id: `c${i}`, ticker: `ZZ${i}` })) : [];
      const query: Record<string, unknown> = { then: (done: (a: unknown) => unknown) => Promise.resolve({ data, error: null, count: data.length }).then(done) };
      for (const step of ["select", "eq", "neq", "in", "gte", "lte", "order", "limit", "range", "not", "is"]) query[step] = () => query;
      reads.push(table);
      return query;
    };
    const supabase = { schema: () => ({ from: answer }), from: answer } as never;
    const listed = (await loadList(supabase))!;
    const [before, tickers] = [reads.length, listed.companies.map((c) => c.ticker!)];
    const found = await loadListFigures(supabase, tickers, NOW);
    expect(tickers).toHaveLength(200);
    expect(buildOverview(listed, found, NOW).rows).toHaveLength(200);
    expect(before, reads.join(", ")).toBeLessThanOrEqual(5);
    expect(reads.slice(before).filter((table) => /measure/.test(table)).sort()).toEqual(["list_measures", "measure_definitions"]);
    expect(reads.length - before, reads.join(", ")).toBeLessThanOrEqual(4);
  });
  it("figures that cannot be read leave the list standing", async () => {
    const broken = { schema: () => ({ from: () => { throw new Error("no such view"); } }) } as never;
    expect(await loadListFigures(broken, ["ZZTOOL"], NOW)).toEqual({ results: null, definitions: [], closes: null });
  });
});
