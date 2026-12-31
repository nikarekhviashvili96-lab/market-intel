// @vitest-environment node
// PLAN-0016 T8 and its deviations of 2026-12-29 (SPEC-0025 REQ-2501, REQ-2502, REQ-2508, REQ-2509; AC-2501, AC-2502, AC-2510,
// AC-2513): the server's side of one press, of the state on top of the page and of Delete. A stand-in database and a stand-in
// GitHub: what was asked, stored, started and deleted is counted. No run starts.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let role: { data: string | null; error: object | null };
let tables: Record<string, Row[]>;
let broken: string[]; // "select research_reports", "delete research_requests": what the database refuses; "once delete …" the first time only
let kept: string | null; // a table whose rows row-level security keeps: a refused delete answers no error and no row
let asked: string[];
let user: { id: string } | null;
let onInsert: () => void; // what another press does at the same moment

/** The parts of the data API's client the routes use, over plain rows. */
function from(table: string) {
  let verb = "select";
  let one = false;
  let most = Infinity;
  let keep = (row: Row) => Boolean(row);
  const and = (more: (row: Row) => boolean) => { const before = keep; keep = (row) => before(row) && more(row); return api; };
  const api = {
    select: () => api,
    delete: () => { verb = "delete"; return api; },
    insert: (row: Row) => {
      verb = "insert";
      const stored = { id: NEW, created_at: new Date().toISOString(), ...row };
      if (!broken.includes(`insert ${table}`)) tables[table].push(stored);
      return and((r) => r === stored);
    },
    single: () => { one = true; return api; },
    eq: (column: string, value: unknown) => and((row) => row[column] === value),
    gte: (column: string, value: string) => and((row) => Date.parse(String(row[column])) >= Date.parse(value)),
    order: () => api,
    limit: (n: number) => { most = n; return api; },
    then: (done: (a: unknown) => unknown, failed?: (e: unknown) => unknown) => {
      asked.push(`${verb} ${table}`);
      const once = broken.indexOf(`once ${verb} ${table}`);
      if (once >= 0) broken.splice(once, 1);
      if (once >= 0 || broken.includes(`${verb} ${table}`)) return Promise.resolve({ data: null, error: { message: "secret words of the database" } }).then(done, failed);
      const newest = [...tables[table]].sort((a, b) => Date.parse(String(b.created_at)) - Date.parse(String(a.created_at)));
      const hit = verb === "delete" && kept === table ? [] : newest.filter(keep).slice(0, most);
      if (verb === "delete") tables[table] = tables[table].filter((row) => !hit.includes(row));
      if (verb === "insert") onInsert();
      return Promise.resolve({ data: one ? hit[0] : hit, error: null }).then(done, failed);
    },
  };
  return api;
}
vi.mock("@/lib/role", () => ({ roleAnswer: async () => role }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ schema: () => ({ from }), auth: { getUser: async () => ({ data: { user } }) } }) }));

import * as deleteRoute from "@/app/api/research/delete/route";
import * as startRoute from "@/app/api/research/start/route";
import * as stateRoute from "@/app/api/research/state/route";
import { isQuiet, unitsADay } from "@/lib/research-start";

const TOKEN = "test-token-not-real";
const ID = "00000000-0000-4000-8000-000000000601";
const OTHER = "00000000-0000-4000-8000-000000000602";
const NEW = "00000000-0000-4000-8000-000000000699";
const NOW = "2026-12-28T12:00:00Z"; // 16:00 in Tbilisi
const run = (created_at: string, name = "overview", status = "completed") => ({ id: 77, event: "workflow_dispatch", status, created_at, updated_at: created_at, display_title: `research ${name}` });
type Run = ReturnType<typeof run>;

let calls: { url: string; method: string; redirect?: string; body?: unknown }[];
/** `list` a list of runs, or GitHub's whole answer; `steps` of the run that is going. */
function github(list: Run[] | Response | Error, start: number | Error = 204, steps: Row[] | Error = []) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", redirect: init?.redirect, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.includes("/jobs")) {
      if (steps instanceof Error) throw steps;
      return Response.json({ jobs: [{ name: "prepare", steps: [] }, { name: "research", steps }] });
    }
    const answer = url.endsWith("/dispatches") ? start : list;
    if (answer instanceof Error) throw answer;
    if (typeof answer === "number") return new Response(null, { status: answer });
    return answer instanceof Response ? answer.clone() : Response.json({ total_count: answer.length, workflow_runs: answer });
  }));
}
const starts = () => calls.filter((c) => c.method === "POST");

