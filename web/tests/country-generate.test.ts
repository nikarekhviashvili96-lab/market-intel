// @vitest-environment node
// SPEC-0018 REQ-1810, REQ-1812, REQ-1814; AC-1812 (PLAN-0014 T6; ADR-0115 decisions 4, 5): the server's side of a country
// page's Generate. A stand-in database and a stand-in GitHub: what was asked and started is counted.
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let role: string | null = "owner";
let tables: Record<string, Row[]> = {};
let broken = false;
let reads: string[] = [];

/** The parts of the data API's client the route uses, over plain rows. */
function from(table: string) {
  let keep = (row: Row) => Boolean(row);
  let most = Infinity;
  const and = (test: (row: Row) => boolean) => { const before = keep; keep = (row) => before(row) && test(row); return api; };
  const api = {
    select: () => api,
    in: (c: string, v: unknown[]) => and((r) => v.includes(r[c])),
    gte: (c: string, v: string) => and((r) => String(r[c]) >= v),
    lt: (c: string, v: string) => and((r) => String(r[c]) < v),
    not: (c: string, _: "is", v: null) => and((r) => r[c] !== v),
    limit: (n: number) => { most = n; return api; },
    then: (done: (a: unknown) => unknown) => {
      reads.push(table);
      return Promise.resolve(broken ? { data: null, error: { message: "down" } } : { data: (tables[table] ?? []).filter(keep).slice(0, most), error: null }).then(done);
    },
  };
  return api;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ schema: () => ({ rpc: async () => ({ data: role, error: null }), from }) }),
}));

import { GET, POST } from "@/app/api/economy/analysis/route";
import analysis from "@/lib/economy/analysis.json";

const NOW = new Date("2026-12-26T12:00:00Z"); // 16:00 in Tbilisi
const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000).toISOString();
/** A run that ended so many minutes ago, six minutes after it started. */
const run = (endedAgo: number, status = "completed", country = "kz") => ({
  id: endedAgo + 1, status, conclusion: status === "completed" ? "success" : null, html_url: `https://github.com/x/actions/runs/${endedAgo}`,
  created_at: at(endedAgo + 6), updated_at: at(endedAgo), display_title: `country analysis ${country}`,
});
type Run = ReturnType<typeof run>;
const today = (count: number, lastEnded: number) => Array.from({ length: count }, (_, n) => run(lastEnded + 10 * n));

let calls: { url: string; method: string; redirect?: string; body?: unknown }[] = [];
function github(lists: { analysis?: unknown; digest?: Run[]; steps?: Row[] }, start = 204) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", redirect: init?.redirect, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.endsWith("/dispatches")) return new Response(null, { status: start });
    if (url.endsWith("/jobs")) return Response.json({ jobs: [{ status: "in_progress", steps: lists.steps ?? [] }] });
    return Response.json({ workflow_runs: url.includes("/country-analysis.yml/") ? (lists.analysis ?? []) : (lists.digest ?? []) });
  }));
}
const starts = () => calls.filter((c) => c.method === "POST");

