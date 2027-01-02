// @vitest-environment node
// Keeping a valuation (SPEC-0028 REQ-2846, REQ-2856, section 4j, AC-2843; PLAN-0019 T9b): the route behind "Generate" and "Save my case", the one
// row it adds, what "the same" means, every way of keeping nothing, and the form's kept sample. INVENTED company; the calculation's answer is the real
// engine's (fixtures/valuation-lab-sample.json). The database here refuses what the migration's rules refuse that matter to the site; the
// rules themselves are tested against a real one (tests/db/test_companies_kept_valuations.py).
//
// A NEW FORM: raise FORM_VERSION, then run this file once with WRITE_KEPT_SAMPLE=1; it writes the sample of the new form. A sample of a form that
// was ever on the live site is never written again.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Refusal = { code: string; message: string } | null;
const db = vi.hoisted(() => ({ role: { data: "owner", error: null } as { data: string | null; error: unknown }, user: "00000000-0000-4000-8000-00000000a001", day: "2026-03-02", tables: {} as Record<string, Record<string, unknown>[]>, there: true, refuse: {} as Record<string, { code: string; message: string } | null>, lost: false, asked: [] as string[], cached: 0 }));
vi.mock("next/cache", () => ({ revalidateTag: () => {}, unstable_cache: (fn: () => Promise<unknown>) => async () => { const value = await fn(); db.cached += 1; return value; } }));
vi.mock("@/lib/cached", async (original) => ({
  ...(await original<object>()), // `ownerOnly` is the real one
  cachedMany: async () => ({ kind: "readable", series: new Map([["DGS10", { row: { units: "Percent" }, points: [{ date: "2026-02-27", value: 4.31 }] }]]) }),
}));
vi.mock("@/lib/supabase/server", () => {
  const KEPT = ["kept_valuations", "kept_valuation_names"];
  const from = (table: string) => {
    db.asked.push(table);
    const missing = KEPT.includes(table) && !db.there ? { code: "PGRST205", message: "Could not find the table in the schema cache" } : null;
    let rows = [...(db.tables[table] ?? [])];
    let ends = [0, Infinity];
    let wanted: string[] = [];
    const answer = (): { data: unknown; error: Refusal; count: number | null } => (missing ? { data: null, error: missing, count: null } : { data: rows.slice(ends[0], ends[1] + 1).map((row) => Object.fromEntries(wanted.map((one) => [one, row[one]]))), error: null, count: rows.length });
    const query = {
      // only the columns that were asked for come back, as from the real one
      select: (columns: string) => ((wanted = columns.split(",").map((one) => one.trim().split("::")[0])), query),
      order: (column: string, how?: { ascending: boolean }) => ((rows = rows.sort((a, b) => String(a[column]).localeCompare(String(b[column]), "en", { numeric: true }) * (how?.ascending === false ? -1 : 1))), query),
      limit: (n: number) => ((rows = rows.slice(0, n)), query),
      eq: (c: string, v: unknown) => ((rows = rows.filter((row) => row[c] === v)), query),
      in: (c: string, v: unknown[]) => ((rows = rows.filter((row) => v.includes(row[c]))), query),
      neq: () => query, gte: () => query, lte: () => query, lt: () => query,
      range: (a: number, b: number) => ((ends = [a, b]), query),
      then: (done: (got: unknown) => unknown) => Promise.resolve(answer()).then(done),
      // no update, no upsert and no delete: the site has no such call, and one would fail the test
      insert: (row: Row) => {
        const added = (): { data: unknown; error: Refusal } => {
          if (missing) return { data: null, error: missing };
          if (db.refuse[table]) return { data: null, error: db.refuse[table]! };
          if (row.created_by !== db.user) return { data: null, error: { code: "42501", message: "row-level security" } };
          const all = (db.tables[table] ??= []);
          if (table === "kept_valuations" && all.some((one) => one.fingerprint === row.fingerprint)) return { data: null, error: { code: "23505", message: "kept_valuations_same_key" } };
          const whole = { ...(structuredClone(row) as Row), ...(table === "kept_valuations" ? { id: `00000000-0000-4000-8000-${String(all.length + 1).padStart(12, "0")}`, kept_on: db.day } : { id: all.length + 1 }) };
          all.push(whole);
          if (db.lost) throw new Error("the connection was lost after the row stood");
          return { data: whole, error: null };
        };
        return { select: () => ({ single: async () => added() }), then: (done: (got: unknown) => unknown, failed: (e: unknown) => unknown) => Promise.resolve().then(added).then(done, failed) };
      },
    };
    return query;
  };
  const rpc = async () => db.role;
  return { createClient: async () => ({ rpc, auth: { getUser: async () => ({ data: { user: { id: db.user } } }), getSession: async () => ({ data: { session: { access_token: `x.${Buffer.from(JSON.stringify({ sub: db.user })).toString("base64url")}.x` } } }) }, schema: () => ({ from, rpc }) }) };
});

