// PLAN-0017, segments (SPEC-0026 REQ-2606; AC-2607): the table "Segments" of a company's page on the INVENTED companies of
// tests/fixtures/companies-compare-sample.json, stored as the job stores them: ZZFORG has three segments and two amounts outside them
// since 2023 (no operating income by segment for 2023), ZZMILL two with a gross profit in place of an operating income, ZZLOSS none.
import { renderToStaticMarkup } from "react-dom/server";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CompanyView from "@/app/companies/CompanyView";
import { companiesTables, withCompared } from "@/e2e/companies-sample";
import type { Stored } from "@/lib/companies/load";
import { segmentName } from "@/lib/companies/segment-names";
import type { Segments } from "@/lib/companies/segments";
import { buildShown } from "@/lib/companies/periods";
import { buildPage } from "@/lib/companies/view";

const tables = withCompared(companiesTables());
const FORGING = "Open Die And Closed Die Forging";
const OUT = "Not in a segment: ";

/** A company as the loader hands it over; a fresh copy each time, so that a test may change it. */
function stored(ticker: string): Stored {
  const company = tables.company_list.find((c) => c.ticker === ticker)!;
  const of = (name: string) => tables[name].filter((row) => row.company_id === company.id);
  const rests = new Map<number, number[]>();
  for (const link of of("measure_figures") as { measure_id: number; figure_id: number }[]) rests.set(link.measure_id, [...(rests.get(link.measure_id) ?? []), link.figure_id]);
  return structuredClone({
    company, rests, reading: null, documents: of("documents"), figures: of("figures_current"), checks: of("checks_current"), measures: of("measures_current"),
    definitions: tables.measure_definitions, lines: tables.lines, industry: of("industries_current")[0],
  }) as unknown as Stored;
}
/** The stored rows without those this test takes away, or with others in their place. */
function without(s: Stored, gone: (row: { segment: string | null; period_end: string | null; line_id?: string; measure_id?: string }) => boolean): Stored {
  return { ...s, figures: s.figures.filter((f) => !gone(f)), measures: s.measures.filter((m) => !gone(m)) };
}
const built = (s: Stored) => buildPage(s).segments;
const table = (s: Stored) => built(s) as Segments;
const markup = (s: Stored) => new DOMParser().parseFromString(renderToStaticMarkup(<CompanyView page={buildShown(s, "year").page} />), "text/html");
const profitOf = (row: { measure_id?: string; line_id?: string }) => ["operating_income_shown", "operating_margin", "operating_income"].includes((row.measure_id ?? row.line_id)!);
const cells = (doc: Document | HTMLElement, row: string) => [...doc.querySelectorAll(`table[aria-label="Segments"] [data-row="${row}"] td`)].map((td) => (td.querySelector("[data-value]")?.textContent ?? td.querySelector("[aria-hidden]")!.textContent) + (td.querySelector("[data-under-figure]") ? ` ${td.querySelector("[data-under-figure]")!.textContent}` : ""));

