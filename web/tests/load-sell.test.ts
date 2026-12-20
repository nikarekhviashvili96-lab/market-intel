// @vitest-environment node
// SPEC-0015 / PLAN-0003 T15: the portfolio loader against the fake data API's answers (e2e/fake-supabase.ts) — the
// real loader and the real data-API client, over HTTP, with the fake answering per role as row-level security does.
// The owner gets the Sell demo portfolio's sales, split rows and the raw closes of the landing dates only; a viewer's
// request reads none of it.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FAKE_PORT, SELL_DEMO, startFakeSupabase, TEST_EMAIL, TEST_PASSWORD } from "../e2e/fake-supabase";
import { loadPortfolios } from "@/lib/load-portfolio";
import { convertEntry, heldOn } from "@/lib/wm/basis";

const DEMO_PORTFOLIO = "00000000-0000-4000-8000-0000000000d1";
// this test's own fake, on the port beside the browser checks' one, so both can run at the same time
const PORT = FAKE_PORT - 1;
const FAKE_URL = `http://127.0.0.1:${PORT}`;
const control = (path: string) => fetch(`${FAKE_URL}${path}`, { method: "POST" });
const counts = async (): Promise<Record<string, number>> => (await (await control("/__fake/counts")).json()).detail;
const tenYears = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear() - 10, now.getUTCMonth(), now.getUTCDate() + 2)).toISOString().slice(0, 10);
};

let server: Server;
let supabase: SupabaseClient;

beforeAll(async () => {
  server = await startFakeSupabase(PORT);
  supabase = createClient(FAKE_URL, "fake-anon", { auth: { persistSession: false, autoRefreshToken: false } });
  const signedIn = await supabase.auth.signInWithPassword({ email: TEST_EMAIL, password: TEST_PASSWORD });
  expect(signedIn.error).toBeNull();
}, 60_000);

afterAll(async () => {
  await control("/__fake/today?role=owner&quiet=1");
  await new Promise((done) => server.close(done));
});

