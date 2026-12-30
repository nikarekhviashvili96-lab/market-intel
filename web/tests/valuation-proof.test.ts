// @vitest-environment node
// PLAN-0018 T0 (a), ADR-0120 point 2: the site's side of the signed request, and the run the owner starts on the preview.
// The key is INVENTED; the Python side is checked against the same file (tests/test_valuation_proof.py).
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let role: { data: string | null; error: object | null };
let stored: number;
vi.mock("@/lib/role", () => ({ roleAnswer: async () => role }));
// a made-up session: `ownerOnly()` needs the reader's id
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getSession: async () => ({ data: { session: { access_token: `x.${Buffer.from(JSON.stringify({ sub: "made-up-owner" })).toString("base64url")}.x` } } }) } }),
}));
// as Next's own: what the read throws is not stored
vi.mock("next/cache", () => ({ revalidateTag: () => {}, unstable_cache: (fn: () => Promise<unknown>) => async () => { const v = await fn(); stored += 1; return v; } }));

import { POST } from "@/app/api/valuation-proof-run/route";
import { isPublicPath } from "@/lib/auth-confirm";
import { otherCookies, runProof, sign } from "@/lib/valuation-proof";
import { reportText, type Report } from "@/lib/valuation-proof-text";

const VECTOR = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "valuation-proof-vector.json"), "utf8")) as Record<"base" | "time" | "body" | "signature" | "value" | "text" | "engine", string>;
const HOST = "proof.example.test";
const press = (host = HOST, headers: Record<string, string> = {}) => POST(new Request(`https://${host}/api/valuation-proof-run`, { method: "POST", headers }));

type Sent = { url: string; time: string | null; signature: string | null; body: string; cookie: string | null };
let sent: Sent[];
const WORKS = { state: "works", value: VECTOR.engine };
let engine: Record<string, unknown>;
/** A stand-in for the Python side, with its rules: 403 "refused", or the sum. */
function service(over?: (s: Sent, n: number) => Response | undefined) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    const s = { url: String(url), time: h.get("x-valuation-time"), signature: h.get("x-valuation-signature"), body: String(init?.body), cookie: h.get("cookie") };
    sent.push(s);
    const other = over?.(s, sent.length);
    if (other) return other;
    const fresh = s.time !== null && Date.now() / 1000 - Number(s.time) <= 60;
    if (!fresh || s.signature !== sign(VECTOR.base, s.time!, s.body)) return new Response("refused", { status: 403 });
    const asked = (JSON.parse(s.body) as { engine?: boolean }).engine;
    return Response.json({ value: VECTOR.value, text: VECTOR.text, calls: sent.length, ...(asked ? { engine } : {}) });
  });
}

beforeEach(() => {
  role = { data: "owner", error: null };
  stored = 0;
  sent = [];
  engine = { outside: { state: "absent" }, beside: WORKS, python: "3.12", ms: 640, load_ms: null };
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_URL", HOST);
  vi.stubEnv("VALUATION_BASE_KEY", VECTOR.base);
  vi.stubGlobal("fetch", service());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the signature", () => {
  it("is the one both sides hold in the common file", () => {
    expect(sign(VECTOR.base, VECTOR.time, VECTOR.body)).toBe(VECTOR.signature);
  });
  it("changes with the key, the time and the body", () => {
    const all = [sign(`${VECTOR.base}x`, VECTOR.time, VECTOR.body), sign(VECTOR.base, "1700000001", VECTOR.body), sign(VECTOR.base, VECTOR.time, `${VECTOR.body} `), VECTOR.signature];
    expect(new Set(all).size).toBe(4);
  });
});

