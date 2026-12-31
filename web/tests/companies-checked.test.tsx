// The daily check on the pages (D-758 A6; PLAN-0017): the newest report with its form and day, the day of the last check, and a report that is
// out while its figures are not. On the invented companies, with the columns the view company_list has since 20261231000600.
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import CompanyList from "@/app/companies/CompanyList";
import CompanyView from "@/app/companies/CompanyView";
import { companiesTables } from "@/e2e/companies-sample";
import { buildOverview } from "@/lib/companies/build-overview";
import { checkedLines, checkedOf } from "@/lib/companies/checked";
import type { CompanyRow, Listed, Stored } from "@/lib/companies/load";
import { buildPage } from "@/lib/companies/view";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/companies" }));
afterEach(cleanup);

const tables = companiesTables();
const row = (ticker: string, more: Partial<CompanyRow> = {}) => ({ ...tables.company_list.find((c) => c.ticker === ticker)!, ...more }) as unknown as CompanyRow;
const CHECKED = { last_checked: "2026-12-29T10:21:00+00:00", newest_form: "10-Q", newest_filed: "2026-11-05", waiting_form: null, waiting_filed: null };
const WAITS = { ...CHECKED, newest_filed: "2026-12-28", waiting_form: "10-Q", waiting_filed: "2026-12-28" };
const SENTENCE = "A new report is out (10-Q, filed Dec 28, 2026), its figures are not there yet.";

describe("what is said", () => {
  it("the form and day of the newest report, and the day of the last check in Tbilisi", () => {
    expect(checkedLines(checkedOf(row("ZZTOOL", CHECKED)))).toEqual(["Newest report: 10-Q, filed Nov 5, 2026", "Last checked: Dec 29, 2026"]);
    expect(checkedOf(row("ZZTOOL", { ...CHECKED, last_checked: "2026-12-29T21:00:00+00:00" })).checked).toBe("Dec 30, 2026"); // past midnight there
  });
  it("one that was never checked says so, before the migration has run too", () => {
    const never = { ...CHECKED, last_checked: null };
    expect(checkedLines(checkedOf(row("ZZTOOL", never)))).toEqual(["Newest report: 10-Q, filed Nov 5, 2026", "Last checked: not checked yet"]);
    expect(checkedLines(checkedOf(row("ZZTOOL")))).toEqual(["Newest report filed Nov 5, 2026", "Last checked: not checked yet"]);
  });
  it("a bank has no stored report: the one the check saw is named, and none before the first check", () => {
    expect(checkedLines(checkedOf(row("ZZBANK", CHECKED)))[0]).toBe("Newest report: 10-Q, filed Nov 5, 2026");
    expect(checkedLines(checkedOf(row("ZZBANK")))).toEqual(["Last checked: not checked yet"]);
  });
  it("one read for a comparison only is not checked daily, and says why", () => {
    expect(checkedOf(row("ZZTOOL", { for_comparison: true })).checked).toBe("not checked daily, because it is not on your list");
  });
  it("a report whose figures are not there yet is said in a sentence, and only then", () => {
    expect([checkedOf(row("ZZTOOL", WAITS)).waiting, checkedOf(row("ZZTOOL", CHECKED)).waiting]).toEqual([SENTENCE, null]);
  });
});

describe("where it stands", () => {
  const list = (more: Partial<CompanyRow>) => {
    const listed = { companies: [row("ZZTOOL", more), row("ZZBANK")], readings: [], wishes: [], industries: [] } as unknown as Listed;
    render(<CompanyList overview={buildOverview(listed, { results: new Map(), definitions: [], closes: null }, new Date("2026-12-29T18:00:00Z"))} />);
    return document.querySelector('[data-company="ZZTOOL"]')!;
  };
  it("in the list: the report and the check in one cell, a waiting report under the name", () => {
    const shown = list(WAITS);
    expect(shown.querySelector('[data-column="filed"]')!.textContent).toBe("Newest report10-Q, Dec 28, 2026Last checked: Dec 29, 2026");
    expect(shown.querySelector("th")!.textContent).toContain(SENTENCE);
    expect(document.querySelector('[data-company="ZZBANK"] [data-column="filed"]')!.textContent).toBe("Newest reportComes with the banks’ methodLast checked: not checked yet");
  });
  it("in the list: nothing waits, nothing is said of it", () => {
    list(CHECKED);
    expect(screen.queryByText(/figures are not there yet/)).toBeNull();
  });
  it("on a company's page: in its head, and a waiting report in a line under it", () => {
    const stored = (more: Partial<CompanyRow>) => ({ company: row("ZZTOOL", more), reading: null, industry: null, documents: [], figures: [], checks: [], measures: [], rests: new Map(), definitions: [], lines: [] }) as Stored;
    const page = (more: Partial<CompanyRow>) => new DOMParser().parseFromString(renderToStaticMarkup(<CompanyView page={buildPage(stored(more))} />), "text/html");
    const waits = page(WAITS);
    expect(waits.querySelector('[data-testid="company-head"]')!.textContent).toContain("Newest report: 10-Q, filed Dec 28, 2026Last checked: Dec 29, 2026");
    expect(waits.querySelector('[data-testid="report-waiting"]')!.textContent).toBe(SENTENCE);
    expect(page(CHECKED).querySelector('[data-testid="report-waiting"]')).toBeNull();
  });
});
