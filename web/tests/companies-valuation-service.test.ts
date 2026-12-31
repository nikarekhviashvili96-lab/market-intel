// @vitest-environment node
// PLAN-0018 T4 (SPEC-0027 AC-2701, AC-2703; ADR-0120 point 2): the route behind the valuation block and the signed request to the
// calculation. The base value is one letter repeated, no key; the Python side is held to the same file (tests/test_valuation_service.py).
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ role: { data: "owner" as string | null, error: null as object | null }, tables: {} as Record<string, object[] | null>, rate: [] as object[], units: "Percent", kept: 0, since: "", asked: [] as string[] }));
vi.mock("@/lib/role", () => ({ roleAnswer: async () => db.role }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: `x.${Buffer.from(JSON.stringify({ sub: "made-up-owner" })).toString("base64url")}.x` } } }) },
    // reads only: any other verb is no function here, so a write would fail the test
    schema: (schema: string) => ({
      from: (table: string) => {
        const wanted: [string, unknown][] = [];
        const query = {
          select: (columns: string) => (db.asked.push(`${schema}.${table}: ${columns}`), query),
          eq: (column: string, value: unknown) => (wanted.push([column, value]), query),
          order: () => query,
          range: async () => {
            const rows = db.tables[table]?.filter((row) => wanted.every(([column, value]) => (row as Record<string, unknown>)[column] === value));
            return rows ? { data: rows, error: null, count: rows.length } : { data: null, error: { message: "down" }, count: null };
          },
        };
        return query;
      },
    }),
  }),
}));
// as Next's own: what the read throws is not kept
vi.mock("next/cache", () => ({ revalidateTag: () => {}, unstable_cache: (fn: () => Promise<unknown>) => async () => { const value = await fn(); db.kept += 1; return value; } }));
// the site's reader of series has tests of its own; `ownerOnly` is the real one
vi.mock("@/lib/cached", async (original) => ({
  ...(await original<object>()),
  cachedMany: async (_: unknown, windows: { ids: string[]; since: string }[]) => (db.asked.push(`series: ${windows.flatMap((w) => w.ids)}`), (db.since = windows[0].since), { kind: "readable", series: new Map([["DGS10", { row: { units: db.units }, points: db.rate }]]) }),
}));

import * as route from "@/app/api/companies/valuation/route";
import { SAMPLE, sampleAnswer, wholeAnswer as whole } from "@/e2e/valuation-sample";
import { readValuation } from "@/lib/companies/valuation";
import { hasBlock, isCalculation, otherCookies, ownOrigin, sign } from "@/lib/companies/valuation-service";
import { storedInputs } from "@/lib/companies/valuation-inputs";

const VECTOR = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "valuation-signature.json"), "utf8")) as { letter: string; times: number; time: string; body: string; signature: string };
const BASE = VECTOR.letter.repeat(VECTOR.times);
const HOST = "site.example.test";
const COMPANY = "00000000-0000-4000-8000-0000d0000001";
const press = (body: unknown = { company: COMPANY, mine: {} }, { host = HOST, headers = {} }: { host?: string; headers?: Record<string, string> } = {}) =>
  route.POST(new Request(`https://${host}/api/companies/valuation`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));

