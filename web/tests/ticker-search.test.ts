// The Watchlist's ticker search (owner, 2026-12-11): Yahoo's search answer → listings with currency and price; a bare
// symbol with no exact listing (VWRA) → the listings that match (VWRA.L). Yahoo's answers below are trimmed copies of
// the real ones of 2026-12-11.
import { describe, expect, it } from "vitest";
import { candidatesOf, exactMatch, nearMatches, searchTickers, suggestionOf, typeRefusal } from "@/lib/ticker-search";
import type { FetchLike } from "@/lib/ticker";

const VWRA_SEARCH = {
  quotes: [
    { exchange: "LSE", shortname: "VANGUARD FUNDS PLC VANGUARD FTS", quoteType: "ETF", symbol: "VWRA.L", index: "quotes", typeDisp: "ETF", longname: "Vanguard FTSE All-World UCITS ETF USD Accumulation", exchDisp: "London" },
    { exchange: "EBS", shortname: "VGFTSEAWUCITSETFUSDAcc", quoteType: "ETF", symbol: "VWRA.SW", index: "quotes", typeDisp: "ETF", longname: "Vanguard FTSE All-World UCITS ETF USD Accumulation", exchDisp: "Swiss" },
    { exchange: "SAO", shortname: "INVESTOVWRA CI", quoteType: "EQUITY", symbol: "VWRA11.SA", index: "quotes", typeDisp: "Equity", longname: "Investo FTSE All-World Fundo De Indice", exchDisp: "São Paulo" },
  ],
  news: [],
};
const BITCOIN_SEARCH = {
  quotes: [
    { exchange: "CCC", shortname: "Bitcoin USD", quoteType: "CRYPTOCURRENCY", symbol: "BTC-USD", index: "quotes", longname: "Bitcoin USD", exchDisp: "CCC" },
    { exchange: "NGM", shortname: "iShares Bitcoin Trust ETF", quoteType: "ETF", symbol: "IBIT", index: "quotes", longname: "iShares Bitcoin Trust ETF", exchDisp: "NASDAQ" },
  ],
};
const chart = (meta: Record<string, unknown>) => ({ chart: { result: [{ meta }], error: null } });
// VWRA.L is quoted in US dollars on the LSE (not pence); BGEO.L in pence
const CHARTS: Record<string, unknown> = {
  "VWRA.L": chart({ currency: "USD", symbol: "VWRA.L", exchangeName: "LSE", instrumentType: "ETF", regularMarketPrice: 177.72, longName: "Vanguard FTSE All-World UCITS ETF USD Accumulation" }),
  "VWRA.SW": chart({ currency: "USD", symbol: "VWRA.SW", exchangeName: "EBS", instrumentType: "ETF", regularMarketPrice: 177.1 }),
  "VWRA11.SA": chart({ currency: "BRL", symbol: "VWRA11.SA", exchangeName: "SAO", instrumentType: "EQUITY", regularMarketPrice: 9.8 }),
  IBIT: chart({ currency: "USD", symbol: "IBIT", exchangeName: "NGM", instrumentType: "ETF", regularMarketPrice: 52.3 }),
  "BGEO.L": chart({ currency: "GBp", symbol: "BGEO.L", exchangeName: "LSE", instrumentType: "EQUITY", regularMarketPrice: 12560, longName: "Lion Finance Group PLC" }),
};

/** A stand-in for Yahoo: the search answers above, the chart answers above, 404 for anything else; counts the calls. */
function fakeYahoo(searches: Record<string, unknown>) {
  const calls: string[] = [];
  const fetchFn: FetchLike = async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (u.pathname.endsWith("/v1/finance/search")) {
      const body = searches[u.searchParams.get("q") ?? ""] ?? { quotes: [] };
      return { status: 200, json: async () => body };
    }
    const symbol = decodeURIComponent(u.pathname.split("/").pop() ?? "");
    const body = CHARTS[symbol];
    return body ? { status: 200, json: async () => body } : { status: 404, json: async () => ({ chart: { result: null, error: { code: "Not Found" } } }) };
  };
  return { fetchFn, calls };
}

