// @vitest-environment node
// PLAN-0016 T8 (SPEC-0025 REQ-2501, REQ-2508, REQ-2509; AC-2501, AC-2510, AC-2513): the server's side of Start and Delete
// on Research. A stand-in database and a stand-in GitHub: what was asked, started and deleted is counted. No run starts.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let role: { data: string | null; error: object | null };
let tables: Record<string, Row[]>;
let broken: string[]; // "select research_reports", "delete research_requests": what the database refuses
let kept: string | null; // a table whose rows row-level security keeps: a refused delete answers no error and no row
let asked: string[];

/** The parts of the data API's client the routes use, over plain rows. */
function from(table: string) {
  let verb = "select";
  let keep = (row: Row) => Boolean(row);
  const api = {
    select: () => api,
    delete: () => { verb = "delete"; return api; },
    eq: (column: string, value: unknown) => { const before = keep; keep = (row) => before(row) && row[column] === value; return api; },
    limit: () => api,
    then: (done: (a: unknown) => unknown, failed?: (e: unknown) => unknown) => {
      asked.push(`${verb} ${table}`);
      if (broken.includes(`${verb} ${table}`)) return Promise.resolve({ data: null, error: { message: "secret words of the database" } }).then(done, failed);
      const hit = verb === "delete" && kept === table ? [] : tables[table].filter(keep);
      if (verb === "delete") tables[table] = tables[table].filter((row) => !hit.includes(row));
      return Promise.resolve({ data: hit, error: null }).then(done, failed);
    },
  };
  return api;
}
vi.mock("@/lib/role", () => ({ roleAnswer: async () => role }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ schema: () => ({ from }) }) }));

import * as deleteRoute from "@/app/api/research/delete/route";
import * as startRoute from "@/app/api/research/start/route";
import { isQuiet, unitsADay } from "@/lib/research-start";

const TOKEN = "test-token-not-real";
const ID = "00000000-0000-4000-8000-000000000601";
const OTHER = "00000000-0000-4000-8000-000000000602";
const NOW = "2026-12-28T12:00:00Z"; // 16:00 in Tbilisi
const run = (created_at: string, name = "overview", status = "completed") => ({ event: "workflow_dispatch", status, created_at, updated_at: created_at, display_title: `research ${name}` });
type Run = ReturnType<typeof run>;

let calls: { url: string; method: string; redirect?: string; body?: unknown }[];
/** `list` a list of runs, or GitHub's whole answer. */
function github(list: Run[] | Response | Error, start: number | Error = 204) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", redirect: init?.redirect, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const answer = url.endsWith("/dispatches") ? start : list;
    if (answer instanceof Error) throw answer;
    if (typeof answer === "number") return new Response(null, { status: answer });
    return answer instanceof Response ? answer.clone() : Response.json({ total_count: answer.length, workflow_runs: answer });
  }));
}
const starts = () => calls.filter((c) => c.method === "POST");