const press = (body: unknown) => POST(new Request("https://site.test/api/economy/analysis", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const look = (country = "kz") => GET(new Request(`https://site.test/api/economy/analysis?country=${encodeURIComponent(country)}`));
const json = async (res: Response) => (await res.json()) as Row;

const value = (series_id: string, observation_date: string, v: number | null = 1) => ({ series_id, observation_date, value: v });
const series = (id: string, source_id: string) => ({ id, source_id });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("GITHUB_DISPATCH_TOKEN", "test-token-not-real");
  role = "owner";
  broken = false;
  tables = {
    series: [
      series("IMFCPIYOYKAZ", "imf"), series("WBUNEMPKAZ", "wbdata"), series("IMFWEOGDPFKAZ", "imf"),
      series("DFF", "fred"), series("UNRATE", "fred"), series("CPIAUCSL", "fred"), series("PAYEMS", "fred"),
    ],
    observations_latest: [value("IMFCPIYOYKAZ", "2026-11-01"), value("DFF", "2026-12-23"), value("UNRATE", "2026-11-01"), value("CPIAUCSL", "2026-11-01")],
  };
  reads = [];
  calls = [];
  github({});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the limits, over all countries together (AC-1812)", () => {
  const MIDNIGHT = "2026-12-26T20:00:00.000Z"; // Tbilisi's next midnight
  const states: [string, { analysis?: Run[]; digest?: Run[] }, string, number, string | null][] = [
    ["1: none today", { analysis: [run(60 * 24)] }, "ok", 10, null],
    ["2: 10 today, the last ended an hour ago", { analysis: today(10, 60) }, "limit", 0, MIDNIGHT],
    ["3: one ended 4 minutes ago, the same country", { analysis: [run(4)] }, "cooldown", 9, "2026-12-26T12:01:00.000Z"],
    ["4: one ended 4 minutes ago, another country", { analysis: [run(4, "completed", "ge")] }, "cooldown", 9, "2026-12-26T12:01:00.000Z"],
    ["5: one running", { analysis: [run(0, "in_progress")] }, "running", 9, null],
    ["6: one ended 6 minutes ago and 9 today", { analysis: today(9, 6) }, "ok", 1, null],
    ["7: 6 runs of the Digest's Regenerate and none of this", { digest: today(6, 1) }, "ok", 10, null],
    ["one waiting behind one that ended", { analysis: [run(0, "queued"), run(30)] }, "running", 8, null],
    ["exactly 5 minutes after the end", { analysis: [run(5)] }, "ok", 9, null],
  ];
  it.each(states)("%s", async (_, lists, reason, remaining, nextAt) => {
    github(lists);
    expect(await json(await look())).toMatchObject({ reason, remaining, nextAt });
    const res = await press({ country: "kz" });
    expect(res.status).toBe(reason === "ok" ? 202 : 429);
    expect(await json(res)).toMatchObject(reason === "ok" ? { remaining: remaining - 1 } : { reason, remaining, nextAt, error: expect.any(String) });
    expect(starts()).toHaveLength(reason === "ok" ? 1 : 0);
  });

  it("the day is Tbilisi's", async () => {
    // started 20:30 UTC yesterday, 00:30 today there; and 19:30 UTC, still yesterday
    github({ analysis: [run(15.5 * 60 - 6), run(16.5 * 60 - 6)] });
    expect((await json(await look())).remaining).toBe(9);
  });

  it("the limits and the workflow are the job's own (ingest/analysis_limits.py, analysis_facts.py)", () => {
    const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, "../..", file), "utf-8");
    const [job, facts, site] = [read("ingest/analysis_limits.py"), read("ingest/analysis_facts.py"), read("web/lib/country-generate.ts")];
    const one = (text: string, rule: RegExp) => { const found = rule.exec(text); expect(found, String(rule)).not.toBeNull(); return found![1]; };
    expect(one(site, /DAILY_RUNS = (\d+);/)).toBe(one(job, /^RUNS_A_DAY = (\d+)$/m));
    expect(one(site, /PAUSE_MS = (\d+) \* 60_000;/)).toBe(one(job, /^WAIT_AFTER_END = dt\.timedelta\(minutes=(\d+)\)$/m));
    expect(one(site, /MAX_AGE_MONTHS = (\d+);/)).toBe(one(facts, /^MAX_AGE_MONTHS = (\d+)$/m));
    expect(one(site, /WORKFLOW = "([^"]+)";/)).toBe(one(job, /^WORKFLOW = "([^"]+)"$/m));
  });

  it("the step a run is on", async () => {
    github({ analysis: [run(0, "in_progress")], steps: [{ name: "Set up job", status: "completed" }, { name: "Claude writes the analysis from facts.json", status: "in_progress" }] });
    expect(await json(await look())).toMatchObject({ reason: "running", phase: "writing" });
  });
});

describe("who may ask", () => {
  it.each([["viewer", 403], ["", 403], [null, 401]] as const)("%s", async (who, status) => {
    role = who;
    for (const res of [await look(), await press({ country: "kz" })]) {
      expect(res.status).toBe(status);
      expect(Object.keys(await json(res))).toEqual(["error"]);
    }
    expect([reads, calls], "neither the figures nor GitHub is asked").toEqual([[], []]);
  });
});

describe("the country is one of the fixed list", () => {
  it.each(["", "xx", "KZ", "kazakhstan", "kz; echo x", "constructor", "__proto__"])("%j is refused before anything is asked", async (country) => {
    for (const res of [await look(country), await press({ country })]) expect(res.status).toBe(400);
    expect([reads, calls]).toEqual([[], []]);
  });
  it.each([["no JSON", "not json"], ["null", "null"], ["a list", { country: ["kz"] }], ["nothing", {}]])("a body that is %s", async (_, body) => {
    expect((await press(body)).status).toBe(400);
    expect([reads, calls]).toEqual([[], []]);
  });
});