const body = (sent: unknown) => ({ method: "POST", body: typeof sent === "string" ? sent : JSON.stringify(sent) });
const answered = async (res: Response) => [res.status, (await res.json()) as Row] as const;
const look = async () => answered(await stateRoute.GET());
const ASKED = { country: "Georgia", topic: "aml", focus: "" };
const press = async (sent: unknown = ASKED) => answered(await startRoute.POST(new Request("https://site.test/api/research/start", body(sent))));
const remove = async (sent: unknown = { request: ID }) => answered(await deleteRoute.POST(new Request("https://site.test/api/research/delete", body(sent))));

const stored = (id: string, created_at: string, more: Row = {}): Row => ({ id, created_at, country: "Armenia", topic: "payments", own_topic: null, focus: "Who pays?", ...more });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  vi.stubEnv("GITHUB_DISPATCH_TOKEN", TOKEN);
  role = { data: "owner", error: null };
  tables = { research_requests: [stored(ID, "2026-12-27T10:00:00Z"), stored(OTHER, "2026-12-26T10:00:00Z")], research_reports: [] };
  [broken, asked, calls, kept, user, onInsert] = [[], [], [], null, { id: "u-1" }, () => {}];
  github([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const UNREACHED = "GitHub, where the reports are made, cannot be reached just now. Try again in a few minutes.";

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
    expect(CLOSED).toContain(`after ${to + 4}:00 on the 3rd`);
  });

  const CLOSED = "No report starts while the monthly newsletter is being written. The next can start after 16:00 on the 3rd.";
  const RUNNING = "Another report is being made. You can start the next one when that one has ended, usually within 45 minutes.";
  const TEST = "A test run is going on. You can start when it has ended, usually within 5 minutes.";
  const USED = "Today's reports are used up. The next can start after midnight.";
  const many = (n: number, day: string, name = "overview") => Array.from({ length: n }, (_, i) => run(`${day}T0${i}:00:00Z`, name));
  const cases: [string, string, Run[], string | null, string | null][] = [
    ["nothing today", NOW, [], null, null],
    ["five units today, a probe and a failed one among them", NOW, [...many(4, "2026-12-28"), run("2026-12-28T05:00:00Z", "probe")], null, null],
    ["six units today", NOW, many(6, "2026-12-28"), USED, "2026-12-28T20:00:00.000Z"],
    ["three Comparisons are six units", NOW, many(3, "2026-12-28", "comparison"), USED, "2026-12-28T20:00:00.000Z"],
    ["a name nobody knows is two units", NOW, many(2, "2026-12-28", "something"), null, null],
    ["the day is Tbilisi's: 19:59 UTC of yesterday does not count", NOW, [run("2026-12-27T19:59:00Z"), ...many(5, "2026-12-28")], null, null],
    ["and 20:00 does", NOW, [run("2026-12-27T20:00:00Z"), ...many(5, "2026-12-28")], USED, "2026-12-28T20:00:00.000Z"],
    ["used up, the last start a few minutes before midnight", "2026-12-28T19:58:00Z", [...many(5, "2026-12-28"), run("2026-12-28T19:55:00Z")], "Today's reports are used up. The next can start at 00:10.", "2026-12-28T20:10:00.000Z"],
    ["the last day with six: five used", "2027-01-02T13:59:00Z", many(5, "2027-01-02"), null, null],
    ["the last day with six: all used, and the night is closed", "2027-01-02T09:00:00Z", many(6, "2027-01-02"), "Today's reports are used up. The next can start after 16:00 on the 3rd.", "2027-01-03T12:00:00.000Z"],
    ["the first day with two: one used", "2027-01-03T13:00:00Z", [run("2027-01-03T12:30:00Z")], null, null],
    ["the first day with two: both used", "2027-01-03T13:00:00Z", [run("2027-01-03T12:10:00Z"), run("2027-01-03T12:30:00Z")], USED, "2027-01-03T20:00:00.000Z"],
    ["closed hours", "2027-01-02T14:00:00Z", [], CLOSED, "2027-01-03T12:00:00.000Z"],
    ["the last closed minute", "2027-01-03T11:59:00Z", [], CLOSED, "2027-01-03T12:00:00.000Z"],
    ["the 15 minutes end in the closed hours", "2027-01-02T13:55:00Z", [run("2027-01-02T13:50:00Z")], CLOSED, "2027-01-03T12:00:00.000Z"],
    ["14 minutes 59 after the last start", NOW, [run("2026-12-28T11:45:01Z")], "Two reports start at least 15 minutes apart. The next can start at 16:01.", "2026-12-28T12:01:00.000Z"],
    ["15 minutes after the last start", NOW, [run("2026-12-28T11:45:00Z")], null, null],
    ["15 minutes and some seconds, not a whole minute", "2026-12-28T12:00:20Z", [run("2026-12-28T11:45:10Z")], null, null],
    ["one running", NOW, [run("2026-12-28T10:00:00Z", "overview", "in_progress")], RUNNING, null],
    ["a test run waiting, from before today, behind one that ended", NOW, [run("2026-12-28T10:00:00Z"), run("2026-12-26T10:00:00Z", "probe", "queued")], TEST, null],
  ];
  it.each(cases)("%s", async (_, now, runs, refusal, nextAt) => {
    vi.setSystemTime(new Date(now));
    github(runs);
    expect((await look())[1]).toMatchObject({ refusal, nextAt, asked: true });
    expect(starts(), "looking starts nothing").toEqual([]);
    const before = structuredClone(tables);
    const pressed = await press();
    expect(pressed).toEqual(refusal ? [429, { error: refusal }] : [202, { started: true }]);
    expect(starts()).toHaveLength(refusal ? 0 : 1);
    if (refusal) expect(tables, "a refused press stores nothing").toEqual(before);
    else expect(tables.research_requests).toHaveLength(3);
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
      expect((await look())[1]).toMatchObject({ refusal: UNREACHED, asked: false });
      expect(await press()).toEqual([502, { error: UNREACHED }]);
    }
    expect([starts(), tables.research_requests.length]).toEqual([[], 2]);
  });
});

