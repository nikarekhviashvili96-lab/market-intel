// PLAN-0007 T3: the server's side of "Generate newsletter" (SPEC-0022 REQ-2205, REQ-2206, REQ-2208; SPEC-0019 REQ-1904,
// REQ-1914; AC-1909, AC-2203, AC-2206, AC-2210, AC-2211, AC-2213). A stand-in database and a stand-in GitHub: what was
// read, stored and started is counted.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const OWNER = "00000000-0000-4000-8000-00000000000a";
let role: string | null = "owner";
let tables: Record<string, Row[]> = {};
let reads: string[] = [];
let seq = 0;

/** The parts of the data API's client the route uses, over plain rows. */
function from(table: string) {
  let keep = (row: Row) => Boolean(row);
  let slice: [number, number] = [0, 999];
  let inserted: Row | null = null;
  const and = (test: (row: Row) => boolean) => { const before = keep; keep = (row) => before(row) && test(row); return api; };
  const api = {
    select: () => api, order: () => api,
    not: () => api, // PLAN-0011 T11: "a value is stored" — every row of this stand-in has one
    eq: (c: string, v: unknown) => and((r) => r[c] === v),
    in: (c: string, v: unknown[]) => and((r) => v.includes(r[c])),
    gte: (c: string, v: string) => and((r) => Date.parse(String(r[c])) >= Date.parse(v)),
    lte: (c: string, v: string) => and((r) => Date.parse(String(r[c])) <= Date.parse(v)), // the owner's own dates
    range: (a: number, b: number) => { slice = [a, b]; return api; },
    insert: (row: Row) => {
      inserted = { id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, created_at: new Date().toISOString(), ...row };
      (tables[table] ??= []).push(inserted);
      return api;
    },
    single: async () => ({ data: inserted, error: null }),
    then: (done: (a: unknown) => unknown) => {
      reads.push(table);
      const rows = (tables[table] ?? []).filter(keep);
      return Promise.resolve({ data: rows.slice(slice[0], slice[1] + 1), error: null, count: rows.length }).then(done);
    },
  };
  return api;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    schema: () => ({ rpc: async () => ({ data: role, error: null }), from }),
    auth: { getUser: async () => ({ data: { user: role ? { id: OWNER } : null }, error: null }) },
  }),
}));

import { GET, POST } from "@/app/api/newsletter/generate/route";
import { allowance, phaseOf, type NewsletterRun } from "@/lib/newsletter-generate";
// PLAN-0011 T11: Generate at Markets → Weekly, the same stand-ins
import { GET as weeklyGET, POST as weeklyPOST } from "@/app/api/weekly/generate/route";
import { CLOSED_FRIDAYS, FUNDS, lastFinishedFriday, MAX_WEEKS, OWN_POSTS, weekWords, WRITER_POSTS } from "@/lib/weekly-generate";
import { MAX_OWN_DAYS, MIN_OWN_DAYS } from "@/lib/weekly-own-dates";

const NOW = new Date("2027-01-14T12:00:00Z"); // 16:00 in Tbilisi
const run = (minutesAgo: number, title = "newsletter regulatory generated", status = "completed", event = "workflow_dispatch") => ({
  id: minutesAgo, status, conclusion: status === "completed" ? "success" : null, html_url: `https://github.com/x/actions/runs/${minutesAgo}`,
  created_at: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(), display_title: title, event,
});
let calls: { url: string; method: string; redirect?: string; body?: unknown }[] = [];
function github(runs: ReturnType<typeof run>[], start = 204) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", redirect: init?.redirect, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return url.endsWith("/dispatches") ? new Response(null, { status: start }) : new Response(JSON.stringify({ workflow_runs: runs }), { status: 200 });
  }));
}
const starts = () => calls.filter((c) => c.method === "POST");
const requests = () => tables["issue_requests"].filter((r) => r.created_by);