describe("the run", () => {
  const run = () => runProof({ origin: `https://${HOST}`, cookie: "", base: VECTOR.base });

  it("makes one first call, twenty more, four that must be refused and four of the engine, and all pass", async () => {
    const report = await run();
    expect(sent).toHaveLength(29);
    expect(report.first.pass).toBe(true);
    expect(report.warm).toHaveLength(20);
    expect(report.refusals).toHaveLength(4);
    expect([...report.warm, ...report.refusals].every((l) => l.pass)).toBe(true);
    expect(reportText(report)).toContain("RESULT: everything passed");
  });

  it("the four are: none, a wrong one, a right one over another body, one older than 60 seconds", async () => {
    await run();
    const [none, wrong, another, old] = sent.slice(21, 25);
    expect(none.signature).toBeNull();
    expect(wrong.signature).not.toBe(sign(VECTOR.base, wrong.time!, wrong.body));
    expect(another.signature).toBe(sign(VECTOR.base, another.time!, sent[0].body));
    expect(another.body).not.toBe(sent[0].body);
    expect(old.signature).toBe(sign(VECTOR.base, old.time!, old.body)); // right in everything but its age
    expect(Date.now() / 1000 - Number(old.time)).toBeGreaterThan(60);
  });

  it("a refusal by somebody else (the host's own sign-in wall, a missing page) is never counted as the calculation's", async () => {
    for (const status of [401, 404, 307, 403]) {
      sent = [];
      vi.stubGlobal("fetch", service((_, n) => (n > 21 && n <= 25 ? new Response("another page", { status }) : undefined)));
      const report = await run();
      expect(report.refusals.map((l) => l.pass)).toEqual([false, false, false, false]);
      expect(reportText(report)).toContain("RESULT: NOT everything passed");
    }
  });

  it("an answer where a refusal is due, a wrong number, or no answer at all is a fail", async () => {
    vi.stubGlobal("fetch", service(() => Response.json({ value: VECTOR.value, text: VECTOR.text, calls: 1 })));
    expect((await run()).refusals.some((l) => l.pass)).toBe(false);
    vi.stubGlobal("fetch", service(() => Response.json({ value: "1234568.1850000001", text: VECTOR.text, calls: 1 })));
    expect((await run()).first.pass).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("words of the network"); }));
    const none = await run();
    expect([none.first, ...none.warm, ...none.refusals].some((l) => l.pass)).toBe(false);
    expect(reportText(none)).not.toContain("words of the network");
  });

  it("a warm call over one second is a fail (ADR-0120 point 5)", async () => {
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (clock += 1001));
    const report = await run();
    vi.restoreAllMocks();
    expect(report.warm.some((l) => l.pass)).toBe(false);
    expect(report.first.pass).toBe(true); // the first call has no limit, only its time is shown
  });
});

describe("the valuation engine in the report", () => {
  const text = async () => reportText(await runProof({ origin: `https://${HOST}`, cookie: "", base: VECTOR.base }));

  it("asks for it in four signed calls of their own, so the measured small calls stay as they were", async () => {
    await text();
    expect(sent.map((s) => s.body.includes("engine"))).toEqual([...Array(25).fill(false), ...Array(4).fill(true)]);
    for (const s of sent.slice(25)) expect(s.signature).toBe(sign(VECTOR.base, s.time!, s.body));
  });

  it("says each folder, the Python and the time in plain lines", async () => {
    vi.stubGlobal("fetch", service((_, n) => (n === 26 ? Response.json({ value: VECTOR.value, text: VECTOR.text, calls: n, engine: { ...engine, ms: 812.4, load_ms: 290.6 } }) : undefined)));
    const said = await text();
    expect(said).toContain("RESULT: everything passed");
    expect(said).toContain("\nThe calculation from the project's own folder: is not there\n");
    expect(said).toContain("\nThe copy beside the service: works, right number\n");
    expect(said).toContain("\nPython on the host: 3.12\n");
    expect(said).toContain("\nTime for one whole valuation: 812 ms (just loaded, which took 291 ms more), 640 ms, 640 ms, 640 ms");
  });

  it("is a fail when neither is there, when a number is wrong, or when no word of it comes", async () => {
    engine = { ...engine, beside: { state: "absent" }, ms: null };
    expect(await text()).toMatch(/NOT everything passed[^]*Time for one whole valuation: not measured/);
    engine = { ...engine, outside: WORKS, beside: { state: "works", value: "21.27" }, ms: 5 };
    expect(await text()).toMatch(/NOT everything passed[^]*own folder: works, right number\nThe copy beside the service: works, but the number is wrong/);
    vi.stubGlobal("fetch", service((_, n) => (n > 25 ? new Response("<html>id 123</html>", { status: 500 }) : undefined)));
    const none = await text();
    expect(none).toMatch(/NOT everything passed[^]*own folder: not known/);
    expect(none).not.toContain("123");
  });

  it("names a failure by its class only and copies no other word", async () => {
    engine = { ...engine, outside: { state: "failed", error: "ModuleNotFoundError" } };
    expect(await text()).toContain("own folder: is there but does not load (ModuleNotFoundError)");
    engine = { outside: { state: "failed", error: "at /var/task/x" }, beside: { state: "/var/task" }, python: "3.12 /var/task", ms: "/var/task", load_ms: "/var/task" };
    expect(await text()).not.toContain("/var");
  });
});