describe("one press", () => {
  it("stores the checked request as the owner's and starts research.yml with its id, nothing else, and follows no redirect", async () => {
    expect(await press({ country: " Georgia ", topic: "Rules for small banks", focus: "Which ones?\nWho decides?" })).toEqual([202, { started: true }]);
    expect(tables.research_requests.at(-1)).toEqual({ id: NEW, created_at: "2026-12-28T12:00:00.000Z", created_by: "u-1", mode: "overview", language: "en", country: "Georgia", topic: null, own_topic: "Rules for small banks", focus: "Which ones? Who decides?", standards: [] });
    expect(calls.map((c) => [c.method, c.redirect])).toEqual([["GET", "error"], ["POST", "error"]]);
    const list = new URL(calls[0].url);
    expect(list.origin + list.pathname).toBe("https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/research.yml/runs");
    expect(Object.fromEntries(list.searchParams)).toEqual({ event: "workflow_dispatch", per_page: "100", created: ">=2026-12-25T12:00:00Z" });
    expect(calls[1]).toMatchObject({
      url: "https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/research.yml/dispatches",
      body: { ref: "main", inputs: { mode: "overview", request: NEW } },
    });
  });

  it("Try again: the same country, topic and question as a new request, started at once", async () => {
    expect(await press({ again: ID })).toEqual([202, { started: true }]);
    expect(tables.research_requests.at(-1)).toMatchObject({ id: NEW, country: "Armenia", topic: "payments", own_topic: null, focus: "Who pays?" });
    expect(starts().map((c) => c.body)).toEqual([{ ref: "main", inputs: { mode: "overview", request: NEW } }]);
    tables.research_requests = [stored(ID, "2026-12-27T10:00:00Z", { topic: null, own_topic: "Shadow banks", focus: null })];
    await press({ again: ID });
    expect(tables.research_requests.at(-1)).toMatchObject({ topic: null, own_topic: "Shadow banks", focus: null });
  });

  it("a country outside the list starts nothing; Try again of a name stored with a mistake starts with the list's name", async () => {
    expect(await press({ ...ASKED, country: "Sampleland" })).toEqual([400, { error: "No country found. Check the spelling." }]);
    expect(await press({ ...ASKED, country: "Kazakhtstan" })).toEqual([400, { error: "Choose the country from the list." }]);
    tables.research_requests = [stored(ID, "2026-12-27T10:00:00Z", { country: "Sampleland" }), stored(OTHER, "2026-12-26T10:00:00Z", { country: "Kazakhtstan" })];
    expect(await press({ again: ID })).toEqual([400, { error: "The country of this request is not in the list. Start the report from the form." }]);
    expect([tables.research_requests.length, calls]).toEqual([2, []]);
    expect((await press({ again: OTHER }))[0]).toBe(202);
    expect(tables.research_requests.map((r) => r.country), "the stored row stays as it is").toEqual(["Sampleland", "Kazakhtstan", "Kazakhstan"]);
  });

  it("Try again holds the same limits, and a request that is gone or cannot be read starts nothing", async () => {
    github([run("2026-12-28T11:55:00Z")]);
    expect((await press({ again: ID }))[0]).toBe(429);
    github([]);
    expect(await press({ again: "00000000-0000-4000-8000-000000000999" })).toEqual([404, { error: "This request is no longer stored." }]);
    broken = ["select research_requests"];
    expect(await press({ again: ID })).toEqual([502, { error: "The earlier request could not be read." }]);
    expect([tables.research_requests.length, starts()]).toEqual([2, []]);
  });

  it("two quick presses start one run, though GitHub does not list the first one yet", async () => {
    expect((await press())[0]).toBe(202);
    vi.setSystemTime(new Date("2026-12-28T12:00:20Z"));
    expect(await press()).toEqual([409, { error: "A report was started a moment ago." }]);
    expect(await press({ again: ID })).toEqual([409, { error: "A report was started a moment ago." }]);
    expect([tables.research_requests.length, starts().length]).toEqual([3, 1]);
  });

  it("two presses at the same moment: the later one takes its row away again", async () => {
    onInsert = () => { tables.research_requests.push(stored("00000000-0000-4000-8000-000000000698", "2026-12-28T12:00:00.000Z")); onInsert = () => {}; };
    expect((await press())[0]).toBe(409);
    expect(tables.research_requests.map((r) => r.id)).toEqual([ID, OTHER, "00000000-0000-4000-8000-000000000698"]);
    expect(starts()).toEqual([]);
  });

  it("research.yml takes exactly these two inputs, and names its runs as the limits read them", () => {
    const file = readFileSync(path.resolve(import.meta.dirname, "../../.github/workflows/research.yml"), "utf-8");
    expect(file).toContain("run-name: research ${{ inputs.mode }}");
    const inputs = file.slice(file.indexOf("    inputs:"), file.indexOf("cache-mode:"));
    expect([...inputs.matchAll(/^ {6}(\w+):$/gm)].map((m) => m[1])).toEqual(["mode", "request"]);
    expect(inputs).toMatch(/options: \[.*\boverview\b.*\]/);
  });

  it("the browser names no mode, no language and no id: anything beside the three fields is refused before the database", async () => {
    for (const sent of [{ ...ASKED, mode: "probe" }, { ...ASKED, mode: "overview" }, { ...ASKED, id: ID }, { again: ID, mode: "probe" }, { again: "probe" }, { again: `${ID} ` }, { again: [ID] }, { request: ID }, [], null, "not json"]) {
      expect(await press(sent), JSON.stringify(sent)).toEqual([400, { error: "The request could not be read." }]);
    }
    expect(await press({ ...ASKED, country: "" })).toEqual([400, { error: "Name a country." }]);
    expect([asked, calls]).toEqual([[], []]);
  });

  it("GitHub refuses: the row just stored goes again and it is said plainly, never with the token", async () => {
    for (const status of [401, 403, 404, 422]) {
      github([], status);
      expect(await press()).toEqual([502, { error: "GitHub did not accept the start, so nothing was started. Try again in a few minutes." }]);
      expect(tables.research_requests.map((r) => r.id)).toEqual([ID, OTHER]);
    }
  });

  it("GitHub refuses and the row does not go: asked once more, and if it still stays that is said", async () => {
    github([], 422);
    broken = ["once delete research_requests"];
    expect(await press()).toEqual([502, { error: "GitHub did not accept the start, so nothing was started. Try again in a few minutes." }]);
    expect(tables.research_requests).toHaveLength(2);
    broken = ["delete research_requests"];
    expect(await press()).toEqual([502, { error: "GitHub did not accept the start, so nothing was started. The request is still stored: in two minutes it stands here as an attempt that never started, with Try again and Delete." }]);
    expect(tables.research_requests).toHaveLength(3);
    expect(asked.filter((a) => a.startsWith("delete"))).toHaveLength(4);
  });

  it("GitHub does not answer, or with an error of its own: it may have started, so the row stays and the words say that it is not known", async () => {
    for (const answer of [new Error(`network ${TOKEN}`), 500, 502, 503]) {
      tables.research_requests = [];
      github([], answer);
      const [status, said] = await press();
      expect([status, said.unsure]).toEqual([202, expect.stringContaining("not yet known whether the work has started")]);
      expect(JSON.stringify(said)).not.toContain(TOKEN);
      expect(tables.research_requests).toHaveLength(1);
    }
  });

  it("a request that could not be stored starts nothing, in plain words", async () => {
    for (const what of ["insert research_requests", "select research_requests"]) {
      broken = [what];
      expect(await press()).toEqual([502, { error: "The request could not be saved, so nothing was started. Try again in a few minutes." }]);
    }
    broken = [];
    onInsert = () => { broken = ["select research_requests"]; }; // the second look fails: the row goes again
    expect((await press())[0]).toBe(502);
    expect(tables.research_requests).toHaveLength(2);
    [broken, user] = [[], null];
    expect(await press()).toEqual([401, { error: "Log in first." }]);
    expect(starts()).toEqual([]);
  });

  it("without a token nothing is asked and nothing starts", async () => {
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", " ");
    expect(await press()).toEqual([503, { error: "Start is not set up on this site." }]);
    expect((await look())[1]).toMatchObject({ refusal: "Start is not set up on this site.", asked: false });
    expect([calls, tables.research_requests.length]).toEqual([[], 2]);
  });
});