describe("the job's two refusals, before the dispatch (REQ-1810)", () => {
  const OLD = "The newest key figure is older than 18 months, so no analysis is written.";
  const NONE = "None of this page's figures may be given to the AI writer, so no analysis is written.";
  const refused = async (country: string, why: string) => {
    expect(await json(await look(country))).toEqual({ refusal: why });
    const res = await press({ country });
    expect([res.status, await json(res)]).toEqual([409, { error: why }]);
    expect(calls, "GitHub is not asked at all, so no run is used").toEqual([]);
  };

  it("the United States today: every figure is FRED's", () => refused("us", NONE));
  it("nothing stored", () => { tables.observations_latest = []; return refused("kz", NONE); });
  it("a value that is empty is no figure", () => { tables.observations_latest = [value("IMFCPIYOYKAZ", "2026-11-01", null)]; return refused("kz", NONE); });
  it("the newest key figure is older than 18 months, though another figure is new", () => {
    tables.observations_latest = [value("IMFCPIYOYKAZ", "2025-06-25"), value("WBUNEMPKAZ", "2026-12-01")];
    return refused("kz", OLD);
  });
  it("18 months to the day is not older", async () => {
    tables.observations_latest = [value("IMFCPIYOYKAZ", "2025-06-26")];
    expect((await press({ country: "kz" })).status).toBe(202);
  });
  it("a forecast counts for this year and the next only", async () => {
    // the key figure is another page's here: only the forecast could be given
    const only = (day: string) => { tables.series = [series("IMFWEOGDPFKAZ", "imf"), series("NBKKZTUSD", "fred")]; tables.observations_latest = [value("NBKKZTUSD", "2026-12-25"), value("IMFWEOGDPFKAZ", day)]; };
    only("2028-01-01");
    await refused("kz", NONE);
    for (const day of ["2026-01-01", "2027-01-01"]) {
      only(day);
      expect((await press({ country: "kz" })).status, day).toBe(202);
    }
  });
  it("figures that cannot be read start nothing", async () => {
    broken = true;
    for (const res of [await look(), await press({ country: "kz" })]) expect([res.status, await json(res)]).toEqual([502, { error: "The figures could not be read." }]);
    expect(calls).toEqual([]);
  });
});

describe("a start", () => {
  it.each(Object.keys(analysis.countries).filter((c) => c !== "us"))("%s: one dispatch with the country, the mode of a real text and nothing else", async (country) => {
    const [first] = analysis.countries[country as "kz"].key;
    tables = { series: [series(first, "imf")], observations_latest: [value(first, "2026-11-01")] };
    const res = await press({ country, ref: "evil", inputs: { x: "y" } });
    expect(res.status).toBe(202);
    expect(starts()).toEqual([{
      url: "https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/country-analysis.yml/dispatches", method: "POST", redirect: "error",
      // the workflow's own default is the probe, which writes no text: the button always names the real run
      body: { ref: "main", inputs: { country, mode: "generate" } },
    }]);
    expect(JSON.stringify(await json(res))).not.toContain("test-token");
  });

  it("says so when GitHub refuses, cannot be reached, or the token is not set", async () => {
    github({}, 422);
    expect([(await press({ country: "kz" })).status, starts().length]).toEqual([502, 1]);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("test-token-not-real"); }));
    for (const res of [await look(), await press({ country: "kz" })]) expect([res.status, await json(res)]).toEqual([502, { error: "GitHub could not be reached." }]);
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", "");
    for (const res of [await look(), await press({ country: "kz" })]) expect(res.status).toBe(503);
  });
});

describe("a run list that cannot be read starts nothing", () => {
  it.each([["no list", null], ["a run without its end", [{ ...run(60), updated_at: null }]], ["a run without its start", [{ ...run(60), created_at: "yesterday" }]], ["a run without its state", [{ ...run(60), status: undefined }]]])("%s", async (_, list) => {
    github({});
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { calls.push({ url, method: init?.method ?? "GET" }); return Response.json({ workflow_runs: list }); }));
    for (const res of [await look(), await press({ country: "kz" })]) expect(res.status).toBe(502);
    expect(starts()).toEqual([]);
  });

  describe("a redirect, with real servers", () => {
    const servers: Server[] = [];
    const serve = async (status: number, headers: Record<string, string>, body: string) => {
      const asked: string[] = [];
      const server = createServer((req, res) => { asked.push(`${req.method} ${req.url}`); res.writeHead(status, headers).end(body); });
      servers.push(server);
      await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
      return { asked, address: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
    };
    afterEach(() => { for (const server of servers.splice(0)) server.close(); });

    it("is refused and not followed", async () => {
      vi.unstubAllGlobals();
      const real = globalThis.fetch;
      const elsewhere = await serve(200, { "Content-Type": "application/json" }, '{"workflow_runs": []}');
      const gate = await serve(302, { Location: `${elsewhere.address}/taken` }, "");
      vi.stubGlobal("fetch", (url: string, init: RequestInit) => real(url.replace("https://api.github.com", gate.address), init));
      for (const res of [await look(), await press({ country: "kz" })]) expect([res.status, await json(res)]).toEqual([502, { error: "GitHub could not be reached." }]);
      expect(gate.asked).toHaveLength(2);
      expect(gate.asked.every((a) => a.startsWith("GET ")), "nothing is started").toBe(true);
      expect(elsewhere.asked, "the token goes nowhere else").toEqual([]);
    });
  });
});
