// PLAN-0017 T5 (SPEC-0026 REQ-2603 to REQ-2608, REQ-2615 to REQ-2617, REQ-2622, REQ-2625; AC-2604 to AC-2609, AC-2616 to AC-2619):
// the pages of Companies on the INVENTED companies of tests/fixtures/companies-sample.json. No company here is a real one.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import CompanyView from "@/app/companies/CompanyView";
import CompanyList from "@/app/companies/CompanyList";
import { companiesTables } from "@/e2e/companies-sample";
import { listRows, noFiguresBecause, readingNote } from "@/lib/companies/list";
import { loadCompany, loadList, parseCompany, type Listed, type MeasureRow, type Stored } from "@/lib/companies/load";
import { buildShown } from "@/lib/companies/periods";
import { checkSummary, summarySentences, writeSummary, type SummaryFacts } from "@/lib/companies/summary";
import { buildPage, LINE_ORDER, MAIN_ROWS, MARGINS, MEASURE_ORDER, PICTURE, TILES, type Row } from "@/lib/companies/view";
import { long, longMoney, plainDays, short, SHORT_REASONS } from "@/lib/companies/words";

const NOW = new Date("2026-12-29T18:00:00Z"); // more than a day after the sample's wishes
const ROOT = path.resolve(__dirname, "../..");
const registry = (name: string) => JSON.parse(readFileSync(path.join(ROOT, "ingest/companies", name), "utf8")) as { measures: { id: string; label: string; short: string }[]; lines: { id: string }[] };
const tables = companiesTables();
const of = <T,>(name: string, company: string) => tables[name].filter((row) => row.company_id === company) as T[];

/** ZZTOOL as the loader hands it over; a fresh copy each time, so that a test may change it. */
function tool(): Stored {
  const company = tables.company_list.find((c) => c.ticker === "ZZTOOL") as unknown as Stored["company"];
  const rests = new Map<number, number[]>();
  for (const link of of<{ measure_id: number; figure_id: number }>("measure_figures", company.id)) rests.set(link.measure_id, [...(rests.get(link.measure_id) ?? []), link.figure_id]);
  return structuredClone({
    company, rests, reading: null, documents: of("documents", company.id), figures: of("figures_current", company.id), checks: of("checks_current", company.id),
    measures: of("measures_current", company.id), definitions: tables.measure_definitions, lines: tables.lines, industry: of("industries_current", company.id)[0],
  }) as unknown as Stored;
}
/** A data API over these rows that answers at most 1,000 at a time, as the real one does (supabase/config.toml, max_rows). */
function api(rowsOf: Record<string, Record<string, unknown>[]>) {
  const from = (table: string) => {
    const tests: ((r: Record<string, unknown>) => boolean)[] = [];
    const orders: [string, number][] = [];
    let [start, end, counted] = [0, Infinity, false];
    const compare = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b)));
    const query = {
      select: (_: string, how?: { count?: string }) => ((counted = how?.count === "exact"), query),
      eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), query),
      neq: (c: string, v: unknown) => (tests.push((r) => r[c] !== v), query),
      in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), query),
      order: (c: string, how?: { ascending?: boolean }) => (orders.push([c, how?.ascending === false ? -1 : 1]), query),
      limit: (n: number) => ((end = start + n - 1), query),
      range: (a: number, b: number) => (([start, end] = [a, b]), query),
      then: (done: (answer: unknown) => unknown) => {
        const all = rowsOf[table].filter((r) => tests.every((t) => t(r))).sort((a, b) => orders.reduce((found, [c, way]) => found || way * compare(a[c], b[c]), 0));
        return Promise.resolve({ data: all.slice(start, Math.min(end + 1, start + 1000)), error: null, count: counted ? all.length : null }).then(done);
      },
    };
    return query;
  };
  return { schema: () => ({ from }) } as never;
}
/** The page in Annual, as the site draws it: the fiscal years alone. */
const annual = (stored: Stored) => buildShown(stored, "year").page;
const page = buildPage(tool());
const html = renderToStaticMarkup(<CompanyView page={annual(tool())} />);
const dom = (markup: string) => new DOMParser().parseFromString(markup, "text/html");
const row = (rows: Row[], id: string) => rows.find((r) => r.id === id)!;
const texts = (r: Row) => r.cells.map((c) => c.text);