const press = (body: unknown) => POST(new Request("https://site.test/api/newsletter/generate", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const look = (query: string) => GET(new Request(`https://site.test/api/newsletter/generate${query}`));
const json = async (res: Response) => (await res.json()) as Row & { notes: string[]; error?: string };

/** `n` items of one day, each with a title of its own. */
const items = (date: string, n: number, source_id = "eba", extra: Row = {}): Row[] => Array.from({ length: n }, (_, i) => ({
  kind: "radar", source_id, title: `Title ${source_id} ${date} number ${i}`, link: `https://x.test/${source_id}/${date}/${i}`,
  published_at: `${date}T08:00:00+00:00`, as_of: `${date}T08:00:00+00:00`, ...extra,
}));
/** A stored issue and its request. */
function issue(start: string, end: string, askedAt: string, more: Row = {}) {
  const id = tables["issues"].length + 1;
  tables["issues"].push({ id, kind: "regulatory", status: "ok", period_start: start, period_end: end, request_id: `r${id}`, ...more });
  tables["issue_requests"].push({ id: `r${id}`, created_at: askedAt, created_by: null });
}
const range = (a: string, b: string, skip = true) => ({ choice: "range", from: a, to: b, skip });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("GITHUB_DISPATCH_TOKEN", "test-token-not-real");
  role = "owner";
  tables = { issues: [], issue_requests: [], issue_sources: [], feed_items: items("2027-01-05", 10) };
  reads = []; calls = []; seq = 0;
  github([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the limits, counted over all kinds (AC-1909)", () => {
  const read = (runs: ReturnType<typeof run>[]): NewsletterRun[] => runs.map((r) => ({ id: r.id, status: r.status, conclusion: r.conclusion, url: r.html_url, createdAt: r.created_at, scheduled: /scheduled/.test(r.display_title) }));
  const scheduled = "newsletter regulatory scheduled 2026-12";
  const states: [string, ReturnType<typeof run>[], string, number, string | null][] = [
    ["none today", [run(60 * 24)], "ok", 3, null],
    ["3 generated today, 2 of them of another kind", [run(60, "newsletter weekly generated"), run(120, "newsletter weekly generated"), run(180)], "limit", 0, "2027-01-14T20:00:00.000Z"],
    ["one started 10 minutes ago", [run(10)], "cooldown", 2, "2027-01-14T12:20:00.000Z"],
    ["one running", [run(5, undefined, "in_progress")], "running", 2, "2027-01-14T12:25:00.000Z"],
    ["one waiting behind a running one", [run(3, undefined, "queued"), run(50, scheduled, "in_progress")], "running", 2, "2027-01-14T12:27:00.000Z"],
    ["a scheduled one running", [run(50, scheduled, "in_progress")], "running", 3, null],
    ["3 scheduled today and none generated", [run(40, "newsletter regulatory scheduled backup", "completed", "schedule"), run(160, "newsletter regulatory scheduled backup", "completed", "schedule"), run(280, scheduled)], "ok", 3, null],
  ];
  it.each(states)("%s", async (_, runs, reason, remaining, nextAt) => {
    expect(allowance(read(runs), NOW)).toEqual({ remaining, reason, nextAt });
    github(runs);
    const res = await press(range("2027-01-01", "2027-01-14"));
    expect(res.status).toBe(reason === "ok" ? 202 : 429);
    expect(await json(res)).toMatchObject(reason === "ok" ? { remaining: remaining - 1 } : { reason, nextAt, error: expect.any(String) });
    expect(starts()).toHaveLength(reason === "ok" ? 1 : 0);
    expect(requests()).toHaveLength(reason === "ok" ? 1 : 0);
  });

  it("the day is Tbilisi's", () => {
    // 20:30 UTC yesterday is 00:30 today there; 19:30 UTC is yesterday
    expect(allowance(read([run(15.5 * 60), run(16.5 * 60)]), NOW).remaining).toBe(2);
  });

  it("the state for the button: the runs left, and the step a run is on", async () => {
    github([run(60)]);
    expect(await json(await look(""))).toMatchObject({ remaining: 2, reason: "ok" });
    expect(reads, "the state reads no table").toEqual([]);
    expect(calls.every((c) => c.redirect === "error"), "the token is never sent on to another address").toBe(true);
  });
});

describe("who may ask (AC-2210)", () => {
  it.each([["viewer", 403], ["", 403], [null, 401]] as const)("%s", async (who, status) => {
    role = who;
    for (const res of [await look(""), await look("?choice=since"), await press({ choice: "since", skip: true })]) {
      expect(res.status).toBe(status);
      expect(Object.keys(await json(res))).toEqual(["error"]);
    }
    expect([reads, calls, tables["issue_requests"]], "neither the database's rows nor GitHub is asked").toEqual([[], [], []]);
  });
});

describe("a start", () => {
  it("stores the choice and passes on the four inputs only: no date, no tick", async () => {
    const res = await press(range("2027-01-01", "2027-01-14"));
    expect(res.status).toBe(202);
    const [row] = requests();
    expect(row).toMatchObject({ kind: "regulatory", origin: "generated", period_start: "2027-01-01", period_end: "2027-01-14", skip_covered: true, created_by: OWNER });
    expect(Object.keys(row).sort()).toEqual(["created_at", "created_by", "id", "kind", "origin", "period_end", "period_start", "skip_covered"]);
    expect(starts()).toEqual([{
      url: "https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/newsletter.yml/dispatches", method: "POST", redirect: "error",
      body: { ref: "main", inputs: { kind: "regulatory", origin: "generated", period: "", request: row.id } },
    }]);
    expect(JSON.stringify(await json(res))).not.toContain("test-token");
  });

  it("the start of 'Since my last issue' is the server's, whatever the browser sends", async () => {
    issue("2027-01-01", "2027-01-03", "2027-01-03T10:00:00+00:00");
    await press({ choice: "since", skip: true, from: "2020-01-01", start: "2020-01-01", period_start: "2020-01-01", origin: "scheduled", created_by: "x", kind: "weekly" });
    expect(requests()[0]).toMatchObject({ period_start: "2027-01-05", period_end: "2027-01-14", origin: "generated", kind: "regulatory", created_by: OWNER });
  });

  it("a double press starts one run", async () => {
    // both presses pass the run list, which does not show the first run yet
    const both = await Promise.all([press(range("2027-01-01", "2027-01-14")), press(range("2027-01-01", "2027-01-14"))]);
    expect(both.map((r) => r.status).sort()).toEqual([202, 429]);
    expect(starts()).toHaveLength(1);
    vi.setSystemTime(new Date(NOW.getTime() + 20_000));
    expect((await press(range("2027-01-01", "2027-01-14"))).status, "nor does a third, 20 seconds later").toBe(429);
    expect(starts()).toHaveLength(1);
  });

  it("after GitHub refused a start, an early press stands down and stores nothing, so it does not start the minute again", async () => {
    const at = async (seconds: number) => {
      vi.setSystemTime(new Date(NOW.getTime() + seconds * 1000));
      return (await press(range("2027-01-01", "2027-01-14"))).status;
    };
    github([], 422);
    expect([await at(0), requests().length]).toEqual([502, 1]);
    github([]);
    expect([await at(50), requests().length, starts().length]).toEqual([429, 1, 1]);
    expect([await at(100), requests().length, starts().length]).toEqual([202, 2, 2]);
  });

  it("says so when GitHub refuses, when it cannot be reached and when the token is not set", async () => {
    github([], 422);
    expect((await press(range("2027-01-01", "2027-01-14"))).status).toBe(502);
    vi.setSystemTime(new Date(NOW.getTime() + 120_000));
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("test-token-not-real"); }));
    const res = await press(range("2027-01-01", "2027-01-14"));
    expect([res.status, (await json(res)).error]).toEqual([502, "GitHub could not be reached."]);
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", "");
    expect((await press(range("2027-01-01", "2027-01-14"))).status).toBe(503);
    expect((await look("")).status).toBe(503);
    expect((await look("?choice=since&skip=1")).status, "the counts need no token").toBe(200);
  });
});

it("a refused period starts nothing (AC-2203)", async () => {
  tables["feed_items"].push(...items("2026-12-01", 2));
  const bad: [unknown, string][] = [
    [range("2026-10-01", "2027-01-14"), "A period can hold at most 92 days."],
    [range("2027-01-01", "2027-01-15"), "The second date cannot be later than today."],
    [range("2027-01-14", "2027-01-01"), "The first date cannot be later than the second."],
    [range("2026-13-45", "2027-01-01"), "The first date is not a date."],
    [range("2027-01-01", "2027-01-05'; drop table x; --"), "The second date is not a date."],
    [{ choice: "month", month: "2026-10", skip: true }, "This month is not on the list."],
    [{ choice: "month", month: "2027-01", skip: true }, "This month is not on the list."],
    [{ choice: "everything", skip: true }, "Choose a period."],
    [{ ...range("2027-01-01", "2027-01-14"), skip: "yes" }, "The tick box is neither on nor off."],
    [{ choice: "since" }, "The tick box is neither on nor off."],
    ["not json", "The request could not be read."], ["[]", "The tick box is neither on nor off."], ["null", "The request could not be read."],
  ];
  for (const [body, error] of bad) {
    const res = await press(body);
    expect([res.status, await json(res)], JSON.stringify(body)).toEqual([400, { error }]);
  }
  expect([calls, requests()]).toEqual([[], []]);
  expect((await press({ choice: "month", month: "2026-12", skip: true })).status, "a listed month is accepted").toBe(202);
  expect(requests()[0]).toMatchObject({ period_start: "2026-12-01", period_end: "2026-12-31" });
});