describe("the address the button calls", () => {
  it("gives the owner the report, keeps nothing, and shows neither key nor signature", async () => {
    const answer = await press();
    expect(answer.status).toBe(200);
    expect(answer.headers.get("cache-control")).toBe("no-store");
    const text = await answer.text();
    expect((JSON.parse(text) as Report).warm).toHaveLength(20);
    expect(stored).toBe(0);
    expect(text).not.toContain(VECTOR.base);
    for (const s of sent) if (s.signature) expect(text).not.toContain(s.signature);
  });

  it("is not found for a viewer, for nobody, and when the role cannot be read — and calls nothing", async () => {
    for (const other of [{ data: "viewer", error: null }, { data: null, error: null }, { data: null, error: { message: "x" } }]) {
      role = other;
      expect((await press()).status).toBe(404);
    }
    expect(sent).toEqual([]);
  });

  it("is not found anywhere but on a preview, for the owner too", async () => {
    for (const where of ["production", "development", ""]) {
      vi.stubEnv("VERCEL_ENV", where);
      expect((await press()).status).toBe(404);
    }
    expect(sent).toEqual([]);
  });

  it("says in plain words when the value is missing or too short, or the page was opened at another address", async () => {
    for (const base of ["", "short", "x".repeat(42)]) {
      vi.stubEnv("VALUATION_BASE_KEY", base);
      const answer = await press();
      expect(answer.status).toBe(503);
      expect(await answer.text()).toContain("VALUATION_BASE_KEY");
    }
    vi.stubEnv("VALUATION_BASE_KEY", VECTOR.base);
    expect((await press("elsewhere.example.test")).status).toBe(400);
    expect(sent).toEqual([]);
  });

  it("passes the host's sign-in cookie on, never the site's own session", async () => {
    await press(HOST, { cookie: "sb-abc-auth-token.0=session; _vercel_jwt=pass; sb-abc-auth-token.1=more" });
    expect(sent.map((s) => s.cookie)).toEqual(Array(29).fill("_vercel_jwt=pass"));
    expect(otherCookies("sb-a=1;sb-b=2")).toBe("");
  });
});

// By hand, both real sides over a real port: PROOF_PORT is the port of web/api/valuation_proof.py's handler, started with
// the invented key and VERCEL_ENV=preview. Without the port this is not run and proves nothing.
describe.runIf(process.env.PROOF_PORT)("the real Python side", () => {
  it("answers and refuses as the report says", async () => {
    vi.unstubAllGlobals();
    const report = await runProof({ origin: `http://127.0.0.1:${process.env.PROOF_PORT}`, cookie: "", base: VECTOR.base });
    console.log(reportText(report));
    expect([report.first, ...report.warm, ...report.refusals, report.engine.check].filter((l) => !l.pass)).toEqual([]);
  });
});

describe("the calculation's own address", () => {
  it("passes the sign-in check of the site only on a preview: it checks its own signature", () => {
    expect(isPublicPath("/api/valuation_proof")).toBe(true);
    expect(isPublicPath("/api/valuation_proof/x")).toBe(false);
    expect(isPublicPath("/api/valuation-proof-run")).toBe(false);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(isPublicPath("/api/valuation_proof")).toBe(false);
  });
});
