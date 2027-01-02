// SPEC-0028 REQ-2833, REQ-2863, REQ-2864, AC-2831 (PLAN-0019 T2a): a company from outside the United States on the site — what one depositary share stands
// for, the count of shares with its day, the rate with its day, the source, and the sentence when the newest report could not be read. INVENTED companies.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import CompanyView from "@/app/companies/CompanyView";
import ForeignFacts from "@/app/companies/ForeignFacts";
import { companiesTables, listMeasures, withCompared } from "@/e2e/companies-sample";
import { buildOverview } from "@/lib/companies/build-overview";
import { formulasOf } from "@/lib/companies/formula";
import { foreignFacts, loadForeignReport, reportCurrency, unreadYear, type ForeignReport } from "@/lib/companies/foreign-report";
import { noFiguresBecause } from "@/lib/companies/list";
import { type Found, type ListFigures, type Listed, type MeasureRow, type Stored } from "@/lib/companies/load";
import { arrange, parseView, revenueWords } from "@/lib/companies/overview";
import { buildShown } from "@/lib/companies/periods";
import { withNewestCloses } from "@/lib/companies/reprice";
import type { Traits } from "@/lib/companies/traits";
import { doorOf } from "@/lib/companies/valuation-door";
import { tileText } from "@/lib/companies/view";
import { db, supabase } from "./fake-closes";

afterEach(cleanup);
const REPORT: ForeignReport = {
  report_form: "20-F", report_filed: "2026-06-10", report_end: "2026-03-31", figures_read: true, figures_why: null, depositary: true, shares_in_one: 8, line: "1 ADS = 8 shares",
  quote: "each representing eight Ordinary Shares", place: "the cover of the annual report", shares: 18580374278, shares_day: "2026-03-31", shares_notes: [],
};
const row = (more: Partial<MeasureRow>): MeasureRow => ({ segment: null, notes: [], unit: "money", currency: "CNY", close_day: null, ...more }) as MeasureRow;
const NOTE = "at 0.14 US dollars for 1 CNY, the stored rate of 2026-12-31";

describe("its shares and its reports", () => {
  it("names the ratio with its quote, the count with its day, the currency, the rate with its day and the source", () => {
    const measures = [row({}), row({ currency: "USD", close_day: "2026-12-31", notes: ["1 ADS = 8 shares", NOTE] })];
    expect(reportCurrency(measures)).toBe("CNY");
    render(<ForeignFacts facts={foreignFacts(REPORT, measures, reportCurrency(measures))} />);
    const text = screen.getByTestId("foreign-facts").textContent!;
    for (const said of ["1 ADS = 8 shares", "“each representing eight Ordinary Shares”", "18,580,374,278 as of Mar 31, 2026", "Chinese Yuan (CNY), as reported", "0.14 US dollars for 1 CNY, the official rate in force on Dec 31, 2026",
      "files with the SEC; the newest is a 20-F filed Jun 10, 2026", "no quarterly figures"]) expect(text).toContain(said);
  });
  it("without a ratio says so, and that nothing is made with the price", () => {
    const facts = foreignFacts({ ...REPORT, shares_in_one: null, quote: null, place: null, shares: null, shares_day: null, line: "The annual report does not say how many." }, [], null);
    expect(facts.map((f) => f.name)).toEqual(["What the price is of", "Ordinary shares", "Source"]);
    expect(facts[0].more).toContain("no market value, no multiple");
    expect(facts[1].text).toBe("not known");
  });
  it("the year that could not be read stands in one sentence", () => {
    expect(unreadYear(REPORT)).toBeNull();
    expect(unreadYear(null)).toBeNull();
    expect(unreadYear({ ...REPORT, figures_read: false, figures_why: "the report names no data file" })).toBe(
      "The annual report for the year to March 2026 was filed on June 10, 2026; its figures could not be read: the report names no data file.");
  });
  it("before the table is there nothing is said", async () => {
    const answer = (result: unknown) => ({ schema: () => ({ from: () => ({ select: () => ({ eq: () => ({ limit: async () => result }) }) }) }) }) as unknown as Parameters<typeof loadForeignReport>[0];
    expect(await loadForeignReport(answer({ data: null, error: { code: "42P01" } }), "x")).toBeNull();
    expect(await loadForeignReport(answer({ data: [REPORT], error: null }), "x")).toEqual(REPORT);
  });
});