describe("the stored rows on the page", () => {
  it("five fiscal years and the last twelve months, which differ from the last year", () => {
    expect(page.years.map((p) => p.head)).toEqual(["2022", "2023", "2024", "2025", "2026"]);
    expect(page.years.at(-1)!.name).toBe("Fiscal 2026, ended Jun 30, 2026");
    expect(page.twelve!.head).toBe("12 months to Sep 2026");
    expect(texts(row(page.more.measures, "revenue_shown"))).toEqual(["7.81bn", "8.46bn", "8.29bn", "9.18bn", "10.24bn", "10.62bn"]);
    expect(texts(row(page.more.measures, "revenue_growth"))).toEqual(["9.7%", "8.3%", "−2.0%", "10.7%", "11.5%", "too little history"]);
  });

  it("the last twelve months that are the fiscal year itself are no column of their own", () => {
    const stored = tool();
    for (const m of stored.measures) if (m.basis === "last twelve months") m.period_end = "2026-06-30";
    expect(buildPage(stored).twelve).toBeNull();
  });

  it("every shown value is a stored one, and every one that has a value names its figures and a report with a link", () => {
    const stored = tool();
    const values = new Set([...stored.measures.map((m) => m.value), ...stored.figures.map((f) => f.value)]);
    const rows = [...page.quality, ...page.debt, ...page.oneOffs.named, ...page.cash, ...page.more.measures, ...page.more.statements.flatMap((s) => s.rows)];
    expect(rows.length).toBeGreaterThan(80);
    const names = page.years.map((p) => p.name).reverse();
    for (const r of rows) {
      expect(r.details.map((d) => d.period), `${r.id}: the newest first`).toEqual(page.twelve && r.cells.length === 6 ? [page.twelve.name, ...names] : names.slice(0, r.cells.length));
      r.cells.forEach((cell) => {
        const detail = r.details.find((d) => d.text === cell.full && d.reports.length) ?? null;
        if (cell.reason !== null) return expect(SHORT_REASONS, `${r.id}: ${cell.reason}`).toHaveProperty([cell.reason]);
        expect(values.has(cell.value), `${r.id}: ${cell.value}`).toBe(true);
        expect(detail, `${r.id}: no source`).not.toBeNull();
        for (const n of detail!.reports) expect(page.reports[n].href, r.id).toMatch(/^https:\/\/www\.sec\.gov\//);
        for (const n of detail!.reports) expect(page.reports[n].filed, r.id).toMatch(/^[A-Z][a-z]{2} \d{1,2}, 20\d\d$/);
      });
    }
  });

  it("an amended report is named as one, with its date (AC-2604)", () => {
    expect(page.reports.filter((r) => r.amended)).toEqual([{ text: "Annual report to Jun 30, 2024 (10-K/A)", filed: "Nov 20, 2024", amended: true, href: expect.stringMatching(/^https:/) }]);
    expect(html).toContain("an amended report, filed Nov 20, 2024");
  });

  it("a restated value is the last reported one, is marked, and the first one stands under More detail (AC-2604)", () => {
    const revenue = row(page.more.measures, "revenue_shown").cells[3];
    expect([revenue.text, revenue.restated]).toEqual(["9.18bn", true]);
    const found = page.more.restated.find((r) => r.what === "Revenue, Jul 1, 2024 to Jun 30, 2025")!;
    expect([found.first, found.last]).toEqual(["$9.11 billion", "$9.18 billion"]);
    expect([page.reports[found.firstReport].filed, page.reports[found.lastReport].filed]).toEqual(["Aug 14, 2025", "Aug 14, 2026"]);
    const statement = row(page.more.statements.find((s) => s.name === "income")!.rows, "revenue");
    expect([statement.cells[3].text, statement.cells[3].restated, statement.cells[2].restated]).toEqual(["9.18bn", true, false]);
  });

  const UNNAMED = "finance leases are not named in this filing";
  it.each([
    "the filing names no such part: counted as none", "preferred shares at their balance-sheet amount", "cash is taken from a name that would also hold restricted cash",
    "shareholders' equity is the total equity less the non-controlling interests", "short-term investments are the current debt securities plus the equity securities at fair value", UNNAMED,
  ])("a figure that only stands in for another never replaces it, as in the job: %s", (note) => {
    const stored = tool();
    const newest = stored.figures.filter((f) => f.line_id === "revenue" && f.period_end === "2026-06-30").at(-1)!;
    stored.figures.push({ ...newest, id: 999_999, value: 1, note, document_id: stored.documents.at(-1)!.id });
    expect(row(buildPage(stored).more.statements[0].rows, "revenue").cells[4].text).toBe("10.24bn");
  });
  it("a figure with a part the filing does not name stands behind every other stand-in for the same day, a newer one too", () => {
    const stored = tool();
    const same = stored.figures.filter((f) => f.line_id === "revenue" && f.segment === null && f.period_end === "2026-06-30");
    const newest = same.at(-1)!;
    stored.figures = stored.figures.filter((f) => !same.includes(f));
    stored.figures.push({ ...newest, id: 999_998, value: 2e9, note: "counted as none", document_id: stored.documents[0].id }, { ...newest, id: 999_999, value: 1e9, note: `counted as none; ${UNNAMED}`, document_id: stored.documents.at(-1)!.id });
    expect(row(buildPage(stored).more.statements[0].rows, "revenue").cells[4].text).toBe("2.00bn");
    stored.figures = stored.figures.filter((f) => f.id !== 999_998); // alone it is shown
    expect(row(buildPage(stored).more.statements[0].rows, "revenue").cells[4].text).toBe("1.00bn");
  });

  it("the failed check is named with its difference and marks the values that rest on it; checks not run are said and not counted (AC-2605)", () => {
    expect(page.checks.failed).toEqual([{ name: "the balance sheet balances", day: "Jun 30, 2025", difference: "$12 million", reports: expect.any(Array), touches: ["fiscal 2025", "fiscal 2026"] }]);
    expect(page.checks.failed[0].reports).toHaveLength(2);
    expect(row(page.more.measures, "revenue_shown").cells[3].failed).toEqual(["the balance sheet balances"]);
    expect(page.checks.notRun).toHaveLength(5);
    expect(page.checks.notRun[0].because).toMatch(/ is not in this document$/);
    expect(dom(html).querySelector('[data-testid="checks"]')!.textContent).toContain(`${page.checks.passed} checks passed and 5 checks could not run`);
  });

  it("a figure is marked when any report that gives this same value has the failed check, as in the job (C10)", () => {
    const stored = tool();
    // the 2025 failure stays only in the older of the two reports that give the figures of 2025; the newer one did not run it
    const [older, newer] = page.checks.failed[0].reports.map((n) => stored.documents.find((d) => d.link === page.reports[n].href)!.id).reverse();
    for (const c of stored.checks) if (c.document_id === newer && c.status === "failed") c.status = "not checked";
    expect(stored.checks.filter((c) => c.status === "failed").map((c) => c.document_id)).toEqual([older]);
    const assets = row(buildPage(stored).more.statements.find((s) => s.name === "balance sheet")!.rows, "total_assets");
    expect(assets.cells[3].failed).toEqual(["the balance sheet balances"]);
    // revenue was restated: the older report gives another value, so its failure does not touch the shown one
    expect(row(buildPage(stored).more.statements.find((s) => s.name === "income")!.rows, "revenue").cells[3].failed).toEqual([]);
  });

  it("a failure at a quarter's end is in the summary too (C3)", () => {
    const stored = tool();
    for (const c of stored.checks) if (c.status === "failed") c.status = "passed";
    const quarter = stored.documents.find((d) => d.kind === "quarterly")!;
    Object.assign(stored.checks.find((c) => c.document_id === quarter.id && c.period_end === quarter.period_end && c.name === "the balance sheet balances")!, { status: "failed", difference: 5_000_000 });
    expect(buildPage(stored).summary!.at(-1)).toBe("An audit check failed for the period to Sep 30, 2026, “the balance sheet balances”: read the figures with care.");
  });

  it("a failure is over only when a later report ran the same check for the same days and passed", () => {
    const stored = tool();
    const failures = stored.checks.filter((c) => c.status === "failed");
    failures.at(-1)!.status = "passed"; // of the two reports, the later one
    expect(buildPage(stored).checks.failed).toEqual([]);
    failures.at(-1)!.status = "failed";
    failures[0].status = "passed";
    expect(buildPage(stored).checks.failed).toHaveLength(1);
  });

  it("the picture of the cash and its table under “More detail” hold the same figures (AC-2609)", () => {
    const doc = dom(html);
    const drawn = PICTURE.map((id) => [...doc.querySelectorAll(`[data-picture="${id}"] [data-bar]`)].map((bar) => bar.getAttribute("data-value")).filter((v) => v !== "0"));
    const table = doc.querySelector('table[aria-label="Where the cash went, every row"]')!;
    const written = PICTURE.map((id) => [...table.querySelectorAll(`[data-row="${id}"] [data-value]`)].map((cell) => cell.getAttribute("data-value")).filter((v) => v !== "0"));
    expect(drawn).toEqual(written);
    expect(drawn.flat().length).toBeGreaterThan(20);
    // why a year has no bar is told behind the tap and in the table under "More detail"
    expect(doc.querySelector('[data-picture="cash_to_dividends"]')!.textContent).not.toContain("not reported");
    expect(doc.querySelector('table[aria-label="Where the cash went, every row"] [data-row="cash_to_dividends"]')!.textContent).toContain("not reported by the company");
  });

  it("segments: the sentence when none is stored (AC-2607); with segments: companies-segments.test.tsx", () => {
    expect(html).toContain("segments not available in structured data");
    expect(page.segments).toBeNull();
  });

  it("no cell of any table is blank, a bare dash or a zero that is none (AC-2616)", () => {
    const cells = [...dom(html).querySelectorAll("table td:not([data-under])")]; // a sentence under a row is no cell of a figure
    expect(cells.length).toBeGreaterThan(400);
    for (const cell of cells) {
      const said = cell.querySelector("[data-reason], [data-value]");
      expect(said, cell.outerHTML).not.toBeNull();
      expect(cell.textContent!.trim(), cell.outerHTML).not.toMatch(/^[-–—−]?$/);
      const reason = said!.getAttribute("data-reason");
      if (reason) expect(cell.textContent, cell.outerHTML).toContain(reason);
    }
  });

  it("the blocks stand in the specification's order, the stage-2 line once (AC-2606)", () => {
    const heads = [...dom(html).querySelectorAll("h2, [data-testid=stage-two], [data-testid=more] > summary > :first-child")].map((el) => el.textContent!.trim());
    // the audit checks stand under "More detail" since the owner's order of 2026-12-29; a failed one has its line on top
    expect(heads).toEqual(["In short", "Revenue", "Margins", "Cash against profit", "Quality and debt", "Where the cash went", "Cash river", "Conclusion and valuation come in stage 2.", "Peers", "More detail"]);
    expect(html.match(/Conclusion and valuation come in stage 2/g)).toHaveLength(1);
  });

  it("what rests on the stored close is shown once, for the newest period, with the day of the close", () => {
    const priced = page.more.priced!;
    expect(priced.rows.map((r) => [r.id, texts(r)])).toEqual([["market_value", ["23.82bn"]], ["enterprise_value", ["24.55bn"]]]);
    expect(page.more.measures.map((r) => r.id)).not.toContain("market_value");
    expect(html).toContain(`With the stored close of ${priced.day}`);
    expect(priced.day).toMatch(/, 20\d\d$/);
    const older = tool(); // an older year keeps the close it was calculated with (C2)
    for (const m of older.measures) if (m.close_day !== null && m.basis === "fiscal year") m.close_day = "2025-03-04";
    expect(buildPage(older).more.priced!.day).toBe(priced.day);
    const newest = tool();
    for (const m of newest.measures) if (m.close_day !== null && m.basis === "last twelve months") m.close_day = "2027-01-05";
    expect(buildPage(newest).more.priced!.day).toBe("Jan 5, 2027");
    const stored = tool();
    for (const m of stored.measures.filter((one) => one.close_day !== null)) Object.assign(m, { close_day: null, close_price: null, value: null, reason: "no stored price" });
    const without = buildPage(stored);
    expect(without.more.priced, "without a close they say why").toBeNull();
    expect(row(without.more.measures, "market_value").cells.at(-1)!.reason).toBe("no stored price");
  });

  it("both returns on operating assets are named for what they are, and what needs a price is not on the page", () => {
    expect(page.quality.map((r) => r.label)).toEqual(expect.arrayContaining(["Return on operating assets, plain", "Return on operating assets, adjusted for leases"]));
    expect(page.more.measures.map((r) => r.id)).not.toEqual(expect.arrayContaining(["price_to_earnings"]));
  });

  it("the everyday name on the page, the exact one with the definition; every measure of the page has both (D-762)", () => {
    const stored = tool();
    const names = new Map(tables.measure_names_current.map((n) => [n.measure_id, n]));
    stored.definitions = stored.definitions.map((d) => ({ ...d, short: names.get(d.id)!.short as string }));
    const doc = dom(drawn(stored));
    expect(doc.querySelector('[data-tile="return_on_operating_assets"]')!.closest("button")!.textContent).toContain("Return on capital21.0%");
    const meant = [...doc.querySelectorAll('[data-testid="more-definitions"] dl > div')].map((el) => [...el.children].slice(0, 2).map((one) => one.textContent));
    expect(meant).toContainEqual(["Return on capital", "Return on operating assets, plain"]);
    for (const el of doc.querySelectorAll('[data-testid="more-definitions"]')) el.remove();
    expect(doc.body.textContent, "“plain” stands nowhere else").not.toMatch(/, plain|adjusted for leases/);
  });

  it("a company without one whole year says so", () => {
    expect(renderToStaticMarkup(<CompanyView page={annual({ ...tool(), measures: [], figures: [], checks: [], documents: [] })} />)).toContain("nothing to show yet");
  });
});

/** The main view as a reader sees it: without "More detail" and without what is only read out. */
function mainView(markup: string): Document {
  const doc = dom(markup);
  for (const el of [...doc.querySelectorAll('[data-testid="more"], .sr-only')]) el.remove();
  return doc;
}
const drawn = (stored: Stored) => renderToStaticMarkup(<CompanyView page={annual(stored)} />);
/** The stored company with one measure changed in every fiscal year, or in the last one. */
function changed(id: string, change: Partial<MeasureRow>, only?: number): Stored {
  const stored = tool();
  for (const m of stored.measures) if (m.measure_id === id && m.segment === null && (only === undefined || (m.basis === "fiscal year" && m.fiscal_year === only))) Object.assign(m, change);
  return stored;
}
const NOT_REPORTED = { value: null, reason: "not reported by the company" };

/** The head's one line on the daily question to the SEC (D-758 A6): the same word, and not an audit check. */
const LAST_CHECKED = "Last checked: not yet";
describe("the page as a reader meets it (the owner's order of 2026-12-29, a to e)", () => {
  let main: Document;
  beforeAll(() => {
    main = mainView(html);
  });
  const tile = (stored: Stored, id: string) => dom(drawn(stored)).querySelector(`[data-tile="${id}"]`)!.textContent;

  it("a: the logo, name, ticker and industry, then five large figures with five years each, then In short", () => {
    const order = [...main.querySelectorAll('[data-testid="company-head"], [data-testid="tiles"], [data-testid="failed-check"], [data-testid="summary"], section')].map((el) => el.getAttribute("data-testid") ?? el.getAttribute("aria-label"));
    expect(order.slice(0, 5)).toEqual(["company-head", "tiles", "failed-check", "summary", "Revenue"]);
    const head = main.querySelector('[data-testid="company-head"]')!;
    expect(head.querySelector("[data-logo]"), "the site's own logo tile").not.toBeNull();
    expect([head.querySelector("h1")!.textContent, head.querySelector('[data-testid="head-ticker"]')!.textContent, head.querySelector('[data-testid="head-industry"]')!.textContent]).toEqual(["Invented Tools Company", "ZZTOOL", "Industrials and aerospacedraft"]);
    expect(head.textContent).toContain("Newest report filed Nov 5, 2026");
    expect(head.textContent).toContain(LAST_CHECKED);
    const tiles = [...main.querySelectorAll('[data-testid="tile"]')];
    expect(tiles.map((t) => t.querySelector("[data-tile]")!.getAttribute("data-tile"))).toEqual(TILES);
    expect(tiles.map((t) => t.querySelector("[data-tile]")!.textContent)).toEqual(["$10.24bn", "16.7%", "21.0%", "$825M", "0.37×"]);
    expect(tiles.map((t) => t.querySelector('[data-testid="spark"]')!.getAttribute("data-points"))).toEqual(["5", "5", "5", "5", "5"]);
    expect(tiles.map((t) => t.textContent)).toEqual(["Revenue$10.24bnUp 11.5% on 202520222026", "Operating margin16.7%15.5% in 202520222026", "Return on operating assets, plain21.0%18.7% in 202520222026", "Free cash flow$825MDown 11.3% on 202520222026", "Net debt to EBITDA0.37×0.40× in 202520222026"]);
  });
  it("a: net debt to EBITDA below zero is said as what it is, never as a multiple", () => {
    const more = changed("net_debt_to_ebitda", { value: -0.5 }, 2026);
    expect(tile(more, "net_debt_to_ebitda"), "EBITDA below zero").toBe("Not meaningful");
    for (const m of more.measures) if (m.measure_id === "net_debt" && m.fiscal_year === 2026) m.value = -400_000_000;
    expect(tile(more, "net_debt_to_ebitda"), "cash larger than debt").toBe("More cash than debt");
    const row = buildPage(more).main.find((r) => r.id === "net_debt_to_ebitda")!;
    expect([row.cells[0].text, row.cells[0].full, row.details[0].notes[0]]).toEqual(["net cash", "More cash than debt (−0.50 times)", "Cash and short-term investments are larger than the debt, so net debt and this ratio are below zero."]);
    expect(tile(changed("net_debt_to_ebitda", { value: null, reason: "no meaningful value, because it would divide by zero or by a loss" }, 2026), "net_debt_to_ebitda")).toBe("Not meaningful");
    expect(drawn(more)).not.toContain("−0.50×");
  });
  it("b: revenue as bars with its growth, the margins as lines, cash flow against profit, and where the cash went", () => {
    const bars = [...main.querySelectorAll('[data-testid="revenue-picture"] [data-bar]')].map((b) => Number(b.getAttribute("data-value")));
    expect(bars).toEqual(row(page.more.measures, "revenue_shown").cells.slice(0, 5).map((c) => c.value));
    expect([...main.querySelectorAll('[data-testid="revenue-picture"] [data-growth]')].map((g) => g.textContent)).toEqual(["+9.7%", "+8.3%", "−2.0%", "+10.7%", "+11.5%"]);
    const margins = main.querySelector('[data-testid="margins-picture"]')!;
    expect([...margins.querySelectorAll("[data-line]")].map((l) => l.getAttribute("data-line"))).toEqual(MARGINS);
    expect(margins.querySelectorAll("[data-dot]")).toHaveLength(15);
    expect(margins.querySelectorAll("[data-zero]"), "the zero line").toHaveLength(1);
    expect([...margins.querySelectorAll("[data-end]")].map((e) => e.textContent), "drawn on a phone, a button on a wide screen, then the name").toEqual(["39.0%39.0%Gross margin", "16.7%16.7%Operating margin", "8.1%8.1%Free cash flow margin"]);
    expect([...margins.querySelectorAll('button[data-testid="line-name"]')].map((b) => b.textContent), "on a phone the names are the buttons").toEqual(["Gross margin", "Operating margin", "Free cash flow margin"]);
    expect([...main.querySelectorAll('[data-testid="cash-profit-picture"] [data-line]')].map((l) => l.getAttribute("data-line"))).toEqual(["cash_from_business", "net_income"]);
    expect(main.querySelectorAll('[data-testid="cash-picture"] [data-picture]')).toHaveLength(PICTURE.length);
    // every picture says its figures in words too
    for (const id of ["revenue-picture", "margins-picture", "cash-profit-picture", "cash-picture"]) expect(dom(html).querySelector(`[data-testid="${id}"] .sr-only`)!.textContent, id).toMatch(/2022 .*; 2026 /);
  });
  it("b: a year without a figure is a gap in the line, never a zero", () => {
    const doc = dom(drawn(changed("gross_margin", NOT_REPORTED, 2024)));
    const margins = doc.querySelector('[data-testid="margins-picture"]')!;
    expect(margins.querySelectorAll('[data-dot="gross_margin"]')).toHaveLength(4);
    expect(margins.querySelector('[data-line="gross_margin"]')!.getAttribute("d")!.match(/M/g), "the line breaks").toHaveLength(2);
    expect(margins.querySelector(".sr-only")!.textContent).toContain("2024 no figure");
    expect(doc.querySelectorAll('[data-testid="revenue-picture"] [data-bar]')).toHaveLength(5);
    expect(dom(drawn(changed("revenue_shown", NOT_REPORTED, 2023))).querySelectorAll('[data-testid="revenue-picture"] [data-bar]')).toHaveLength(4);
  });
  it("c: sources, crosses, restated and not reported are off the main view and whole under More detail; every figure is a button", () => {
    expect(main.querySelector('[data-testid="company-sources"], [data-testid="failed-note"], [data-testid="check-not-run"], [data-testid="industry-notes"]')).toBeNull();
    expect(main.body.textContent).not.toMatch(/restated|not reported|†|Sources?:|could not run|not checked|passed/i);
    const more = dom(html).querySelector('[data-testid="more"]')!;
    for (const kept of ["restated", "†", "not reported by the company", "First reported: $9.11 billion", "checks could not run", "an amended report, filed Nov 20, 2024", "was read on"]) expect(more.textContent, kept).toContain(kept);
    for (const id of ["more-measures", "more-cash", "more-statements", "more-restated", "more-reports", "more-checks", "more-definitions", "more-playbook", "more-limits", "checks", "industry-notes"]) expect(more.querySelector(`[data-testid="${id}"]`), id).not.toBeNull();
    // A line without a figure may still be in print under a name we do not read (Boeing, Meta): never "not reported".
    const statements = more.querySelector('[data-testid="more-statements"]')!.textContent!;
    expect(statements).toContain("No figure read for these years: ");
    expect(statements).not.toContain("Not reported by the company in these years");
    const figures = [...dom(html).querySelectorAll("td [data-value]")];
    expect(figures.length).toBeGreaterThan(300);
    for (const figure of figures) expect(figure.closest("button[data-figure]"), figure.outerHTML).not.toBeNull();
    expect(main.querySelectorAll("button[data-figure]").length).toBeGreaterThan(40);
    expect(main.querySelector('[data-testid="tile"]')!.matches("button[data-figure]")).toBe(true);
  });
  it("d: a failed audit check is one plain line near the top; without one nothing is said of the checks", () => {
    expect(main.querySelector('[data-testid="failed-check"]')!.textContent).toBe("An audit check failed: “the balance sheet balances” does not hold at Jun 30, 2025, off by $12 million. It touches the figures of fiscal 2025 and fiscal 2026. Annual report to Jun 30, 2026 (10-K), filed Aug 14, 2026");
    expect(main.querySelectorAll('[data-testid="failed-check"]')).toHaveLength(1);
    const stored = tool();
    for (const c of stored.checks) if (c.status === "failed") c.status = "passed";
    for (const m of stored.measures) m.failed_checks = [];
    const clean = mainView(drawn(stored));
    expect(clean.querySelector('[data-testid="failed-check"]')).toBeNull();
    expect(clean.body.textContent!.replace(LAST_CHECKED, "")).not.toMatch(/audit|check/i);
    expect(clean.querySelector('[data-testid="tiles"]')!.nextElementSibling!.getAttribute("data-testid"), "In short follows the figures").toBe("summary");
  });
  it("e: a row with no figure in any year is not on the main view, and stands with its reason under More detail", () => {
    expect(MAIN_ROWS.every((id) => main.querySelector(`table[aria-label="Quality and debt"] [data-row="${id}"]`))).toBe(true);
    const markup = drawn(changed("cover", NOT_REPORTED));
    expect(mainView(markup).querySelector('[data-row="cover"]')).toBeNull();
    expect(dom(markup).querySelector('table[aria-label="All measures"] [data-row="cover"]')!.textContent).toContain("not reported by the company");
    const cash = drawn(changed("cash_to_dividends", NOT_REPORTED));
    expect(mainView(cash).querySelector('[data-picture="cash_to_dividends"], [data-row="cash_to_dividends"]')).toBeNull();
    expect(dom(cash).querySelector('table[aria-label="Where the cash went, every row"] [data-row="cash_to_dividends"]')).not.toBeNull();
    // one year without a figure keeps the row: the cell says so, and the reason is read out
    expect(main.querySelector('[data-picture="cash_to_dividends"]')).not.toBeNull();
    expect(main.querySelector('[data-testid="cash-picture"] .sr-only')?.textContent ?? dom(html).querySelector('[data-testid="cash-picture"] .sr-only')!.textContent).toContain("no figure");
    const margins = dom(drawn(changed("gross_margin", NOT_REPORTED))).querySelector('[data-testid="margins-picture"]')!;
    expect([...margins.querySelectorAll("[data-line]")].map((l) => l.getAttribute("data-line"))).toEqual(MARGINS.slice(1));
  });
});

describe("what the review of the new page found (2026-12-30, C1 to C8)", () => {
  const tile = (stored: Stored, id: string) => dom(drawn(stored)).querySelector(`[data-tile="${id}"]`)?.textContent ?? null;
  const NO_DIVISOR = { value: null, reason: "no meaningful value, because it would divide by zero or by a loss" };
  const BALANCE = "the balance sheet balances";

  it("C1: net debt to EBITDA that would divide by a loss reads “not meaningful”, never “no figure”, and five years of losses keep the last large figure and the row", () => {
    const losses = mainView(drawn(changed("net_debt_to_ebitda", NO_DIVISOR)));
    expect(losses.querySelector('[data-tile="net_debt_to_ebitda"]')!.textContent).toBe("Not meaningful");
    expect(losses.querySelectorAll('[data-testid="tile"]')).toHaveLength(5);
    const cells = losses.querySelector('table[aria-label="Quality and debt"] [data-row="net_debt_to_ebitda"]')!;
    expect(cells.textContent).toContain("not meaningful");
    expect(cells.textContent).not.toContain("no figure");
    const one = mainView(drawn(changed("net_debt_to_ebitda", NO_DIVISOR, 2026))).querySelector('table[aria-label="Quality and debt"] [data-row="net_debt_to_ebitda"]')!;
    expect([...one.querySelectorAll("td")].map((cell) => cell.textContent)).toEqual(["not meaningful", "0.40×"]);
    // every other reason stays what it was: no fourth figure, no row, and "no figure" in a cell
    expect(tile(changed("net_debt_to_ebitda", NOT_REPORTED), "net_debt_to_ebitda")).toBeNull();
    expect(mainView(drawn(changed("net_debt_to_ebitda", NOT_REPORTED))).querySelector('[data-row="net_debt_to_ebitda"]')).toBeNull();
    expect(mainView(drawn(changed("cover", NO_DIVISOR))).querySelector('[data-row="cover"]'), "the exception is this measure's alone").toBeNull();
  }, 20_000); // it draws many pages, and a busy computer needs more than five seconds

  it("C2: a failed check touches the periods whose figures come from its own document and day, the last twelve months too", () => {
    const stored = tool();
    // the name alone proves nothing: fiscal 2022 carries it here, and rests on no figure of the failed report's day
    for (const m of stored.measures) if (m.basis === "fiscal year" && m.fiscal_year === 2022) m.failed_checks = [BALANCE];
    expect(buildPage(stored).checks.failed[0].touches).toEqual(["fiscal 2025", "fiscal 2026"]);
    const failing = stored.checks.find((c) => c.status === "failed")!;
    const figure = stored.figures.find((f) => f.document_id === failing.document_id && f.period_end === failing.period_end)!;
    const twelve = stored.measures.find((m) => m.basis === "last twelve months" && m.segment === null && m.value !== null)!;
    expect(buildPage(stored).checks.failed[0].touches).not.toContain("the last twelve months");
    twelve.failed_checks = [BALANCE];
    stored.rests.set(twelve.id, [...(stored.rests.get(twelve.id) ?? []), figure.id]);
    const touched = buildPage(stored);
    expect(touched.checks.failed[0].touches).toEqual(["fiscal 2025", "fiscal 2026", "the last twelve months"]);
    // Annual names the fiscal years alone; the twelve months have the line on their own screen (periods never mix)
    expect(drawn(stored)).toContain("It touches the figures of fiscal 2025 and fiscal 2026.");
    const twelveMonths = buildShown(stored, "twelve");
    expect(typeof twelveMonths.sheet === "object" && twelveMonths.sheet?.failed.map((c) => c.name)).toEqual([BALANCE]);
  });

  it("C3: one-off items are judged over all five years, and those without any figure are said in one plain sentence", () => {
    const { id, label } = page.more.measures.find((r) => r.id.startsWith("one_off_"))!;
    const name = label.replace(/^One-off: /, "");
    const stored = changed(id, NOT_REPORTED);
    const none = buildPage(stored);
    expect(none.oneOffs.none.find((one) => one.reason === "not reported by the company")!.labels).toContain(name);
    expect(renderToStaticMarkup(<CompanyView page={annual(stored)} />)).toMatch(new RegExp(`One-off items not reported in any of these years: [^.]*${name.replace(/[()]/g, "\\$&")}`));
    // named three years ago: it is no item "not reported in any of these years"; the two years of the main view have nothing to show of it
    for (const m of stored.measures) if (m.measure_id === id && m.basis === "fiscal year" && m.fiscal_year === 2023) Object.assign(m, { value: 5_000_000, reason: null });
    const once = buildPage(stored);
    expect(once.oneOffs.none.flatMap((one) => one.labels)).not.toContain(name);
    expect(once.oneOffs.named.map((r) => r.id)).not.toContain(id);
    expect(row(once.more.measures, id).cells[1].text).toBe("5.0M");
  });

  it("C4: the window of a statement line says a failed check too", () => {
    const assets = row(page.more.statements.find((s) => s.name === "balance sheet")!.rows, "total_assets");
    expect(assets.cells[3].failed).toEqual([BALANCE]);
    expect(assets.details.find((d) => d.period.startsWith("Fiscal 2025"))!.notes).toContain(`Audit check failed: ${BALANCE}.`);
    expect(assets.details.find((d) => d.period.startsWith("Fiscal 2024"))!.notes.join(" ")).not.toContain("Audit check failed");
  });

  it("C5: a line that ends before the last year names the year of its end figure", () => {
    const margins = dom(drawn(changed("gross_margin", NOT_REPORTED, 2026))).querySelector('[data-testid="margins-picture"]')!;
    expect(margins.querySelector('[data-end="gross_margin"] [data-end-year]')!.textContent).toBe("2025");
    expect(margins.querySelector('[data-end="gross_margin"] button')!.getAttribute("aria-label")).toContain("Fiscal 2025");
    expect(margins.querySelector('[data-end="operating_margin"] [data-end-year]')).toBeNull();
    expect(dom(html).querySelector("[data-end-year]"), "no year where every line reaches the last one").toBeNull();
  });

  it("C6: each amount and each growth in the bars is a figure one can tap, with its own row and period", () => {
    const picture = dom(html).querySelector('[data-testid="revenue-picture"]')!;
    const [amounts, growths] = ["bar-amount", "bar-growth"].map((id) => [...picture.querySelectorAll(`button[data-figure][data-testid="${id}"]`)]);
    expect(amounts.map((b) => b.textContent)).toEqual(["7.81bn", "8.46bn", "8.29bn", "9.18bn", "10.24bn"]);
    expect(amounts.at(-1)!.getAttribute("aria-label")).toBe("Revenue, Fiscal 2026, ended Jun 30, 2026: $10.24 billion, 10.24bn"); // the whole figure, and the words a reader sees
    expect(growths.map((b) => b.textContent)).toEqual(["2022 +9.7%", "2023 +8.3%", "2024 −2.0%", "2025 +10.7%", "2026 +11.5%"]);
    expect(growths[2].getAttribute("aria-label")).toBe(`${row(page.more.measures, "revenue_growth").label}, ${page.years[2].name}: −2.0%, 2024 −2.0%`);
    for (const button of [...amounts, ...growths]) {
      expect(button.closest('[aria-hidden="true"]'), "a button is never hidden from a screen reader").toBeNull();
      expect(button.className, "as wide as its column; the browser test measures the 44 px").toContain("w-full");
    }
    // a year without growth has no button, and none that opens an empty window
    expect(dom(drawn(changed("revenue_growth", NOT_REPORTED, 2022))).querySelectorAll('[data-testid="bar-growth"]')).toHaveLength(4);
  });

  it("C7: the minus sign stands before the dollar sign in a large figure", () => {
    expect(tile(changed("free_cash_flow", { value: -825_000_000 }, 2026), "free_cash_flow")).toBe("−$825M");
    expect(tile(tool(), "free_cash_flow")).toBe("$825M");
  });

  it("C8: with one single year the name of a line stands under its dot, not beside a line that is not there", () => {
    const stored = tool();
    stored.measures = stored.measures.filter((m) => m.basis !== "fiscal year" || m.fiscal_year === 2026);
    const one = buildPage(stored);
    expect(one.years.map((p) => p.head)).toEqual(["2026"]);
    const margins = dom(renderToStaticMarkup(<CompanyView page={annual(stored)} />)).querySelector('[data-testid="margins-picture"]')!;
    expect(margins.querySelectorAll("[data-end][data-below]")).toHaveLength(MARGINS.length);
    expect(margins.querySelectorAll('[data-end][class*="left-full"]')).toHaveLength(0);
    expect(dom(html).querySelector("[data-end][data-below]"), "five years: the names stand at the ends of the lines").toBeNull();
  });
});

describe("the everyday names (D-762)", () => {
  it("come with the definitions; without their table the page is read all the same, with the exact names", async () => {
    const found = await loadCompany(api(tables), { ticker: "ZZTOOL" });
    const of = (id: string, from = found) => (from.is === "company" ? from.stored.definitions.find((d) => d.id === id) : undefined);
    expect(of("return_on_operating_assets")).toMatchObject({ label: "Return on operating assets, plain", short: "Return on capital", expression: "operating_income * (1 - tax_rate()) / average(net_operating_assets)" });
    expect(of("return_on_operating_assets")!.tells).toContain("How much profit after tax");
    const rest = Object.fromEntries(Object.entries(tables).filter(([name]) => name !== "measure_names_current"));
    const before = await loadCompany(api(rest), { ticker: "ZZTOOL" });
    expect(of("return_on_operating_assets", before)).toMatchObject({ label: "Return on operating assets, plain", short: null, tells: null });
  });
});

describe("one definition, in the registry", () => {
  it("the page's order is the order of the registry files", () => {
    expect(MEASURE_ORDER).toEqual(registry("measures.json").measures.map((m) => m.id));
    expect(LINE_ORDER).toEqual(registry("lines.json").lines.map((l) => l.id));
  });
  it("no label of a measure is written in the code of the pages (AC-2618)", () => {
    const files = ["app/companies", "app/companies/[company]", "lib/companies"].flatMap((dir) => readdirSync(path.join(ROOT, "web", dir)).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(ROOT, "web", dir, f)));
    expect(files.length).toBeGreaterThan(8);
    const labels = registry("measures.json").measures.flatMap((m) => [m.label, m.short]);
    const held = labels.map((label) => ({ label, written: new RegExp(`[">]${label.replace(/[()]/g, "\\$&")}["<]`) }));
    for (const file of files) {
      const text = readFileSync(file, "utf8"); // once a file: read again for each label it took more than the five seconds of a test
      expect(held.filter(({ written }) => written.test(text)).map(({ label }) => `${file}: ${label}`)).toEqual([]);
    }
  });
  it("the reasons are those of the job", () => {
    const python = readFileSync(path.join(ROOT, "ingest/companies/measures.py"), "utf8");
    const names = python.match(/^REASONS = \(([^)]*)\)/m)![1].split(", ");
    expect(Object.keys(SHORT_REASONS)).toEqual(names.map((name) => python.match(new RegExp(`^${name} = "([^"]*)"`, "m"))![1]));
  });
});