import * as calculating from "@/app/api/companies/valuation/route";
import * as saving from "@/app/api/companies/valuation/excel/route";
import * as keeping from "@/app/api/companies/valuation/kept/route";
import settings from "@/api/_engine/valuation_inputs/settings.json";
import { SAMPLE } from "@/e2e/valuation-sample";
import { readLabValuation } from "@/lib/companies/lab-ask";
import { dayOfPress, fingerprintOf, MOST_BYTES } from "@/lib/companies/saved-load";
import { cleanName, FORM_VERSION, KEPT_WORDS, readKept, type Kept } from "@/lib/companies/saved-valuations";
import { LAB_PARTS } from "@/lib/companies/valuation";
import { EXCEL_LABEL, forPage, sign } from "@/lib/companies/valuation-service";

const LAB = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "valuation-lab-sample.json"), "utf8")) as { whole: Row };
const COMPANY = "00000000-0000-4000-8000-0000d0000001";
const HOST = "site.example.test";
const ENGINE = "0123456789abcdef";
const MINE = { base: { growth: "12" } }; // the sample's own question
const paper = (source_id: string, filed: string, more: Row = {}) => ({ company_id: COMPANY, source_id, form: "10-Q", kind: "quarterly", is_amendment: false, period_end: "2025-09-30", filed, link: "https://www.sec.gov/x", ...more });