const NOT_RUN = "No issue was started, and no run was used.";

/** The form's words for a choice, then the press: refused with nothing stored and nothing started, or one run. */
async function check(body: { from: string; to: string; skip: boolean }, words: { count?: string; note?: string; refusal?: string }) {
  const seen = await json(await look(`?choice=range&from=${body.from}&to=${body.to}&skip=${body.skip ? 1 : 0}`));
  expect(calls, "looking calls no outside service").toEqual([]);
  if (words.count) expect(seen.count).toBe(words.count);
  expect(seen.refusal).toBe(words.refusal ?? null);
  expect(seen.notes).toEqual(words.note ? [words.note] : []);
  const res = await press({ choice: "range", ...body });
  if (words.refusal) expect([res.status, (await json(res)).error, requests(), calls]).toEqual([409, words.refusal, [], []]);
  else expect([res.status, starts().length, requests().map((r) => r.skip_covered)]).toEqual([202, 1, [body.skip]]);
}
const JANUARY = { from: "2027-01-01", to: "2027-01-14", skip: true };

describe("nothing new starts nothing (AC-2206)", () => {
  it("an earlier issue had them all; the runs left stay the same", async () => {
    issue("2027-01-01", "2027-01-14", "2027-01-14T11:00:00+00:00");
    github([run(60)]);
    const left = async () => { const n = (await json(await look(""))).remaining; calls = []; return n; };
    expect(await left()).toBe(2);
    await check(JANUARY, { count: "0 new items · 10 left out (an earlier issue already had them)", refusal: `Nothing new: an earlier issue already had every Radar item of this period. ${NOT_RUN}` });
    expect(await left()).toBe(2);
  });
  it("no item at all", () => check({ ...JANUARY, to: "2027-01-02" }, { refusal: `No Radar items in this period. ${NOT_RUN}` }));
  it("a refused issue and one of the weekly kind had nothing", async () => {
    issue("2027-01-01", "2027-01-14", "2027-01-14T11:00:00+00:00", { status: "rejected" });
    issue("2027-01-01", "2027-01-14", "2027-01-14T11:00:00+00:00", { kind: "weekly" });
    await check(JANUARY, { count: "10 new items" });
  });
  it("a copy of a title an issue summarised is left out", async () => {
    issue("2026-12-01", "2026-12-31", "2027-01-03T04:30:00+00:00");
    const [original] = items("2026-12-20", 1);
    tables["feed_items"].push(original, { ...original, link: "https://x.test/copy", published_at: "2027-01-06T08:00:00+00:00", as_of: "2027-01-06T08:00:00+00:00" });
    tables["issue_sources"].push({ issue_id: 1, position: 1, item_link: original.link, used: true }, { issue_id: 1, position: 2, item_link: null, used: true });
    await check(JANUARY, { count: "10 new items · 1 left out (an earlier issue already had it)" });
  });
});

describe("little is said and still starts (AC-2206)", () => {
  it.each([[3, "Only 3 new items in this period. The issue will be short."], [1, "Only 1 new item in this period. The issue will be short."], [5, undefined]] as const)("%i", async (n, note) => {
    tables["feed_items"] = items("2027-01-05", n);
    await check(JANUARY, { note });
  });
});

describe("only items that cannot be summarised (AC-2211)", () => {
  it("6 of them: refused", () => {
    tables["feed_items"] = items("2027-01-05", 6, "boe");
    return check(JANUARY, { refusal: `Nothing new that can be summarised: the 6 new items are from sources whose terms do not allow it. ${NOT_RUN}` });
  });
  it("one of them: the words for one", () => {
    tables["feed_items"] = items("2027-01-05", 1, "a-source-nobody-knows");
    return check(JANUARY, { refusal: `Nothing new that can be summarised: the 1 new item is from a source whose terms do not allow it. ${NOT_RUN}` });
  });
  it("4 of them and 2 others: short, and started", () => {
    tables["feed_items"] = [...items("2027-01-05", 4, "boe"), ...items("2027-01-05", 2)];
    return check(JANUARY, { count: "2 new items · 4 more are title and link only (their source's terms do not allow a summary)", note: "Only 2 new items in this period. The issue will be short." });
  });
});

describe("the tick off (AC-2213)", () => {
  const OFF = { ...JANUARY, skip: false };
  const had = (rows: Row[]) => { tables["feed_items"] = rows; issue("2027-01-01", "2027-01-14", "2027-01-14T11:00:00+00:00"); };
  it("190 and 6", () => {
    had([...items("2027-01-05", 190), ...items("2027-01-05", 6, "boe")]);
    return check(OFF, { count: "190 items in this period · 6 more are title and link only (their source's terms do not allow a summary)" });
  });
  it.each([[3, "Only 3 items in this period. The issue will be short."], [1, "Only 1 item in this period. The issue will be short."]] as const)("%i", (n, note) => {
    had(items("2027-01-05", n));
    return check(OFF, { note });
  });
  it("6 that cannot be summarised", () => {
    had(items("2027-01-05", 6, "boe"));
    return check(OFF, { refusal: `Nothing that can be summarised: the 6 items of this period are from sources whose terms do not allow it. ${NOT_RUN}` });
  });
  it("no item", () => {
    had([]);
    return check(OFF, { refusal: `No Radar items in this period. ${NOT_RUN}` });
  });
  it("'Since my last issue' is the same pair of days with the tick on or off", async () => {
    issue("2027-01-01", "2027-01-03", "2027-01-03T10:00:00+00:00");
    const [on, off] = [await json(await look("?choice=since&skip=1")), await json(await look("?choice=since&skip=0"))];
    expect(on.words).toBe("From January 5 to January 14, 2027");
    expect(off.words).toBe(on.words);
    expect([on.count, off.count]).toEqual(["10 new items", "10 items in this period"]);
  });
});