const body = (sent: unknown) => ({ method: "POST", body: typeof sent === "string" ? sent : JSON.stringify(sent) });
const answered = async (res: Response) => [res.status, (await res.json()) as Row] as const;
const look = async (id = ID) => answered(await startRoute.GET(new Request(`https://site.test/api/research/start?request=${encodeURIComponent(id)}`)));
const press = async (sent: unknown = { request: ID }) => answered(await startRoute.POST(new Request("https://site.test/api/research/start", body(sent))));
const remove = async (sent: unknown = { request: ID }) => answered(await deleteRoute.POST(new Request("https://site.test/api/research/delete", body(sent))));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  vi.stubEnv("GITHUB_DISPATCH_TOKEN", TOKEN);
  role = { data: "owner", error: null };
  tables = { research_requests: [{ id: ID, mode: "overview", standards: [] }, { id: OTHER, mode: "overview", standards: [] }], research_reports: [] };
  [broken, asked, calls, kept] = [[], [], [], null];
  github([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the limits (AC-2510), the same as ingest/research/prepare.py", () => {
  it("6 units a day up to and including 2 January 2027, then 2", () => {
    expect(["2026-12-28", "2027-01-02", "2027-01-03", "2027-02-01"].map(unitsADay)).toEqual([6, 6, 2, 2]);
  });

  it("the three numbers stand in the job's own code: the site is never looser than the job", () => {
    const job = readFileSync(path.join(__dirname, "../../ingest/research/prepare.py"), "utf8");
    const read = (pattern: RegExp) => pattern.exec(job)?.slice(1).map(Number);
    const usual = read(/^UNITS_A_DAY = (\d+)\b/m);
    const forATime = read(/^UNITS_FOR_A_TIME = (\d+)\b/m);
    const last = read(/^LAST_DAY_OF_SIX = dt\.date\((\d+), (\d+), (\d+)\)/m);
    expect([usual, forATime, last]).toEqual([[unitsADay("2027-01-03")], [unitsADay("2027-01-02")], [2027, 1, 2]]);
  });

  it("closed from the 2nd 14:00 to the 3rd 12:00 UTC of every month", () => {
    const hours = ["2027-01-02T13:59:59Z", "2027-01-02T14:00:00Z", "2027-01-03T00:00:00Z", "2027-01-03T11:59:59Z", "2027-01-03T12:00:00Z", "2027-02-02T23:00:00Z", "2027-02-04T01:00:00Z"];
    expect(hours.map((h) => isQuiet(new Date(h)))).toEqual([false, true, true, true, false, true, false]);
    // the job's own line, and the same two times in the words the owner sees: Tbilisi is four hours ahead
    const [, from, to] = /return \(2, (\d+)\) <= \(at\.day, at\.hour\) < \(3, (\d+)\)/.exec(readFileSync(path.join(__dirname, "../../ingest/research/prepare.py"), "utf8"))!.map(Number);
    expect([from, to]).toEqual([14, 12]);
    expect(CLOSED).toContain(`from ${from + 4}:00 on the 2nd to ${to + 4}:00 on the 3rd, Tbilisi time`);
  });

  const CLOSED = "Nothing starts from 18:00 on the 2nd to 16:00 on the 3rd, Tbilisi time: the monthly newsletter needs the plan then.";
  const RUNNING = "Another Research run is going on. Start this one when it has ended.";
  const many = (n: number, day: string, name = "overview") => Array.from({ length: n }, (_, i) => run(`${day}T0${i}:00:00Z`, name));
  const cases: [string, string, Run[], string | null, number][] = [
    ["nothing today", NOW, [], null, 6],
    ["five units today, a probe and a failed one among them", NOW, [...many(4, "2026-12-28"), run("2026-12-28T05:00:00Z", "probe")], null, 1],
    ["six units today", NOW, many(6, "2026-12-28"), "All 6 of today's units are used. New ones come at midnight, Tbilisi time.", 0],
    ["three Comparisons are six units", NOW, many(3, "2026-12-28", "comparison"), "All 6 of today's units are used. New ones come at midnight, Tbilisi time.", 0],
    ["a name nobody knows is two units", NOW, many(2, "2026-12-28", "something"), null, 2],
    ["the day is Tbilisi's: 19:59 UTC of yesterday does not count, 20:00 does", NOW, [run("2026-12-27T19:59:00Z"), run("2026-12-27T20:00:00Z")], null, 5],
    ["the last day with six: five used", "2027-01-02T13:59:00Z", many(5, "2027-01-02"), null, 1],
    ["the first day with two: one used", "2027-01-03T13:00:00Z", [run("2027-01-03T12:30:00Z")], null, 1],
    ["the first day with two: both used", "2027-01-03T13:00:00Z", [run("2027-01-03T12:10:00Z"), run("2027-01-03T12:30:00Z")], "All 2 of today's units are used. New ones come at midnight, Tbilisi time.", 0],
    ["closed hours", "2027-01-02T14:00:00Z", [], CLOSED, 6],
    ["the last closed minute", "2027-01-03T11:59:00Z", [], CLOSED, 2],
    ["14 minutes 59 after the last start", NOW, [run("2026-12-28T11:45:01Z")], "The last Research run started less than 15 minutes ago. Start this one at 16:01 or later.", 5],
    ["15 minutes after the last start", NOW, [run("2026-12-28T11:45:00Z")], null, 5],
    ["one running", NOW, [run("2026-12-28T10:00:00Z", "overview", "in_progress")], RUNNING, 5],
    ["one waiting, from before today, behind one that ended", NOW, [run("2026-12-28T10:00:00Z"), run("2026-12-26T10:00:00Z", "probe", "queued")], RUNNING, 5],
  ];
  it.each(cases)("%s", async (_, now, runs, refusal, left) => {
    vi.setSystemTime(new Date(now));
    github(runs);
    const [status, state] = await look();
    expect([status, state.refusal, state.left, state.cost]).toEqual([200, refusal, left, 1]);
    expect(starts(), "looking starts nothing").toEqual([]);
    const pressed = await press();
    expect(pressed[0]).toBe(refusal ? 429 : 202);
    if (refusal) expect(pressed[1]).toEqual({ error: refusal });
    expect(starts()).toHaveLength(refusal ? 0 : 1);
  });

  it("a Comparison of two standards is two units, of one standard one", async () => {
    tables.research_requests[0] = { id: ID, mode: "comparison", standards: ["brrd", "iadi"] };
    github(many(5, "2026-12-28"));
    expect((await look())[1]).toEqual({ cost: 2, left: 1, limit: 6, refusal: "This report needs 2 units and 1 is left today. New ones come at midnight, Tbilisi time." });
    expect((await press())[0]).toBe(429);
    tables.research_requests[0] = { id: ID, mode: "comparison", standards: ["brrd"] };
    expect((await press())[0]).toBe(202);
    expect(starts().map((c) => c.body)).toEqual([{ ref: "main", inputs: { mode: "comparison", request: ID } }]);
  });

  it("a list that cannot be read whole starts nothing", async () => {
    const good = run("2026-12-28T05:00:00Z");
    const lists: (Response | Error)[] = [
      new Error(`network ${TOKEN}`), new Response("no", { status: 403 }), new Response("not json"), Response.json(null), Response.json({}),
      Response.json({ total_count: 1 }), Response.json({ workflow_runs: [] }), Response.json({ total_count: 2, workflow_runs: [good] }),
      Response.json({ total_count: 1, workflow_runs: [null] }), Response.json({ total_count: 1, workflow_runs: [{ ...good, created_at: "yesterday" }] }),
      Response.json({ total_count: 1, workflow_runs: [{ ...good, status: undefined }] }), Response.json({ total_count: 1, workflow_runs: [{ ...good, display_title: null }] }),
    ];
    for (const list of lists) {
      github(list);
      expect(await look()).toEqual([502, { error: "The list of runs could not be read from GitHub, so nothing can start." }]);
      expect(await press()).toEqual([502, { error: "The list of runs could not be read from GitHub, so nothing can start." }]);
    }
    expect(starts()).toEqual([]);
  });
});

