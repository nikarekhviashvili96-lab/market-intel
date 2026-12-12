// SPEC-0011 AC-1101: one parser test per Yahoo module, each on a saved real answer (fixtures/yahoo, recorded 2026-12-12
// from query1.finance.yahoo.com for public tickers: MSFT, BGEO.L, ASML.AS, VWRA.L, ^FTSE). Expected figures are read off
// the same answers by hand; pence (GBp) become pounds, a blank statement line stays blank.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildFinancials,
  num,
  parseAssetProfile,
  parseCalendarEvents,
  parseChart,
  parseEarningsHistory,
  parseFinancialData,
  parseFinnhubNews,
  parseFundProfile,
  parseIncomeStatements,
  parseKeyStatistics,
  parsePrice,
  parseRecommendationTrend,
  parseSearchNews,
  parseSummaryDetail,
  parseTimeseries,
  parseTopHoldings,
  mergeHeadlines,
  shortDescription,
  aboutTicker,
  newsTerms,
  shortName,
} from "@/lib/company/parse";

const DIR = join(import.meta.dirname, "fixtures", "yahoo");
const load = (name: string): unknown => JSON.parse(readFileSync(join(DIR, name), "utf8"));
const modules = (f: string) => (load(`quotesummary-${f}.json`) as { quoteSummary: { result: Record<string, unknown>[] } }).quoteSummary.result[0];

const MSFT = modules("MSFT");
const BGEO = modules("BGEO.L");
const ASML = modules("ASML.AS");
const VWRA = modules("VWRA.L");
const FTSE = modules("FTSE");

describe("num", () => {
  it("reads { raw }, plain numbers, and treats {} and a blank statement line as missing", () => {
    expect(num({ raw: 1.5, fmt: "1.50" })).toBe(1.5);
    expect(num(3)).toBe(3);
    expect(num({})).toBeNull();
    expect(num({ raw: 0, fmt: null, longFmt: "0" })).toBeNull();
    expect(num({ raw: 0, fmt: "0.00%" })).toBe(0);
    expect(num("12")).toBeNull();
  });
});

describe("price module", () => {
  it("MSFT: dollars as given, closed market, Yahoo's delay", () => {
    const p = parsePrice(MSFT.price)!;
    expect(p).toMatchObject({ symbol: "MSFT", name: "Microsoft Corporation", exchange: "NasdaqGS", currency: "USD", divisor: 1, quoteType: "EQUITY", marketState: "closed" });
    expect(p.price).toBeGreaterThan(0);
    expect(p.marketTime).toMatch(/^2026-12-1\dT/);
  });
  it("BGEO.L: pence become pounds, market cap is already pounds", () => {
    const p = parsePrice(BGEO.price)!;
    expect(p.quoteCurrency).toBe("GBp");
    expect(p.currency).toBe("GBP");
    expect(p.price).toBeCloseTo(125.6, 6);
    expect(p.change).toBeCloseTo(-1.8, 6);
    expect(p.changePct).toBeCloseTo(-0.014128729, 8);
    expect(p.previousClose).toBeCloseTo(127.4, 6);
    expect(p.marketCap).toBe(5387735040);
    expect(p.delayMinutes).toBe(15);
  });
  it("^FTSE: an index in GBP points; no price module → null", () => {
    expect(parsePrice(FTSE.price)).toMatchObject({ quoteType: "INDEX", currency: "GBP", divisor: 1 });
    expect(parsePrice(undefined)).toBeNull();
  });
});