describe("where its figures stand", () => {
  const currency = (value: string): Traits => ({ currency: { trait: "currency", value, standing: "set", source: "x", created_at: "2027-01-02T12:00:00Z" } });
  it("the list shows them in the currency of its reports, and they take no place among the dollars", () => {
    const tables = withCompared(companiesTables());
    const listed = structuredClone({ companies: tables.company_list, readings: [], wishes: [], industries: tables.industries_current }) as unknown as Listed;
    const figures: ListFigures = { results: new Map(listMeasures(tables.measures_current).map((m) => [m.company_id, m.results])) as ListFigures["results"], definitions: tables.measure_definitions as unknown as ListFigures["definitions"], closes: new Map() };
    const one = listed.companies.find((c) => c.ticker === "ZZTOOL")!;
    one.accounting_rules = "ifrs";
    const of = () => buildOverview(listed, figures, new Date("2026-12-29T12:00:00Z")).rows;
    expect(of().find((r) => r.ticker === "ZZTOOL")!.revenue.text).toBe("not covered yet"); // what currency they are in is not known
    listed.traits = new Map([[one.id, currency("JPY")]]);
    const rows = of();
    const its = rows.find((r) => r.ticker === "ZZTOOL")!;
    expect(its.revenue.text).toMatch(/^JPY [\d.]/);
    expect(its.revenue.detail.text).toMatch(/^JPY [\d.]/);
    expect(its.group.id).toBe("other");
    expect(revenueWords(its.revenues, its.money)).toContain("JPY ");
    for (const way of ["asc", "desc"] as const) {
      const names = arrange(rows, { ...parseView(new URLSearchParams(), rows), sort: "revenue", way }).filter((r) => r.revenue.value !== null).map((r) => r.ticker);
      expect(names.indexOf("ZZTOOL")).toBe(names.length - 1);
    }
  });
  it("its page shows them, and only a company without any says why", () => {
    expect(noFiguresBecause({ kind: "ordinary", accounting_rules: "ifrs" }, true)).toBeNull();
    expect(noFiguresBecause({ kind: "ordinary", accounting_rules: "ifrs" })).toContain("Not covered yet");
    expect(noFiguresBecause({ kind: "financial", accounting_rules: "ifrs" }, true)).toContain("banks’ method");
    const cell = { text: "−50.1bn", full: "", value: -5, reason: null, restated: false, failed: [] };
    expect([tileText(cell, "CNY").text, tileText(cell, "USD").text, tileText(cell, null).text]).toEqual(["−CNY 50.1bn", "−$50.1bn", "−50.1bn"]);
  });
  it("its valuation says in words that there is none yet, though its figures are there", () => {
    const company = { name: "Invented Kaisha", ticker: "ZZJP", kind: "ordinary", accounting_rules: "ifrs" };
    const door = doorOf({ is: "company", stored: { company, measures: [row({})] }, peers: null } as unknown as Found, "ZZJP", () => true, true);
    expect(door).toMatchObject({ is: "words", state: "no-figures" });
    expect(door.is === "words" && door.words).toContain("US companies only so far");
  });
  it("a figure made with the ratio and the rate says so in place of its formula", () => {
    const tables = withCompared(companiesTables());
    const company = tables.company_list.find((c) => c.ticker === "ZZFORG")!;
    const of = (name: string) => tables[name].filter((r) => r.company_id === company.id);
    const rests = new Map<number, number[]>();
    for (const link of of("measure_figures") as { measure_id: number; figure_id: number }[]) rests.set(link.measure_id, [...(rests.get(link.measure_id) ?? []), link.figure_id]);
    const measures = structuredClone(of("measures_current")).map((m) => (m.measure_id === "market_value" && m.value !== null ? { ...m, value: Number(m.value) / 8, notes: ["1 ADS = 8 shares", NOTE] } : m));
    const stored = { company, rests, reading: null, documents: of("documents"), figures: of("figures_current"), checks: of("checks_current"), measures, quarters: null, definitions: tables.measure_definitions, lines: tables.lines, industry: null } as unknown as Stored;
    expect(JSON.stringify(formulasOf(stored, buildShown(stored, "year")).market_value)).toContain("set against one ordinary share and the currency of the reports (1 ADS = 8 shares; at 0.14 US dollars for 1 CNY, the stored rate of Dec 31, 2026)");
    const abroad = { ...stored, measures: measures.map((m) => (m.currency === "USD" && !m.close_day ? { ...m, currency: "JPY" } : m)) } as unknown as Stored;
    const { page } = buildShown(abroad, "year");
    expect(page.currency).toBe("JPY"); // though the market value, the newest amount of all, is in dollars
    render(<CompanyView {...buildShown(abroad, "year")} formulas={{}} />);
    expect(screen.getByTestId("tiles").textContent).toMatch(/JPY [\d.]+/);
    expect(screen.getByTestId("tiles").textContent).not.toContain("$");
    expect(screen.getByTestId("summary").textContent).toContain("JPY ");
    expect(screen.getByTestId("summary").textContent).not.toContain("$");
    expect(screen.getByTestId("peers").textContent).toContain("US companies only so far");
  });
  it("a figure without an exchange rate does not wait for a close", async () => {
    const measures = ["no exchange rate of TWD to the US dollar is stored for 2026-12-31", null].map((detail, id) => row({ id, measure_id: `m${id}`, basis: "fiscal year", fiscal_year: 2025, value: null, reason: "no stored price", detail, period_end: "2025-12-31" } as Partial<MeasureRow>));
    const stored = { company: { ticker: "ZZTW" }, measures, figures: [], rests: new Map(), definitions: [], lines: [], documents: [], checks: [], reading: null, industry: null };
    stored.measures[0].close_day = null;
    db.tables = { "markets.price_basis_latest": [{ series_id: "ZZTW", observation_date: "2025-12-31", raw_close: "300", split_ratio: "1" }], "core.series": [] };
    const [after] = await withNewestCloses(supabase, [stored as unknown as Parameters<typeof withNewestCloses>[1][0]], "2026-01-02");
    expect(after.measures.map((m) => m.reason)).toEqual(["no stored price", "waits for the next reading"]); // the second lacked only its close
  });
});