describe("candidatesOf", () => {
  it("keeps listings only, in Yahoo's order, at most 8, without repeats", () => {
    const many = { quotes: [...Array(12)].map((_, i) => ({ symbol: `T${i}`, quoteType: "EQUITY", index: "quotes" })) };
    expect(candidatesOf(many)).toHaveLength(8);
    expect(candidatesOf({ quotes: [{ symbol: "A", index: "quotes" }, { symbol: "a", index: "quotes" }, { symbol: "N", index: "news" }] }).map((c) => c.symbol)).toEqual(["A"]);
    expect(candidatesOf(null)).toEqual([]);
    expect(candidatesOf({ quotes: "x" })).toEqual([]);
  });

  it("takes the long name and the exchange's display name", () => {
    expect(candidatesOf(VWRA_SEARCH)[0]).toEqual({ symbol: "VWRA.L", name: "Vanguard FTSE All-World UCITS ETF USD Accumulation", exchange: "London", quoteType: "ETF" });
  });
});

describe("searchTickers", () => {
  it("VWRA → VWRA.L first: an ETF in US dollars on the LSE, its price not divided by 100", async () => {
    const { fetchFn } = fakeYahoo({ VWRA: VWRA_SEARCH });
    const r = await searchTickers("VWRA", fetchFn);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.suggestions[0]).toEqual({
      symbol: "VWRA.L", name: "Vanguard FTSE All-World UCITS ETF USD Accumulation", exchange: "London", kind: "ETF",
      currency: "USD", price: 177.72, refused: null,
    });
    expect(r.suggestions.map((s) => s.symbol)).toEqual(["VWRA.L", "VWRA.SW", "VWRA11.SA"]);
  });

  it("a pence quote is shown in pounds", async () => {
    const { fetchFn } = fakeYahoo({ "lion finance": { quotes: [{ symbol: "BGEO.L", quoteType: "EQUITY", index: "quotes", longname: "Lion Finance Group PLC", exchDisp: "London" }] } });
    const r = await searchTickers("lion finance", fetchFn);
    expect(r.ok && r.suggestions[0]).toMatchObject({ symbol: "BGEO.L", kind: "stock", currency: "GBP", price: 125.6, refused: null });
  });

  it("a cryptocurrency is listed but refused with the reason, and its chart is never asked", async () => {
    const { fetchFn, calls } = fakeYahoo({ bitcoin: BITCOIN_SEARCH });
    const r = await searchTickers("bitcoin", fetchFn);
    if (!r.ok) throw new Error("search failed");
    expect(r.suggestions[0]).toMatchObject({
      symbol: "BTC-USD", kind: null, refused: "BTC-USD is a cryptocurrency; only stocks, ETFs, mutual funds and indices are supported.",
    });
    expect(r.suggestions[1]).toMatchObject({ symbol: "IBIT", refused: null, currency: "USD" });
    expect(calls.some((u) => u.includes("/chart/BTC-USD"))).toBe(false);
  });

  it("fewer than two characters asks nothing; an outage says so in plain words", async () => {
    const { fetchFn, calls } = fakeYahoo({});
    expect(await searchTickers(" v ", fetchFn)).toEqual({ ok: true, suggestions: [] });
    expect(calls).toHaveLength(0);
    const down: FetchLike = async () => ({ status: 429, json: async () => ({}) });
    expect(await searchTickers("zzdown", down)).toMatchObject({ ok: false });
    const broken: FetchLike = async () => {
      throw new Error("network");
    };
    expect(await searchTickers("zzbroken", broken)).toMatchObject({ ok: false });
  });
});

describe("nearMatches and exactMatch", () => {
  it("a bare symbol with no exact listing gets the listings that match, addable first", async () => {
    const { fetchFn } = fakeYahoo({ VWRA: VWRA_SEARCH });
    const near = await nearMatches("VWRA", fetchFn);
    expect(near[0].symbol).toBe("VWRA.L");
    expect(exactMatch("vwra", near)).toBeNull();
    expect(exactMatch(" vwra.l ", near)?.symbol).toBe("VWRA.L");
  });
});

describe("suggestionOf / typeRefusal", () => {
  const c = { symbol: "X.TW", name: "X", exchange: "Taiwan", quoteType: "EQUITY" };
  it("a currency with no official rate is refused with the check's reason; 'try again' stays selectable", () => {
    expect(suggestionOf(c, { ok: false, message: "X.TW is quoted in TWD, which has no official rate here." }).refused).toMatch(/TWD/);
    expect(suggestionOf(c, { ok: false, message: "Could not check X.TW right now — try again in a minute." }).refused).toBeNull();
  });
  it("stocks, ETFs, funds and indices pass; futures and currencies do not", () => {
    for (const t of ["EQUITY", "ETF", "MUTUALFUND", "INDEX"]) expect(typeRefusal("A", t)).toBeNull();
    expect(typeRefusal("ES=F", "FUTURE")).toMatch(/futures contract/);
    expect(typeRefusal("EURUSD=X", "CURRENCY")).toMatch(/currency pair/);
  });
});