describe("three segments and what stands outside them", () => {
  const of = table(stored("ZZFORG"));

  it("the largest first, each with its revenue, share, growth, operating income and margin; one row outside; the company's total", () => {
    const doc = markup(stored("ZZFORG"));
    expect([...doc.querySelectorAll('table[aria-label="Segments"] tbody tr')].map((tr) => tr.getAttribute("data-row"))).toEqual([FORGING, "Rings", "Rest Of Works", "Not in a segment", "total"]);
    expect(cells(doc, FORGING)).toEqual(["17.27bn 56.2%", "+7.7%", "5.16bn 29.9%"]);
    expect(cells(doc, "Rest Of Works")).toEqual(["3.69bn 12.0%", "+11.5%", "−0.28bn −7.6%"]);
    expect(cells(doc, "Not in a segment")).toEqual(["−0.37bn", "amount only", "−0.91bn"]);
    expect(cells(doc, "total")).toEqual(["30.72bn", "+11.5%", "6.97bn 22.7%"]);
  });

  it("the column adds up to the company's total, with the one row outside the segments", () => {
    for (const line of ["revenue", "profit"] as const) expect([...of.segments, of.outside!.row].reduce((sum, row) => sum + row[line]!.value, 0)).toBe(of.total[line]!.value);
    expect(of.outside!.parts.map((row) => [row.name, row.revenue?.text ?? null, row.profit?.text ?? null])).toEqual([["Corporate", "0.12bn", "−0.91bn"], ["Sales between segments", "−0.49bn", null]]);
    expect(of.outside!.row.revenue!.details[0].from).toEqual([["Corporate", "$123 million"], ["Sales between segments", "−$492 million"]]);
    expect(of.segments.map((row) => row.name).join()).not.toContain("Not in");
  });

  it("the share is worked out from two stored figures, both named where a tap shows the source, for every year", () => {
    const { details } = of.segments[0].revenue!;
    expect(details.map((d) => d.period.slice(0, 11))).toEqual(["Fiscal 2026", "Fiscal 2025", "Fiscal 2024", "Fiscal 2023"]);
    expect(details[0].text).toBe("$17.27 billion");
    expect(details[0].notes[0]).toBe("56.2% of the company’s revenue of $30.72 billion. This page divides the two stored figures.");
    expect(details[0].reports.length).toBe(1);
  });

  it("the first year by segment is later than the page's first: said without a reason, for none is stored; a year without the profit line says so behind the tap", () => {
    expect(of.notes).toEqual(["Figures by segment could be read from 2023 on."]);
    const oldest = of.segments[0].profit!.details.at(-1)!;
    expect([oldest.empty, oldest.text]).toEqual([true, "Operating income by segment could not be read for this year"]);
  });

  it("no share where one segment is below zero, the total is zero or below, or the rows do not add up", () => {
    const change = (segment: string | null, value: number) => {
      const s = stored("ZZFORG");
      for (const m of s.measures) if (m.segment === segment && m.measure_id === "revenue_shown" && m.fiscal_year === 2026) m.value = value;
      return table(s);
    };
    for (const [segment, value] of [["Rings", -5e9], [null, 0], [null, -1e9], [null, 40e9]] as const) {
      const of = change(segment, value);
      expect(of.segments.map((row) => row.share), `${segment} ${value}`).toEqual([null, null, null]);
      expect(of.hasShares).toBe(false);
      expect(of.notes).toContain("The rows do not add up to the company’s total revenue.");
    }
    // the sum still holds, and yet no share is said of parts of which one is below zero
    const s = stored("ZZFORG");
    for (const m of s.measures) if (m.measure_id === "revenue_shown" && m.fiscal_year === 2026) m.value = m.value! + (m.segment === "Rings" ? -11e9 : m.segment === FORGING ? 11e9 : 0);
    expect([table(s).notes.length, table(s).hasShares]).toEqual([1, false]);
    // a million a row is the companies' own rounding, as Procter & Gamble's print has it
    expect(change(null, 30_721e6).hasShares).toBe(true);
  });

  it("no profit by segment in the newest year: words and no empty column; in no year: other words", () => {
    const newest = without(stored("ZZFORG"), (row) => row.segment !== null && row.period_end === "2026-06-30" && profitOf(row));
    expect(table(newest).profit).toBeNull();
    expect(table(newest).notes.at(-1)).toBe("Operating income by segment could not be read for 2026; 2024 and 2025 stand under “More detail”.");
    const four = table(without(stored("ZZMILL"), (row) => row.segment !== null && row.period_end === "2025-12-31" && row.line_id === "gross_profit"));
    expect(four.notes).toEqual(["Gross profit by segment could not be read for 2025; the years 2021 to 2024 stand under “More detail”."]);
    const doc = markup(newest);
    expect(doc.querySelectorAll('table[aria-label="Segments"] th[role=columnheader]').length).toBe(3);
    expect(cells(doc, FORGING)).toEqual(["17.27bn 56.2%", "+7.7%"]);
    expect(doc.querySelector('table[aria-label="Operating income by segment"]')!.textContent).toContain("2025");
    const never = table(without(stored("ZZFORG"), (row) => row.segment !== null && profitOf(row)));
    expect(never.notes.at(-1)).toBe("Profit by segment could not be read from the company’s data files for any of these years.");
    expect(never.every.map((one) => one.label)).toEqual(["Revenue by segment"]);
  });

  it("the newest year of the segments is older than the company's: the table names its year", () => {
    const of = table(without(stored("ZZFORG"), (row) => row.segment !== null && row.period_end === "2026-06-30"));
    expect([of.period.head, of.notes[0], of.total.revenue!.text]).toEqual(["2025", "Fiscal 2025 is the newest year whose segments could be read.", "27.54bn"]);
  });

  it("one row outside opens to its parts", () => {
    render(<CompanyView page={buildShown(stored("ZZFORG"), "year").page} />);
    const open = screen.getByRole("button", { name: "Not in a segment" });
    expect(screen.queryAllByTestId("outside-part")).toHaveLength(0);
    fireEvent.click(open);
    expect(open.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByTestId("outside-part").map((row) => row.getAttribute("data-row"))).toEqual(["Corporate", "Sales between segments"]);
  });

  it("every year stands under More detail, no cell blank", () => {
    const revenue = of.every[0];
    expect(revenue.periods.map((p) => p.head)).toEqual(["2023", "2024", "2025", "2026"]);
    expect(revenue.rows.map((row) => row.label)).toEqual([FORGING, "Rings", "Rest Of Works", "Corporate", "Sales between segments", "Whole company"]);
    for (const td of markup(stored("ZZFORG")).querySelectorAll('table[aria-label$="egment"] td, table[aria-label="Segments"] td')) expect(td.querySelector("[data-value], [data-reason]"), td.textContent!).not.toBeNull();
  });
});