describe("the summary (REQ-2617, AC-2619)", () => {
  const YEARS = [2022, 2023, 2024, 2025, 2026];
  const line = (...values: (number | null)[]) => values.map((value, i) => ({ year: YEARS[YEARS.length - values.length + i], value }));
  const facts = (more: Partial<SummaryFacts> = {}): SummaryFacts => ({
    revenue: line(7.8e9, 8.4e9, 8.3e9, 9.2e9, 10.2e9), growth: line(0.1, 0.08, -0.02, 0.107, 0.115), margin: line(0.145, 0.152, 0.122, 0.155, 0.167), netDebt: line(1e9, 1e9, 1e9, 1e9, 8e8), failed: [], ...more,
  });

  it("of the invented company", () => {
    expect(page.summary).toEqual([
      "Revenue grew 11.5% to $10.24 billion in fiscal 2026, after growing 10.7% the year before.",
      "Operating margin was 16.7%, the highest of the five years shown.",
      "An audit check failed for fiscal 2025, “the balance sheet balances”: read the figures with care.",
    ]);
  });

  it("every sentence form passes its own check, with at most three sentences", () => {
    const growths = [line(0.1, 0.1, 0.1, 0.1, 0.1), line(null, null, null, null, 0.2), line(0, 0, 0, 0, 0), line(0.1, 0.1, 0.1, 0.05, -0.31), line(0.1, 0.1, 0.1, -0.05, 3.2), line(null, null, null, null, null)];
    const margins = [line(0.1, 0.2, 0.3, 0.2, 0.2), line(0.1, 0.2, 0.3, 0.2, 0.4), line(0.1, 0.2, 0.3, 0.2, -0.05), line(0.1, 0.1, 0.1, 0.1, 0.1), line(null, null, null, 0.1, 0.2), line(null, null, 0.3, 0.1, 0.2), line(null, null, null, null, null)];
    const debts = [line(1, 1, 1, 1, 2.35e9), line(1, 1, 1, 1, -4e8), line(1, 1, 1, 1, 0), line(1, 1, 1, 1, null), line(1, 1, 1, 1, 320_000), line(1, 1, 1, 1, -320_000)];
    const failures: SummaryFacts["failed"][] = [[], [{ name: "the parts of total equity add up", when: "fiscal 2026" }], [{ name: "the balance sheet balances", when: "the period to Sep 30, 2026" }, { name: "the cash flows add up to the change in cash", when: "fiscal 2024" }]];
    const revenues = [facts().revenue, line(1, 1, 1, 1, null), line(1, 1, 1, 1, 450_000), line(1, 1, 1, 1, 0)];
    const shapes = new Set<string>();
    for (const revenue of revenues) for (const growth of growths) for (const margin of margins) for (const netDebt of debts) for (const failed of failures) {
      const sentences = summarySentences({ revenue, growth, margin, netDebt, failed });
      expect(checkSummary(sentences), sentences.join(" ")).toBeNull();
      expect(sentences.length).toBeGreaterThan(0);
      expect(sentences.length).toBeLessThanOrEqual(3);
      sentences.forEach((s) => shapes.add(s));
    }
    expect(shapes.size).toBeGreaterThanOrEqual(25);
  });

  it("a year without revenue has words of its own, and the failed check stays (C5)", () => {
    const none = summarySentences(facts({ revenue: line(1, 1, 1, 1, 0), growth: line(0.1, 0.1, 0.1, 0.1, -1), margin: line(null, null, null, null, null), failed: [{ name: "the balance sheet balances", when: "fiscal 2026" }] }));
    expect(none).toEqual(["The reports give a revenue of zero for fiscal 2026.", "An audit check failed for fiscal 2026, “the balance sheet balances”: read the figures with care."]);
  });
  it("a refused sentence is left out and never takes the failed check with it (C5)", () => {
    const failure = "An audit check failed for fiscal 2026, “the balance sheet balances”: read the figures with care.";
    expect(writeSummary(["It is cheap.", "Operating margin was 10.0%.", failure])).toEqual(["Operating margin was 10.0%.", failure]);
    expect(writeSummary(["It is cheap."])).toBeNull();
    // a check whose own name is refused is still told
    expect(writeSummary(["It is cheap.", "An audit check failed for fiscal 2026, “the price adds up”: read the figures with care."])).toEqual(["An audit check failed: read the figures with care."]);
  });
  it("the sentence on debt says when it was so (C6)", () => {
    expect(summarySentences(facts()).at(-1)).toBe("At the end of fiscal 2026 it had $800 million of debt after taking off its cash and short-term investments.");
    expect(summarySentences(facts({ netDebt: line(1, 1, 1, 1, -4e8) })).at(-1)).toBe("At the end of fiscal 2026 it had more cash and short-term investments than debt, by $400 million.");
    expect(summarySentences(facts({ netDebt: line(1, 1, 1, 1, 320_000) })).at(-1)).toContain("it had less than $1 million of debt after");
    expect(summarySentences(facts({ netDebt: line(1, 1, 1, 1, 0) })).at(-1)).toBe("At the end of fiscal 2026 its debt and its cash and short-term investments were equal.");
  });

  it("the name of every audit check passes too", () => {
    for (const name of new Set(tables.checks_current.map((c) => String(c.name)))) expect(checkSummary(summarySentences(facts({ failed: [{ name, when: "fiscal 2026" }] }))), name).toBeNull();
  });

  it.each([
    "The share is cheap.", "It looks expensive now.", "It is undervalued.", "An over-valued company.", "Buy it.", "Investors should sell.", "A reason to hold.", "There is upside.",
    "Our target is higher.", "The price rose.", "It is worth more.", "Its value is higher.", "The valuation is low.", "It trades at 12× earnings.", "It stands at 14.5x.", "It costs 20 times earnings.",
    "The P/E is low.", "EV/EBITDA fell.", "A low multiple.", "It closed at $61.40.", "It stands at $1,204.", "Earnings of $3 per share.",
  ])("refuses: %s", (sentence) => {
    expect(checkSummary([sentence])).not.toBeNull();
  });
  it("refuses a fourth sentence, however the text is cut", () => {
    expect(checkSummary(["One.", "Two.", "Three.", "Four."])).toBe("more than three sentences");
    expect(checkSummary(["One. Two. Three. Four."])).toBe("more than three sentences");
    expect(checkSummary(["Revenue grew 11.5% to $10.24 billion.", "Two.", "Three."])).toBeNull();
  });
  it("a text that does not pass is not shown", () => {
    const shown = renderToStaticMarkup(<CompanyView page={{ ...annual(tool()), summary: null }} />);
    expect(shown).toContain("passed its check");
    expect(shown).not.toContain("Revenue grew");
  });
});