let whole: Row;
let engine: string | null;
let calculated: number;
let down: boolean;
beforeEach(() => {
  Object.assign(db, {
    role: { data: "owner", error: null }, there: true, refuse: {}, lost: false, asked: [], cached: 0, day: "2026-03-02",
    tables: {
      company_list: [{ id: COMPANY, name: "Forge Works (invented)", ticker: "ZZFORG", kind: "ordinary", accounting_rules: "us_gaap", cik: "1" }],
      documents: [paper("0001-25-000009", "2025-11-03"), paper("0001-26-000002", "2026-02-10", { form: "10-K", kind: "annual", period_end: "2025-12-31" }), { ...paper("0009", "2026-02-27"), company_id: "another" }],
      valuation_inputs_current: [{ company_id: COMPANY, document: SAMPLE.ZZFORG.request.document }],
      price_basis_latest: [{ series_id: "ZZFORG", observation_date: "2026-02-27", raw_close: "195.20", split_ratio: "1" }],
      kept_valuations: [], kept_valuation_names: [],
    },
  });
  whole = structuredClone(LAB.whole);
  engine = ENGINE;
  calculated = 0;
  down = false;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-02T09:00:00Z") });
  vi.stubEnv("VERCEL_URL", HOST);
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "abcdef0123456789abcdef0123456789abcdef01");
  vi.stubEnv("VALUATION_BASE_KEY", "x".repeat(43));
  vi.stubEnv("VALUATION_COMPANIES", "ZZFORG");
  vi.stubGlobal("fetch", vi.fn(async () => {
    calculated += 1;
    return down ? new Response("no engine", { status: 503 }) : Response.json(whole, { headers: engine ? { "X-Valuation-Engine": engine } : {} });
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const call = (to: { POST: (request: Request) => Promise<Response> }, body: object, headers: Record<string, string> = {}) =>
  to.POST(new Request(`https://${HOST}/x`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }));
/** The print of what stands on the screen, as the lab gets it. */
const onScreen = async (mine: object = MINE) => (await call(calculating, { company: COMPANY, mine, lab: LAB_PARTS })).headers.get("x-valuation-print");
async function keep(more: Row = {}, headers?: Record<string, string>): Promise<{ status: number; said: Kept & { error?: string } }> {
  const mine = (more.mine as object | undefined) ?? MINE;
  const print = "print" in more ? more.print : await onScreen(mine);
  const got = await call(keeping, { company: COMPANY, mine, lab: LAB_PARTS, methods: ["dcf", "economic_profit"], ...more, print }, headers);
  return { status: got.status, said: (await got.json()) as Kept };
}
const rows = () => db.tables.kept_valuations;
const names = () => db.tables.kept_valuation_names;
const counts = () => [rows().length, names().length];

describe("what one \"Generate\" keeps (REQ-2846)", () => {
  it("one row with the whole result, the request, what stands beside, the versions, and the printed values", async () => {
    const { said } = await keep();
    expect(said).toEqual({ is: "kept", id: rows()[0].id, on: "2026-03-02", again: false, named: { is: "none" } });
    expect(counts()).toEqual([1, 0]);
    const [{ request, result, beside, fingerprint, ...row }] = rows();
    const { cases } = readLabValuation(forPage(LAB.whole));
    const plain = (of: "bear" | "base" | "bull") => cases![of].value!.text.replace(",", "");
    expect(row).toEqual({
      id: expect.any(String), kept_on: "2026-03-02", company_id: COMPANY, created_by: db.user, currency: "USD", price: "195.20", price_day: "2026-02-27",
      report_source_id: "0001-26-000002", report_filed: "2026-02-10", bear: plain("bear"), base: plain("base"), bull: plain("bull"),
      difference: cases!.base.difference!.text.replace("\u2212", "-").replace("+", ""), methods: ["dcf", "economic_profit"], depth: "calculation",
      form_version: FORM_VERSION, engine_version: ENGINE, rules_version: settings.version, site_version: "abcdef0123456789abcdef0123456789abcdef01",
    });
    expect(Number(row.base)).toBeGreaterThan(0);
    expect(fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(result).toEqual(LAB.whole);
    expect(request).toMatchObject({ document: SAMPLE.ZZFORG.request.document, values: MINE, market: { close: "195.20", close_day: "2026-02-27", risk_free: "4.31" }, settings: { searches: true, lab: LAB_PARTS } });
    expect(beside).toEqual({
      company: { name: "Forge Works (invented)", ticker: "ZZFORG" },
      report: { source_id: "0001-26-000002", form: "10-K", kind: "annual", is_amendment: false, period_end: "2025-12-31", filed: "2026-02-10", link: "https://www.sec.gov/x" },
      price: { value: "195.20", day: "2026-02-27", source: "the newest stored daily close, in US dollars" }, risk_free: { value: "4.31", day: "2026-02-27", series: "DGS10", source: expect.stringContaining("10-Year") },
      peers: { confirmed: false, names: [] }, not_handed: [],
    });
    expect(db.cached).toBe(0); // nothing of it stays between requests
  });
  it("a figure from the browser is not taken: only the server's own calculation is kept", async () => {
    await keep({ base: "999", result: { answer: 1 }, price: "1", value: "999" });
    expect(Number(rows()[0].base)).toBeLessThan(900);
    expect(rows()[0].price).toBe("195.20");
    expect(rows()[0].result).toEqual(LAB.whole);
  });
  it("the calculating route, which answers a slider, keeps nothing and reads no kept row", async () => {
    await onScreen();
    await onScreen({});
    expect(counts()).toEqual([0, 0]);
    expect(db.asked.filter((table) => table.startsWith("kept"))).toEqual([]);
  });
  it("Bear without a value is empty, and a value below zero keeps its sign", async () => {
    const answer = whole.answer as { cases: Record<string, { per_share_price_day: object | null; per_share_balance_day: object | null; difference: object | null }> };
    Object.assign(answer.cases.bear, { per_share_price_day: null, per_share_balance_day: null, difference: null });
    Object.assign(answer.cases.base, { per_share_price_day: { exact: "-1234.5", text: "\u22121,234.50" } });
    await keep();
    expect(rows()[0]).toMatchObject({ bear: null, base: "-1234.50" });
  });
  it("the report is the one filed last, on one day the higher number; an annual report whose figures are not read yet is not claimed", async () => {
    db.tables.documents.push(paper("0001-26-000011", "2026-02-20", { is_amendment: true, form: "10-Q/A" }), paper("0001-26-000012", "2026-02-20"), paper("0001-27-000001", "2027-02-10", { kind: "annual", form: "10-K", period_end: "2026-12-31" }));
    await keep();
    expect(rows()[0]).toMatchObject({ report_source_id: "0001-26-000012", report_filed: "2026-02-20" });
  });
  it("a quarterly report that is stored, but whose figures the valuation did not get, is not claimed", async () => {
    db.tables.documents.push(paper("0001-26-000050", "2026-05-02", { period_end: "2026-03-31" }));
    await keep();
    expect(rows()[0]).toMatchObject({ report_source_id: "0001-26-000002" });
    // once the stored inputs hold the count on its cover, it was read
    const document = SAMPLE.ZZFORG.request.document as { counts: { day: string; shares: string }[] };
    db.tables.valuation_inputs_current = [{ company_id: COMPANY, document: { ...document, counts: [...document.counts, { day: "2026-04-24", shares: "100" }] } }];
    await keep();
    expect(rows()[1]).toMatchObject({ report_source_id: "0001-26-000050" });
  });
});

describe("the same makes no second row (section 4j)", () => {
  it("pressed again, and pressed twice at one moment: one row, and its id", async () => {
    const [a, b] = await Promise.all([keep(), keep()]);
    const again = await keep();
    expect(rows()).toHaveLength(1);
    expect([a, b].map(({ said }) => said.is === "kept" && said.again).sort()).toEqual([false, true]);
    for (const { said } of [a, b, again]) expect(said).toMatchObject({ is: "kept", id: rows()[0].id });
    expect(again.said).toMatchObject({ again: true });
  });
  it.each<[string, () => unknown, Row?]>([
    ["a typed value", () => {}, { mine: { base: { growth: "13" } } }],
    ["the methods", () => {}, { methods: ["dcf"] }],
    ["the price", () => (db.tables.price_basis_latest[0].raw_close = "195.21")],
    ["the day of the price", () => (db.tables.price_basis_latest[0].observation_date = "2026-02-28")],
    ["a figure of the report", () => (db.tables.valuation_inputs_current = [{ company_id: COMPANY, document: { ...(SAMPLE.ZZFORG.request.document as object), cash_and_investments: "641" } }])],
    ["the day", () => vi.setSystemTime(new Date("2026-03-02T20:30:00Z"))], // 00:30 of the next day in Tbilisi
  ])("%s is another: a second row", async (_, change, more) => {
    await keep();
    change();
    expect((await keep(more)).said).toMatchObject({ is: "kept", again: false });
    expect(rows()).toHaveLength(2);
  });
  it("one day is one day of Tbilisi, also over midnight of London", async () => {
    vi.setSystemTime(new Date("2026-03-01T21:00:00Z")); // 01:00 on 2 March in Tbilisi, still 1 March by UTC
    await keep();
    vi.setSystemTime(new Date("2026-03-02T19:00:00Z")); // 23:00 on 2 March
    expect((await keep()).said).toMatchObject({ again: true });
    expect([dayOfPress(new Date("2026-03-01T20:00:00Z")), dayOfPress(new Date("2026-03-01T19:59:59Z"))]).toEqual(["2026-03-02", "2026-03-01"]);
  });
  it("the order of the fields and noughts that say nothing make no difference; the company and the rules do", () => {
    const one = { company: "a", methods: ["dcf", "peers"] as const, day: "2026-03-02", answer: { a: "1", b: "2" }, request: { document: { a: 1, b: [1, 2] }, market: { close: "1", today: "x" }, values: { base: { growth: "8.10" }, bull: { growth: "10" } } } };
    const print = fingerprintOf(one);
    expect(fingerprintOf({ ...one, methods: ["peers", "dcf"], request: { values: { bull: { growth: "10" }, base: { growth: "8.1" } }, market: { today: "y", close: "1" }, document: { b: [1, 2], a: 1 } } })).toBe(print);
    const others = [{ ...one, company: "b" }, { ...one, answer: { a: "1", b: "3" } }, { ...one, rules: 99 }, { ...one, request: { ...one.request, document: { a: 1, b: [2, 1] } } }, { ...one, request: { ...one.request, values: { base: { growth: "8.1" }, bull: { growth: "1" } } } }].map(fingerprintOf);
    expect(new Set([print, ...others]).size).toBe(6);
  });
  it("another version of the calculation on the same day: one row while its answer is the same, and a row of its own for another answer", async () => {
    await keep();
    engine = "f".repeat(16);
    expect((await keep()).said).toMatchObject({ again: true });
    expect(rows()).toHaveLength(1);
    whole = { ...whole, warnings: "another sentence" };
    expect((await keep({ name: "My case" })).said).toMatchObject({ is: "kept", again: false, id: rows()[1].id });
    expect((rows()[1].result as Row).warnings).toBe("another sentence"); // the name stands at what was on the screen
    expect(names()).toMatchObject([{ valuation_id: rows()[1].id }]);
  });
  it("one day of Tbilisi, but the answer counts its days by London's: what was on the screen is what is kept", async () => {
    vi.setSystemTime(new Date("2026-03-01T21:00:00Z"));
    whole = { ...whole, warnings: "the price is 1 day old" };
    await keep();
    vi.setSystemTime(new Date("2026-03-02T09:00:00Z"));
    whole = { ...whole, warnings: "the price is 2 days old" };
    expect((await keep()).said).toMatchObject({ again: false });
    expect(rows().map((row) => (row.result as Row).warnings)).toEqual(["the price is 1 day old", "the price is 2 days old"]);
  });
});

describe("\"Save my case\" (REQ-2856)", () => {
  it("keeps what is on the screen under its name, a row for each", async () => {
    expect((await keep({ name: "  My   case " })).said).toMatchObject({ is: "kept", again: false, named: { is: "added", name: "My case" } });
    expect(names()).toEqual([{ id: 1, valuation_id: rows()[0].id, created_by: db.user, name: "My case" }]);
  });
  it("what is kept already gets the name and no second result; the same name again adds nothing", async () => {
    await keep();
    expect((await keep({ name: "Mine" })).said).toMatchObject({ again: true, named: { is: "added" } });
    await keep({ name: "Mine" });
    expect(counts()).toEqual([1, 1]);
    await keep({ name: "Another" });
    expect([counts(), names().map(({ name }) => name)]).toEqual([[1, 2], ["Mine", "Another"]]);
  });
  it.each([[""], ["   "], ["x".repeat(61)], ["two\nlines"], ["turned \u202e round"], [7], [null]])("the name %j is refused, and nothing is calculated or kept", async (name) => {
    const print = await onScreen();
    calculated = 0;
    expect(await keep({ name, print })).toMatchObject({ status: 400, said: { error: KEPT_WORDS.badName } });
    expect([calculated, ...counts()]).toEqual([0, 0, 0]);
  });
  it("a name is plain text: markup stays the letters it is", () => expect(cleanName("<b>1 & 2</b>")).toBe("<b>1 & 2</b>"));
  it("the result was kept and the name was not: the answer says exactly that, and pressed again the name alone is added", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.refuse.kept_valuation_names = { code: "08006", message: "secret text of the database" };
    const { said } = await keep({ name: "Mine" });
    expect(said).toMatchObject({ is: "kept", again: false, named: { is: "failed", why: "the database did not answer" } });
    expect(counts()).toEqual([1, 0]);
    expect(KEPT_WORDS.lines(said as never).map(({ text }) => text)).toEqual(["Kept on Mar 2, 2026.", "The valuation is kept, but not its name: the database did not answer. \u201cSave my case\u201d tries the name again."]);
    db.refuse = {};
    await keep({ name: "Mine" });
    expect(counts()).toEqual([1, 1]);
  });
});

describe("nothing is kept", () => {
  it.each<[string, () => unknown, number, string]>([
    ["the calculation breaks off", () => (down = true), 502, "the calculation did not answer"],
    ["its answer does not fit the form", () => delete (whole as { answer?: object }).answer, 502, "the answer was not in the expected form"],
    ["the stored inputs are not there", () => (db.tables.valuation_inputs_current = []), 409, "the inputs of this company are not ready yet"],
  ])("when %s", async (_, make, status, error) => {
    const print = await onScreen();
    make();
    expect(await keep({ print, name: "Mine" })).toMatchObject({ status, said: { error } });
    expect(counts()).toEqual([0, 0]);
  });
  it("when the engine refuses: no value of Base, no row and no name", async () => {
    for (const [name, one] of Object.entries((whole.answer as { cases: Record<string, object> }).cases)) if (name === "base") Object.assign(one, { per_share_price_day: null, per_share_balance_day: null, difference: null });
    expect((await keep({ name: "Mine" })).said).toEqual({ is: "not kept", why: "Base has no value" });
    expect(counts()).toEqual([0, 0]);
  });
  it("when what is stored has changed since the screen: the server's figures would be others", async () => {
    const print = await onScreen();
    whole = { ...whole, price_day: "another day" };
    expect((await keep({ print })).said).toMatchObject({ is: "not kept", why: expect.stringContaining("comes out differently now") });
    expect(counts()).toEqual([0, 0]);
  });
  it("when the calculation names no version, or no report is stored", async () => {
    engine = null;
    expect((await keep()).said).toMatchObject({ is: "not kept", why: "the calculation did not name its version" });
    engine = ENGINE;
    db.tables.documents = [];
    expect((await keep()).said).toMatchObject({ is: "not kept", why: expect.stringContaining("no report") });
    expect(counts()).toEqual([0, 0]);
  });
  it.each<[string, string, string]>([
    ["23514", "violates check constraint \"kept_valuations_size_check\"", "it is larger than one kept valuation may be (5 million bytes)"],
    ["53100", "could not extend file", "the database has no room left or takes nothing new at the moment"],
    ["42501", "permission denied for secret_thing", "the database lets only the site's owner keep one"],
    ["23502", "null value in secret_thing", "the database did not take one of its values"],
  ])("when the database refuses with %s: a plain reason, its own text neither in the answer nor in the log", async (code, message, why) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.refuse.kept_valuations = { code, message };
    const { said } = await keep({ name: "My secret_thing" });
    expect(said).toEqual({ is: "not kept", why });
    expect(log.mock.calls).toEqual([[`kept valuations: a valuation could not be kept (${code})`]]);
    expect(counts()).toEqual([0, 0]);
  });
  it("a row above the limit is not even sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    whole = { ...whole, filler: "x".repeat(MOST_BYTES) };
    expect((await keep()).said).toMatchObject({ is: "not kept", why: expect.stringContaining("5 million bytes") });
    expect(counts()).toEqual([0, 0]);
  });
  it("the connection is lost after the writing: the answer claims neither, and the same press finds the row", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.lost = true;
    expect((await keep()).said).toEqual({ is: "unknown" });
    db.lost = false;
    expect((await keep()).said).toMatchObject({ is: "kept", again: true });
    expect(rows()).toHaveLength(1);
  });
});