describe("summaryDetail module", () => {
  it("BGEO.L: ranges in pounds; the dividend (sent in pounds) checked against its yield", () => {
    const d = parseSummaryDetail(BGEO.summaryDetail, 100, 125.6);
    expect(d.previousClose).toBeCloseTo(127.4, 6);
    expect(d.open).toBeCloseTo(124.3, 6);
    expect([d.dayLow, d.dayHigh]).toEqual([122.5, 127.4]);
    expect([d.low52w, d.high52w]).toEqual([88.4, 148.2]);
    expect(d.volume).toBe(128707);
    expect(d.avgVolume).toBe(95449);
    expect(d.dividendRate).toBe(3.84);
    expect(d.dividendYield).toBe(0.0306);
    expect(d.exDividendDate).toBe("2026-12-03");
    expect(d.pe).toBeCloseTo(7.894406, 6);
    expect(d.beta).toBe(0.766);
  });
  it("a minor-unit dividend whose yield says pence is divided", () => {
    const d = parseSummaryDetail({ dividendRate: { raw: 384 }, dividendYield: { raw: 0.0306 } }, 100, 125.6);
    expect(d.dividendRate).toBeCloseTo(3.84, 6);
  });
  it("a minor-unit dividend with no yield to check it against is left out", () => {
    expect(parseSummaryDetail({ dividendRate: { raw: 3.84 } }, 100, 125.6).dividendRate).toBeNull();
  });
  it("VWRA.L: a fund's yield (0 when accumulating) and assets", () => {
    const d = parseSummaryDetail(VWRA.summaryDetail, 1, 178.04);
    expect(d.fundYield).toBe(0);
    expect(d.totalAssets).toBe(90752827392);
    expect(d.dividendRate).toBeNull();
  });
});

describe("defaultKeyStatistics module", () => {
  it("BGEO.L: trailing EPS in pounds (price ÷ P/E agrees)", () => {
    const k = parseKeyStatistics(BGEO.defaultKeyStatistics);
    expect(k.eps).toBe(15.91);
    expect(125.6 / 7.894406).toBeCloseTo(k.eps!, 1);
  });
  it("VWRA.L: a fund's family, inception and type; no expense ratio given", () => {
    const k = parseKeyStatistics(VWRA.defaultKeyStatistics);
    expect(k).toMatchObject({ fundFamily: "Vanguard Group (Ireland) Limited", inception: "2019-07-23", legalType: "Exchange Traded Fund", expenseRatio: null });
  });
});

describe("financialData module", () => {
  it("BGEO.L: targets in pence scaled to pounds by the price; GEL statements", () => {
    const f = parseFinancialData(BGEO.financialData, 125.6);
    expect(f.target!.mean).toBeCloseTo(151.6, 4);
    expect(f.target!.low).toBeCloseTo(140, 6);
    expect(f.target!.high).toBeCloseTo(172, 6);
    expect(f.target!.analysts).toBe(5);
    expect(f.financialCurrency).toBe("GEL");
  });
  it("MSFT: targets as given; no price → no target", () => {
    const price = parsePrice(MSFT.price)!.price;
    const f = parseFinancialData(MSFT.financialData, price);
    expect(f.target!.mean).toBeCloseTo(636.5469, 3);
    expect(f.target!.analysts).toBe(54);
    expect(parseFinancialData(MSFT.financialData, null).target).toBeNull();
  });
});

describe("calendarEvents module", () => {
  it("MSFT: the next earnings date, marked as an estimate, and the ex-dividend date", () => {
    expect(parseCalendarEvents(MSFT.calendarEvents)).toEqual({ nextEarnings: "2027-01-27", earningsEstimated: true, exDividendDate: "2027-02-18" });
  });
  it("ASML.AS: a confirmed date", () => {
    expect(parseCalendarEvents(ASML.calendarEvents)).toMatchObject({ nextEarnings: "2027-01-27", earningsEstimated: false });
  });
});

describe("assetProfile module", () => {
  it("MSFT: sector, industry, country, staff, website and a short description", () => {
    const p = parseAssetProfile(MSFT.assetProfile);
    expect(p).toMatchObject({ sector: "Technology", industry: "Software - Infrastructure", country: "United States", employees: 223000, website: "https://www.microsoft.com" });
    expect(p.description!.length).toBeLessThanOrEqual(420);
    expect(p.description).toMatch(/^Microsoft Corporation, a technology company/);
    expect(p.description).toMatch(/\.$/);
  });
  it("VWRA.L: a fund's profile is empty", () => {
    expect(Object.values(parseAssetProfile(VWRA.assetProfile)).every((v) => v === null)).toBe(true);
  });
  it("shortDescription cuts at a sentence end, never mid-word", () => {
    const text = `${"A".repeat(100)}. ${"B".repeat(400)}.`;
    expect(shortDescription(text)).toBe(`${"A".repeat(100)}.`);
    expect(shortDescription("Short one.")).toBe("Short one.");
  });
});

