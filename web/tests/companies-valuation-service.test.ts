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
        const wanted: ((row: Record<string, unknown>) => boolean)[] = [];
        const found = () => {
          const rows = db.tables[table]?.filter((row) => wanted.every((fits) => fits(row as Record<string, unknown>)));
          return rows ? { data: rows, error: null, count: rows.length } : { data: null, error: { message: "down" }, count: null };
        };
        const query = {
          select: (columns: string) => (db.asked.push(`${schema}.${table}: ${columns}`), query),
          eq: (column: string, value: unknown) => (wanted.push((row) => row[column] === value), query),
          neq: (column: string, value: unknown) => (wanted.push((row) => String(row[column]) !== String(value)), query),
          in: (column: string, values: unknown[]) => (wanted.push((row) => values.includes(row[column])), query),
          gte: (column: string, value: string) => (wanted.push((row) => String(row[column]) >= value), query),
          lte: (column: string, value: string) => (wanted.push((row) => String(row[column]) <= value), query),
          lt: (column: string, value: string) => (wanted.push((row) => String(row[column]) < value), query),
          order: () => query,
          limit: () => query,
          range: async () => found(),
          then: (done: (answer: ReturnType<typeof found>) => unknown) => Promise.resolve(found()).then(done), // a read that is awaited as it stands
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
import { EXCEL_LABEL, hasBlock, isCalculation, LONGEST_BODY, otherCookies, ownOrigin, sign } from "@/lib/companies/valuation-service";
import { lastCount, storedInputs, toldApart } from "@/lib/companies/valuation-inputs";

const VECTOR = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "valuation-signature.json"), "utf8")) as { letter: string; times: number; time: string; body: string; signature: string; excel_signature: string };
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
    // the closes and the peers could not be read here (no such tables in this test): they go on as "not handed", and the valuation is whole
    expect(asked).toEqual({ document, market: { ...market, today: new Date().toISOString().slice(0, 10) }, prices: null, peers: null, own: null, settings: { searches: true }, values: { base: { growth: "12" } } });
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
    expect(Object.keys(asked).sort()).toEqual(["document", "market", "own", "peers", "prices", "settings", "values"]);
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
    expect(new Set(db.asked)).toEqual(new Set(["companies.valuation_inputs_current: document", "companies.measures_current: close_day, close_price::text", "series: DGS10", "core.series: id, currency",
      "markets.price_basis_latest: series_id, observation_date, raw_close::text, split_ratio::text", "companies.company_list: id, cik, name, ticker, kind, accounting_rules", "companies.measures_current: measure_id, fiscal_year, period_start, period_end, value::text, segment",
      "companies.quarters_current: company_id, kind, item_id, basis, quarter_start, quarter_end, value::text, close_day, close_price::text, notes"]));
  });
  describe("what is stored already goes to the football field (the owner, 2026-12-31)", () => {
    const [P1, P2, BANK] = ["00000000-0000-4000-8000-0000d0000002", "00000000-0000-4000-8000-0000d0000003", "00000000-0000-4000-8000-0000d0000004"];
    const quarter = (company_id: string, kind: string, item_id: string, quarter_end: string, more: object = {}) =>
      ({ company_id, kind, item_id, basis: kind === "line" ? "quarter" : "at the quarter's end", quarter_start: `${quarter_end.slice(0, 5)}10-01`, quarter_end, value: "1000000", close_day: null, close_price: null, ...more });
    const handedBody = async () => {
      expect((await press()).status).toBe(200); // every request carries them, the lab's and the block's alike
      return JSON.parse(sent[sent.length - 1].body) as { own: { years: object[]; closes: string[][]; splits: string[][]; quarters: { item: string }[] } | null; prices: { closes: string[][] } | null; peers: { confirmed: boolean; own: { item: string }[]; peers: { name: string; quarters: object[] | null; closes: string[][] }[] } | null };
    };
    beforeEach(() => {
      Object.assign(db.tables, {
        price_basis_latest: [
          { series_id: "ZZFORG", observation_date: "2025-02-10", raw_close: "90.0000", split_ratio: "1" }, // before the 53 weeks: not read
          { series_id: "ZZFORG", observation_date: "2025-03-03", raw_close: "150.0000", split_ratio: "1" }, { series_id: "ZZFORG", observation_date: "2026-02-27", raw_close: "195.2000", split_ratio: "1" },
          { series_id: "ZZFORG", observation_date: "2026-03-02", raw_close: "200.0000", split_ratio: "1" }, // newer than the close the measures were made with: the price
          { series_id: "PONE", observation_date: "2026-02-20", raw_close: "50.0000", split_ratio: "1" }, { series_id: "PONE", observation_date: "2026-02-27", raw_close: "55.0000", split_ratio: "1" },
          { series_id: "OTHER", observation_date: "2026-02-27", raw_close: "1.0000", split_ratio: "1" },
        ],
        company_list: [
          { id: COMPANY, cik: "1", name: "Forge", ticker: "ZZFORG", kind: "ordinary", accounting_rules: "us_gaap" }, { id: P1, cik: "11", name: "Peer One", ticker: "PONE", kind: "ordinary", accounting_rules: "us_gaap" },
          { id: P2, cik: "12", name: "Peer Two", ticker: "PTWO", kind: "ordinary", accounting_rules: "us_gaap" }, { id: BANK, cik: "13", name: "A Bank", ticker: "BNK", kind: "financial", accounting_rules: "us_gaap" },
        ],
        peers_current: [],
        peer_proposals_current: [{ company_id: COMPANY, place: 1, peer_cik: "12", ticker: "PTWO", name: "Peer Two", evidence: "named", weak: false, reason: "r", quote: null, link: null },
          { company_id: COMPANY, place: 2, peer_cik: "99", ticker: "PROP", name: "Only Proposed", evidence: "named", weak: false, reason: "r", quote: null, link: null }],
        peer_choices_current: [
          { company_id: COMPANY, peer_cik: "11", choice: "confirmed", created_at: "2026-01-02" }, { company_id: COMPANY, peer_cik: "12", choice: "added", created_at: "2026-01-03" },
          { company_id: COMPANY, peer_cik: "13", choice: "confirmed", created_at: "2026-01-04" }, { company_id: COMPANY, peer_cik: "77", choice: "added", created_at: "2026-01-05" },
          { company_id: COMPANY, peer_cik: "55", choice: "removed", created_at: "2026-01-06" }, { company_id: "another", peer_cik: "56", choice: "confirmed", created_at: "2026-01-06" },
        ],
        peer_choices: [{ company_id: COMPANY, peer_cik: "11", choice: "confirmed" }],
        listings_current: [],
        quarters_current: [
          quarter(COMPANY, "line", "revenue", "2025-12-31"), quarter(COMPANY, "line", "revenue", "2025-12-31", { basis: "last twelve months" }), quarter(COMPANY, "measure", "revenue", "2025-12-31"),
          quarter(COMPANY, "line", "net_income", "2023-06-30"), // older than the quarters read
          quarter(P1, "line", "operating_income", "2025-12-31", { value: null }), quarter(P1, "measure", "market_value", "2025-12-31", { close_day: "2026-02-20", close_price: "50.0000" }),
          quarter(P2, "measure", "enterprise_value", "2025-12-31", { close_day: "2026-02-27", close_price: "20.0000" }), quarter("another", "line", "revenue", "2025-12-31"),
          quarter(P1, "line", "goodwill", "2025-12-31"),
        ],
      });
    });
    it("the company's own closes of 52 weeks, as quoted, and no other day", async () => {
      expect((await handedBody()).prices).toEqual({ closes: [["2025-03-03", "150.0000", "1"], ["2026-02-27", "195.2000", "1"], ["2026-03-02", "200.0000", "1"]] });
    });
    const market = async () => {
      expect((await press()).status).toBe(200);
      const { close, close_day } = (JSON.parse(sent[sent.length - 1].body) as { market: Record<string, string | null> }).market;
      return [close, close_day];
    };
    const basis = (observation_date: string, raw_close: string, split_ratio = "1") => ({ series_id: "ZZFORG", observation_date, raw_close, split_ratio });
    it("the price is the newest stored close of the ticker with its day, not the close the measures were made with (D-783)", async () => {
      // the measures were last made with 195.20 of 27 February; a close of 2 March is stored since
      expect(await market()).toEqual(["200.0000", "2026-03-02"]);
    });
    it("no stored close of the ticker: no price, whatever an old measure carries", async () => {
      db.tables.price_basis_latest = (db.tables.price_basis_latest as { series_id: string }[]).filter((row) => row.series_id !== "ZZFORG");
      expect(await market()).toEqual([null, null]);
    });
    it("the answer says that a price comes only where none is there and the daily update can bring one", async () => {
      const comes = async () => ((await (await press()).json()) as { price_comes?: boolean }).price_comes;
      expect(await comes()).toBeUndefined(); // there is a price
      db.tables.price_basis_latest = [];
      db.tables.series = [{ id: "ZZFORG", currency: "USD" }];
      expect(await comes()).toBe(true); // a series in dollars, as the registry says
      db.tables.series = [{ id: "ZZFORG", currency: null }];
      expect(await comes()).toBe(true); // or one whose currency is not told
      db.tables.series = [];
      expect(await comes()).toBeUndefined(); // the registry holds no such series: no ground for the promise
      db.tables.series = [{ id: "ZZFORG", currency: "EUR" }];
      expect(await comes()).toBeUndefined(); // closes in another currency are never taken
      db.tables.series = [];
      db.tables.valuation_inputs_current = [{ company_id: COMPANY, document: { ...(SAMPLE.ZZFORG.request.document as object), ticker: null } }];
      expect(await comes()).toBeUndefined(); // no ticker: no series of closes
    });
    it("a split after the document's last count of shares: the last close before it, with its own day", async () => {
      // the document's newest count is of 30 January 2026; two shares for one on 2 March
      db.tables.price_basis_latest = [basis("2026-02-27", "195.2000"), basis("2026-03-02", "100.0000", "2"), basis("2026-03-03", "101.0000")];
      expect(await market()).toEqual(["195.2000", "2026-02-27"]);
    });
    it("a document that names no day of a count (its market value is then made with the fiscal year's average count): a split after the year's end still gives the close before it", async () => {
      // the state of a company read before a close was stored: no cover count, no dated counts; the newest fiscal year ends on 31 December 2025
      const { document } = SAMPLE.ZZFORG.request as { document: Record<string, unknown> };
      db.tables.valuation_inputs_current = [{ company_id: COMPANY, document: { ...document, cover_shares: null, cover_day: null, counts: [] } }];
      db.tables.price_basis_latest = [basis("2026-02-27", "195.2000"), basis("2026-03-02", "100.0000", "2"), basis("2026-03-03", "101.0000")];
      expect(lastCount({ ...document, cover_day: null, counts: [] })).toBe("2025-12-31");
      expect(await market()).toEqual(["195.2000", "2026-02-27"]);
    });
    describe("the average of a year is in the shares of the day its report was filed (the review of cd9b8eb6, C3)", () => {
      // no count of a day in the document; the newest fiscal year ends on 31 December 2025; four shares for one on 20 January 2026
      const { document } = SAMPLE.ZZFORG.request as { document: Record<string, unknown> };
      const average = (document_id: string, period_start: string | null, more: object = {}) => ({ id: `${document_id}-${period_start}`, company_id: COMPANY, document_id, line_id: "weighted_shares_diluted", segment: null, period_start, period_end: "2025-12-31", value: "100000000", confirmed: null, ...more });
      const split = [basis("2026-01-16", "780.8000"), basis("2026-01-20", "195.0000", "4"), basis("2026-02-27", "195.2000")];
      beforeEach(() => {
        db.tables.valuation_inputs_current = [{ company_id: COMPANY, document: { ...document, cover_shares: null, cover_day: null, counts: [] } }];
        db.tables.price_basis_latest = split;
        db.tables.documents = [{ id: "annual", filed: "2026-02-05", is_amendment: false }, { id: "early", filed: "2026-01-15", is_amendment: false }, { id: "late", filed: "2026-03-10", is_amendment: false }];
        db.tables.figures_current = [average("annual", "2025-01-01")];
      });
      it("a split between the year's end and the filing: the average is of after it, so the newest close meets it, not the last close before the split", async () => {
        expect(await market()).toEqual(["195.2000", "2026-02-27"]); // dated at the year's end it was 780.80 of 16 January: four times the market value
      });
      it("a split after the filing: the last close before it, as for any count", async () => {
        db.tables.price_basis_latest = [...split, basis("2026-03-02", "97.6000", "2"), basis("2026-03-03", "98.0000")];
        expect(await market()).toEqual(["195.2000", "2026-02-27"]);
      });
      it("the report was filed before the split: its average is of before it, and so is the close", async () => {
        db.tables.figures_current = [average("early", "2025-01-01")];
        expect(await market()).toEqual(["780.8000", "2026-01-16"]);
      });
      it("the newest filing's word counts, as stage 1 chooses it: a later report that repeats the year dates the average", async () => {
        db.tables.price_basis_latest = [...split, basis("2026-03-02", "97.6000", "2"), basis("2026-03-12", "98.0000")];
        db.tables.figures_current = [average("annual", "2025-01-01"), average("late", "2025-01-01")];
        expect(await market()).toEqual(["98.0000", "2026-03-12"]); // filed on 10 March, after both splits
      });
      it("only the year's own average dates it: not a quarter's, a segment's, another company's, an unconfirmed upload or a row whose report is not found", async () => {
        db.tables.figures_current = [average("late", "2025-10-01"), average("late", "2025-01-01", { segment: "Cloud" }), average("late", "2025-01-01", { company_id: "another" }),
          average("late", "2025-01-01", { confirmed: false }), average("gone", "2025-01-01"), average("late", null)];
        expect(await market()).toEqual(["780.8000", "2026-01-16"]); // nothing dates it: the year's end stands, as before
        db.tables.figures_current = null; // the figures cannot be read: the year's end stands too
        expect(await market()).toEqual(["780.8000", "2026-01-16"]);
      });
      it("a document with a count of a day is dated by that count, whatever the average's report says", async () => {
        db.tables.valuation_inputs_current = [{ company_id: COMPANY, document }];
        db.tables.price_basis_latest = [basis("2026-02-27", "195.2000"), basis("2026-03-02", "100.0000", "2"), basis("2026-03-03", "101.0000")];
        db.tables.figures_current = [average("late", "2025-01-01")];
        expect(await market()).toEqual(["195.2000", "2026-02-27"]); // the count of 30 January 2026: the split of 2 March lies after it
      });
    });
    it("a document with no count and no year names no day", () => {
      for (const none of [null, {}, { years: [] }, { years: [{ end: 5 }], counts: [{ day: "soon" }] }]) expect(lastCount(none)).toBeNull();
    });
    it("the daily closes cannot be read: the close the stored measures were made with stands", async () => {
      db.tables.price_basis_latest = null;
      expect(await market()).toEqual(["195.20", "2026-02-27"]);
    });
    it("the company's own five fiscal years: the yearly measures, the closes of the week up to each year end, the splits, the quarters", async () => {
      const year = (measure_id: string, fiscal_year: number, more: object = {}) => ({ company_id: COMPANY, basis: "fiscal year", measure_id, fiscal_year, period_end: `${fiscal_year}-12-31`, value: "5000000", segment: null, close_day: null, close_price: null, ...more });
      db.tables.measures_current = [
        ...db.tables.measures_current!, ...[2020, 2021, 2022, 2023, 2024, 2025].map((at) => year("ebitda", at)), year("enterprise_value", 2025), year("ebitda", 2025, { segment: "Cloud" }),
        year("ebitda", 2025, { basis: "last twelve months" }), year("net_debt", 2025), year("ebitda", 2025, { company_id: "another" }), year("revenue_shown", 2024, { value: null }),
      ];
      const basis = (observation_date: string, raw_close: string, split_ratio = "1") => ({ series_id: "ZZFORG", observation_date, raw_close, split_ratio });
      (db.tables.price_basis_latest as object[]).push(basis("2021-12-23", "1.0000"), basis("2021-12-24", "2.0000"), basis("2021-12-31", "3.0000"), basis("2022-01-03", "4.0000"), basis("2023-01-10", "5.0000", "4"),
        basis("2021-01-05", "6.0000", "2"), basis("2024-12-31", "7.0000"));
      const { own } = await handedBody();
      expect(own?.years).toHaveLength(8); // five years of EBITDA, the enterprise value, net debt and the empty revenue; not 2020, no segment, no other basis or company
      expect(own?.years).toContainEqual({ measure: "net_debt", fiscal_year: 2025, period_end: "2025-12-31", value: "5000000" }); // the year's bridge where stage 1 has no count (D-791)
      expect(own?.years).toContainEqual({ measure: "revenue_shown", fiscal_year: 2024, period_end: "2024-12-31", value: null });
      expect(own?.years).not.toContainEqual(expect.objectContaining({ fiscal_year: 2020 }));
      expect(own?.closes).toEqual([["2021-12-24", "2.0000", "1"], ["2021-12-31", "3.0000", "1"], ["2024-12-31", "7.0000", "1"]]); // the week up to each year end, and no other day
      expect(own?.splits).toEqual([["2023-01-10", "4"]]); // not the one long before the oldest year
      expect(own?.quarters.map(({ item }) => item)).toEqual(["revenue"]);
    });
    it("the diluted average of each year with the filing day of the newest report that gives it, and the lines stage 1 adds to net debt (D-791)", async () => {
      const year = (measure_id: string, fiscal_year: number) => ({ company_id: COMPANY, basis: "fiscal year", measure_id, fiscal_year, period_start: `${fiscal_year}-01-01`, period_end: `${fiscal_year}-12-31`, value: "5000000", segment: null, close_day: null, close_price: null });
      db.tables.measures_current = [...db.tables.measures_current!, year("ebitda", 2024), year("ebitda", 2025), year("net_debt", 2025)];
      const figure = (line_id: string, document_id: string, period_start: string | null, period_end: string, value: string, more: object = {}) => ({ company_id: COMPANY, line_id, document_id, period_start, period_end, value, segment: null, confirmed: null, ...more });
      const AVERAGE = "weighted_shares_diluted";
      Object.assign(db.tables, {
        documents: [{ id: "first", filed: "2025-02-01", is_amendment: false }, { id: "newest", filed: "2026-02-03", is_amendment: false }, { id: "amended", filed: "2026-02-03", is_amendment: true },
          { id: "quarter", filed: "2025-10-30", is_amendment: false }, { id: "upload", filed: "2026-06-01", is_amendment: false }],
        figures_current: [
          figure(AVERAGE, "first", "2024-01-01", "2024-12-31", "100000000"), figure(AVERAGE, "newest", "2024-01-01", "2024-12-31", "400000000"), // restated after a split: the newest filing's word
          figure(AVERAGE, "newest", "2024-10-01", "2024-12-31", "402000000"), // of the last quarter, not of the year
          figure(AVERAGE, "newest", "2025-01-01", "2025-12-31", "410000000"), figure(AVERAGE, "amended", "2025-01-01", "2025-12-31", "411000000"), // of one day, the amendment is the newer word
          figure(AVERAGE, "upload", "2025-01-01", "2025-12-31", "999", { confirmed: false }), // an uploaded file he has not confirmed
          figure(AVERAGE, "newest", "2025-01-01", "2025-12-31", "5", { segment: "Cloud" }), figure(AVERAGE, "newest", "2025-01-01", "2025-12-31", "6", { company_id: "another" }),
          figure(AVERAGE, "gone", "2025-01-01", "2025-12-31", "7"), // its report is not among the documents: no filing day, so not taken
          figure("preferred_shares", "quarter", null, "2025-12-31", "8000000"), figure("preferred_shares", "newest", null, "2025-12-31", "7000000"),
          figure("non_controlling_interests", "first", null, "2024-12-31", "3000000"), figure("redeemable_interests", "newest", "2025-01-01", "2025-12-31", "9"), // a balance is of a day
          figure("non_controlling_interests", "first", null, "2023-12-31", "2000000"), figure("goodwill", "newest", null, "2025-12-31", "1"), // not a year in use; not a line asked for
        ],
      });
      const { own } = await handedBody();
      const lines = (own?.years as { measure: string }[]).filter(({ measure }) => !["ebitda", "net_debt"].includes(measure));
      expect(lines).toEqual([
        { measure: AVERAGE, fiscal_year: 2024, period_end: "2024-12-31", value: "400000000", filed: "2026-02-03" },
        { measure: "non_controlling_interests", fiscal_year: 2024, period_end: "2024-12-31", value: "3000000" },
        { measure: AVERAGE, fiscal_year: 2025, period_end: "2025-12-31", value: "411000000", filed: "2026-02-03" },
        { measure: "preferred_shares", fiscal_year: 2025, period_end: "2025-12-31", value: "7000000" },
      ]);
      expect(db.asked).toContain("companies.documents: id, filed, is_amendment");
    });
    it("when the reports' own lines cannot be read, the yearly measures go all the same, without an average", async () => {
      db.tables.measures_current = [...db.tables.measures_current!, { company_id: COMPANY, basis: "fiscal year", measure_id: "ebitda", fiscal_year: 2025, period_start: "2025-01-01", period_end: "2025-12-31", value: "5000000", segment: null, close_day: null, close_price: null }];
      Object.assign(db.tables, { figures_current: null, documents: [] });
      expect((await handedBody()).own?.years).toEqual([{ measure: "ebitda", fiscal_year: 2025, period_end: "2025-12-31", value: "5000000" }]);
    });
    it("only the peers he confirmed or added, never a proposed one; a bank is not of the set; one that is not on the site is named without figures", async () => {
      const { peers } = await handedBody();
      expect(peers?.confirmed).toBe(true);
      expect(peers?.peers.map(({ name }) => name)).toEqual(["PONE", "PTWO", "SEC number 77"]);
      expect(peers?.own).toEqual([{ item: "revenue", basis: "quarter", quarter_start: "2025-10-01", quarter_end: "2025-12-31", value: "1000000", close_day: null, close: null }]);
      const [one, two, away] = peers!.peers;
      expect(one.quarters).toEqual([
        { item: "operating_income", basis: "quarter", quarter_start: "2025-10-01", quarter_end: "2025-12-31", value: null, close_day: null, close: null },
        { item: "market_value", basis: "at the quarter's end", quarter_start: "2025-10-01", quarter_end: "2025-12-31", value: "1000000", close_day: "2026-02-20", close: "50.0000" },
      ]);
      // its values stand at a close of another day: its closes from that day to the day of the price go with it
      expect(one.closes).toEqual([["2026-02-20", "50.0000", "1"], ["2026-02-27", "55.0000", "1"]]);
      expect([two.quarters?.length, two.closes, away.quarters, away.closes]).toEqual([1, [], null, []]);
    });
    it("a quarter the job marked as resting on an assumption is handed over with the mark, and no other row names it (SPEC-0027 §4o)", async () => {
      const note = "capital expenditure: assumes no second change within the year: 1,040 million less 730 million, both read as Capex";
      db.tables.quarters_current = [
        quarter(COMPANY, "line", "revenue", "2025-12-31", { notes: ["a quarter of 14 weeks", note] }), quarter(COMPANY, "line", "net_income", "2025-12-31", { notes: ["a quarter of 14 weeks"] }),
        quarter(COMPANY, "line", "operating_income", "2025-12-31", { notes: null }), quarter(COMPANY, "line", "depreciation_amortisation", "2025-12-31"),
        quarter(P1, "line", "net_income", "2025-12-31", { notes: [note] }),
      ];
      const { own, peers } = await handedBody();
      const marks = (rows: readonly object[]) => Object.fromEntries((rows as { item: string; assumes?: true }[]).map((row) => [row.item, "assumes" in row ? row.assumes : "no key"]));
      expect(marks(own!.quarters)).toEqual({ revenue: true, net_income: "no key", operating_income: "no key", depreciation_amortisation: "no key" });
      expect(marks(peers!.own)).toEqual(marks(own!.quarters));
      expect(marks(peers!.peers.find(({ name }) => name === "PONE")!.quarters!)).toEqual({ net_income: true });
    });
    it("a depreciation whose report names no amortisation is handed over with that, and no other row says it (SPEC-0027 AC-2734)", async () => {
      const note = "Depreciation and amortisation: only depreciation is named in this filing; amortisation is not in it";
      db.tables.quarters_current = [
        quarter(COMPANY, "line", "depreciation_amortisation", "2025-12-31", { notes: [note] }), quarter(COMPANY, "line", "depreciation_amortisation", "2025-09-30"),
        quarter(COMPANY, "line", "operating_income", "2025-12-31", { notes: [note] }),
      ];
      const { peers } = await handedBody();
      expect((peers!.own as { item: string; quarter_end: string; narrow?: true }[]).filter((row) => "narrow" in row).map((row) => [row.item, row.quarter_end, row.narrow])).toEqual([["depreciation_amortisation", "2025-12-31", true]]);
    });
    it("a set that he has not confirmed hands over no peer, proposals or not", async () => {
      Object.assign(db.tables, { peer_choices_current: [], peer_choices: [] });
      expect((await handedBody()).peers).toEqual({ confirmed: false, own: [], peers: [] });
    });
    it.each(["price_basis_latest", "quarters_current", "company_list"])("when %s cannot be read, the valuation is asked all the same, without that part", async (table) => {
      db.tables[table] = null;
      const body = await handedBody();
      expect([body.prices === null, body.peers === null]).toEqual(table === "price_basis_latest" ? [true, false] : [false, true]);
      expect(body.own === null).toBe(table === "quarters_current"); // without year ends no close is asked for; the company's list is not its concern
    });
    it("a request too long for the calculation goes without the peers, then without the closes: the valuation comes first", async () => {
      const long = (rows: number) => Array.from({ length: rows }, (_, at) => ({ series_id: "ZZFORG", observation_date: `2025-${String(3 + Math.floor(at / 28) % 10).padStart(2, "0")}-${String(1 + (at % 28)).padStart(2, "0")}`, raw_close: "1".repeat(2000), split_ratio: "1" }));
      db.tables.price_basis_latest = long(200); // 400,000 characters of closes: with the peers' quarters still under the limit
      db.tables.quarters_current = Array.from({ length: 150 }, () => ({ company_id: COMPANY, kind: "line", item_id: "revenue", basis: "quarter", quarter_start: "2025-10-01", quarter_end: "2025-12-31", value: "1".repeat(2000), close_day: null, close_price: null }));
      const first = await handedBody(); // closes 400,000 and quarters 300,000 are too long together: the peers go
      expect([first.prices?.closes.length, first.peers]).toEqual([200, null]);
      db.tables.price_basis_latest = long(300); // the closes alone are too long: they go as well
      const second = await handedBody();
      expect([second.prices, second.peers, second.own]).toEqual([null, null, null]);
      expect(Buffer.byteLength(sent[sent.length - 1].body)).toBeLessThanOrEqual(LONGEST_BODY);
      expect(readFileSync(path.join(import.meta.dirname, "..", "api", "valuation_service.py"), "utf8")).toContain(`LONGEST_BODY = ${LONGEST_BODY.toLocaleString("en-US").replaceAll(",", "_")}`);
    });
    it("nothing of them is read for anyone but the owner", async () => {
      db.role = { data: "viewer", error: null };
      expect((await press({ company: COMPANY, mine: {}, lab: ["views"] })).status).toBe(404);
      expect(db.asked).toEqual([]);
    });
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
  it("is the one the Python side makes", () => {
    expect(sign(BASE, VECTOR.time, VECTOR.body)).toBe(VECTOR.signature);
    expect(sign(BASE, VECTOR.time, VECTOR.body, EXCEL_LABEL)).toBe(VECTOR.excel_signature); // the Excel file's service: a label of its own
  });
  it("the site's own session is never passed on", () => expect(otherCookies("a=1; sb-x-auth-token.0=q; b=2")).toBe("a=1; b=2"));
  it("the block stands only on the pages the setting names, and nowhere without the base value", () => {
    expect([hasBlock("ZZFORG"), hasBlock("ZZLOSS"), hasBlock("ZZTOOL"), hasBlock(null), isCalculation("/api/valuation_service"), isCalculation("/api/valuation_service/x")]).toEqual([true, true, false, false, true, false]);
    vi.stubEnv("VALUATION_COMPANIES", "all");
    expect(hasBlock("ZZTOOL")).toBe(true);
    vi.stubEnv("VALUATION_BASE_KEY", "");
    expect([hasBlock("ZZFORG"), isCalculation("/api/valuation_service")]).toEqual([false, false]);
  });
});

describe("two confirmed peers of one name (the review of 2026-12-31)", () => {
  it("both stay peers, each named with its SEC number; a name that stands once stays as it is", () => {
    const peers = [{ name: "SAME", cik: "0000000011", site: null }, { name: "ALONE", cik: "0000000012", site: null }, { name: "SAME", cik: "0000000013", site: null }];
    expect(toldApart(peers)).toEqual([{ name: "SAME (SEC number 0000000011)", site: null }, { name: "ALONE", site: null }, { name: "SAME (SEC number 0000000013)", site: null }]);
  });
});