describe("Start", () => {
  it("starts research.yml with the saved request's own mode and its id, nothing else, and follows no redirect", async () => {
    expect(await press()).toEqual([202, { started: true }]);
    expect(calls.map((c) => [c.method, c.redirect])).toEqual([["GET", "error"], ["POST", "error"]]);
    const list = new URL(calls[0].url);
    expect(list.origin + list.pathname).toBe("https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/research.yml/runs");
    expect(Object.fromEntries(list.searchParams)).toEqual({ event: "workflow_dispatch", per_page: "100", created: ">=2026-12-25T12:00:00Z" });
    expect(calls[1]).toMatchObject({
      url: "https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/research.yml/dispatches",
      body: { ref: "main", inputs: { mode: "overview", request: ID } },
    });
  });

  it("research.yml takes exactly these two inputs, and names its runs as the limits read them", () => {
    const file = readFileSync(path.resolve(import.meta.dirname, "../../.github/workflows/research.yml"), "utf-8");
    expect(file).toContain("run-name: research ${{ inputs.mode }}");
    const inputs = file.slice(file.indexOf("    inputs:"), file.indexOf("cache-mode:"));
    expect([...inputs.matchAll(/^ {6}(\w+):$/gm)].map((m) => m[1])).toEqual(["mode", "request"]);
    expect(inputs).toMatch(/options: \[.*\boverview\b.*\]/);
  });

  it("refuses probe, planted and anything else: the browser names no mode, and a stored one must be a report's", async () => {
    for (const sent of [{ request: ID, mode: "probe" }, { request: ID, mode: "planted" }, { request: ID, mode: "overview" }, { mode: "probe" }, { request: "probe" }, { request: `${ID} ` }, { request: [ID] }, {}, [], null, "not json"]) {
      expect(await press(sent), JSON.stringify(sent)).toEqual([400, { error: "The request could not be read." }]);
    }
    expect(asked, "the database is not asked").toEqual([]);
    for (const mode of ["probe", "planted", "", null]) {
      tables.research_requests[0] = { id: ID, mode, standards: [] };
      expect((await press())[0], String(mode)).toBe(409);
    }
    expect(calls).toEqual([]);
  });

  it("a request that is gone, or has its report, good or refused, does not start and GitHub is not asked", async () => {
    tables.research_reports = [{ id: 1, request_id: ID }];
    expect(await press()).toEqual([409, { error: "This request already has its report. Save a new request." }]);
    expect(await look()).toEqual([409, { error: "This request already has its report. Save a new request." }]);
    tables.research_requests = [];
    expect(await press()).toEqual([404, { error: "This request is no longer stored." }]);
    expect(calls).toEqual([]);
  });

  it("a database that does not answer starts nothing and says so in plain words", async () => {
    for (const what of ["select research_requests", "select research_reports"]) {
      broken = [what];
      expect(await press()).toEqual([502, { error: "The saved request could not be read." }]);
    }
    expect(calls).toEqual([]);
  });

  it("GitHub refuses, or does not answer: said plainly, and never with the token", async () => {
    for (const status of [401, 403, 404, 422, 500]) {
      github([], status);
      expect(await press()).toEqual([502, { error: "GitHub did not accept the start. Nothing was started." }]);
    }
    github([], new Error(`network ${TOKEN}`));
    expect(await press()).toEqual([502, { error: "GitHub did not answer, so it is not known whether the run started. Look again in a minute." }]);
  });

  it("without a token nothing is asked and nothing starts", async () => {
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", " ");
    expect(await press()).toEqual([503, { error: "Start is not set up on this site." }]);
    expect(await look()).toEqual([503, { error: "Start is not set up on this site." }]);
    expect(calls).toEqual([]);
  });
});