describe("fundProfile and topHoldings modules", () => {
  it("VWRA.L: issuer, type, no expense ratio; ten holdings with their weights", () => {
    expect(parseFundProfile(VWRA.fundProfile)).toEqual({ family: "Vanguard Group (Ireland) Limited", legalType: "Exchange Traded Fund", expenseRatio: null });
    const h = parseTopHoldings(VWRA.topHoldings);
    expect(h).toHaveLength(10);
    expect(h[0]).toEqual({ symbol: "AAPL", name: "Apple Inc", weight: 0.0480394 });
  });
});

describe("recommendationTrend module", () => {
  it("MSFT: four months, oldest first", () => {
    const t = parseRecommendationTrend(MSFT.recommendationTrend);
    expect(t.map((m) => m.monthsAgo)).toEqual([3, 2, 1, 0]);
    expect(t[3]).toEqual({ monthsAgo: 0, strongBuy: 14, buy: 41, hold: 3, sell: 0, strongSell: 0 });
  });
});

describe("incomeStatementHistory(Quarterly) and earningsHistory modules", () => {
  it("BGEO.L: four years and four quarters of revenue and net income (GEL)", () => {
    const a = parseIncomeStatements(BGEO.incomeStatementHistory);
    expect(a.map((r) => r.end)).toEqual(["2022-12-31", "2023-12-31", "2024-12-31", "2025-12-31"]);
    expect(a[3]).toEqual({ end: "2025-12-31", revenue: 4303256000, netIncome: 2161329000 });
    expect(parseIncomeStatements(BGEO.incomeStatementHistoryQuarterly).at(-1)!.end).toBe("2026-09-30");
  });
  it("BGEO.L: quarterly EPS in GBP, one quarter missing", () => {
    const e = parseEarningsHistory(BGEO.earningsHistory);
    expect(e.map((x) => x.end)).toEqual(["2025-12-31", "2026-06-30", "2026-09-30"]);
    expect(e[0]).toEqual({ end: "2025-12-31", eps: 3.97337, currency: "GBP" });
  });
});

describe("fundamentals time series", () => {
  it("MSFT: operating income and free cash flow per period", () => {
    const ts = parseTimeseries(load("timeseries-MSFT.json"));
    expect(ts.annualOperatingIncome!.at(-1)).toEqual({ date: "2026-06-30", value: 155237000000, currency: "USD" });
    expect(ts.quarterlyFreeCashFlow!.at(-1)!.value).toBe(18633000000);
  });
  it("BGEO.L: a bank has no operating income; annual free cash flow only", () => {
    const ts = parseTimeseries(load("timeseries-BGEO.L.json"));
    expect(ts.annualOperatingIncome ?? []).toEqual([]);
    expect(ts.annualFreeCashFlow!.length).toBe(4);
    expect(ts.quarterlyFreeCashFlow ?? []).toEqual([]);
  });
});

describe("buildFinancials", () => {
  it("MSFT: margins from the same period's operating income and revenue; annual EPS is not given", () => {
    const f = buildFinancials(
      parseIncomeStatements(MSFT.incomeStatementHistory),
      parseIncomeStatements(MSFT.incomeStatementHistoryQuarterly),
      parseTimeseries(load("timeseries-MSFT.json")),
      parseEarningsHistory(MSFT.earningsHistory),
      "USD",
    );
    const y = f.annual.at(-1)!;
    expect(y.operatingMargin).toBeCloseTo(155237 / 331839, 6);
    expect(y.freeCashFlow).toBe(66987000000);
    expect(y.eps).toBeNull();
    const q = f.quarterly.at(-1)!;
    expect(q).toMatchObject({ end: "2026-09-30", revenue: 92279000000, eps: 4.89, epsCurrency: "USD" });
    expect(q.operatingMargin).toBeCloseTo(45915 / 92279, 6);
  });
});

describe("chart", () => {
  it("BGEO.L 1D: five-minute prices in pounds and the previous close", () => {
    const c = parseChart(load("chart-BGEO.L-1d.json"))!;
    expect(c.currency).toBe("GBP");
    expect(c.previousClose).toBeCloseTo(127.4, 6);
    expect(c.points.length).toBeGreaterThan(50);
    expect(c.points.every((p) => p.v > 80 && p.v < 160)).toBe(true);
  });
  it("an error answer → null", () => {
    expect(parseChart({ chart: { result: null, error: { code: "Not Found" } } })).toBeNull();
  });
});

