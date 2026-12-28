// ADR-0104 / D-085 part two — the Portfolio section's loaders behind the cache (lib/cached.ts): the owner's records
// are kept under a key with the owner's user id and found by nobody else — a viewer gets the gate's answer in both
// orders and the cache is not even asked; another owner account reads its own; the loader's own shape (a Map) comes
// back from the stored copy; an answer with a ticker still without prices is not kept.
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, unknown>();
const asked: { key: string[]; tags: string[] }[] = [];
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, key: string[], options: { tags: string[] }) => async () => {
    asked.push({ key, tags: options.tags });
    const k = JSON.stringify(key);
    if (!store.has(k)) store.set(k, JSON.parse(JSON.stringify(await fn())));
    return store.get(k);
  },
}));

type Fake = { role: string | null; sub: string; reads: string[]; priced: boolean };
const reads = (supabase: unknown) => (supabase as { fake: Fake }).fake;
const instrument = (symbol: string, f: Fake) => ({ symbol, name: `${symbol} of ${f.sub}`, quote: null, points: f.priced ? [{ date: "2026-12-18", value: 10 }] : [], currency: "GBP", type: "EQUITY", exchange: null, logo: { website: null, fundFamily: null } });

vi.mock("@/lib/load-portfolio", () => ({
  gate: async (s: unknown) => (reads(s).role === "owner" ? null : reads(s).role === "viewer" ? { kind: "not-owner" } : { kind: "no-role" }),
  loadPortfolios: async (s: unknown, wanted: string | null) => {
    const f = reads(s);
    f.reads.push("portfolios");
    return { kind: "ok", portfolios: [{ id: "p1", name: `the portfolio of ${f.sub}`, showOnToday: true }], selected: { id: wanted ?? "p1", name: "x", showOnToday: true }, lots: [{ id: "l1", symbol: "BGEO.L", quantity: 3, buyPrice: 10, buyDate: "2026-01-05" }], sales: [], instruments: new Map([["BGEO.L", instrument("BGEO.L", f)]]), basis: {} };
  },
  loadWatchlist: async (s: unknown) => {
    const f = reads(s);
    f.reads.push("watchlist");
    return { kind: "ok", lists: [{ id: "w1", name: `General of ${f.sub}`, isDefault: true }], selected: null, rows: [instrument("AAPL", f)] };
  },
  loadUsdRates: async (s: unknown) => {
    reads(s).reads.push("rates");
    return new Map([["GBP", [{ date: "2026-12-18", value: reads(s).role === "owner" ? 1.25 : 1.2 }]]]);
  },
  loadAnalyticsInputs: async (s: unknown) => {
    reads(s).reads.push("inputs");
    return { overrides: new Map([["BGEO.L", "intl_equity"]]), targets: new Map([["us_equity", 60]]), benchmarks: new Map([["SPY", [{ date: "2026-12-18", value: 600 }]]]), riskFree: [{ date: "2026-12-18", value: 4 }] };
  },
  loadInstruments: async () => new Map(),
}));

import { cachedAnalyticsInputs, cachedIps, cachedPortfolios, cachedUsdRates, cachedWatchedSymbols, cachedWatchlist } from "@/lib/cached";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
function client(role: string | null, sub = "user-1", priced = true) {
  const fake: Fake = { role, sub, reads: [], priced };
  return {
    fake,
    schema: () => ({ rpc: async () => ({ data: role, error: null }) }),
    auth: { getSession: async () => ({ data: { session: { access_token: `${b64({ alg: "x" })}.${b64({ sub })}.s` } } }) },
  } as never;
}
const SINCE = "2016-12-21";

beforeEach(() => {
  store.clear();
  asked.length = 0;
});

describe("the tickers on the owner's lists (the forms of Analytics)", () => {
  /** The owner's client whose reads of portfolio.watchlist answer these, one after another. */
  function lists(answers: { data: { symbol: string }[] | null; error: { message: string } | null }[]) {
    const asked: string[] = [];
    const base = client("owner") as unknown as { schema: () => object };
    const from = (table: string) => ({ select: async () => (asked.push(table), answers[asked.length - 1]) });
    return { supabase: { ...base, schema: () => ({ ...base.schema(), from }) } as never, asked };
  }
  const ok = (...symbols: string[]) => ({ data: symbols.map((symbol) => ({ symbol })), error: null });

  it("a failed read (the loader's empty list) is not kept: the next request asks again and gets the tickers, which are kept", async () => {
    const { supabase, asked: tables } = lists([{ data: null, error: { message: "timeout" } }, ok("MSFT", "VOO")]);
    expect(await cachedWatchedSymbols(supabase)).toEqual([]);
    expect(await cachedWatchedSymbols(supabase)).toEqual(["MSFT", "VOO"]);
    expect(await cachedWatchedSymbols(supabase)).toEqual(["MSFT", "VOO"]);
    expect(tables).toEqual(["watchlist", "watchlist"]);
  });
  it("an honestly empty list costs one small read per request, and a ticker added later is there at once", async () => {
    const { supabase, asked: tables } = lists([ok(), ok(), ok("MSFT")]);
    for (const want of [[], [], ["MSFT"]]) expect(await cachedWatchedSymbols(supabase)).toEqual(want);
    expect(tables).toHaveLength(3);
  });
});

