// SPEC-0005 AC-502, SPEC-0010 AC-1011 — the ticker check before a ticker is saved.
import { describe, expect, it } from "vitest";
import { checkTicker, judgeChartAnswer, normaliseTicker, type FetchLike } from "@/lib/ticker";

const chart = (meta: Record<string, unknown>) => ({ chart: { result: [{ meta }], error: null } });
const MSFT = { symbol: "MSFT", currency: "USD", instrumentType: "EQUITY", regularMarketPrice: 492.85, longName: "Microsoft Corporation" };

describe("normaliseTicker", () => {
  it.each([
    [" msft ", "MSFT"],
    ["brk-b", "BRK-B"],
    ["BF.B", "BF.B"],
    ["pebix", "PEBIX"],
    ["^ftse", "^FTSE"],
    ["bgeo.l", "BGEO.L"],
    ["7203.t", "7203.T"],
  ])("%s → %s", (input, ticker) => expect(normaliseTicker(input)).toEqual({ ok: true, ticker }));

  it.each(["", "   ", "^", "^^GSPC", "EURUSD=X", "A".repeat(16), "MS FT", "-ABC", "<script>"])("refuses %j", (input) => {
    const n = normaliseTicker(input);
    expect(n.ok).toBe(false);
  });
});

describe("judgeChartAnswer", () => {
  it("accepts a US-dollar stock with its name", () => {
    expect(judgeChartAnswer("MSFT", 200, chart(MSFT))).toEqual({
      ok: true, ticker: "MSFT", name: "Microsoft Corporation", quoteCurrency: "USD", currency: "USD", exchange: null,
      type: "EQUITY", price: 492.85,
    });
  });

  it("accepts ETFs and mutual funds, falling back to the short name or the ticker", () => {
    const etf = judgeChartAnswer("VOO", 200, chart({ ...MSFT, instrumentType: "ETF", longName: null, shortName: "Vanguard S&P 500 ETF" }));
    expect(etf).toMatchObject({ ok: true, name: "Vanguard S&P 500 ETF" });
    expect(judgeChartAnswer("PEBIX", 200, chart({ ...MSFT, instrumentType: "MUTUALFUND", longName: "" }))).toMatchObject({
      ok: true,
      name: "PEBIX",
    });
  });

  it("an unknown ticker: Yahoo's 404, its Not Found error, or no price", () => {
    const notFound = { chart: { result: null, error: { code: "Not Found", description: "No data found" } } };
    expect(judgeChartAnswer("ZZZZ", 404, notFound)).toEqual({ ok: false, message: "Unknown ticker: ZZZZ." });
    expect(judgeChartAnswer("ZZZZ", 404, null)).toEqual({ ok: false, message: "Unknown ticker: ZZZZ." });
    expect(judgeChartAnswer("ZZZZ", 200, chart({ ...MSFT, regularMarketPrice: 0 }))).toMatchObject({ ok: false });
    expect(judgeChartAnswer("ZZZZ", 200, { chart: { result: [], error: null } })).toMatchObject({ ok: false });
  });

  it("any exchange, any currency with an official rate; pence become pounds", () => {
    const bgeo = { ...MSFT, currency: "GBp", exchangeName: "LSE", regularMarketPrice: 12670, longName: "Lion Finance Group PLC" };
    expect(judgeChartAnswer("BGEO.L", 200, chart(bgeo))).toEqual({
      ok: true, ticker: "BGEO.L", name: "Lion Finance Group PLC", quoteCurrency: "GBp", currency: "GBP", exchange: "LSE",
      type: "EQUITY", price: 126.7,
    });
    expect(judgeChartAnswer("ASML.AS", 200, chart({ ...MSFT, currency: "EUR", exchangeName: "AMS" }))).toMatchObject({ ok: true, currency: "EUR" });
    expect(judgeChartAnswer("7203.T", 200, chart({ ...MSFT, currency: "JPY", exchangeName: "JPX" }))).toMatchObject({ ok: true, currency: "JPY", exchange: "JPX" });
    expect(judgeChartAnswer("WALMEX.MX", 200, chart({ ...MSFT, currency: "MXN" }))).toMatchObject({ ok: true, currency: "MXN" }); // ECB
  });

  it("an index is accepted (the Watchlist alone takes it — actions.ts)", () => {
    expect(judgeChartAnswer("^FTSE", 200, chart({ ...MSFT, currency: "GBP", instrumentType: "INDEX" }))).toMatchObject({ ok: true, type: "INDEX" });
  });

  it("a currency without an official rate, or none at all, is refused", () => {
    expect(judgeChartAnswer("2330.TW", 200, chart({ ...MSFT, currency: "TWD" }))).toEqual({
      ok: false,
      message: "2330.TW is quoted in TWD, which has no official rate here (National Bank of Georgia or ECB) to convert it to USD.",
    });
    expect(judgeChartAnswer("X", 200, chart({ ...MSFT, currency: null }))).toMatchObject({ ok: false });
  });

  it("not a stock, ETF or mutual fund", () => {
    expect(judgeChartAnswer("BTC-USD", 200, chart({ ...MSFT, instrumentType: "CRYPTOCURRENCY" }))).toEqual({
      ok: false,
      message: "BTC-USD is a cryptocurrency; only stocks, ETFs, mutual funds and indices are supported.",
    });
  });

  it("throttled or broken answers say try again, never 'unknown'", () => {
    for (const [status, body] of [[429, null], [500, { chart: null }], [200, "<html>"]] as const) {
      expect(judgeChartAnswer("MSFT", status, body)).toEqual({
        ok: false,
        message: "Could not check MSFT right now — try again in a minute.",
      });
    }
  });
});

describe("checkTicker", () => {
  it("asks Yahoo for the normalised ticker", async () => {
    const urls: string[] = [];
    const fake: FetchLike = async (url) => {
      urls.push(url);
      return { status: 200, json: async () => chart(MSFT) };
    };
    expect(await checkTicker(" msft", fake)).toMatchObject({ ok: true, ticker: "MSFT" });
    expect(urls).toEqual(["https://query1.finance.yahoo.com/v8/finance/chart/MSFT?range=5d&interval=1d"]);
  });

  it("never asks for a malformed ticker", async () => {
    const fake: FetchLike = async () => {
      throw new Error("must not be called");
    };
    expect(await checkTicker("^GSPC", fake)).toMatchObject({ ok: false });
  });

  it("a network error is 'try again'", async () => {
    const fake: FetchLike = async () => {
      throw new TypeError("fetch failed");
    };
    expect(await checkTicker("MSFT", fake)).toEqual({ ok: false, message: "Could not check MSFT right now — try again in a minute." });
  });

  it("a body that is not JSON is judged by the status", async () => {
    const fake: FetchLike = async () => ({ status: 404, json: async () => { throw new SyntaxError("x"); } });
    expect(await checkTicker("ZZZZ", fake)).toEqual({ ok: false, message: "Unknown ticker: ZZZZ." });
  });
});