describe("numbers and days", () => {
  it.each([[10_240_000_000, "10.24bn", "$10.24 billion"], [-720_000_000, "−720M", "−$720 million"], [0, "0", "$0"], [999_700_000, "1.00bn", "$1.00 billion"], [681_000_000_000, "681.0bn", "$681.0 billion"], [2_500_000, "2.5M", "$2.5 million"], [4_000, "4,000", "$4,000"], [450, "450", "$450"], [-450_000, "−450,000", "−$450,000"], [999_700, "1.0M", "$1.0 million"], [1_250_000_000_000, "1.25trn", "$1.25 trillion"]])("%d", (value, inCell, inText) => {
    expect([short(value, "money"), longMoney(value)]).toEqual([inCell, inText]);
  });
  it("a share, a ratio and a day in a note", () => {
    expect([short(0.1669, "percent"), short(1.128, "times"), short(14.25, "times"), long(1.128, "times", null), long(388_000_000, "shares", null)]).toEqual(["16.7%", "1.13×", "14.3×", "1.13 times", "388 million shares"]);
    expect(plainDays("Restructuring, 2025-07-01 to 2026-06-30")).toBe("Restructuring, Jul 1, 2025 to Jun 30, 2026");
  });
});

describe("the list (AC-2625)", () => {
  const listed = (): Listed => ({ companies: tables.company_list, readings: tables.readings, wishes: tables.additions, industries: [] }) as unknown as Listed;
  it("the companies, then what is still open with its plain sentence", () => {
    expect(listRows(listed(), NOW).map((r) => [r.name, r.href, r.state, r.note])).toEqual([
      ["Invented Tools Company", "/companies/ZZTOOL", "Latest report filed Nov 5, 2026", null],
      ["Invented Savings Bank", "/companies/ZZBANK", "Comes with the banks’ method", null],
      ["ZZNONE", null, "Unknown ticker", "The SEC's list has no company with this ticker."],
      ["ZZWAIT", null, "No answer came", "The reading did not start, or it failed. Add it again."],
    ]);
  });
  it("a reading that failed says when and why, and that the stored figures stay (AC-2603)", () => {
    const failed = { addition_id: null, company_id: listed().companies[0].id, ended_at: "2026-12-29T06:00:00Z", outcome: "could not be refreshed", detail: "Nothing new was read." };
    expect(listRows({ ...listed(), readings: [failed, ...listed().readings] }, NOW)[0].note).toBe("Could not be refreshed on Dec 29, 2026; what was stored before is shown. Nothing new was read.");
    expect(readingNote({ ...failed, outcome: "stored", detail: "The SEC now gives other figures for 2 of the reports already stored; the figures stored first were kept." })).toMatch(/^The SEC now gives/);
  });
  it("asking again for a company that is there is no failed refresh (C1)", () => {
    const [company] = listed().companies;
    const again = { addition_id: "z", company_id: company.id, ended_at: "2026-12-29T06:00:00Z", outcome: "already on the site", detail: "This company is already on the site." };
    expect(listRows({ ...listed(), readings: [again, ...listed().readings] }, NOW)[0].note).toBeNull();
    const failed = { ...again, addition_id: null, ended_at: "2026-12-28T06:00:00Z", outcome: "failed", detail: "Nothing new was read." };
    expect(listRows({ ...listed(), readings: [again, failed, ...listed().readings] }, NOW)[0].note, "the failure behind it is still told").toContain("Could not be refreshed on Dec 28, 2026");
  });
  it("an older wish does not come back when the newest one for its ticker was answered (C4)", () => {
    const wishes = [{ id: "new", ticker: "OLDNAME", created_at: "2026-12-28T10:00:00Z" }, { id: "old", ticker: "OLDNAME", created_at: "2026-12-27T10:00:00Z" }];
    const readings = [{ addition_id: "new", company_id: listed().companies[0].id, ended_at: "2026-12-28T11:00:00Z", outcome: "already on the site", detail: null }];
    expect(listRows({ ...listed(), readings, wishes }, NOW)).toHaveLength(2);
  });
  it("two wishes for one ticker are one row, the newest; one that is on the site is none", () => {
    const wishes = [{ id: "b", ticker: "ZZ.A", created_at: "2026-12-28T10:00:00Z" }, { id: "a", ticker: "ZZ-A", created_at: "2026-12-27T10:00:00Z" }, { id: "c", ticker: "ZZTOOL", created_at: "2026-12-28T10:00:00Z" }];
    expect(listRows({ ...listed(), readings: [], wishes }, NOW).slice(2).map((r) => [r.id, r.name])).toEqual([["b", "ZZ.A"]]);
  });
  it("the industry reads as at the head of the company's page: its title, “No playbook fits”, or “No industry yet”", () => {
    const [tool, bank] = listed().companies;
    const facts = (playbook: string | null) => listRows({ ...listed(), industries: playbook ? [{ company_id: tool.id, playbook }] : [] }, NOW)[0].facts;
    expect(facts("industrials-and-aerospace")).toEqual(["ZZTOOL", "Industrials and aerospace"]);
    expect(facts("none")).toEqual(["ZZTOOL", "No playbook fits"]);
    expect(facts(null)).toEqual(["ZZTOOL", "No industry yet"]);
    expect(listRows(listed(), NOW).find((r) => r.id === bank.id)!.facts, "a bank waits for no industry").toEqual(["ZZBANK", "bank"]);
  });
  it("empty and unread are two sentences", () => {
    expect(renderToStaticMarkup(<CompanyList overview={{ rows: [], open: [], headings: {} as never }} />)).toContain("No company yet.");
    expect(renderToStaticMarkup(<CompanyList overview={null} />)).toContain("could not be read");
  });
  it("a bank and a company under other rules get their sentence (REQ-2622)", () => {
    expect(noFiguresBecause({ kind: "financial", accounting_rules: "us_gaap" })).toContain("comes with the banks’ method");
    expect(noFiguresBecause({ kind: "ordinary", accounting_rules: "ifrs" })).toContain("Not covered yet");
    expect(noFiguresBecause({ kind: "ordinary", accounting_rules: "us_gaap" })).toBeNull();
  });
});