describe("the owner's portfolio records behind the cache", () => {
  it("the owner's second request reads nothing, and gets the loader's own shape back (a Map of instruments)", async () => {
    const first = client("owner");
    const a = await cachedPortfolios(first, "p1", SINCE);
    const second = client("owner");
    const b = await cachedPortfolios(second, "p1", SINCE);
    expect(reads(second).reads).toEqual([]);
    for (const d of [a, b]) {
      if (d.kind !== "ok") throw new Error("expected the owner's portfolio");
      expect(d.instruments).toBeInstanceOf(Map);
      expect(d.instruments.get("BGEO.L")?.points).toEqual([{ date: "2026-12-18", value: 10 }]);
      expect(d.lots).toHaveLength(1);
    }
    expect(asked[0].key.slice(1, 3)).toEqual(["owner", "user-1"]);
    expect(asked[0].tags).toEqual(["portfolio", "series"]);
  });

  it("a viewer never gets the owner's kept rows — owner first then viewer, and viewer first then owner", async () => {
    // owner first
    await cachedPortfolios(client("owner"), "p1", SINCE);
    await cachedWatchlist(client("owner"), SINCE);
    asked.length = 0;
    const viewer = client("viewer");
    expect(await cachedPortfolios(viewer, "p1", SINCE)).toEqual({ kind: "not-owner" });
    expect(await cachedWatchlist(viewer, SINCE)).toEqual({ kind: "not-owner" });
    expect(await cachedPortfolios(client(null), "p1", SINCE)).toEqual({ kind: "no-role" });
    expect(asked).toEqual([]); // the cache was not even asked
    expect(reads(viewer).reads).toEqual([]); // and no portfolio read was made for them
    for (const read of [() => cachedAnalyticsInputs(viewer, "p1", SINCE), () => cachedIps(viewer, "p1"), () => cachedWatchedSymbols(viewer)]) {
      await expect(read()).rejects.toThrow(/not the owner/);
    }
    // viewer first
    store.clear();
    expect(await cachedPortfolios(client("viewer"), "p1", SINCE)).toEqual({ kind: "not-owner" });
    expect(store.size).toBe(0);
    const owner = await cachedPortfolios(client("owner"), "p1", SINCE);
    expect(owner.kind).toBe("ok");
  });

  it("two owner accounts never share: each finds only its own entry", async () => {
    const one = await cachedPortfolios(client("owner", "user-1"), null, SINCE);
    const two = await cachedPortfolios(client("owner", "user-2"), null, SINCE);
    const again = await cachedPortfolios(client("owner", "user-1"), null, SINCE);
    if (one.kind !== "ok" || two.kind !== "ok" || again.kind !== "ok") throw new Error("expected portfolios");
    expect(one.portfolios[0].name).toBe("the portfolio of user-1");
    expect(two.portfolios[0].name).toBe("the portfolio of user-2");
    expect(again.portfolios[0].name).toBe("the portfolio of user-1");
    const w1 = await cachedWatchlist(client("owner", "user-1"), SINCE);
    const w2 = await cachedWatchlist(client("owner", "user-2"), SINCE);
    expect(w1.kind === "ok" && w1.lists[0].name).toBe("General of user-1");
    expect(w2.kind === "ok" && w2.lists[0].name).toBe("General of user-2");
  });

  it("the Today page's choice, another portfolio and another window are entries of their own", async () => {
    await cachedPortfolios(client("owner"), "p1", SINCE);
    await cachedPortfolios(client("owner"), "p2", SINCE);
    await cachedPortfolios(client("owner"), "p1", "2021-12-21");
    await cachedPortfolios(client("owner"), null, SINCE, { choose: (list) => list[0] ?? null });
    await cachedPortfolios(client("owner"), "p1", SINCE, { autoSelect: false });
    expect(new Set(asked.map((a) => JSON.stringify(a.key))).size).toBe(5);
  });

  it("a ticker still without prices: the answer is given and not kept, so its first prices show at once", async () => {
    const waiting = await cachedPortfolios(client("owner", "user-1", false), "p1", SINCE);
    expect(waiting.kind === "ok" && waiting.instruments.get("BGEO.L")?.points).toEqual([]);
    expect(store.size).toBe(0);
    const later = client("owner");
    const priced = await cachedPortfolios(later, "p1", SINCE);
    expect(reads(later).reads).toEqual(["portfolios"]);
    expect(priced.kind === "ok" && priced.instruments.get("BGEO.L")?.points.length).toBe(1);
    await cachedWatchlist(client("owner", "user-1", false), SINCE);
    expect(store.size).toBe(1);
  });

  it("exchange rates are market data: shared by role, an owner's entry never answers a viewer", async () => {
    const owner = await cachedUsdRates(client("owner"), [{ currency: "GBP" }, { currency: "USD" }], SINCE);
    const viewer = await cachedUsdRates(client("viewer"), [{ currency: "GBP" }], SINCE);
    expect(owner.get("GBP")).toEqual([{ date: "2026-12-18", value: 1.25 }]);
    expect(viewer.get("GBP")).toEqual([{ date: "2026-12-18", value: 1.2 }]);
    const again = client("owner");
    expect((await cachedUsdRates(again, [{ currency: "GBP" }], SINCE)).get("GBP")).toEqual([{ date: "2026-12-18", value: 1.25 }]);
    expect(reads(again).reads).toEqual([]);
    expect(await cachedUsdRates(again, [{ currency: "USD" }], SINCE)).toEqual(new Map()); // nothing to read, nothing asked
  });

  it("the Analytics inputs come back as Maps and are the owner's own entry", async () => {
    const inputs = await cachedAnalyticsInputs(client("owner"), "p1", SINCE, new Map([["SPY", []]]));
    expect(inputs.overrides.get("BGEO.L")).toBe("intl_equity");
    expect(inputs.targets.get("us_equity")).toBe(60);
    expect(inputs.benchmarks.get("SPY")).toEqual([{ date: "2026-12-18", value: 600 }]);
    const key = asked.at(-1)!.key;
    expect(key.slice(1, 4)).toEqual(["owner", "user-1", "analytics-inputs"]);
    expect(key[4]).toContain('"known":["SPY"]');
  });
});
