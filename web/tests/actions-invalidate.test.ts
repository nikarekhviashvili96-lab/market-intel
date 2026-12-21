// ADR-0104 Decision 4 / D-085 part two — the owner's own change refreshes their kept Portfolio records at once: every
// server action of app/portfolio/actions.ts that writes marks the tag `portfolio` stale (`updateTag`) before the page
// is rendered again (`refresh` / `redirect`), so the next render never shows the record as it was. One case per kind
// of write; the database is a stand-in that accepts everything. The last check reads the file itself: an action added
// later without the call fails here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const order: string[] = [];
vi.mock("next/cache", () => ({
  updateTag: (tag: string) => void order.push(`updateTag:${tag}`),
  refresh: () => void order.push("refresh"),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    order.push("redirect");
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("next/server", () => ({ after: () => undefined }));
vi.mock("@/lib/dispatch", () => ({ startBackfill: async () => undefined }));
vi.mock("@/lib/yahoo-summary", () => ({ fetchLogoProfile: async () => null }));
vi.mock("@/lib/ticker-search", () => ({ nearMatches: async () => [] }));
vi.mock("@/lib/fx-today", () => ({ nbgUsdRateToday: async () => null }));
vi.mock("@/lib/ticker", async (actual) => ({
  ...(await actual<typeof import("@/lib/ticker")>()),
  checkTickerWithCloses: async (ticker: string) => ({
    check: { ok: true, ticker, name: "Sample Inc.", currency: "USD", quoteCurrency: "USD", exchange: null, type: "EQUITY" },
    closes: [],
    range52w: { low: null, high: null },
  }),
}));

// what the registry answers for a ticker: a known price series with a logo, or nothing (a ticker new to the site)
let known = true;
const ROW = { id: "11111111-1111-4111-8111-111111111111", source_id: "yahoo", instrument_type: "EQUITY", website: "https://example.test", currency: "USD" };
function answering(data: () => unknown): unknown {
  const chain: unknown = new Proxy(function () {}, {
    get: (_t, prop) => (prop === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve({ data: data(), error: null }).then(ok) : () => chain),
  });
  return chain;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    schema: () => ({
      from: (table: string) => answering(() => (table === "series" && !known ? null : ROW)),
      rpc: () => answering(() => true),
    }),
  }),
}));

import * as actions from "@/app/portfolio/actions";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const ID = ROW.id;
const LOT = { quantity: "10", buyPrice: "100", buyDate: "2026-01-05" };
const SALE = { symbol: "AAPL", quantity: "1", salePrice: "120", saleDate: "2026-02-03" };

/** Every kind of write, with an input its own checks accept. */
const WRITES: Record<string, () => Promise<unknown>> = {
  "add a ticker the site already tracks to a list": () => actions.addToWatchlist("", "AAPL"),
  "add a ticker new to the site to a list": () => ((known = false), actions.addToWatchlist("", "NEWT")),
  "remove a ticker from a list": () => actions.removeFromWatchlist(form({ list: ID, symbol: "AAPL" })),
  "create a list": () => actions.createWatchlist(null, form({ name: "Banks" })),
  "rename a list": () => actions.renameWatchlist(null, form({ id: ID, name: "Banks 2" })),
  "delete a list": () => actions.deleteWatchlist(form({ id: ID })),
  "create a portfolio": () => actions.createPortfolio(null, form({ name: "Core" })),
  "rename a portfolio": () => actions.renamePortfolio(null, form({ id: ID, name: "Core 2" })),
  "set Show on Today": () => actions.setTodayPortfolio(null, form({ id: ID, on: "1" })),
  "clear Show on Today": () => actions.setTodayPortfolio(null, form({ id: ID, on: "0" })),
  "delete a portfolio": () => actions.deletePortfolio(form({ id: ID })),
  "add a lot": () => actions.addLot(null, form({ ...LOT, ticker: "AAPL", portfolioId: ID })),
  "edit a lot": () => actions.updateLot(null, form({ ...LOT, id: ID })),
  "delete a lot": () => actions.deleteLot(null, form({ id: ID })),
  "record a sale": () => actions.addSale(null, form({ ...SALE, portfolioId: ID })),
  "edit a sale": () => actions.updateSale(null, form({ ...SALE, id: ID })),
  "delete a sale": () => actions.deleteSale(null, form({ id: ID })),
  "choose an asset class": () => actions.setAssetClass(form({ symbol: "AAPL", assetClass: "us_equity" })),
  "clear an asset class": () => actions.setAssetClass(form({ symbol: "AAPL", assetClass: "" })),
  "save targets": () => actions.saveTargets(null, form({ portfolioId: ID })),
  "save IPS limits": () => actions.saveIps(null, form({ portfolioId: ID })),
};

beforeEach(() => {
  order.length = 0;
  known = true;
});

describe("every write marks the owner's kept Portfolio records stale before the next render", () => {
  for (const [name, write] of Object.entries(WRITES)) {
    it(name, async () => {
      let result: unknown;
      try {
        result = await write();
      } catch (e) {
        if (!(e instanceof Error) || !e.message.startsWith("REDIRECT")) throw e;
      }
      // the write itself went through (a refused input would prove nothing)
      if (result && typeof result === "object" && "ok" in result) expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
      expect(order).toContain("updateTag:portfolio");
      const render = order.findIndex((o) => o === "refresh" || o === "redirect");
      if (render !== -1) expect(order.indexOf("updateTag:portfolio")).toBeLessThan(render);
    });
  }

  it("a refused input writes nothing and marks nothing", async () => {
    expect(await actions.addLot(null, form({ quantity: "-1", buyPrice: "x", buyDate: "", ticker: "AAPL", portfolioId: ID }))).toMatchObject({ ok: false });
    expect(order).toEqual([]);
  });

  it("every exported action of the file calls it — and the list above names every one", () => {
    const text = readFileSync(path.resolve(__dirname, "../app/portfolio/actions.ts"), "utf-8");
    const bodies = text.split(/^export async function /m).slice(1);
    expect(bodies.length).toBeGreaterThan(15);
    for (const body of bodies) {
      const name = body.slice(0, body.indexOf("("));
      expect(body, `${name} changes a record and must call changed()`).toMatch(/\bchanged\(\);/);
      expect(Object.values(WRITES).some((w) => w.toString().includes(`.${name}(`)), `${name} has a case above`).toBe(true);
    }
  });
});