describe("after the company has cut its segments anew: the old figures are still stored, only the measures say what stands", () => {
  const OLD = "00000000-0000-4000-8000-00000000abcd";
  /** The figures of an older cut, under a report of their own, in these lines of the year. */
  function oldCut(ticker: string, day: string, lines: string[], names: string[]): Stored {
    const s = stored(ticker);
    s.documents.push({ ...s.documents[0], id: OLD, filed: "2020-01-01" });
    for (const line_id of lines) for (const segment of names) s.figures.push({ ...s.figures.find((f) => f.segment !== null && f.period_end === day)!, id: 9_000_000 + s.figures.length, line_id, segment, document_id: OLD, value: 7e9, note: "of the old cut" });
    return s;
  }

  it("a figure whose measure is empty or not there is no segment and no row outside", () => {
    const s = oldCut("ZZFORG", "2026-06-30", ["revenue", "operating_income"], ["Presses", "Rings", `${OUT}Old Part`]);
    const plain = { ...stored("ZZFORG"), documents: s.documents };
    s.measures.push({ ...s.measures.find((m) => m.segment === "Rings" && m.measure_id === "revenue_shown")!, id: 9_900_000, segment: "Presses", fiscal_year: 2026, period_start: null, period_end: null, value: null, currency: null, reason: "segments not available in structured data", detail: "not in the segments as the company's newest annual reports give them; comparable from 2022-07-01" });
    // the job's word stands beside the empty measure, so the reason for the first year is known
    expect(table(s)).toEqual({ ...table(plain), notes: ["Comparable since 2023: the company’s earlier reports give the segments in another way."] });
  });

  it("a year whose measures were taken back is absent, and with it what stood outside the segments", () => {
    const s = stored("ZZFORG");
    for (const m of s.measures) if (m.segment !== null && m.fiscal_year === 2024) Object.assign(m, { value: null, period_start: null, period_end: null, reason: "segments not available in structured data" });
    for (const m of s.measures) if (m.segment !== null && m.fiscal_year === 2023) m.value = null;
    const of = table(s);
    expect(of.every.map((one) => one.periods.map((p) => p.head))).toEqual([["2025", "2026"], ["2025", "2026"]]);
    expect(of.notes).toEqual(["Figures by segment could be read from 2025 on."]);
    // the job's own word for it, and only when it speaks of the first year that is shown
    const told = (day: string) => { const with_ = structuredClone(s); for (const m of with_.measures) if (m.segment !== null && m.fiscal_year === 2024) m.detail = `not in the segments as the company's newest annual reports give them; comparable from ${day}`; return table(with_).notes; };
    expect(told("2024-07-01")).toEqual(["Comparable since 2025: the company’s earlier reports give the segments in another way."]);
    expect(told("2021-07-01")).toEqual(["Figures by segment could be read from 2025 on."]);
    for (const m of s.measures) if (m.segment !== null) m.value = null;
    expect(built(s)).toBeNull();
  });

  it("a row outside the segments that a newer report renames is stored twice under ONE report: it is one row, the newer name's", () => {
    const s = stored("ZZFORG");
    const old = s.figures.filter((f) => f.segment === `${OUT}Corporate Non Segment` && f.line_id === "operating_income");
    expect(old).toHaveLength(3);
    s.figures.unshift(...old.map((f, i) => ({ ...f, id: 9_000_000 + i, segment: `${OUT}Head Office` })));
    const of = table(s);
    expect(of.outside!.row.profit!.value).toBe(-906e6);
    expect(of.outside!.parts.filter((row) => row.profit).map((row) => row.name)).toEqual(["Head Office"]);
    expect(of.notes).toEqual(table(stored("ZZFORG")).notes);
    // another place in the file is another amount
    for (const f of s.figures) if (f.id >= 9_000_000) f.place = "inv:HeadOffice";
    expect(table(s).outside!.row.profit!.value).toBe(-1812e6);
    expect(table(s).notes).toContain("The rows do not add up to the company’s total operating income.");
  });

  it("a segment an older reading called otherwise, under ONE report, is not counted twice in a line without a measure", () => {
    const s = stored("ZZMILL");
    s.figures.push(...s.figures.filter((f) => f.segment === "Rod" && f.line_id === "gross_profit").map((f, i) => ({ ...f, id: 9_000_000 + i, segment: "Wire Rod" })));
    expect(table(s)).toEqual(table(stored("ZZMILL")));
  });

  it("a year in the middle without segments is named", () => {
    const s = without(stored("ZZMILL"), (row) => row.segment !== null && row.period_end === "2023-12-31");
    expect(table(s).notes).toEqual(["Figures by segment could not be read for 2023."]);
  });

  it("a segment with a profit and no revenue in the year keeps its row", () => {
    const s = without(stored("ZZFORG"), (row) => row.segment === "Rest Of Works" && row.period_end === "2026-06-30" && ["revenue", "revenue_shown", "revenue_growth", "operating_margin"].includes((row.measure_id ?? row.line_id)!));
    expect(table(s).notes).toContain("The rows do not add up to the company’s total revenue.");
    expect(cells(markup(s), "Rest Of Works")).toEqual(["no figure", "no figure", "−0.28bn"]);
    // in a line without a measure only the revenue says what stands, so the table says that a part is missing
    const mill = without(stored("ZZMILL"), (row) => row.segment === "Rod" && row.period_end === "2025-12-31" && ["revenue", "revenue_shown", "revenue_growth"].includes((row.measure_id ?? row.line_id)!));
    expect(table(mill).segments.map((row) => row.name)).toEqual(["Plate And Sheet"]);
    expect(table(mill).notes).toEqual(["The rows do not add up to the company’s total revenue.", "The rows do not add up to the company’s total gross profit."]);
  });

  it("another profit line of an older report is not laid beside the revenue of a newer one", () => {
    const s = oldCut("ZZMILL", "2025-12-31", ["gross_profit"], ["Wire", "Rod"]);
    expect(table(s)).toEqual(table({ ...stored("ZZMILL"), documents: s.documents }));
  });
});