describe("the address and the reads", () => {
  it("an id or a ticker, nothing else", () => {
    expect(parseCompany("brk.b")).toEqual({ ticker: "BRK-B" });
    expect(parseCompany("00000000-0000-4000-8000-00000000000A")).toEqual({ id: "00000000-0000-4000-8000-00000000000a" });
    for (const bad of ["", "a b", "x,y", "%", "..", "ticker=eq.1", "A".repeat(16), "%27"]) expect(parseCompany(bad), bad).toBeNull();
  });
  const TOOL = tables.company_list.find((c) => c.ticker === "ZZTOOL")!;
  it("all of a company's figures are read, however many, though one answer holds at most 1,000 rows (C9)", async () => {
    const figures = Array.from({ length: 3_000 }, (_, i) => ({ ...tables.figures_current[0], id: i + 1, company_id: TOOL.id }));
    const links = figures.map((f) => ({ measure_id: tables.measures_current[0].id, figure_id: f.id, company_id: TOOL.id }));
    const found = await loadCompany(api({ ...tables, figures_current: figures, measure_figures: links }), { ticker: "ZZTOOL" });
    if (found.is !== "company") throw new Error(found.is);
    expect(found.stored.figures.map((f) => f.id)).toEqual(figures.map((f) => f.id));
    expect(found.stored.rests.get(Number(tables.measures_current[0].id))).toHaveLength(3_000);
  });
  it("the list reads every reading: an old company's failure is not lost behind 1,000 newer rows (C8)", async () => {
    const other = Array.from({ length: 2_500 }, (_, i) => ({ id: 1_000 + i, addition_id: null, company_id: tables.company_list[1].id, ended_at: new Date(Date.UTC(2027, 0, 1, 0, i)).toISOString(), outcome: "stored", detail: null }));
    const failed = { id: 900, addition_id: null, company_id: TOOL.id, ended_at: "2026-12-30T06:00:00Z", outcome: "failed", detail: "Nothing new was read." };
    const listed = (await loadList(api({ ...tables, readings: [...tables.readings, failed, ...other] })))!;
    expect(listed.readings).toHaveLength(tables.readings.length + 2_501);
    expect(listed.readings[0].ended_at, "the newest first").toBe(other.at(-1)!.ended_at);
    expect(listRows(listed, NOW).find((r) => r.id === TOOL.id)!.note).toContain("Could not be refreshed on Dec 30, 2026");
  });
  it("the page passes over the answer to a second wish when it takes the newest reading (C1)", async () => {
    const again = { id: 901, addition_id: null, company_id: TOOL.id, ended_at: "2026-12-30T06:00:00Z", outcome: "already on the site", detail: "This company is already on the site." };
    const found = await loadCompany(api({ ...tables, readings: [...tables.readings, again] }), { ticker: "ZZTOOL" });
    expect(found.is === "company" && found.stored.reading?.outcome).toBe("stored");
  });
  it("the company's playbook comes with it, and that the owner chose it", async () => {
    const his = { company_id: TOOL.id, playbook: "retail", second_playbook: null, reason: null, created_by: "00000000-0000-4000-8000-00000000abcd" };
    const found = await loadCompany(api({ ...tables, industries_current: [{ ...his, company_id: tables.company_list[1].id, playbook: "software" }, his] }), { ticker: "ZZTOOL" });
    expect(found.is === "company" && [found.stored.industry, found.stored.company.industry_code]).toEqual([his, "3490"]);
  });
  it("a wish that was answered leads to its company, under its old ticker or that of another share class (C4)", async () => {
    const wish = { id: "00000000-0000-4000-8000-00000000abcd", ticker: "ZZ.OLD", created_at: "2026-12-20T10:00:00Z" };
    const later = { ...wish, id: "00000000-0000-4000-8000-00000000abce", created_at: "2026-12-29T10:00:00Z" };
    const answered = { id: 902, addition_id: wish.id, company_id: TOOL.id, ended_at: "2026-12-20T11:00:00Z", outcome: "already on the site", detail: null };
    for (const additions of [[wish], [wish, later]]) {
      const found = await loadCompany(api({ ...tables, additions, readings: [...tables.readings, answered] }), { ticker: "ZZ-OLD" });
      expect(found.is === "company" && found.stored.company.name).toBe("Invented Tools");
    }
    const waiting = await loadCompany(api({ ...tables, additions: [wish] }), { ticker: "ZZ-OLD" });
    expect(waiting).toMatchObject({ is: "waiting", ticker: "ZZ.OLD", reading: null });
  });
  it("a database that refuses (the schema not yet opened to the site) is said, never thrown", async () => {
    const refuse: unknown = new Proxy(() => {}, { get: (_, name) => (name === "then" ? (done: (a: unknown) => void) => done({ data: null, error: { code: "PGRST106", message: "secret text" } }) : refuse), apply: () => refuse });
    const supabase = { schema: () => refuse } as never;
    expect(await loadList(supabase)).toBeNull();
    expect(await loadCompany(supabase, { ticker: "ZZTOOL" })).toEqual({ is: "unread" });
  });
});