describe("Delete (AC-2513)", () => {
  it("a report goes with its request, the report first; GitHub is not asked, for its run has stored it", async () => {
    tables.research_reports = [{ id: 1, request_id: ID }, { id: 2, request_id: OTHER }];
    expect(await remove()).toEqual([200, { deleted: true }]);
    expect(tables).toEqual({ research_requests: [{ id: OTHER, mode: "overview", standards: [] }], research_reports: [{ id: 2, request_id: OTHER }] });
    expect(asked.filter((a) => a.startsWith("delete"))).toEqual(["delete research_reports", "delete research_requests"]);
    expect(calls).toEqual([]);
  });

  it("a request that never ran goes when no run is going", async () => {
    github([run("2026-12-28T11:59:00Z")]);
    expect(await remove()).toEqual([200, { deleted: true }]);
    expect(tables.research_requests.map((r) => r.id)).toEqual([OTHER]);
    expect(starts()).toEqual([]);
  });

  it("while a run is going, or that cannot be known, a request without a report stays", async () => {
    github([run("2026-12-28T10:00:00Z", "overview", "in_progress")]);
    expect(await remove()).toEqual([409, { error: "A Research run is going on, and it may be this one. Delete the request when it has ended." }]);
    github(new Response("no", { status: 500 }));
    expect(await remove()).toEqual([502, { error: "The list of runs could not be read from GitHub, so nothing was deleted. Try again later." }]);
    expect(tables.research_requests).toHaveLength(2);
    expect(asked.filter((a) => a.startsWith("delete"))).toEqual([]);
  });

  it("where Start is not set up there is no list to ask, and a request can still be deleted", async () => {
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", "");
    expect(await remove()).toEqual([200, { deleted: true }]);
    expect(calls).toEqual([]);
  });

  it("says what was not deleted, never the database's words", async () => {
    tables.research_reports = [{ id: 1, request_id: ID }];
    broken = ["delete research_reports"];
    expect(await remove()).toEqual([502, { error: "It could not be deleted." }]);
    expect(tables.research_reports).toHaveLength(1);
    broken = ["delete research_requests"];
    expect(await remove()).toEqual([502, { error: "The report was deleted, but its request was not. Press Delete again." }]);
    broken = ["select research_reports"];
    expect(await remove()).toEqual([502, { error: "The saved request could not be read." }]);
    broken = [];
    expect(await remove({ request: "../x" })).toEqual([400, { error: "The request could not be read." }]);
    expect(await remove({ request: "00000000-0000-4000-8000-000000000999" })).toEqual([404, { error: "This request is no longer stored." }]);
  });

  it("a row the database's rule keeps is not called deleted", async () => {
    kept = "research_requests";
    expect(await remove()).toEqual([502, { error: "It could not be deleted." }]);
  });
});

describe("a viewer (AC-2501)", () => {
  it("a viewer, a stranger and a role that could not be read get not found; nothing is read, started or deleted", async () => {
    for (const answer of [{ data: "viewer", error: null }, { data: null, error: null }, { data: "owner", error: { message: "x" } }]) {
      role = answer;
      for (const got of [await look(), await press(), await remove(), await press("not json")]) expect(got).toEqual([404, { error: "Not found." }]);
    }
    expect([asked, calls]).toEqual([[], []]);
  });

  it("every other method answers the same, the owner too", async () => {
    for (const [route, methods] of [[startRoute, ["HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"]], [deleteRoute, ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"]]] as const) {
      const others = route as unknown as Record<string, (() => Response) | undefined>;
      for (const method of methods) expect([method, others[method]?.().status]).toEqual([method, 404]);
    }
  });
});
