// SPEC-0008 REQ-810: the Regenerate route — only the owner may start a run; the cooldown (15 minutes), the daily limit
// (6 a Tbilisi day) and a run still going each refuse a new one; GitHub is called only when it is allowed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let role: string | null = "owner";
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ schema: () => ({ rpc: async () => ({ data: role, error: null }) }) }),
}));

import { GET, POST } from "@/app/api/digest/regenerate/route";
import { allowance, COOLDOWN_MS, phaseOf, type Run } from "@/lib/regenerate";

const NOW = new Date("2026-12-11T12:00:00Z"); // 16:00 in Tbilisi
const run = (minutesAgo: number, status = "completed"): Run => ({
  id: minutesAgo,
  status,
  conclusion: status === "completed" ? "success" : null,
  url: `https://github.com/x/actions/runs/${minutesAgo}`,
  createdAt: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(),
});

function github(runs: Run[]) {
  const calls: { url: string; method: string }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET" });
    if (url.endsWith("/dispatches")) return new Response(null, { status: 204 });
    const workflow_runs = runs.map((r) => ({ id: r.id, status: r.status, conclusion: r.conclusion, html_url: r.url, created_at: r.createdAt }));
    return new Response(JSON.stringify({ workflow_runs }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("GITHUB_DISPATCH_TOKEN", "test-token-not-real");
  role = "owner";
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("allowance", () => {
  it("allows a first run, counts the day in Tbilisi time and enforces the cooldown", () => {
    expect(allowance([], NOW)).toEqual({ remaining: 6, nextAt: null, reason: "ok" });
    const cooling = allowance([run(5)], NOW);
    expect(cooling.reason).toBe("cooldown");
    expect(cooling.remaining).toBe(5);
    expect(cooling.nextAt).toBe(new Date(NOW.getTime() - 5 * 60_000 + COOLDOWN_MS).toISOString());
    expect(allowance([run(16)], NOW).reason).toBe("ok");
    // 20:30 UTC yesterday is 00:30 today in Tbilisi: it counts; 19:30 UTC yesterday (23:30 there) does not
    const midnight = [run(15.5 * 60), run(16.5 * 60)];
    expect(allowance(midnight, NOW).remaining).toBe(5);
  });

  it("refuses at six runs a day and while a run is going", () => {
    expect(allowance([20, 40, 60, 80, 100, 120].map((m) => run(m)), NOW)).toEqual({ remaining: 0, nextAt: null, reason: "limit" });
    expect(allowance([run(30, "in_progress")], NOW).reason).toBe("running");
  });
});

describe("the route", () => {
  it("refuses anyone but the owner, and never calls GitHub for them", async () => {
    const calls = github([]);
    role = "viewer";
    expect((await POST()).status).toBe(403);
    expect((await GET()).status).toBe(403);
    role = null;
    expect((await POST()).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("starts a run for the owner", async () => {
    const calls = github([run(60)]);
    const res = await POST();
    expect(res.status).toBe(202);
    expect((await res.json()).remaining).toBe(4);
    expect(calls.map((c) => c.method)).toEqual(["GET", "POST"]);
    expect(calls[1].url).toBe("https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/regenerate.yml/dispatches");
  });

  it("enforces the cooldown: no dispatch within 15 minutes of the last run", async () => {
    const calls = github([run(10)]);
    const res = await POST();
    expect(res.status).toBe(429);
    expect((await res.json()).reason).toBe("cooldown");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("says so when the token is not set", async () => {
    github([]);
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", "");
    expect((await POST()).status).toBe(503);
  });
});

describe("phaseOf (REQ-813: the steps as they happen)", () => {
  const step = (name: string, status: string) => ({ name, status });
  it("names the step in progress, else the last one finished", () => {
    expect(phaseOf([])).toBe("starting");
    expect(phaseOf([step("Set up job", "completed"), step("Restore the cached .venv", "in_progress")])).toBe("starting");
    expect(phaseOf([step("Set up job", "completed"), step("News and the Radar only (prices stay at the last close)", "in_progress")])).toBe("news");
    expect(phaseOf([step("Facts from the database (counts only in the log)", "completed"), step("The writer's instructions and answer shape", "queued")])).toBe("writing");
    expect(phaseOf([step("Claude writes the digest from facts.json", "in_progress")])).toBe("writing");
    expect(phaseOf([step("Claude's second attempt, with the list of problems", "in_progress")])).toBe("retry");
    expect(phaseOf([step("Check the first answer (any problem → a second attempt with the list)", "in_progress")])).toBe("checking");
    expect(phaseOf([step("Guard every number, then store the digest (or store it as rejected and fail)", "in_progress")])).toBe("checking");
  });
});