describe("the state on top of the page", () => {
  const going = run("2026-12-28T11:30:05Z", "overview", "in_progress");
  beforeEach(() => tables.research_requests.push(stored(NEW, "2026-12-28T11:30:00Z")));

  it("a run that is going: its stage from the names of its own steps, since its start", async () => {
    github([going], 204, [{ name: "The research plan — the session", status: "completed", conclusion: "success" }, { name: "Reading 2 of 5 — the session", status: "in_progress", conclusion: null }]);
    expect((await look())[1]).toMatchObject({ now: { kind: "running", title: "Armenia — Payments", since: "2026-12-28T11:30:05.000Z", stage: "reading" }, asked: true, usual: 45 });
    expect(calls.at(-1)!.url).toBe("https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/runs/77/jobs?per_page=100");
    expect(JSON.stringify((await look())[1]), "no id where a run goes").not.toContain(NEW);
  });

  it("steps or a list that cannot be read leave the card without a stage, never an error", async () => {
    github([going], 204, new Error("network"));
    expect((await look())[1]).toMatchObject({ now: { kind: "running", stage: null }, asked: true });
    github(new Error("network"));
    expect((await look())[1]).toMatchObject({ now: { kind: "running", stage: null }, asked: false, refusal: UNREACHED });
  });

  it("the report's row is there: ready, though the run still tidies up; a refused one says why", async () => {
    tables.research_reports = [{ id: 4, request_id: NEW, status: "refused", reason: "plan_limit", created_at: NOW }];
    github([going]);
    expect((await look())[1]).toMatchObject({ now: { kind: "failed", request: NEW, reason: expect.stringContaining("The plan's usage limit was reached") } });
    const report = JSON.parse(readFileSync(path.join(__dirname, "fixtures/research-report.json"), "utf8")) as Row;
    tables.research_reports = [{ id: 4, request_id: NEW, status: "ok", created_at: "2026-12-28T11:59:00Z", ...report }];
    expect((await look())[1]).toMatchObject({ now: { kind: "ready", title: "Armenia — Payments", href: "/regulatory/research/4" } });
  });

  it("while that run tidies up nothing says that another report is being made, on the page or at a press", async () => {
    const FINISHING = "The last run is just finishing. The next report can start in a moment.";
    const OTHER_RUN = "Another report is being made. You can start the next one when that one has ended, usually within 45 minutes.";
    const report = JSON.parse(readFileSync(path.join(__dirname, "fixtures/research-report.json"), "utf8")) as Row;
    github([going]);
    for (const row of [{ status: "refused", reason: "plan_limit", created_at: NOW }, { ...report, status: "ok", created_at: "2026-12-28T11:59:00Z" }]) {
      tables.research_reports = [{ id: 4, request_id: NEW, ...row }];
      expect((await look())[1]).toMatchObject({ refusal: FINISHING, nextAt: null });
      expect(await press()).toEqual([429, { error: FINISHING }]);
    }
    expect([starts(), tables.research_requests.length]).toEqual([[], 3]);
    // a run from before the request is not the one that gave this result; a test run says its own words
    github([run("2026-12-28T11:00:00Z", "overview", "in_progress")]);
    expect((await look())[1]).toMatchObject({ refusal: OTHER_RUN });
    github([run("2026-12-28T11:30:05Z", "probe", "in_progress")]);
    expect((await look())[1].refusal).toContain("A test run is going on.");
    // no report yet: it is being made
    tables.research_reports = [];
    github([going]);
    expect(await press()).toEqual([429, { error: OTHER_RUN }]);
  });

  it("the runs are read before the rows, so a run seen as ended has its report in the answer", async () => {
    const order: string[] = [];
    github([{ ...going, status: "completed" }]);
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (...a: Parameters<typeof fetch>) => { const answer = await real(...a); order.push(`runs, ${asked.length} reads before`); return answer; }));
    expect((await look())[1]).toMatchObject({ now: { kind: "failed", reason: "The work stopped before the report was ready." } });
    expect(order).toEqual(["runs, 0 reads before"]);
  });

  it("a database that does not answer is said plainly", async () => {
    for (const what of ["select research_requests", "select research_reports"]) {
      broken = [what];
      expect(await look()).toEqual([502, { error: "The stored requests could not be read." }]);
    }
  });
});

