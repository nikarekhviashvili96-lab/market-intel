// @vitest-environment node
// PLAN-0018 T4 (SPEC-0027 AC-2701, AC-2703; ADR-0120 point 2): the route behind the valuation block and the signed request to the
// calculation. The base value is one letter repeated, no key; the Python side is held to the same file (tests/test_valuation_service.py).
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ role: { data: "owner" as string | null, error: null as object | null }, inputs: null as unknown, kept: 0, touched: [] as string[] }));
vi.mock("@/lib/role", () => ({ roleAnswer: async () => db.role }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => new Proxy({ auth: { getSession: async () => ({ data: { session: { access_token: `x.${Buffer.from(JSON.stringify({ sub: "made-up-owner" })).toString("base64url")}.x` } } }) } }, { get: (it, key) => (key in it ? it[key as "auth"] : (db.touched.push(String(key)), undefined)) }),
}));
// as Next's own: what the read throws is not kept
vi.mock("next/cache", () => ({ revalidateTag: () => {}, unstable_cache: (fn: () => Promise<unknown>) => async () => { const value = await fn(); db.kept += 1; return value; } }));
vi.mock("@/lib/companies/valuation-inputs", async (original) => {
  const real = await original<typeof import("@/lib/companies/valuation-inputs")>();
  return { storedInputs: async (...args: Parameters<typeof real.storedInputs>) => (await real.storedInputs(...args)) ?? db.inputs };
});

import * as route from "@/app/api/companies/valuation/route";
import { SAMPLE, sampleAnswer } from "@/e2e/valuation-sample";
import { hasBlock, isCalculation, otherCookies, ownOrigin, sign } from "@/lib/companies/valuation-service";
import type { StoredInputs } from "@/lib/companies/valuation-service";
import { storedInputs } from "@/lib/companies/valuation-inputs";

const VECTOR = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "valuation-signature.json"), "utf8")) as { letter: string; times: number; time: string; body: string; signature: string };
const BASE = VECTOR.letter.repeat(VECTOR.times);
const HOST = "site.example.test";
const COMPANY = "00000000-0000-4000-8000-0000d0000001";
const press = (body: unknown = { company: COMPANY, mine: {} }, { host = HOST, headers = {} }: { host?: string; headers?: Record<string, string> } = {}) =>
  route.POST(new Request(`https://${host}/api/companies/valuation`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));

type Sent = { url: string; headers: Headers; body: string };
let sent: Sent[];
let answer: (body: { document?: Record<string, Record<string, string>> }) => Response;
beforeEach(() => {
  Object.assign(db, { role: { data: "owner", error: null }, inputs: SAMPLE.ZZFORG.stored, kept: 0, touched: [] });
  sent = [];
  answer = ({ document = {} }) => Response.json((sampleAnswer("ZZFORG", document) as { answer: object }).answer);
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
    expect(asked.document).toEqual({ base: { growth: "12" } });
    expect(asked.figures).toEqual((SAMPLE.ZZFORG.stored as unknown as StoredInputs).request.figures);
    expect(asked.settings).toEqual({ searches: false });
    const said = await got.json();
    expect(said).toEqual(sampleAnswer("ZZFORG", { base: { growth: "12" } }));
    expect(JSON.stringify(said)).not.toContain(BASE);
  });
  it("keeps nothing between requests, and asks the database for nothing it could write with", async () => {
    await press();
    await press();
    expect(sent).toHaveLength(2);
    expect(db.kept).toBe(0);
    expect(db.touched.filter((key) => key !== "then")).toEqual([]);
  });
  it("what the page does not show yet does not go to the browser", async () => {
    answer = () => Response.json({ ...(sampleAnswer("ZZFORG") as { answer: object }).answer, effects: { secret: 1 }, sensitivity: { rows: [] } });
    expect(await (await press()).json()).toEqual(sampleAnswer("ZZFORG"));
  });

  it.each<[string, () => unknown, number, string]>([
    ["the calculation refuses", () => (answer = () => new Response("refused", { status: 403 })), 502, "the calculation did not answer"],
    ["it answers with a page", () => (answer = () => new Response("<html>")), 502, "the calculation did not answer"],
    ["it cannot be reached", () => (answer = () => { throw new TypeError("no route"); }), 502, "the calculation did not answer"],
    ["it answers in another form", () => (answer = () => Response.json({ cases: { base: 12 } })), 502, "the answer was not in the expected form"],
    ["the inputs are not ready", () => (db.inputs = null), 409, "the inputs of this company are not ready yet"],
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
    const said = (await (await press()).json()) as { answer: { cases: { base: { inputs: Record<string, { source: string; date: string | null }> } } } };
    const { cash, equity_premium, beta_unlevered } = said.answer.cases.base.inputs;
    expect(cash).toMatchObject({ source: "10-K filed 2026-02-10", date: "Dec 31, 2025" });
    expect(equity_premium.source).toContain("2026-12-01");
    expect(equity_premium.date).toBeNull();
    expect(beta_unlevered.date).toBeNull();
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