describe("T15 the loader reads the sales and the price basis", () => {
  it("the owner: the Sell demo portfolio's sale, split rows, and raw closes of the landing dates only", async () => {
    await counts();
    const data = await loadPortfolios(supabase, SELL_DEMO.id, tenYears());
    if (data.kind !== "ok") throw new Error(`not ok: ${data.kind}`);
    const [dividend, split, main, noBasis] = SELL_DEMO.lots;
    const [sale] = SELL_DEMO.sales;
    expect(data.selected).toEqual({ id: SELL_DEMO.id, name: SELL_DEMO.name });
    expect(data.lots.map((l) => l.symbol).sort()).toEqual(["ZDIV", "ZMAIN", "ZNOB", "ZSPL"]);
    expect(data.sales).toEqual([{ id: sale.id, symbol: "ZMAIN", quantity: 4, salePrice: 112, saleDate: sale.sale_date }]);
    expect(Object.keys(data.basis).sort()).toEqual(["ZDIV", "ZMAIN", "ZNOB", "ZSPL"]);

    // the raw close of the landing dates and of no other date
    expect(data.basis.ZDIV).toMatchObject({ firstDate: dividend.buy_date, splits: [], rawClose: { [dividend.buy_date]: 100 } });
    expect(data.basis.ZSPL.splits).toEqual([{ date: SELL_DEMO.splitExDate, ratio: 2 }]);
    expect(data.basis.ZSPL.rawClose).toEqual({ [split.buy_date]: 200 });
    expect(data.basis.ZMAIN.rawClose).toEqual({ [main.buy_date]: 100, [sale.sale_date]: 111 });
    // a ticker without price-basis rows: nothing, never a stand-in
    expect(data.basis.ZNOB).toMatchObject({ firstDate: null, splits: [], rawClose: {} });

    // through the one conversion function these are the spec's figures
    const points = (s: string) => data.instruments.get(s)!.points;
    const latest = (s: string) => points(s).at(-1)!;
    expect(convertEntry({ quantity: 10, price: 100, date: dividend.buy_date }, points("ZDIV"), data.basis.ZDIV)).toMatchObject({ kind: "ok", quantity: 10, price: 85 });
    expect(latest("ZDIV")).toEqual({ date: SELL_DEMO.lastDate, value: 110 });
    expect(convertEntry({ quantity: 10, price: 200, date: split.buy_date }, points("ZSPL"), data.basis.ZSPL)).toMatchObject({ kind: "ok", quantity: 20, price: 100 });
    expect(latest("ZSPL").value).toBe(105);
    expect(convertEntry({ quantity: 4, price: 112, date: sale.sale_date }, points("ZMAIN"), data.basis.ZMAIN)).toMatchObject({ kind: "ok", quantity: 4, price: 112, landing: sale.sale_date });
    expect(latest("ZMAIN").value).toBe(115);
    expect(convertEntry({ quantity: 10, price: 50, date: noBasis.buy_date }, points("ZNOB"), data.basis.ZNOB)).toMatchObject({ kind: "unavailable" });
    // held today, in today's shares: 20 after the split, 6 after the sale; not countable without split data
    expect(heldOn([{ quantity: 10, date: split.buy_date }], [], data.basis.ZSPL, SELL_DEMO.lastDate)).toBe(20);
    expect(heldOn([{ quantity: 10, date: main.buy_date }], [{ quantity: 4, date: sale.sale_date }], data.basis.ZMAIN, SELL_DEMO.lastDate)).toBe(6);
    expect(heldOn([{ quantity: 10, date: noBasis.buy_date }], [], data.basis.ZNOB, SELL_DEMO.lastDate)).toBeNull();

    // three reads more than the lots alone, whatever the number of tickers: the sales, the splits, the raw closes
    const asked = await counts();
    const calls = (part: string) => Object.entries(asked).filter(([k]) => k.includes(part)).reduce((a, [, n]) => a + n, 0);
    expect(calls("portfolio.sales"), JSON.stringify(asked)).toBe(1);
    expect(calls("markets.price_basis_latest"), JSON.stringify(asked)).toBe(2);
  }, 60_000);

  it("the first demo portfolio is unchanged: no sale, and every lot converts to its own entered price and quantity", async () => {
    const data = await loadPortfolios(supabase, null, tenYears());
    if (data.kind !== "ok") throw new Error(`not ok: ${data.kind}`);
    expect(data.selected?.id).toBe(DEMO_PORTFOLIO);
    expect(data.lots).toHaveLength(7);
    expect(data.sales).toEqual([]);
    for (const lot of data.lots) {
      const out = convertEntry({ quantity: lot.quantity, price: lot.buyPrice, date: lot.buyDate }, data.instruments.get(lot.symbol)!.points, data.basis[lot.symbol]);
      expect(out, lot.symbol).toMatchObject({ kind: "ok", quantity: lot.quantity, splitFactor: 1 });
      if (out.kind === "ok") expect(out.price, lot.symbol).toBeCloseTo(lot.buyPrice, 9);
    }
  }, 60_000);

  it("a viewer's request reads none of it", async () => {
    await control("/__fake/today?role=viewer&quiet=1");
    try {
      await counts();
      expect(await loadPortfolios(supabase, SELL_DEMO.id, tenYears())).toEqual({ kind: "not-owner" });
      const asked = Object.keys(await counts());
      // the loader stops at the gate: no lot, no sale and no price-basis read was sent at all
      expect(asked.filter((k) => /portfolio\.(lots|sales)|price_basis/.test(k))).toEqual([]);
      // and had they been sent, the data API answers a viewer as row-level security does: no row
      const sales = await supabase.schema("portfolio").from("sales").select("*");
      expect(sales.error).toBeNull();
      expect(sales.data).toEqual([]);
      const basis = await supabase.schema("markets").from("price_basis_latest").select("*").in("series_id", ["ZDIV", "ZSPL", "VOO"]);
      expect(basis.error).toBeNull();
      expect(basis.data).toEqual([]);
      const lots = await supabase.schema("portfolio").from("lots").select("*");
      expect(lots.data).toEqual([]);
    } finally {
      await control("/__fake/today?role=owner&quiet=1");
    }
  }, 60_000);

  it("an account without a role reads nothing either", async () => {
    await control("/__fake/today?role=none&quiet=1");
    try {
      expect(await loadPortfolios(supabase, SELL_DEMO.id, tenYears())).toEqual({ kind: "no-role" });
      expect((await supabase.schema("portfolio").from("sales").select("*")).data).toEqual([]);
      expect((await supabase.schema("markets").from("price_basis_latest").select("*").eq("series_id", "ZDIV")).data).toEqual([]);
    } finally {
      await control("/__fake/today?role=owner&quiet=1");
    }
  }, 60_000);
});