it("names the older items however long ago: the read goes back to the earliest issue, not to 91 days (AC-2202, state C)", async () => {
  issue("2026-08-01", "2026-08-10", "2026-08-11T04:30:00+00:00");
  tables["feed_items"].push(...items("2026-08-15", 1));
  const seen = await json(await look("?choice=since&skip=1"));
  expect(seen.words).toBe("From January 5 to January 14, 2027");
  expect(seen.notes).toEqual(["1 older item, from August 15, 2026, is in no issue and is not in this one. Use 'From - to' for it."]);
});

it("opening the form: no earlier issue, the months, and every item however many (paged)", async () => {
  tables["feed_items"] = [...items("2026-12-20", 1200), ...items("2026-11-20", 1)];
  const seen = await json(await look("?choice=since&skip=1"));
  expect(seen).toMatchObject({ words: "From December 16, 2026 to January 14, 2027", count: "1200 new items", refusal: null, notes: ["No earlier issue. This covers the last 30 days."] });
  expect(seen.months).toEqual([{ month: "2026-12", label: "December 2026", partial: false }, { month: "2026-11", label: "November 2026", partial: true }]);
  expect(calls).toEqual([]);
});

it("the form asks this site's own route and no other address", () => {
  const code = readFileSync(path.resolve(import.meta.dirname, "../app/components/GenerateNewsletter.tsx"), "utf-8").replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm, "");
  expect(code).toContain('const ROUTE = "/api/newsletter/generate";');
  expect(code).not.toMatch(/https?:|["'`]\/\/|XMLHttpRequest|sendBeacon|WebSocket|EventSource/);
  // one place calls out, with the address `ask` was given, whatever name `fetch` might be passed on under
  expect(code.match(/\bfetch\b/g)).toHaveLength(1);
  expect(code).toContain("fetch(address, {");
  expect(code.match(/\baddress\b/g), "the address is what `ask` was given: named and used, never changed").toHaveLength(2);
  const asked = [...code.replace("function ask<T>(address: string", "").matchAll(/\bask\b(?:<\w+>)?\(?([^,)]*)/g)].map((m) => m[1]);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.filter((a) => a !== "ROUTE" && a !== "`${ROUTE}?${query}`")).toEqual([]);
});

it("the steps are read from the names newsletter.yml gives them", () => {
  const file = readFileSync(path.resolve(import.meta.dirname, "../../.github/workflows/newsletter.yml"), "utf-8");
  const names = [...file.slice(file.indexOf("\n  write:")).matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1]);
  const at = (name: string) => phaseOf([{ name: "Set up job", status: "completed" }, { name, status: "in_progress" }]);
  expect(names.map((n) => [n.split(/[ ,(]/)[0], at(n)]).filter(([, p]) => p !== "starting")).toEqual([
    ["Reading", "reading"], ["The", "writing"], ["Writing", "writing"], ["Checking", "checking"], ["Writing", "retry"], ["Checking", "checking"], ["Remove", "checking"],
  ]);
  expect(phaseOf([])).toBe("starting");
});