describe("Delete (AC-2513)", () => {
  it("a report goes with its request, the report first; GitHub is not asked, for its run has stored it", async () => {
    tables.research_reports = [{ id: 1, request_id: ID }, { id: 2, request_id: OTHER }];
    expect(await remove()).toEqual([200, { deleted: true }]);
    expect(tables).toEqual({ research_requests: [stored(OTHER, "2026-12-26T10:00:00Z")], research_reports: [{ id: 2, request_id: OTHER }] });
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
    expect(await remove()).toEqual([409, { error: "A report is being made now. Delete this when it has ended." }]);
    github(new Response("no", { status: 500 }));
    expect(await remove()).toEqual([502, { error: "The list of runs could not be read from GitHub, so nothing was deleted. Try again later." }]);
    expect(tables.research_requests).toHaveLength(2);
    expect(asked.filter((a) => a.startsWith("delete"))).toEqual([]);
  });

  it("where starting is not set up there is no list to ask, and a request can still be deleted", async () => {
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
      for (const got of [await look(), await press(), await press({ again: ID }), await remove(), await press("not json")]) expect(got).toEqual([404, { error: "Not found." }]);
    }
    expect([asked, calls]).toEqual([[], []]);
  });

  it("every other method answers the same, the owner too", async () => {
    for (const [route, methods] of [[startRoute, ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"]], [stateRoute, ["HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]], [deleteRoute, ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"]]] as const) {
      const others = route as unknown as Record<string, (() => Response) | undefined>;
      for (const method of methods) expect([method, others[method]?.().status]).toEqual([method, 404]);
    }
  });
});
