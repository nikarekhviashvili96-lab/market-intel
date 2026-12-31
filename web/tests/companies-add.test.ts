// @vitest-environment node
// PLAN-0017 T9 (SPEC-0026 REQ-2602, REQ-2625; AC-2602, AC-2625): the server's side of one press on "Add". A stand-in database and a
// stand-in GitHub: what was asked, stored and started is counted. No run starts. The box itself: companies-add-box.test.tsx.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let role: { data: string | null; error: object | null };
let user: { id: string } | null;
let tables: Record<string, Row[]>;
let broken: string[]; // "select readings", "insert additions": what the database refuses
let asked: string[];
let onInsert: () => void; // what another press does at the same moment

/** The parts of the data API's client the route uses, over plain rows. */
function from(table: string) {
  let verb = "select";
  let one = false;
  let keep = (row: Row) => Boolean(row);
  const and = (more: (row: Row) => boolean) => { const before = keep; keep = (row) => before(row) && more(row); return api; };
  const api = {
    select: () => api,
    insert: (row: Row) => {
      verb = "insert";
      const stored = { id: "w-5", created_at: new Date().toISOString(), ...row };
      if (!broken.includes(`insert ${table}`)) tables[table].push(stored);
      return and((r) => r === stored);
    },
    single: () => { one = true; return api; },
    limit: () => api,
    order: () => api,
    range: () => api,
    eq: (column: string, value: unknown) => and((row) => row[column] === value),
    gte: (column: string, value: string) => and((row) => Date.parse(String(row[column])) >= Date.parse(value)),
    then: (done: (a: unknown) => unknown, failed?: (e: unknown) => unknown) => {
      asked.push(`${verb} ${table}`);
      if (broken.includes(`${verb} ${table}`)) return Promise.resolve({ data: null, error: { message: "secret words of the database" } }).then(done, failed);
      const hit = tables[table].filter(keep);
      if (verb === "insert") onInsert();
      return Promise.resolve({ data: one ? hit[0] : hit, error: null }).then(done, failed);
    },
  };
  return api;
}
vi.mock("@/lib/role", () => ({ roleAnswer: async () => role }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ schema: (name: string) => ({ from: (table: string) => (name === "companies" ? from(table) : null) }), auth: { getUser: async () => ({ data: { user } }) } }),
}));

import * as route from "@/app/api/companies/add/route";
import { BAD_TICKER, cleanTicker, MOST_A_DAY } from "@/lib/companies/ask";

const NOW = "2026-12-29T18:00:00Z"; // 22:00 in Tbilisi, whose day began at 20:00 UTC the day before
let calls: { url: string; method: string; redirect?: string; body?: unknown }[];
let runs: Row[] | Error | number;
let start: number | Error;

const JSON_TYPE = { "content-type": "application/json" };
const press = async (sent: unknown = { ticker: "ZZNEW" }, headers: Record<string, string> = JSON_TYPE) => {
  const res = await route.POST(new Request("https://site.test/api/companies/add", { method: "POST", headers, body: typeof sent === "string" ? sent : JSON.stringify(sent) }));
  return [res.status, (await res.json()) as Row] as const;
};
const starts = () => calls.filter((c) => c.method === "POST");
const wishes = () => tables.additions.map((r) => r.ticker);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  vi.stubEnv("GITHUB_DISPATCH_TOKEN", "test-value-not-real");
  [role, user, broken, asked, calls, runs, start, onInsert] = [{ data: "owner", error: null }, { id: "u-1" }, [], [], [], [], 204, () => {}];
  tables = { additions: [], readings: [], list_marks: [], listings_current: [{ ticker: "ZZNEW" }, { ticker: "ZZTWO" }, { ticker: "ZZ-B" }], company_list: [{ id: "c-1", name: "Invented Tools Company", ticker: "ZZ-T" }] };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", redirect: init?.redirect, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const answer = url.endsWith("/dispatches") ? start : runs;
    if (answer instanceof Error) throw answer;
    if (typeof answer === "number") return new Response(answer === 204 ? null : "secret words of GitHub", { status: answer });
    return Response.json({ total_count: answer.length, workflow_runs: answer });
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const nothingStoredOrStarted = () => {
  expect(asked).not.toContain("insert additions");
  expect(starts()).toEqual([]);
};

