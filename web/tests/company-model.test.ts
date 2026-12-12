// SPEC-0011 REQ-1111 – REQ-1116: the page's figures for the four tickers of the coverage report, from the saved real
// answers of 2026-12-12 — what is filled and what stays "—" (docs/domain/yahoo-company-data.md, "Coverage").
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCompanyView } from "@/lib/company/model";
import { parseChart } from "@/lib/company/parse";

const DIR = join(import.meta.dirname, "fixtures", "yahoo");
const load = (name: string): unknown => JSON.parse(readFileSync(join(DIR, name), "utf8"));
const view = (symbol: string, file = symbol, ts = true) =>
  buildCompanyView(
    symbol,
    (load(`quotesummary-${file}.json`) as { quoteSummary: { result: Record<string, unknown>[] } }).quoteSummary.result[0],
    ts ? load(`timeseries-${file}.json`) : null,
    null,
  )!;

describe("company view", () => {
  it("MSFT: a US stock with every section filled except annual EPS", () => {
    const v = view("MSFT");
    expect(v.kind).toBe("stock");
    expect(Object.entries(v.stats).filter(([, x]) => x === null).map(([k]) => k)).toEqual([]);
    expect(v.profile!.employees).toBe(223000);
    expect(v.financials!.annual).toHaveLength(4);
    expect(v.financials!.quarterly).toHaveLength(4);
    expect(v.financials!.annual.every((p) => p.eps === null)).toBe(true);
    expect(v.financials!.quarterly.every((p) => p.eps !== null && p.operatingMargin !== null && p.freeCashFlow !== null)).toBe(true);
    expect(v.analysts).toHaveLength(4);
    expect(v.fund).toBeNull();
  });

  it("BGEO.L: pounds for the listing, GEL for the statements; a bank has no operating margin", () => {
    const v = view("BGEO.L");
    expect(v.currency).toBe("GBP");
    expect(v.price).toBeCloseTo(125.6, 6);
    expect(v.stats.target!.mean).toBeCloseTo(151.6, 4);
    expect(v.stats.dividendRate).toBe(3.84);
    expect(v.financials!.currency).toBe("GEL");
    expect(v.financials!.annual.every((p) => p.operatingMargin === null)).toBe(true);
    expect(v.financials!.quarterly.every((p) => p.freeCashFlow === null)).toBe(true);
    expect(v.financials!.quarterly.filter((p) => p.eps !== null)).toHaveLength(3); // Yahoo skips 2026-03-31
  });

  it("ASML.AS: euros throughout", () => {
    const v = view("ASML.AS");
    expect(v.currency).toBe("EUR");
    expect(v.financials!.currency).toBe("EUR");
    expect(v.stats.target!.analysts).toBe(33);
    expect(v.financials!.annual.at(-1)!.operatingMargin).not.toBeNull();
  });

  it("VWRA.L: a fund — fund facts and holdings, no statements, analysts or EPS", () => {
    const v = view("VWRA.L", "VWRA.L", false);
    expect(v.kind).toBe("fund");
    expect(v.fund).toMatchObject({ expenseRatio: null, totalAssets: 90752827392, yield: 0, inception: "2019-07-23", family: "Vanguard Group (Ireland) Limited" });
    expect(v.fund!.holdings).toHaveLength(10);
    expect(v.financials).toBeNull();
    expect(v.analysts).toEqual([]);
    expect(v.stats.eps).toBeNull();
    expect(v.stats.target).toBeNull();
    expect(v.profile).toBeNull();
  });

  it("^FTSE: an index — price and day figures only, no market cap", () => {
    const v = view("^FTSE", "FTSE", false);
    expect(v.kind).toBe("index");
    expect(v.stats.marketCap).toBeNull();
    expect(v.stats.previousClose).toBeCloseTo(10877.3, 6);
    expect(v.financials).toBeNull();
    expect(v.fund).toBeNull();
  });

  it("no quoteSummary: the header from the 1-day chart alone", () => {
    const d1 = parseChart(load("chart-BGEO.L-1d.json"));
    const v = buildCompanyView("BGEO.L", null, null, d1)!;
    expect(v).toMatchObject({ name: "Lion Finance Group PLC", exchange: "LSE", kind: "stock" });
    expect(v.currency).toBe("GBP");
    expect(v.price).toBeCloseTo(d1!.points.at(-1)!.v, 6);
    expect(v.stats.previousClose).toBeCloseTo(127.4, 6);
    expect(v.stats.target).toBeNull();
    expect(buildCompanyView("X", null, null, null)).toBeNull();
  });
});