type Sent = { url: string; headers: Headers; body: string };
let sent: Sent[];
let answer: (body: { values?: Record<string, Record<string, string>> }) => Response;
beforeEach(() => {
  Object.assign(db, {
    role: { data: "owner", error: null }, kept: 0, asked: [], units: "Percent", rate: [{ date: "2026-02-26", value: 4.25 }, { date: "2026-02-27", value: 4.31 }],
    tables: {
      valuation_inputs_current: [{ company_id: COMPANY, document: SAMPLE.ZZFORG.request.document }, { company_id: "another", document: {} }],
      measures_current: [
        { company_id: COMPANY, close_day: null, close_price: null }, { company_id: COMPANY, close_day: "2026-02-27", close_price: "195.20" },
        { company_id: COMPANY, close_day: "2026-01-30", close_price: "180.00" }, { company_id: "another", close_day: "2026-03-01", close_price: "1.00" },
      ],
    },
  });
  sent = [];
  answer = ({ values = {} }) => Response.json(whole("ZZFORG", values));
  vi.stubEnv("VERCEL_URL", HOST);
  vi.stubEnv("VALUATION_BASE_KEY", BASE);
  vi.stubEnv("VALUATION_COMPANIES", "ZZFORG, zzloss");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    sent.push({ url, headers: new Headers(init.headers), body: String(init.body) });
    return answer(JSON.parse(String(init.body)));
  }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("who gets an answer (AC-2701)", () => {
  it.each<[string, () => unknown]>([
    ["a viewer", () => (db.role = { data: "viewer", error: null })],
    ["nobody signed in", () => (db.role = { data: null, error: null })],
    ["a role that could not be read", () => (db.role = { data: "owner", error: {} })],
    ["the calculation is not set up", () => vi.stubEnv("VALUATION_BASE_KEY", "")],
    ["a base value that is too short", () => vi.stubEnv("VALUATION_BASE_KEY", BASE.slice(1))],
    ["no company is named for the page", () => vi.stubEnv("VALUATION_COMPANIES", "")],
  ])("%s: not found, no number, nothing asked", async (_, make) => {
    make();
    const got = await press();
    expect([got.status, await got.json()]).toEqual([404, { error: "Not found." }]);
    expect(sent).toEqual([]);
    expect(db.asked).toEqual([]); // and nothing read
  });
  it("another site's page, and any other method: not found", async () => {
    for (const headers of [{ "sec-fetch-site": "cross-site" }, { "Content-Type": "text/plain" }] as Record<string, string>[]) expect((await press(undefined, { headers })).status).toBe(404);
    for (const method of ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"] as const) expect((await route[method]()).status).toBe(404);
  });
  it("the stored inputs are refused to anyone but the owner by the read itself", async () => {
    db.role = { data: "viewer", error: null };
    await expect(storedInputs({} as never, COMPANY)).rejects.toThrow(/owner/);
  });
});

describe("the request and its answer", () => {
  it("signs exactly what it sends, to this deployment alone, without the reader's session", async () => {
    const got = await press({ company: COMPANY, mine: { base: { growth: "12" } } }, { headers: { cookie: "sb-abc-auth=secret; wall=1" } });
    expect(got.status).toBe(200);
    expect(got.headers.get("cache-control")).toBe("no-store");
    expect(sent).toHaveLength(1);
    const [{ url, headers, body }] = sent;
    expect(url).toBe(`https://${HOST}/api/valuation_service`);
    expect(headers.get("x-valuation-signature")).toBe(sign(BASE, headers.get("x-valuation-time")!, body));
    expect(Math.abs(Date.now() / 1000 - Number(headers.get("x-valuation-time")))).toBeLessThan(5);
    expect(headers.get("cookie")).toBe("wall=1");
    const asked = JSON.parse(body);
    // the very request that tests/test_valuation_service.py signs and hands to the real calculation, but for today's date
    const { document, market } = SAMPLE.ZZFORG.request;
    expect(asked).toEqual({ document, market: { ...market, today: new Date().toISOString().slice(0, 10) }, settings: { searches: true }, values: { base: { growth: "12" } } });
    const said = await got.json();
    expect(said).toEqual(sampleAnswer("ZZFORG", { base: { growth: "12" } }));
    expect(JSON.stringify(said)).not.toContain(BASE);
  });
  it("the lab's parts and typed years are checked, sent on under the same signature, and the lab comes back beside the answer (D-772)", async () => {
    const lab = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "valuation-lab-sample.json"), "utf8")) as { whole: { lab: object } };
    answer = () => Response.json(lab.whole);
    const years = { case: "base", years: { margin: { "10": "19" } } };
    const got = await press({ company: COMPANY, mine: { base: { growth: "12" } }, years, lab: ["growth_by_margin", "views"] });
    expect(got.status).toBe(200);
    const [{ headers, body }] = sent;
    expect(headers.get("x-valuation-signature")).toBe(sign(BASE, headers.get("x-valuation-time")!, body));
    const asked = JSON.parse(body);
    expect(asked.settings).toEqual({ searches: true, lab: ["views", "growth_by_margin"] });
    expect(asked.values).toEqual({ base: { growth: "12", years: { margin: { "10": "19" } } } });
    expect(Object.keys(asked).sort()).toEqual(["document", "market", "settings", "values"]);
    expect((await got.json()).lab).toEqual(lab.whole.lab);
    // a lab that is not in the expected form stops at the site's server
    answer = () => Response.json({ ...lab.whole, lab: { parts: ["views"] } });
    expect((await press({ company: COMPANY, mine: {}, lab: ["views"] })).status).toBe(502);
    sent = [];
    for (const wrong of [{ lab: ["everything"] }, { lab: [] }, { lab: "views" }, { years: { case: "base", years: { cash: { "1": "5" } } } }, { years: { case: "base", years: { growth: { "11": "5" } } } }, { years: [] }])
      expect((await press({ company: COMPANY, mine: {}, ...wrong })).status).toBe(400);
    expect(sent).toEqual([]); // refused before anything is asked
  });
  it("keeps nothing between requests, and reads the document, the close and the yield alone", async () => {
    await press();
    await press();
    expect(sent).toHaveLength(2);
    expect(db.kept).toBe(0);
    expect(new Set(db.asked)).toEqual(new Set(["companies.valuation_inputs_current: document", "companies.measures_current: close_day, close_price::text", "series: DGS10"]));
  });
  it("what the page does not show yet does not go to the browser", async () => {
    answer = () => Response.json({ ...whole("ZZFORG"), far_outside: [1], answer: { ...whole("ZZFORG").answer, effects: { secret: 1 } } });
    expect(await (await press()).json()).toEqual(sampleAnswer("ZZFORG"));
  });

  it.each<[string, () => unknown, number, string]>([
    ["the calculation refuses", () => (answer = () => new Response("refused", { status: 403 })), 502, "the calculation did not answer"],
    ["it answers with a page", () => (answer = () => new Response("<html>")), 502, "the calculation did not answer"],
    ["it cannot be reached", () => (answer = () => { throw new TypeError("no route"); }), 502, "the calculation did not answer"],
    ["it answers in another form", () => (answer = () => Response.json({ kind: null, answer: { cases: { base: 12 } } })), 502, "the answer was not in the expected form"],
    ["the database does not answer", () => (db.tables.valuation_inputs_current = null), 502, "the stored figures could not be read"],
    ["the inputs are not ready", () => (db.tables.valuation_inputs_current = []), 409, "the inputs of this company are not ready yet"],
  ])("%s: words, no number", async (_, make, status, error) => {
    make();
    const got = await press();
    expect([got.status, await got.json()]).toEqual([status, { error }]);
  });
  it.each<[string, unknown]>([["no company", { mine: {} }], ["a company that is no id", { company: "ZZFORG", mine: {} }], ["no assumptions", { company: COMPANY }], ["an id outside the list", { company: COMPANY, mine: { base: { cash: "1" } } }], ["no JSON", "{"]])("%s: refused before anything is asked", async (_, body) => {
    expect((await press(body)).status).toBe(400);
    expect(sent).toEqual([]);
  });
  it("the days of the sources are written as everywhere on the page, and a day the source names itself is not said twice", async () => {
    const { suggestions } = (await (await press()).json()) as { suggestions: { id: string; source: string; date: string | null }[] };
    const [cash, equity_premium, beta_unlevered] = ["cash", "equity_premium", "beta_unlevered"].map((id) => suggestions.find((one) => one.id === id)!);
    expect(cash).not.toHaveProperty("value"); // the value stands in the answer, as the engine's text
    expect(cash).toMatchObject({ source: "10-K filed Feb 10, 2026", date: "Dec 31, 2025" });
    expect(equity_premium.source).toContain("2026-12-01");
    expect(equity_premium.date).toBeNull();
    expect(beta_unlevered.date).toBeNull();
  });
  it("no stored close and no stored yield: null each with its day, never a nought", async () => {
    db.tables.measures_current = [];
    db.rate = [];
    await press();
    expect(JSON.parse(sent[0].body).market).toEqual({ close: null, close_day: null, risk_free: null, risk_free_day: null, today: new Date().toISOString().slice(0, 10) });
  });
  it("the yield is the latest on or before the day of the close, never one of a later day (SPEC-0027 §4c)", async () => {
    const market = async () => { await press(); return JSON.parse(sent.at(-1)!.body).market; };
    const { close, close_day } = SAMPLE.ZZMILL.request.market;
    db.tables.measures_current = [{ company_id: COMPANY, close_day, close_price: close }];
    db.rate = [{ date: "2026-02-11", value: 4.2 }, { date: "2026-02-13", value: 4.29 }, { date: "2026-02-27", value: 4.31 }];
    expect(await market()).toMatchObject({ close_day: "2026-02-12", risk_free: "4.2", risk_free_day: "2026-02-11" });
    expect(db.since < "2026-02-11").toBe(true); // what is asked for reaches back from the close, not from today
    db.rate = [{ date: "2026-02-12", value: 4.25 }, { date: "2026-02-13", value: 4.29 }];
    expect(await market()).toMatchObject({ risk_free: "4.25", risk_free_day: "2026-02-12" });
    db.rate = [{ date: "2026-02-13", value: 4.29 }];
    expect(await market()).toMatchObject({ close: "48.20", risk_free: null, risk_free_day: null });
  });
  it("without a close the yield is the latest up to today", async () => {
    db.tables.measures_current = [];
    await press();
    expect(JSON.parse(sent[0].body).market).toMatchObject({ close: null, risk_free: "4.31", risk_free_day: "2026-02-27" });
  });
  // the calculation takes any number for a percent: a rate sent as a part of one (0.0431) would nearly double a value without a word
  it("the yield is sent as the series' own percent figure, digit for digit", async () => {
    for (const [value, text] of [[4.31, "4.31"], [5.07, "5.07"], [5, "5"], [0.52, "0.52"]] as const) {
      db.rate = [{ date: "2026-02-27", value }];
      await press();
      expect(JSON.parse(sent.at(-1)!.body).market).toMatchObject({ risk_free: text, risk_free_day: "2026-02-27" });
    }
  });
  it.each<[string, () => unknown]>([
    ["no number", () => (db.rate = [{ date: "2026-02-27", value: NaN }])],
    ["not finite", () => (db.rate = [{ date: "2026-02-27", value: Infinity }])],
    ["missing", () => (db.rate = [{ date: "2026-02-27", value: undefined }])],
    ["of a series that is not in percent", () => (db.units = "Decimal")],
  ])("a yield that is %s is sent as null, with no day", async (_, make) => {
    make();
    await press();
    expect(JSON.parse(sent[0].body).market).toMatchObject({ risk_free: null, risk_free_day: null, close: "195.20" });
  });
  it("a document the calculation cannot read: its words, no value", async () => {
    const said = "The document of the inputs is of shape 7; this code reads shape 1 only.";
    answer = () => Response.json({ kind: { name: "not read", recommended: null, sentence: said }, missing: [], price_day: null, growth_cut: false, growth_cut_cases: [], suggestions: [], reasons: [], far_outside: [],
      answer: { refusals: [{ id: "request", case: "all three", sentence: said }], warnings: [], cases: {}, price: null, as_if: null, notes: [], order: null, keeps_return: null, gap: null, implied: null, sensitivity: null } });
    const got = await press();
    expect(got.status).toBe(200);
    expect(readValuation(await got.json())).toMatchObject({ cases: null, refusals: [{ sentence: said }] });
  });
  it("a listed address is asked by https alone; plain http is for this machine", () => {
    expect(ownOrigin(`http://${HOST}/x`)).toBe(`https://${HOST}`);
    expect(ownOrigin(`https://${HOST}/x`)).toBe(`https://${HOST}`);
    vi.stubEnv("VERCEL_URL", "127.0.0.1:3100");
    expect(ownOrigin("http://127.0.0.1:3100/x")).toBe("http://127.0.0.1:3100");
    vi.stubEnv("VERCEL_URL", "127.0.0.1.example.test");
    expect(ownOrigin("http://127.0.0.1.example.test/x")).toBe("https://127.0.0.1.example.test");
    expect(ownOrigin("http://127.0.0.1:3100/x")).toBeNull();
  });
  it("an address that is not this deployment's own gets no signed request", async () => {
    expect((await press(undefined, { host: "elsewhere.test" })).status).toBe(400);
    expect(sent).toEqual([]);
  });
});

describe("the signature and the switch", () => {
  it("is the one the Python side makes", () => expect(sign(BASE, VECTOR.time, VECTOR.body)).toBe(VECTOR.signature));
  it("the site's own session is never passed on", () => expect(otherCookies("a=1; sb-x-auth-token.0=q; b=2")).toBe("a=1; b=2"));
  it("the block stands only on the pages the setting names, and nowhere without the base value", () => {
    expect([hasBlock("ZZFORG"), hasBlock("ZZLOSS"), hasBlock("ZZTOOL"), hasBlock(null), isCalculation("/api/valuation_service"), isCalculation("/api/valuation_service/x")]).toEqual([true, true, false, false, true, false]);
    vi.stubEnv("VALUATION_COMPANIES", "all");
    expect(hasBlock("ZZTOOL")).toBe(true);
    vi.stubEnv("VALUATION_BASE_KEY", "");
    expect([hasBlock("ZZFORG"), isCalculation("/api/valuation_service")]).toEqual([false, false]);
  });
});