describe("the tables are not there, as on the live site today", () => {
  it("the answer is \"off\", before anything is calculated, and nothing is counted as a fault", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const print = await onScreen();
    expect(print).toMatch(/^[0-9a-f]{64}$/); // the lab itself works as before
    db.there = false;
    calculated = 0;
    expect((await keep({ print })).said).toEqual({ is: "off" });
    expect([calculated, log.mock.calls.length]).toEqual([0, 0]);
  });
});

describe("who may (REQ-2801)", () => {
  it.each<[string, () => unknown, Record<string, string>?]>([
    ["a viewer", () => (db.role = { data: "viewer", error: null })],
    ["nobody signed in", () => (db.role = { data: null, error: null })],
    ["a role that could not be read", () => (db.role = { data: "owner", error: {} })],
    ["another site's page", () => {}, { "sec-fetch-site": "cross-site" }],
  ])("%s: not found; nothing read, calculated or kept", async (_, make, headers) => {
    make();
    expect(await keep({ print: "0".repeat(64) }, headers)).toMatchObject({ status: 404, said: { error: "Not found." } });
    expect([db.asked, calculated, ...counts()]).toEqual([[], 0, 0, 0]);
  });
  it("no print of what is on the screen: refused, nothing calculated or kept", async () => {
    for (const print of [null, "x", 7]) expect((await keep({ print })).status).toBe(400);
    expect([calculated, ...counts()]).toEqual([0, 0, 0]);
  });
  it("another method is not found", async () => {
    for (const method of ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"] as const) expect((await keeping[method]()).status).toBe(404);
  });
  it.each<[string, Row]>([
    ["no method", { methods: [] }], ["a method that is none", { methods: ["dcf", "magic"] }], ["one method twice", { methods: ["dcf", "dcf"] }], ["methods that are no list", { methods: "dcf" }],
    ["a part of the lab only", { lab: ["views"] }], ["a value that is no number", { mine: { base: { growth: "1; drop" } } }], ["no company", { company: "x" }],
  ])("%s: refused before anything is read", async (_, more) => {
    expect((await keep({ print: "0".repeat(64), ...more })).status).toBe(400);
    expect([db.asked, ...counts()]).toEqual([[], 0, 0]);
  });
});

describe("the form and its kept sample", () => {
  const fileOf = (form: number) => path.join(import.meta.dirname, "fixtures", `kept-valuation-form-${form}.json`);
  /** The names of every field, at every depth; the rows of a list count as one. */
  const fields = (raw: unknown, at = ""): string[] =>
    Array.isArray(raw) ? [...new Set(raw.flatMap((one) => fields(one, `${at}[]`)))]
    : typeof raw === "object" && raw !== null ? Object.entries(raw).flatMap(([key, one]) => [`${at}.${key}`, ...fields(one, `${at}.${key}`)]) : [];

  it("the row of today has exactly the fields of the kept sample: a field more, less or renamed needs a new form", async () => {
    await keep({ name: "Sample" });
    const [row] = rows();
    if (process.env.WRITE_KEPT_SAMPLE) writeFileSync(fileOf(FORM_VERSION), `${JSON.stringify({ note: "An INVENTED company; a kept row as tests/companies-kept-valuations.test.ts writes it with WRITE_KEPT_SAMPLE=1. Never typed.", row })}\n`);
    const kept = (JSON.parse(readFileSync(fileOf(FORM_VERSION), "utf8")) as { row: Row }).row;
    for (const part of ["request", "result", "beside"]) expect([...new Set(fields(row[part]))].sort(), part).toEqual([...new Set(fields(kept[part]))].sort());
    expect(Object.keys(row).sort()).toEqual(Object.keys(kept).sort());
  });
  it("every form that was ever kept has its sample, and today's site reads it whole", () => {
    for (let form = 1; form <= FORM_VERSION; form += 1) expect(existsSync(fileOf(form)), `form ${form}`).toBe(true);
    for (const file of readdirSync(path.join(import.meta.dirname, "fixtures")).filter((name) => name.startsWith("kept-valuation-form-"))) {
      const { row } = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", file), "utf8")) as { row: { form_version: number; result: unknown; base: string } };
      const read = readKept(row, forPage);
      expect(read.cases!.base.value!.text.replace(",", "")).toBe(row.base);
      expect(read.lab!.parts).toEqual(LAB_PARTS);
      expect(read.lab!.views!.football_field.length).toBeGreaterThan(0);
    }
    expect(() => readKept({ form_version: FORM_VERSION + 1, result: {} }, forPage)).toThrow(/no reader/);
  });
});

describe("\"Save as Excel\" (the owner's order of 2027-01-02)", () => {
  const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  /** The part of the site that makes the file stands in here: what it was sent is what the file is made of. */
  let made: { url: string; headers: Record<string, string>; body: { company: string; request: Row; kept: { on: string; result: Row; versions: Row } | null } }[];
  let answer: () => Response;
  beforeEach(() => {
    made = [];
    answer = () => new Response("PK file", { headers: { "Content-Type": XLSX, "X-Valuation-File": "Forge-Works-invented-valuation-2026-03-02.xlsx" } });
    const calculation = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      if (!String(url).endsWith("/api/excel_service")) return calculation(url, init);
      made.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
      return answer();
    }));
  });
  const excel = async (body: object, headers?: Record<string, string>) => {
    const got = await call(saving, { company: COMPANY, mine: {}, ...body }, headers);
    return { status: got.status, kind: got.headers.get("content-type"), name: got.headers.get("content-disposition"), cache: got.headers.get("cache-control"), text: await got.text() };
  };

  it("what stands on the screen: calculated once more, and the file is made of that very request", async () => {
    const print = await onScreen();
    expect(await excel({ mine: MINE, lab: LAB_PARTS, print })).toEqual({ status: 200, kind: XLSX, name: 'attachment; filename="Forge-Works-invented-valuation-2026-03-02.xlsx"', cache: "no-store", text: "PK file" });
    expect(made).toHaveLength(1);
    expect(made[0].url).toBe(`https://${HOST}/api/excel_service`);
    const [time, body, letters] = [made[0].headers["x-valuation-time"], JSON.stringify(made[0].body), "x".repeat(43)];
    expect(made[0].headers["x-valuation-signature"]).toBe(sign(letters, time, body, EXCEL_LABEL));
    expect(made[0].headers["x-valuation-signature"]).not.toBe(sign(letters, time, body)); // the calculation beside it refuses this request
    expect(made[0].body).toMatchObject({ company: "Forge Works (invented)", kept: null, request: { values: MINE, market: { close: "195.20", close_day: "2026-02-27" }, document: SAMPLE.ZZFORG.request.document } });
    expect(counts()).toEqual([0, 0]); // nothing is kept by it
  });
  it("a screen whose figures come out differently now gets no file, and is told so", async () => {
    const print = await onScreen();
    (whole.answer as Row).other = 1;
    expect(await excel({ mine: MINE, lab: LAB_PARTS, print })).toMatchObject({ status: 409, text: expect.stringContaining("comes out differently now") });
    expect(await excel({ mine: MINE, lab: LAB_PARTS })).toMatchObject({ status: 400 });
    expect(made).toEqual([]);
  });
  it("a kept one is made from its row alone: the request, the price, the day and the figures of then, whatever is stored today", async () => {
    await keep();
    const [row] = rows();
    db.day = "2026-06-01";
    db.tables.price_basis_latest = [{ series_id: "ZZFORG", observation_date: "2026-05-29", raw_close: "999.99", split_ratio: "1" }];
    db.tables.valuation_inputs_current = [];
    db.tables.company_list = [{ ...db.tables.company_list[0], name: "Renamed" }];
    const before = calculated;
    db.asked = [];
    expect(await excel({ kept: row.id })).toMatchObject({ status: 200, text: "PK file" });
    expect(calculated).toBe(before); // the site asks for no calculation of today
    expect(db.asked).toEqual(["kept_valuations"]);
    const { body } = made[0];
    expect(body.request).toEqual(row.request);
    expect(JSON.stringify(body)).not.toContain("999.99");
    expect([body.company, body.kept!.on]).toEqual(["Forge Works (invented)", "2026-03-02"]);
    expect(body.kept!.versions).toEqual({ engine: row.engine_version, rules: row.rules_version }); // by these the file says why today differs
    const { answer: then, lab } = row.result as { answer: { cases: Record<string, Row> }; lab: { views: Row } };
    expect(body.kept!.result).toEqual({
      answer: { cases: Object.fromEntries(["bear", "base", "bull"].map((one) => [one, { per_share_price_day: then.cases[one].per_share_price_day }])) },
      lab: { views: { football_field: lab.views.football_field } },
    });
  });
  it("a valuation kept in an earlier form still gives its file", async () => {
    await keep();
    rows()[0].form_version = 1;
    expect((await excel({ kept: rows()[0].id })).status).toBe(200);
    expect(made).toHaveLength(1);
  });
  it("a number that is none, of nothing, of another company or of a form not known: no file", async () => {
    await keep();
    const { id } = rows()[0] as { id: string };
    expect((await excel({ kept: "1 or 1=1" })).status).toBe(400);
    expect((await excel({ kept: "00000000-0000-4000-8000-00000000ffff" })).status).toBe(404);
    expect((await excel({ kept: id, company: "00000000-0000-4000-8000-0000d0000002" })).status).toBe(404);
    rows()[0].form_version = FORM_VERSION + 1;
    expect((await excel({ kept: id })).status).toBe(404);
    expect(made).toEqual([]);
  });
  it("nobody but the owner, and no page elsewhere, is told even that the way is there", async () => {
    await keep();
    const body = { kept: rows()[0].id };
    expect((await excel(body, { "Sec-Fetch-Site": "cross-site" })).status).toBe(404);
    for (const role of ["viewer", null]) {
      db.role = { data: role, error: null };
      expect(await excel(body)).toMatchObject({ status: 404, text: JSON.stringify({ error: "Not found." }) });
    }
    expect([made, saving.GET().status]).toEqual([[], 404]);
  });
  it("says in words why there is no file, and hands no name on that is not of plain letters", async () => {
    const print = await onScreen();
    const ask = () => excel({ mine: MINE, lab: LAB_PARTS, print });
    answer = () => new Response("the Excel file cannot carry years typed one by one", { status: 422 });
    expect(await ask()).toMatchObject({ status: 502, text: JSON.stringify({ error: "the Excel file cannot carry years typed one by one" }) });
    for (const wrong of [() => new Response("no engine", { status: 503 }), () => new Response("x", { headers: { "X-Valuation-File": 'a"; b.xlsx' } }), () => { throw new TypeError("network"); }]) {
      answer = wrong;
      expect(await ask()).toMatchObject({ status: 502, text: JSON.stringify({ error: "the part of the site that makes the file did not answer" }) });
    }
  });
});