describe("one press", () => {
  it("stores the wish under the owner's name and starts the reading once, without the ticker", async () => {
    expect(await press({ ticker: "  brk.b " })).toEqual([202, { started: true }]);
    expect(tables.additions).toEqual([{ id: "w-5", created_at: new Date(NOW).toISOString(), ticker: "BRK.B", created_by: "u-1" }]);
    expect(calls.map((c) => [c.method, c.url.replace(/^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/actions\//, ""), c.redirect])).toEqual([
      ["GET", "workflows/companies.yml/runs?per_page=30", "error"],
      ["POST", "workflows/companies.yml/dispatches", "error"],
    ]);
    expect(starts()[0].body).toEqual({ ref: "main", inputs: { mode: "read" } });
  });

  it("a viewer, an account without a role and a role that cannot be read: not found, before anything is asked (AC-2601)", async () => {
    for (const answer of [{ data: "viewer", error: null }, { data: null, error: null }, { data: null, error: {} }, { data: "owner", error: {} }]) {
      role = answer;
      expect(await press()).toEqual([404, { error: "Not found." }]);
      expect(await press("no json")).toEqual([404, { error: "Not found." }]);
    }
    expect([asked, calls]).toEqual([[], []]);
    for (const method of ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"] as const) expect(route[method]().status, method).toBe(404);
  });

  it("the owner's session, but from a page elsewhere: not found, before anything is asked", async () => {
    const elsewhere: Record<string, string>[] = [{ "content-type": "text/plain" }, { "content-type": "text/plain;application/json" },
      { ...JSON_TYPE, "sec-fetch-site": "same-site" }, { ...JSON_TYPE, "sec-fetch-site": "cross-site" }];
    for (const headers of elsewhere) expect(await press(undefined, headers), JSON.stringify(headers)).toEqual([404, { error: "Not found." }]);
    expect([asked, calls]).toEqual([[], []]);
    expect((await press(undefined, { "content-type": "application/json; charset=utf-8", "sec-fetch-site": "same-origin" }))[0]).toBe(202);
  });

  it("a visitor whose session has ended stores nothing", async () => {
    user = null;
    expect(await press()).toEqual([401, { error: "Log in first." }]);
    nothingStoredOrStarted();
  });

  it("what is no ticker is refused by the table's own rule, before the database is read", async () => {
    for (const sent of ["", "null", "[]", {}, { ticker: 5 }, { ticker: "" }, { ticker: ".A" }, { ticker: "A B" }, { ticker: "A,B" }, { ticker: "A".repeat(16) }, { ticker: "straße" }, { ticker: "MSFT\nX" }, { ticker: "MSFT", mode: "prove" }, { ticker: "MSFT", tickers: "WMT" }, { tickers: "MSFT" }]) {
      expect(await press(sent), JSON.stringify(sent)).toEqual([400, { error: BAD_TICKER }]);
    }
    expect(asked).toEqual([]);
    nothingStoredOrStarted();
    expect(["msft", " 0700.hk ", "bf-b"].map(cleanTicker)).toEqual(["MSFT", "0700.HK", "BF-B"]);
    const sql = readFileSync(path.join(__dirname, "../../supabase/migrations/20261229170000_spec0026_companies.sql"), "utf8");
    expect(sql).toContain("ticker text not null check (ticker ~ '^[A-Z0-9][A-Z0-9.-]{0,14}$')");
  });

  it("a company that is there is named with its link and adds no row, whichever way its ticker is written", async () => {
    for (const ticker of ["zz.t", "ZZ-T"]) {
      expect(await press({ ticker })).toEqual([409, { error: `${ticker.toUpperCase()} is already on the site.`, link: { href: "/companies/ZZ-T", name: "Invented Tools" } }]);
    }
    nothingStoredOrStarted();
  });
});

describe("the limits", () => {
  const FULL = "20 new companies a day is the limit, those for a comparison and those added by hand included. Add the next one after midnight in Tbilisi.";
  /** Companies stored at that moment: `way` tells those asked for here from those given by hand, which have no wish behind them. */
  const stored = (n: number, ended_at: string, way: "asked" | "hand" = "asked", name = `${way}-${ended_at}`) =>
    Array.from({ length: n }, (_, i) => ({ addition_id: way === "asked" ? `a-${name}-${i}` : null, company_id: `c-${name}-${i}`, outcome: "stored", ended_at }));

  it("twenty new companies a day in Tbilisi, as the job counts them; the next one is refused and not stored (AC-2603)", async () => {
    const job = readFileSync(path.join(__dirname, "../../ingest/companies/job.py"), "utf8");
    expect(Number(/^MOST_A_DAY = (\d+)\b/m.exec(job)?.[1])).toBe(MOST_A_DAY);
    expect(MOST_A_DAY).toBe(20);
    tables.readings = stored(20, "2026-12-28T20:00:00Z"); // midnight in Tbilisi
    expect(await press()).toEqual([429, { error: FULL }]);
    nothingStoredOrStarted();
  });

  it("the companies asked for here and those given by hand are counted together, as the job does", async () => {
    tables.readings = [...stored(14, "2026-12-29T08:00:00Z"), ...stored(5, "2026-12-29T09:00:00Z", "hand")];
    expect((await press())[0], "nineteen").toBe(202);
    tables.additions = [];
    calls = [];
    asked = [];
    tables.readings.push(...stored(1, "2026-12-29T10:00:00Z", "hand"));
    expect(await press(), "twenty").toEqual([429, { error: FULL }]);
    nothingStoredOrStarted();
  });

  it("yesterday's companies, a new reading of one that is there, and what did not end well do not count", async () => {
    tables.readings = [...stored(19, "2026-12-29T08:00:00Z"), ...stored(9, "2026-12-28T19:59:59Z"), ...stored(9, "2026-12-29T11:00:00Z", "hand", "asked-2026-12-28T19:59:59Z"), ...stored(9, "2026-12-29T12:00:00Z", "hand", "asked-2026-12-29T08:00:00Z"), { addition_id: "x", company_id: null, outcome: "failed", ended_at: "2026-12-29T09:00:00Z" }];
    expect((await press())[0]).toBe(202);
  });

  it("those still on their way count too, of either kind; an answered one and an old one do not, and the same ticker asked again is one", async () => {
    tables.readings = stored(19, "2026-12-29T08:00:00Z");
    const asked = (id: string, ticker: string, created_at: string) => ({ id, ticker, created_at, for_comparison: true });
    tables.additions = [asked("o-1", "ZZ-B", "2026-12-29T17:50:00Z")];
    expect(await press()).toEqual([429, { error: FULL }]);
    expect(await press({ ticker: "ZZTWO", comparison: true })).toEqual([429, { error: FULL }]);
    expect((await press({ ticker: "ZZ.B", comparison: true }))[0]).toBe(202);
    tables.additions = [asked("o-1", "ZZ-B", "2026-12-29T17:44:00Z"), asked("o-2", "ZZOLD", "2026-12-29T17:50:00Z")];
    tables.readings.push({ addition_id: "o-2", company_id: null, outcome: "unknown ticker", ended_at: "2026-12-29T17:52:00Z" });
    expect((await press())[0]).toBe(202);
  });

  it("a second press within two minutes starts nothing and stores nothing, for another ticker too; after them it does", async () => {
    await press();
    vi.setSystemTime(new Date("2026-12-29T18:01:59Z"));
    for (const ticker of ["ZZNEW", "ZZTWO"]) expect(await press({ ticker })).toEqual([409, { error: "A company was asked for less than two minutes ago. Add the next one in a moment." }]);
    expect([starts().length, wishes()]).toEqual([1, ["ZZNEW"]]);
    vi.setSystemTime(new Date("2026-12-29T18:02:01Z"));
    expect((await press({ ticker: "ZZNEW" }))[0], "a wish without an answer can be asked for again").toBe(202);
    expect([starts().length, wishes()]).toEqual([2, ["ZZNEW", "ZZNEW"]]);
  });

  it("two presses at the same moment: both wishes stand, and one run, which reads them both, starts", async () => {
    const other = (id: string) => () => { tables.additions.push({ id, created_at: new Date(NOW).toISOString(), ticker: "ZZTWO" }); };
    onInsert = other("w-4"); // the other press was first
    expect(await press()).toEqual([202, { started: true }]);
    expect(wishes()).toEqual(["ZZNEW", "ZZTWO"]);
    expect(starts()).toEqual([]);
    tables.additions = [];
    onInsert = other("w-6"); // this press was first
    expect(await press()).toEqual([202, { started: true }]);
    expect(starts()).toHaveLength(1);
  });

  it("while a run is going or waiting nothing is stored and no second one starts", async () => {
    for (const status of ["in_progress", "queued", "pending"]) {
      runs = [{ id: 1, status: "completed", created_at: NOW }, { id: 2, status, created_at: NOW }];
      expect(await press()).toEqual([409, { error: "The last reading is still going on. Add the next company when it has ended, usually within a few minutes." }]);
    }
    nothingStoredOrStarted();
  });
});

describe("what fails", () => {
  it("a site without the start token stores nothing and asks GitHub nothing", async () => {
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", "");
    expect(await press()).toEqual([503, { error: "Adding a company is not set up on this site." }]);
    nothingStoredOrStarted();
    expect(calls).toEqual([]);
  });

  it("GitHub that cannot be asked: nothing is stored, for a wish can never be taken away", async () => {
    for (const answer of [new Error("network"), 401, 500]) {
      runs = answer;
      expect(await press()).toEqual([502, { error: "GitHub, where the companies are read, cannot be reached just now, so nothing was started. Try again in a few minutes." }]);
    }
    nothingStoredOrStarted();
  });

  it("GitHub that refuses the start is said, and that the wish stays", async () => {
    for (const status of [401, 403, 404, 422]) {
      tables.additions = [];
      start = status;
      expect(await press()).toEqual([502, { stored: true, error: "GitHub did not accept the start, so nothing is being read. ZZNEW stays in the list; press Add for it again in two minutes." }]);
      expect(wishes()).toEqual(["ZZNEW"]);
    }
  });

  it("no answer, or an error of GitHub's own: it may have started, and that is said", async () => {
    for (const answer of [new Error("timeout"), 500, 503]) {
      tables.additions = [];
      start = answer;
      expect(await press()).toEqual([202, { started: true, unsure: "GitHub did not answer, so it is not known yet whether the reading of ZZNEW has started. This list will show it." }]);
    }
  });

  it("a database that refuses: nothing starts, and its words are never shown", async () => {
    for (const what of ["select company_list", "select readings", "select additions"]) {
      broken = [what];
      expect(await press(), what).toEqual([502, { error: "The stored companies could not be read, so nothing was started. Try again in a few minutes." }]);
    }
    broken = ["insert additions"];
    expect(await press()).toEqual([502, { error: "ZZNEW could not be saved, so nothing was started. Try again in a few minutes." }]);
    expect(starts()).toEqual([]);
  });
});

describe("for a comparison only (the owner's order of 2026-12-30)", () => {
  const ask = (ticker = "ZZNEW") => press({ ticker, comparison: true });
  it("the wish is marked, and its run starts once; a wish for the list carries no mark", async () => {
    expect(await ask()).toEqual([202, { started: true }]);
    expect(tables.additions).toEqual([{ id: "w-5", created_at: new Date(NOW).toISOString(), ticker: "ZZNEW", created_by: "u-1", for_comparison: true }]);
    expect(starts().map((c) => c.body)).toEqual([{ ref: "main", inputs: { mode: "read" } }]);
    tables.additions = [];
    await press();
    expect(tables.additions[0]).not.toHaveProperty("for_comparison");
  });
  it("companies are chosen one after another: a run that goes holds nobody back, and one that waits reads this one too", async () => {
    runs = [{ id: 1, status: "in_progress", created_at: NOW }];
    expect((await ask())[0]).toBe(202);
    expect((await ask("ZZTWO"))[0], "within two minutes").toBe(202);
    expect([wishes(), starts().length]).toEqual([["ZZNEW", "ZZTWO"], 2]);
    runs = [{ id: 1, status: "in_progress", created_at: NOW }, { id: 2, status: "pending", display_title: "companies read", created_at: NOW }];
    expect((await ask("ZZ-B"))[0]).toBe(202);
    expect([wishes().length, starts().length]).toEqual([3, 2]);
  });
  it.each(["schedule", "workflow_dispatch"])("a check that waits reads no wish, so the reading is started (%s)", async (event) => {
    runs = [{ id: 1, status: "in_progress", created_at: NOW }, { id: 2, status: "pending", event, display_title: "companies check", created_at: NOW }];
    expect((await ask())[0]).toBe(202);
    expect([wishes(), starts().length]).toEqual([["ZZNEW"], 1]);
  });
  it("the same checks: the owner alone, from his own page, and only a ticker of the SEC's stored list", async () => {
    role = { data: "viewer", error: null };
    expect(await ask()).toEqual([404, { error: "Not found." }]);
    role = { data: "owner", error: null };
    expect((await press({ ticker: "ZZNEW", comparison: true }, { ...JSON_TYPE, "sec-fetch-site": "cross-site" }))[0]).toBe(404);
    for (const comparison of [false, 1, "true", null]) expect((await press({ ticker: "ZZNEW", comparison }))[0], String(comparison)).toBe(400);
    expect(await ask("ZZNOPE")).toEqual([400, { error: "The site’s copy of the SEC’s list has no company with the ticker ZZNOPE. Nothing was asked for." }]);
    broken = ["select listings_current"];
    expect((await ask())[0]).toBe(502);
    nothingStoredOrStarted();
  });
  it("one that is on the site needs no reading", async () => {
    expect(await ask("zz.t")).toEqual([200, { there: true }]);
    nothingStoredOrStarted();
  });
  it("Add on the list puts a company read for a comparison on the list: one mark, no wish and no run; twice is once", async () => {
    tables.company_list[0].for_comparison = true;
    const listed = { listed: { href: "/companies/ZZ-T", name: "Invented Tools" } };
    expect(await press({ ticker: "ZZ.T" })).toEqual([200, listed]);
    expect(tables.list_marks).toMatchObject([{ company_id: "c-1", created_by: "u-1" }]);
    nothingStoredOrStarted();
    broken = ["insert list_marks"];
    expect((await press({ ticker: "ZZ.T" }))[0]).toBe(502);
  });
});