describe("news", () => {
  it("MSFT: Yahoo's headlines that name MSFT, newest first", () => {
    const n = parseSearchNews(load("search-news-MSFT.json"), "MSFT");
    expect(n.length).toBeGreaterThan(3);
    expect(n[0].link).toMatch(/^https:\/\//);
    expect([...n].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))).toEqual(n);
  });
  it("BGEO.L: none by symbol; by name only those naming BGEO.L", () => {
    expect(parseSearchNews(load("search-news-BGEO.L.json"), "BGEO.L")).toEqual([]);
    const n = parseSearchNews(load("search-news-name-BGEO.L.json"), "BGEO.L");
    expect(n.length).toBe(4); // the fifth names only BDGSF, the US over-the-counter line
  });
  it("ASML.AS matches its base symbol ASML; VWRA.L finds none", () => {
    expect(parseSearchNews(load("search-news-name-ASML.AS.json"), "ASML.AS").length).toBeGreaterThan(5);
    expect(parseSearchNews(load("search-news-name-VWRA.L.json"), "VWRA.L")).toEqual([]);
  });
  it("Finnhub's documented format; a bad link is dropped; merged lists keep each link once", () => {
    const f = parseFinnhubNews([
      { headline: "A", url: "https://example.test/a", source: "Reuters", datetime: 1797000000 },
      { headline: "B", url: "javascript:alert(1)", source: "X", datetime: 1797000001 },
    ]);
    expect(f).toEqual([{ title: "A", link: "https://example.test/a", publisher: "Reuters", publishedAt: new Date(1797000000 * 1000).toISOString(), source: "finnhub" }]);
    expect(parseFinnhubNews({ error: "no key" })).toEqual([]);
    expect(mergeHeadlines(f, f)).toHaveLength(1);
  });
});

describe("headlines about the ticker (owner review of PR #78)", () => {
  it("short names drop the legal suffixes", () => {
    expect(shortName("Microsoft Corporation")).toBe("Microsoft");
    expect(shortName("Lion Finance Group PLC")).toBe("Lion Finance");
    expect(shortName("ASML Holding N.V.")).toBe("ASML");
    expect(newsTerms("VWRA.L", "Vanguard FTSE All-World UCITS ETF USD Accumulation", "Vanguard Group (Ireland) Limited")).toContain("Vanguard");
  });
  it("MSFT: Yahoo tags MSFT on stories about others — only titles naming MSFT or Microsoft stay", () => {
    const all = parseSearchNews(load("search-news-MSFT.json"), "MSFT");
    const kept = aboutTicker(all, newsTerms("MSFT", "Microsoft Corporation"));
    expect(all.some((h) => /Est.e Lauder/.test(h.title))).toBe(true);
    expect(kept.map((h) => h.title.slice(0, 20))).toEqual(["Dan Ives Stock Picks", "Microsoft (MSFT) Azu"]);
  });
  it("BGEO.L and ASML.AS: the base symbol or the short name in the title", () => {
    const bgeo = aboutTicker(parseSearchNews(load("search-news-name-BGEO.L.json"), "BGEO.L"), newsTerms("BGEO.L", "Lion Finance Group PLC"));
    expect(bgeo).toHaveLength(3); // "Georgia Capital Q3 Earnings Call Highlights" is dropped
    const asml = aboutTicker(parseSearchNews(load("search-news-name-ASML.AS.json"), "ASML.AS"), newsTerms("ASML.AS", "ASML Holding N.V."));
    expect(asml).toHaveLength(3);
  });
  it("Finnhub's items by the same rule; a word inside another word does not count", () => {
    const items = parseFinnhubNews([
      { headline: "Microsoft beats on cloud", url: "https://example.test/1", source: "X", datetime: 1797000000 },
      { headline: "Smartphone prices soar", url: "https://example.test/2", source: "X", datetime: 1797000001 },
      { headline: "MSFTX fund launches", url: "https://example.test/3", source: "X", datetime: 1797000002 },
    ]);
    expect(aboutTicker(items, newsTerms("MSFT", "Microsoft Corporation")).map((h) => h.link)).toEqual(["https://example.test/1"]);
  });
});