describe("other companies", () => {
  it("another profit line stands under its own name, never as operating income", () => {
    const of = table(stored("ZZMILL"));
    expect([of.profit!.label, of.outside, of.notes, of.hasMargins]).toEqual(["Gross profit", null, [], false]);
    const doc = markup(stored("ZZMILL"));
    expect(cells(doc, "Plate And Sheet")).toEqual(["13.77bn 75.0%", "+6.5%", "5.51bn"]);
    expect(cells(doc, "total")).toEqual(["18.36bn", "+10.7%", "7.16bn"]);
    expect(doc.querySelector('[data-testid="segments"]')!.textContent).not.toMatch(/operating income/i);
    const pretax = stored("ZZMILL");
    for (const f of pretax.figures) if (f.line_id === "gross_profit" && f.segment !== null) f.line_id = "pretax_income";
    expect(table(pretax).profit!.label).toBe("Income before tax");
  });

  it("no segment, or one: a sentence instead of a table", () => {
    expect(built(stored("ZZLOSS"))).toBeNull();
    expect(markup(stored("ZZLOSS")).querySelector('[data-testid="no-segments"]')!.textContent).toBe("The company as a whole: segments not available in structured data.");
    const one = without(stored("ZZMILL"), (row) => row.segment === "Rod");
    for (const m of one.measures) if (m.segment !== null && m.measure_id === "revenue_shown") m.value = one.measures.find((o) => o.segment === null && o.measure_id === m.measure_id && o.basis === m.basis && o.fiscal_year === m.fiscal_year)!.value;
    expect(built(one)).toBe("The company reports one segment, Plate And Sheet, so there is nothing to divide its figures by.");
    expect(markup(one).querySelector('table[aria-label="Segments"]')).toBeNull();
  });

  it("a name is text, never markup; what stands beside a figure in the job's words is said in a reader's", () => {
    const s = stored("ZZMILL");
    for (const one of [...s.figures, ...s.measures]) if (one.segment === "Rod") one.segment = '<img src=x onerror="alert(1)">';
    for (const f of s.figures) if (f.segment === "Plate And Sheet") f.note = "exact to the rounding the file states";
    const doc = markup(s);
    expect(doc.querySelector('[data-testid="segments"] img')).toBeNull();
    expect(doc.querySelector('[data-testid="segments"]')!.textContent).toContain("<img src=x");
    expect(table(s).segments[0].revenue!.details[0].notes).toContain("The segments and the other amounts add up to the company’s total to the rounding the company’s own file states.");
  });

  it("the names of the ten companies as printed; another name as it is", () => {
    expect(segmentName("WMT", "Sams Club US")).toBe("Sam’s Club U.S.");
    expect(segmentName("AAPL", "Rest Of Asia Pacific")).toBe("Rest of Asia Pacific");
    expect(segmentName("GOOG", "All Other Segments")).toBe("Other Bets");
    expect([segmentName("ZZFORG", "Sams Club US"), segmentName(null, "Rings"), segmentName("constructor", "toString")]).toEqual(["Sams Club US", "Rings", "toString"]);
  });

  it("one name in two spellings is one row over the years; two in one year stay two", () => {
    const s = stored("ZZFORG");
    s.company.ticker = "GOOGL";
    const spell = (from: string, to: string, day: string) => { for (const one of [...s.figures, ...s.measures]) if (one.segment === OUT + from && one.period_end === day) one.segment = OUT + to; };
    for (const day of ["2023-06-30", "2024-06-30"]) spell("Intersegment Elimination", "Gain Loss On Oil And Gas Hedging Activity", day);
    for (const day of ["2025-06-30", "2026-06-30"]) spell("Intersegment Elimination", "Revenue Not From Contract With Customer", day);
    expect(table(s).every[0].rows.map((row) => row.label).slice(-3)).toEqual(["Alphabet-level activities", "Hedging gains (losses)", "Whole company"]);
    spell("Corporate Non Segment", "Gain Loss On Oil And Gas Hedging Activity", "2026-06-30");
    expect(table(s).outside!.parts.length).toBe(2);
    expect(table(s).outside!.row.revenue!.value).toBe(-369e6);
  });
});