// ── PLAN-0011 T11: Generate at Markets → Weekly (SPEC-0020 REQ-2009; AC-2010) ──────────────────────────────────────
// NOW is Thursday 14 January 2027: the last finished week is the one of Friday 8 January. New York is closed on Friday
// 1 January and Friday 25 December, so those weeks' last trading day is the Thursday.
describe("Generate at Markets → Weekly (PLAN-0011 T11)", () => {
  const pressWeekly = (body: unknown) => weeklyPOST(new Request("https://site.test/api/weekly/generate", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  const lookWeekly = (query: string) => weeklyGET(new Request(`https://site.test/api/weekly/generate${query}`));
  const closes = (day: string, funds: readonly string[] = FUNDS): Row[] => funds.map((series_id) => ({ series_id, observation_date: day, value: 100 }));
  const posts = (day: string, n: number, source_id = "deepmind"): Row[] => Array.from({ length: n }, (_, i) => ({
    kind: "news", source_id, title: `Post ${i}`, link: `https://x.test/${source_id}/${day}/${i}`, published_at: `${day}T08:00:00+00:00`,
  }));
  const NO_RUN = "No letter was started, and no run was used.";
  const NOT_STORED_YET = `The closes of this week's last trading day are not stored yet. ${NO_RUN}`;
  const LAST = { week: "last" };
  const WEEKLY_KEYS = ["created_at", "created_by", "id", "kind", "origin", "period_end", "period_start"];

  beforeEach(() => {
    // the last finished week whole: six closes on Thursday 31 December (1 January is a closed Friday) and on 8 January
    tables["observations_latest"] = [...closes("2026-12-31"), ...closes("2027-01-08")];
    tables["feed_items"].push(...posts("2027-01-05", 3));
  });

  it("the week is named by its Friday and written as the job writes it", () => {
    expect(lastFinishedFriday(NOW)).toBe("2027-01-08");
    expect(lastFinishedFriday(new Date("2027-01-08T23:59:00Z")), "a Friday is not over before midnight UTC").toBe("2027-01-01");
    expect(lastFinishedFriday(new Date("2027-01-09T00:00:00Z"))).toBe("2027-01-08");
    expect([weekWords("2026-12-18"), weekWords("2026-12-04"), weekWords("2027-01-01")]).toEqual(["December 12 – 18, 2026", "November 28 – December 4, 2026", "December 26, 2026 – January 1, 2027"]);
  });

  it("the fixed lists are the job's own: the six funds, the companies and the closed Fridays", () => {
    const python = (name: string) => readFileSync(path.resolve(import.meta.dirname, "../../ingest", name), "utf-8");
    const facts = python("weekly_facts.py");
    expect([...facts.match(/^FUNDS = \((.+)\)$/m)![1].matchAll(/"(\w+)"/g)].map((m) => m[1])).toEqual([...FUNDS]);
    const closed = facts.slice(facts.indexOf("CLOSED_FRIDAYS = "), facts.indexOf("# The fixed texts"));
    expect([...closed.matchAll(/"(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1])).toEqual([...CLOSED_FRIDAYS]);
    const terms = python("weekly_terms.py");
    const ids = [...terms.slice(terms.indexOf("TERMS: dict"), terms.indexOf("COMPANIES = ")).matchAll(/^ {4}"(\w+)": Terms\(/gm)].map((m) => m[1]);
    expect(terms).toContain('COMPANIES = frozenset(TERMS) - {"finnhub"}');
    expect(ids.filter((id) => id !== "finnhub").sort()).toEqual([...OWN_POSTS].sort());
    const allowed = [...terms.matchAll(/^ {4}"(\w+)": Terms\(True,/gm)].map((m) => m[1]);
    expect(allowed.filter((id) => id !== "finnhub").sort(), "the sources the writer may be given").toEqual([...WRITER_POSTS].sort());
  });

  it("opening the form: the last finished week, what is stored for it, and the past weeks with closes and posts", async () => {
    tables["observations_latest"].push(
      ...closes("2026-12-11"), ...closes("2026-12-18"), // a whole week
      ...closes("2026-12-24", FUNDS.slice(0, 4)), // the Thursday before the closed 25 December: four funds only
      ...closes("2026-12-04"), // with 11 December a week with closes — and no post
    );
    tables["feed_items"].push(...posts("2026-12-15", 1), ...posts("2026-12-22", 2, "openai"), ...posts("2026-12-29", 1, "nvidia"), ...posts("2026-12-01", 4, "theverge"));
    const res = await lookWeekly("?week=last");
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      friday: "2027-01-08", start: "2027-01-02", end: "2027-01-08", words: "January 2 – 8, 2027", partial: false, refusal: null, notes: [], lastClose: "2027-01-08",
      count: "6 of 6 funds with a close at both ends of the week · 3 posts by AI companies",
      weeks: [
        // 31 December has six closes and 24 December four: four funds have both ends, in this week and in the one before
        { friday: "2027-01-01", label: "December 26, 2026 – January 1, 2027", partial: true },
        { friday: "2026-12-25", label: "December 19 – 25, 2026", partial: true },
        { friday: "2026-12-18", label: "December 12 – 18, 2026", partial: false },
      ],
    });
    expect(calls, "looking calls no outside service").toEqual([]);
    const one = await json(await lookWeekly("?week=2026-12-25"));
    expect(one).toMatchObject({ friday: "2026-12-25", start: "2026-12-19", end: "2026-12-25", words: "December 19 – 25, 2026", partial: true, refusal: null });
    // its two posts are OpenAI's, which the writer is not given (ingest/weekly_terms.py): listed, and no AI part
    expect(one.count).toBe("4 of 6 funds with a close at both ends of the week · 0 posts by AI companies");
    expect(one.notes).toEqual([
      "Partial: only 4 of the 6 funds have a stored close at both ends of the week. The others are named under “Not in this issue”.",
      "Partial: no post by an AI company that may be summarised is stored for this week. The letter will have no AI part.",
    ]);
  });

  it("the list reaches back 26 weeks and no further, and the oldest week still finds its earlier close", async () => {
    expect(MAX_WEEKS).toBe(26);
    // Friday 10 July 2026 is 26 weeks before 8 January 2027; the Friday before it, 3 July, is a closed one
    tables["observations_latest"].push(...closes("2026-06-26"), ...closes("2026-07-02"), ...closes("2026-07-10"));
    tables["feed_items"].push(...posts("2026-06-30", 1), ...posts("2026-07-07", 1));
    expect((await json(await lookWeekly("?week=last"))).weeks).toEqual([{ friday: "2026-07-10", label: "July 4 – 10, 2026", partial: false }]);
    expect((await pressWeekly({ week: "2026-07-03" })).status, "27 weeks back: closes and a post, and not on the list").toBe(400);
  });

  it("a post belongs to the week by its UTC day, Saturday 00:00 to Friday 24:00, as the job reads them", async () => {
    const at = (published_at: string, n: number): Row => ({ kind: "news", source_id: "mistral", title: `Post ${n}`, link: `https://x.test/edge/${n}`, published_at });
    tables["feed_items"] = [at("2027-01-01T23:59:00+00:00", 1), at("2027-01-02T00:00:00+00:00", 2), at("2027-01-08T23:59:00+00:00", 3), at("2027-01-09T00:00:00+00:00", 4)];
    expect((await json(await lookWeekly("?week=last"))).count).toBe("6 of 6 funds with a close at both ends of the week · 2 posts by AI companies");
  });

  it("the earlier end of a week is the last close on or before the Friday before, however many weeks ago", async () => {
    tables["observations_latest"] = [...closes("2026-12-18"), ...closes("2027-01-08")];
    expect(await json(await lookWeekly("?week=last"))).toMatchObject({ partial: false, refusal: null, count: "6 of 6 funds with a close at both ends of the week · 3 posts by AI companies" });
  });

  it("a press for 'last' after the week has changed starts nothing: the form says which Friday it showed", async () => {
    const stale = await pressWeekly({ week: "last", friday: "2027-01-01" });
    expect([stale.status, (await json(stale)).error, requests(), calls]).toEqual([409, "The last finished week has changed since the form was opened. Open the form again. No letter was started, and no run was used.", [], []]);
    expect((await pressWeekly({ week: "last", friday: "2027-01-08" })).status).toBe(202);
    expect(Object.keys(requests()[0]).sort(), "the Friday is compared, never stored").toEqual(WEEKLY_KEYS);
  });

  it("a start stores the week and passes on the four inputs only: the kind is the place's, no date leaves the site", async () => {
    const res = await pressWeekly(LAST);
    expect(res.status).toBe(202);
    const [row] = requests();
    expect(row).toMatchObject({ kind: "weekly", origin: "generated", period_start: "2027-01-02", period_end: "2027-01-08", created_by: OWNER });
    expect(Object.keys(row).sort()).toEqual(WEEKLY_KEYS);
    expect(starts()).toEqual([{
      url: "https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/newsletter.yml/dispatches", method: "POST", redirect: "error",
      body: { ref: "main", inputs: { kind: "weekly", origin: "generated", period: "", request: row.id } },
    }]);
    expect(JSON.stringify(await json(res))).not.toContain("test-token");
  });

  it("the kind, the origin, the days and the request are the server's, whatever the browser sends", async () => {
    tables["observations_latest"].push(...closes("2026-12-11"), ...closes("2026-12-18"));
    tables["feed_items"].push(...posts("2026-12-15", 1));
    const res = await pressWeekly({ week: "2026-12-18", kind: "regulatory", origin: "scheduled", period: "2020-01-03", period_start: "2020-01-01", period_end: "2020-01-03", start: "2020-01-01", friday: "2026-12-18", request: "x", created_by: "x", ref: "other", links: ["https://x.test"], focus: ["x"], skip: true });
    expect(res.status).toBe(202);
    const [row] = requests();
    expect(row).toMatchObject({ kind: "weekly", origin: "generated", period_start: "2026-12-12", period_end: "2026-12-18", created_by: OWNER });
    expect(Object.keys(row).sort()).toEqual(WEEKLY_KEYS);
    expect(starts()[0].body).toEqual({ ref: "main", inputs: { kind: "weekly", origin: "generated", period: "", request: row.id } });
  });

  it("a week that is not on the list starts nothing", async () => {
    tables["observations_latest"].push(...closes("2026-12-04"), ...closes("2026-12-11")); // closes, no post: not listed
    const bad: [unknown, string][] = [
      [{ week: "2026-12-11" }, "This week is not on the list."],
      [{ week: "2027-01-08" }, "This week is not on the list."], // the last finished week is asked for as "last"
      [{ week: "2027-01-15" }, "This week is not on the list."],
      [{ week: "2026-12-17" }, "This week is not on the list."],
      [{ week: "2026-12-18'; drop table x; --" }, "This week is not on the list."],
      [{ week: "" }, "This week is not on the list."],
      [{ week: 5 }, "Choose a week."], [{ week: ["last"] }, "Choose a week."], [{ week: null }, "Choose a week."], [{}, "Choose a week."], ["[]", "Choose a week."],
      ["not json", "The request could not be read."], ["null", "The request could not be read."],
    ];
    for (const [body, error] of bad) {
      const res = await pressWeekly(body);
      expect([res.status, await json(res)], JSON.stringify(body)).toEqual([400, { error }]);
    }
    expect([calls, requests()]).toEqual([[], []]);
  });

  describe("a week a run could not write from is refused before anything is stored or started", () => {
    const refusedWith = async (refusal: string) => {
      expect((await json(await lookWeekly("?week=last"))).refusal).toBe(refusal);
      const res = await pressWeekly(LAST);
      expect([res.status, (await json(res)).error, requests(), calls]).toEqual([409, refusal, [], []]);
    };
    it("Friday's closes are not stored yet", () => {
      tables["observations_latest"] = [...closes("2026-12-31"), ...closes("2027-01-07")];
      return refusedWith(NOT_STORED_YET);
    });
    it("on a closed Friday the Thursday's closes finish the week", async () => {
      vi.setSystemTime(new Date("2027-01-02T06:00:00Z"));
      tables["observations_latest"] = [...closes("2026-12-24"), ...closes("2026-12-31")];
      tables["feed_items"].push(...posts("2026-12-29", 1));
      expect(await json(await lookWeekly("?week=last"))).toMatchObject({ friday: "2027-01-01", refusal: null, partial: false });
      tables["observations_latest"] = [...closes("2026-12-24"), ...closes("2026-12-30")];
      expect((await json(await lookWeekly("?week=last"))).refusal).toBe(NOT_STORED_YET);
    });
    const NOTHING = `Nothing to write from is stored for this week: no fund has a close at both ends of it, and there is no post by an AI company that may be summarised. ${NO_RUN}`;
    it("nothing at all is stored for the week", () => {
      tables["observations_latest"] = closes("2026-12-31");
      tables["feed_items"] = [];
      return refusedWith(NOTHING);
    });
    it("closes at one end only, or of different funds at the two ends, and the only posts are OpenAI's: the run would stop with 'no material'", async () => {
      tables["feed_items"] = posts("2027-01-05", 2, "openai");
      tables["observations_latest"] = closes("2027-01-08");
      await refusedWith(NOTHING);
      tables["observations_latest"] = [...closes("2026-12-31", ["QQQ"]), ...closes("2027-01-08", ["SPY"])];
      await refusedWith(NOTHING);
    });
  });

  it("a thin week is marked partial from the data and still starts", async () => {
    tables["feed_items"] = posts("2027-01-05", 1, "theverge"); // an outlet's item is no own post
    const seen = await json(await lookWeekly("?week=last"));
    expect(seen).toMatchObject({ partial: true, refusal: null, count: "6 of 6 funds with a close at both ends of the week · 0 posts by AI companies" });
    expect(seen.notes).toEqual(["Partial: no post by an AI company that may be summarised is stored for this week. The letter will have no AI part."]);
    tables["observations_latest"] = [];
    tables["feed_items"] = posts("2027-01-05", 1);
    const other = await json(await lookWeekly("?week=last"));
    expect(other).toMatchObject({ partial: true, refusal: null, count: "0 of 6 funds with a close at both ends of the week · 1 post by AI companies" });
    expect(other.notes).toEqual(["Partial: no fund has a stored close at both ends of the week. The letter will have no fund figures."]);
    expect((await pressWeekly(LAST)).status).toBe(202);
  });

  // PLAN-0011, deviation of 2026-12-28: the third choice, From and To. NOW is Thursday 14 January 2027.
  describe("my own dates", () => {
    const own = (from: unknown, to: unknown) => ({ week: "own", from, to });
    const lookOwn = async (from: string, to: string) => json(await lookWeekly(`?week=own&from=${from}&to=${to}`));
    const refused = async (from: unknown, to: unknown, error: string) => {
      const res = await pressWeekly(own(from, to));
      expect([res.status, await json(res)], `${from} to ${to}`).toEqual([400, { error }]);
      expect([requests(), calls], "nothing is stored and nothing is started").toEqual([[], []]);
    };

    it("a period across two weeks: what is stored for exactly these days, and the two dates in the stored request alone", async () => {
      tables["observations_latest"] = [...closes("2026-12-08"), ...closes("2026-12-11"), ...closes("2026-12-15"), ...closes("2027-01-08")];
      tables["feed_items"] = [...posts("2026-12-08", 1), ...posts("2026-12-09", 1), ...posts("2026-12-15", 1, "mistral"), ...posts("2026-12-16", 1, "nvidia")];
      expect(await lookOwn("2026-12-09", "2026-12-15")).toEqual({
        friday: null, start: "2026-12-09", end: "2026-12-15", words: "December 9 – 15, 2026", partial: false, refusal: null, notes: [], lastClose: "2027-01-08", weeks: [],
        count: "6 of 6 funds with a close at both ends of the period · 2 posts by AI companies",
      });
      expect(calls, "looking calls no outside service").toEqual([]);
      expect((await pressWeekly({ ...own("2026-12-09", "2026-12-15"), origin: "scheduled", kind: "regulatory", period: "2026-12-18" })).status).toBe(202);
      const [row] = requests();
      expect(row).toMatchObject({ kind: "weekly", origin: "generated", period_start: "2026-12-09", period_end: "2026-12-15", created_by: OWNER });
      expect(Object.keys(row).sort()).toEqual(WEEKLY_KEYS);
      expect(starts()[0].body, "no date leaves the site").toEqual({ ref: "main", inputs: { kind: "weekly", origin: "generated", period: "", request: row.id } });
    });

    it("a period across New Year", async () => {
      tables["observations_latest"].push(...closes("2026-12-28"));
      tables["feed_items"].push(...posts("2026-12-30", 1));
      expect(await lookOwn("2026-12-29", "2027-01-06")).toMatchObject({ words: "December 29, 2026 – January 6, 2027", partial: false, count: "6 of 6 funds with a close at both ends of the period · 4 posts by AI companies" });
    });

    it("a closed market day at each end: the last close before each counts", async () => {
      // Friday 25 December and Friday 1 January are closed: the closes of the two Thursdays
      tables["observations_latest"] = [...closes("2026-12-24"), ...closes("2026-12-31"), ...closes("2027-01-08")];
      tables["feed_items"] = posts("2026-12-28", 1);
      expect(await lookOwn("2026-12-25", "2027-01-01")).toMatchObject({ start: "2026-12-25", end: "2027-01-01", refusal: null, partial: false, count: "6 of 6 funds with a close at both ends of the period · 1 post by AI companies" });
      expect((await pressWeekly(own("2026-12-25", "2027-01-01"))).status).toBe(202);
    });

    it("a To in the future, or after the last stored close, starts nothing", async () => {
      const late = "“To” is too late: closes are stored up to January 8, 2027.";
      await refused("2027-01-04", "2027-01-20", late);
      await refused("2027-01-04", "2027-01-09", late);
      tables["observations_latest"] = [];
      await refused("2027-01-04", "2027-01-08", "No closes are stored for the last two months, so no dates can be chosen.");
    });

    it("From after To starts nothing", () => refused("2027-01-08", "2027-01-04", "“From” is after “To”."));

    it("a period too long or too short starts nothing; 3 and 31 days are allowed", async () => {
      expect([MIN_OWN_DAYS, MAX_OWN_DAYS]).toEqual([3, 31]);
      const python = readFileSync(path.resolve(import.meta.dirname, "../../ingest/weekly_facts.py"), "utf-8");
      expect(python, "the job's own two limits").toContain(`OWN_DAYS = (${MIN_OWN_DAYS}, ${MAX_OWN_DAYS})`);
      await refused("2026-12-08", "2027-01-08", "The period is too long: 32 days. Choose 3 to 31 days.");
      await refused("2027-01-07", "2027-01-08", "The period is too short: 2 days. Choose 3 to 31 days.");
      for (const from of ["2026-12-09", "2027-01-06"]) expect((await lookOwn(from, "2027-01-08")).error, from).toBeUndefined();
    });

    it("anything that is no date written as YYYY-MM-DD starts nothing", async () => {
      for (const bad of ["", null, undefined, 5, ["2027-01-04"], "2027-1-4", "2027-02-30", "04/01/2027", "2027-01-04T00:00:00Z", " 2027-01-04", "2027-01-04'; --"]) {
        await refused(bad, "2027-01-08", "“From” is not a date.");
        await refused("2027-01-04", bad, "“To” is not a date.");
      }
    });

    it("marked partial when something is missing; with nothing to write from it does not start and uses no run", async () => {
      tables["observations_latest"] = [...closes("2026-12-31", FUNDS.slice(0, 4)), ...closes("2027-01-06")];
      tables["feed_items"] = [];
      const seen = await lookOwn("2027-01-02", "2027-01-06");
      expect(seen).toMatchObject({ partial: true, refusal: null, count: "4 of 6 funds with a close at both ends of the period · 0 posts by AI companies" });
      expect(seen.notes).toEqual([
        "Partial: only 4 of the 6 funds have a stored close at both ends of the period. The others are named under “Not in this issue”.",
        "Partial: no post by an AI company that may be summarised is stored for these dates. The letter will have no AI part.",
      ]);
      tables["observations_latest"] = closes("2027-01-06");
      const nothing = `Nothing to write from is stored for these dates: no fund has a close at both ends of them, and there is no post by an AI company that may be summarised. ${NO_RUN}`;
      expect((await lookOwn("2027-01-02", "2027-01-06")).refusal).toBe(nothing);
      const res = await pressWeekly(own("2027-01-02", "2027-01-06"));
      expect([res.status, (await json(res)).error, requests(), calls]).toEqual([409, nothing, [], []]);
    });

    it("dates that are a finished week are that week, in its words and by its rule", async () => {
      expect(await lookOwn("2027-01-02", "2027-01-08")).toMatchObject({ words: "January 2 – 8, 2027", count: "6 of 6 funds with a close at both ends of the week · 3 posts by AI companies", refusal: null });
    });

    it("the shared limit holds: 3 runs a day, 30 minutes apart, over all choices", async () => {
      github([run(10)]);
      expect((await pressWeekly(own("2027-01-04", "2027-01-08"))).status).toBe(429);
      github([run(60), run(120, "newsletter weekly generated"), run(180)]);
      expect((await pressWeekly(own("2027-01-04", "2027-01-08"))).status).toBe(429);
      expect([requests(), starts()]).toEqual([[], []]);
    });
  });

  describe("one count over both kinds (AC-2010)", () => {
    const scheduled = "newsletter weekly scheduled 2027-01-08";
    const states: [string, ReturnType<typeof run>[], string, number, string | null][] = [
      ["none today", [run(60 * 24)], "ok", 3, null],
      ["3 generated today over both kinds", [run(60, "newsletter weekly generated"), run(120), run(180, "newsletter weekly generated")], "limit", 0, "2027-01-14T20:00:00.000Z"],
      ["one generated 10 minutes ago, of the other kind", [run(10)], "cooldown", 2, "2027-01-14T12:20:00.000Z"],
      ["a facts-only start 10 minutes ago counts as a start", [run(10, "newsletter weekly-facts generated 2026-12-18")], "cooldown", 2, "2027-01-14T12:20:00.000Z"],
      ["one running, of the other kind", [run(5, undefined, "in_progress")], "running", 2, "2027-01-14T12:25:00.000Z"],
      ["one waiting", [run(3, "newsletter weekly generated", "queued"), run(50, scheduled, "in_progress")], "running", 2, "2027-01-14T12:27:00.000Z"],
      ["a scheduled weekly one running", [run(50, scheduled, "in_progress")], "running", 3, null],
      ["scheduled ones of both kinds today, and a Saturday backup", [run(40, "newsletter weekly scheduled backup", "completed", "schedule"), run(160, "newsletter regulatory scheduled backup", "completed", "schedule"), run(280, scheduled)], "ok", 3, null],
    ];
    it.each(states)("%s", async (_, runs, reason, remaining, nextAt) => {
      github(runs);
      expect(await json(await lookWeekly(""))).toMatchObject({ remaining, reason, nextAt });
      calls = [];
      const res = await pressWeekly(LAST);
      expect(res.status).toBe(reason === "ok" ? 202 : 429);
      expect(await json(res)).toMatchObject(reason === "ok" ? { remaining: remaining - 1 } : { reason, nextAt, error: expect.any(String) });
      expect(starts()).toHaveLength(reason === "ok" ? 1 : 0);
      expect(requests()).toHaveLength(reason === "ok" ? 1 : 0);
    });

    it("a press here and a press at Regulatory → Newsletter at the same moment start one run", async () => {
      const both = await Promise.all([pressWeekly(LAST), press(range("2027-01-01", "2027-01-14"))]);
      expect(both.map((r) => r.status).sort()).toEqual([202, 429]);
      expect(starts()).toHaveLength(1);
      vi.setSystemTime(new Date(NOW.getTime() + 20_000));
      expect((await pressWeekly(LAST)).status, "nor does a third, 20 seconds later").toBe(429);
      expect(starts()).toHaveLength(1);
    });
  });

  it("who may ask: the owner alone, decided before anything is read", async () => {
    for (const [who, status] of [["viewer", 403], ["", 403], [null, 401]] as const) {
      role = who;
      for (const res of [await lookWeekly(""), await lookWeekly("?week=last"), await pressWeekly(LAST)]) {
        expect(res.status).toBe(status);
        expect(Object.keys(await json(res))).toEqual(["error"]);
      }
    }
    expect([reads, calls, requests()], "neither the database's rows nor GitHub is asked").toEqual([[], [], []]);
  });

  it("says so when GitHub refuses, when it cannot be reached and when the token is not set", async () => {
    github([], 422);
    expect((await pressWeekly(LAST)).status).toBe(502);
    vi.setSystemTime(new Date(NOW.getTime() + 120_000));
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("test-token-not-real"); }));
    const res = await pressWeekly(LAST);
    expect([res.status, (await json(res)).error]).toEqual([502, "GitHub could not be reached."]);
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", "");
    expect((await pressWeekly(LAST)).status).toBe(503);
    expect((await lookWeekly("")).status).toBe(503);
    expect((await lookWeekly("?week=last")).status, "what a week holds needs no token").toBe(200);
  });

  it("the steps of a weekly run are read from the names newsletter.yml gives the weekly job", () => {
    const file = readFileSync(path.resolve(import.meta.dirname, "../../.github/workflows/newsletter.yml"), "utf-8");
    const job = file.slice(file.indexOf("\n  weekly:"));
    const names = [...job.matchAll(/^ {6}- name: "(Weekly: .+)"$/gm)].map((m) => m[1]);
    expect(names.length, "every step of the weekly job is named “Weekly: …”").toBe([...job.matchAll(/^ {6}- name: /gm)].length);
    const at = (name: string) => phaseOf([{ name: "Set up job", status: "completed" }, { name, status: "in_progress" }]);
    expect(names.map((n) => [n.slice("Weekly: ".length).split(/[ ,(]/)[0], at(n)]).filter(([, p]) => p !== "starting")).toEqual([
      ["facts", "reading"], ["reading", "reading"], ["the", "writing"], ["writing", "writing"], ["checking", "checking"], ["writing", "retry"], ["checking", "checking"], ["remove", "checking"],
    ]);
  });

  it("the state names the step of the job that ran: `weekly` for a letter, `write` for the regulatory newsletter", async () => {
    const going = run(5, "newsletter weekly generated", "in_progress");
    const jobs = (weekly: boolean) => [
      { name: "slot", steps: [{ name: "Set up job", status: "completed" }] },
      { name: "write", steps: weekly ? [] : [{ name: "Reading sources (counts only in the log)", status: "in_progress" }] },
      { name: "weekly-slot", steps: [{ name: "Set up job", status: "completed" }] },
      { name: "weekly", steps: weekly ? [{ name: "Weekly: reading sources (counts only in the log)", status: "completed" }, { name: "Weekly: writing, the second attempt with the list of faults", status: "in_progress" }] : [] },
    ];
    for (const [weekly, phase] of [[true, "retry"], [false, "reading"]] as const) {
      vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith("/jobs") ? { jobs: jobs(weekly) } : { workflow_runs: [going] }), { status: 200 })));
      expect(await json(await lookWeekly(""))).toMatchObject({ reason: "running", phase });
      expect(await json(await look("")), "the same answer at the other place").toMatchObject({ reason: "running", phase });
    }
  });

  it("the form asks this site's own route and no other address, sets no HTML and is in no cache", () => {
    const code = readFileSync(path.resolve(import.meta.dirname, "../app/components/GenerateWeekly.tsx"), "utf-8").replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm, "");
    expect(code).toContain('const ROUTE = "/api/weekly/generate";');
    expect(code).not.toMatch(/https?:|["'`]\/\/|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\bfetch\b/);
    expect(code).not.toMatch(/dangerouslySetInnerHTML|innerHTML|markdown|\beval\(|lib\/cached|unstable_cache|use cache|revalidate/i);
    const asked = [...code.matchAll(/\bask\b(?:<\w+>)?\(([^,)]*)/g)].map((m) => m[1]);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.filter((a) => a !== "ROUTE" && a !== "`${ROUTE}?${query}`")).toEqual([]);
  });
});
