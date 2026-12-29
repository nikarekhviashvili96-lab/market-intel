// "Generate weekly letter" at Markets → Weekly (SPEC-0020 REQ-2009; PLAN-0011 T11 and its deviations of 2026-12-28): what
// the route reads, stores and starts, against a stand-in database and a stand-in GitHub that counts. The start is the
// Weekly's own — weekly.yml, its own three a day, 30 minutes apart, none around each 3rd — and it never holds back a
// press of the newsletter, nor the other way round. The newsletter's own cases are in newsletter-generate.test.ts.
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
    not: () => api, // "a value is stored" — every row of this stand-in has one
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
import { phaseOf } from "@/lib/newsletter-generate";
import { GET as weeklyGET, POST as weeklyPOST } from "@/app/api/weekly/generate/route";
import { CLOSED_FRIDAYS, FUNDS, lastFinishedFriday, MAX_WEEKS, OWN_POSTS, quietTime, weekWords, WRITER_POSTS } from "@/lib/weekly-generate";
import { MAX_OWN_DAYS, MIN_OWN_DAYS } from "@/lib/weekly-own-dates";

const NOW = new Date("2027-01-14T12:00:00Z"); // 16:00 in Tbilisi
const run = (minutesAgo: number, title = "weekly generated", status = "completed", event = "workflow_dispatch") => ({
  id: minutesAgo, status, conclusion: status === "completed" ? "success" : null, html_url: `https://github.com/x/actions/runs/${minutesAgo}`,
  created_at: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(), display_title: title, event,
});
let calls: { url: string; method: string; redirect?: string; body?: unknown }[] = [];
/** GitHub answers for the list of one workflow: `runs` are weekly.yml's, `newsletters` newsletter.yml's. */
function github(runs: ReturnType<typeof run>[], start = 204, newsletters: ReturnType<typeof run>[] = []) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", redirect: init?.redirect, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return url.endsWith("/dispatches") ? new Response(null, { status: start }) : new Response(JSON.stringify({ workflow_runs: url.includes("/workflows/newsletter.yml/") ? newsletters : runs }), { status: 200 });
  }));
}
const starts = () => calls.filter((c) => c.method === "POST");
const requests = () => tables["issue_requests"].filter((r) => r.created_by);

const press = (body: unknown) => POST(new Request("https://site.test/api/newsletter/generate", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const look = () => GET(new Request("https://site.test/api/newsletter/generate"));
const NEWSLETTER = { choice: "range", from: "2027-01-01", to: "2027-01-14", skip: true };
const json = async (res: Response) => (await res.json()) as Row & { notes: string[]; error?: string };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("GITHUB_DISPATCH_TOKEN", "test-token-not-real");
  role = "owner";
  tables = { issues: [], issue_requests: [], issue_sources: [], feed_items: [{ kind: "radar", source_id: "eba", title: "A Radar item", link: "https://x.test/eba/1", published_at: "2027-01-05T08:00:00+00:00", as_of: "2027-01-05T08:00:00+00:00" }] };
  reads = []; calls = []; seq = 0;
  github([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// NOW is Thursday 14 January 2027: the last finished week is the one of Friday 8 January. New York is closed on Friday
// 1 January and Friday 25 December, so those weeks' last trading day is the Thursday.
describe("Generate at Markets → Weekly", () => {
  const pressWeekly = (body: unknown) => weeklyPOST(new Request("https://site.test/api/weekly/generate", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  const lookWeekly = (query: string) => weeklyGET(new Request(`https://site.test/api/weekly/generate${query}`));
  const closes = (day: string, funds: readonly string[] = FUNDS): Row[] => funds.map((series_id) => ({ series_id, observation_date: day, value: 100 }));
  const posts = (day: string, n: number, source_id = "deepmind"): Row[] => Array.from({ length: n }, (_, i) => ({
    kind: "news", source_id, title: `Post ${i}`, link: `https://x.test/${source_id}/${day}/${i}`, published_at: `${day}T08:00:00+00:00`,
  }));
  const NO_RUN = "No letter was started, and no run was used.";
  const NOT_STORED_YET = `The closes of this week's last trading day are not stored yet. ${NO_RUN}`;
  const LAST = { week: "last" };
  const WEEKLY_KEYS = ["created_at", "created_by", "id", "kind", "origin", "period_end", "period_start", "skip_covered"];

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

  it("a start stores the week and passes on its id only: the kind is the place's, no date leaves the site", async () => {
    const res = await pressWeekly(LAST);
    expect(res.status).toBe(202);
    const [row] = requests();
    expect(row).toMatchObject({ kind: "weekly", origin: "generated", period_start: "2027-01-02", period_end: "2027-01-08", created_by: OWNER, skip_covered: false });
    expect(Object.keys(row).sort()).toEqual(WEEKLY_KEYS);
    expect(starts()).toEqual([{
      url: "https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/weekly.yml/dispatches", method: "POST", redirect: "error",
      body: { ref: "main", inputs: { request: row.id } },
    }]);
    expect(JSON.stringify(await json(res))).not.toContain("test-token");
  });

  it("the kind, the origin, the days and the request are the server's, whatever the browser sends", async () => {
    tables["observations_latest"].push(...closes("2026-12-11"), ...closes("2026-12-18"));
    tables["feed_items"].push(...posts("2026-12-15", 1));
    const res = await pressWeekly({ week: "2026-12-18", kind: "regulatory", origin: "scheduled", period: "2020-01-03", period_start: "2020-01-01", period_end: "2020-01-03", start: "2020-01-01", friday: "2026-12-18", request: "x", created_by: "x", ref: "other", links: ["https://x.test"], focus: ["x"], skip: true });
    expect(res.status).toBe(202);
    const [row] = requests();
    expect(row).toMatchObject({ kind: "weekly", origin: "generated", period_start: "2026-12-12", period_end: "2026-12-18", created_by: OWNER, skip_covered: false });
    expect(Object.keys(row).sort()).toEqual(WEEKLY_KEYS);
    expect(starts()[0].body).toEqual({ ref: "main", inputs: { request: row.id } });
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
      expect(starts()[0].body, "no date leaves the site").toEqual({ ref: "main", inputs: { request: row.id } });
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

    it("the limit holds: 3 letters a day, 30 minutes apart, over all choices", async () => {
      github([run(10)]);
      expect((await pressWeekly(own("2027-01-04", "2027-01-08"))).status).toBe(429);
      github([run(60), run(120), run(180)]);
      expect((await pressWeekly(own("2027-01-04", "2027-01-08"))).status).toBe(429);
      expect([requests(), starts()]).toEqual([[], []]);
    });
  });

  describe("the Weekly's own count: three a Tbilisi day, 30 minutes apart, one at a time", () => {
    const states: [string, ReturnType<typeof run>[], string, number, string | null][] = [
      ["none today", [run(60 * 24)], "ok", 3, null],
      ["yesterday in Tbilisi is no longer counted", [run(16 * 60 + 1)], "ok", 3, null],
      ["one 30 minutes ago", [run(30)], "ok", 2, null],
      ["one 29 minutes ago", [run(29)], "cooldown", 2, "2027-01-14T12:01:00.000Z"],
      ["three today", [run(60), run(120), run(180)], "limit", 0, "2027-01-14T20:00:00.000Z"],
      ["one that failed counts too", [{ ...run(10), conclusion: "failure" }], "cooldown", 2, "2027-01-14T12:20:00.000Z"],
      ["one running", [run(5, undefined, "in_progress")], "running", 2, "2027-01-14T12:25:00.000Z"],
      ["one waiting", [run(40, undefined, "queued")], "running", 2, null],
    ];
    it.each(states)("%s", async (_, runs, reason, remaining, nextAt) => {
      github(runs);
      expect(await json(await lookWeekly(""))).toMatchObject({ remaining, reason, nextAt, closed: null });
      calls = [];
      const res = await pressWeekly(LAST);
      expect(res.status).toBe(reason === "ok" ? 202 : 429);
      expect(await json(res)).toMatchObject(reason === "ok" ? { remaining: remaining - 1 } : { reason, nextAt, error: expect.any(String) });
      expect(starts()).toHaveLength(reason === "ok" ? 1 : 0);
      expect(requests()).toHaveLength(reason === "ok" ? 1 : 0);
    });

    it("a second press at the same moment, or 20 seconds later, starts no second letter", async () => {
      const both = await Promise.all([pressWeekly(LAST), pressWeekly(LAST)]);
      expect(both.map((r) => r.status).sort()).toEqual([202, 429]);
      vi.setSystemTime(new Date(NOW.getTime() + 20_000));
      expect((await pressWeekly(LAST)).status).toBe(429);
      expect(starts()).toHaveLength(1);
    });
  });

  describe("the Weekly and the newsletter do not hold each other", () => {
    const BUSY = [run(1, "newsletter regulatory generated", "in_progress"), run(60, "newsletter regulatory generated"), run(120, "newsletter regulatory generated")];

    it("newsletters running and used up: a letter starts, with its own three left", async () => {
      github([], 204, BUSY);
      expect(await json(await lookWeekly(""))).toMatchObject({ remaining: 3, reason: "ok", nextAt: null });
      expect((await pressWeekly(LAST)).status).toBe(202);
      expect(calls.filter((c) => c.url.includes("newsletter")), "its workflow is not even looked at").toEqual([]);
    });

    it("letters running and used up: a newsletter starts, with its own three left", async () => {
      github([run(1, undefined, "in_progress"), run(60), run(120)]);
      expect(await json(await look())).toMatchObject({ remaining: 3, reason: "ok", nextAt: null });
      expect((await press(NEWSLETTER)).status).toBe(202);
      expect(calls.filter((c) => c.url.includes("weekly"))).toEqual([]);
      expect(starts()[0].url).toContain("/workflows/newsletter.yml/");
    });

    it("a press of one a moment before, or at the same moment, does not hold back the other", async () => {
      expect((await pressWeekly(LAST)).status).toBe(202);
      vi.setSystemTime(new Date(NOW.getTime() + 5_000));
      expect((await press(NEWSLETTER)).status, "a newsletter 5 seconds after a letter").toBe(202);
      tables["issue_requests"] = []; calls = [];
      expect((await Promise.all([press(NEWSLETTER), pressWeekly(LAST)])).map((r) => r.status)).toEqual([202, 202]);
      expect(starts().map((c) => /workflows\/([\w-]+)\.yml/.exec(c.url)![1]).sort()).toEqual(["newsletter", "weekly"]);
      tables["issue_requests"] = []; calls = [];
      expect((await press(NEWSLETTER)).status).toBe(202);
      expect((await pressWeekly(LAST)).status, "a letter right after a newsletter").toBe(202);
    });
  });

  describe("no letter starts while the newsletter is being written", () => {
    const JANUARY = "Closed from January 2, 20:00 UTC to January 3, 12:00 UTC: the newsletter is being written then.";
    it.each([
      ["2027-01-02T19:59:59.999Z", null], ["2027-01-02T20:00:00Z", JANUARY], ["2027-01-03T00:00:00Z", JANUARY], ["2027-01-03T11:59:59.999Z", JANUARY], ["2027-01-03T12:00:00Z", null],
      ["2027-01-02T00:00:00Z", null], ["2027-01-12T20:00:00Z", null], ["2027-01-31T23:00:00Z", null],
      ["2027-02-03T04:30:00Z", "Closed from February 2, 20:00 UTC to February 3, 12:00 UTC: the newsletter is being written then."],
    ])("%s", async (at, words) => {
      vi.setSystemTime(new Date(at));
      const end = words && `${at.slice(0, 7)}-03T12:00:00.000Z`;
      expect(quietTime(new Date(at))).toEqual(words && { words, endsAt: end });
      expect(await json(await lookWeekly(""))).toMatchObject({ closed: words, nextAt: end });
      // the day before a 3rd's closes: a week that could be written, so that only the time refuses it
      const friday = lastFinishedFriday(new Date(at));
      tables["observations_latest"] = [...closes("2026-12-24"), ...closes("2026-12-31"), ...closes("2027-01-08"), ...closes("2027-01-29"), ...closes("2027-01-22")];
      tables["feed_items"] = posts(friday, 1);
      calls = [];
      const res = await pressWeekly(LAST);
      expect(res.status).toBe(words ? 429 : 202);
      if (words) expect([(await json(res)).error, requests(), starts()]).toEqual([words, [], []]);
    });

    it("the newsletter's own button knows no such time", async () => {
      vi.setSystemTime(new Date("2027-01-03T05:00:00Z"));
      expect((await json(await look()))).toMatchObject({ reason: "ok" });
      expect((await press({ ...NEWSLETTER, to: "2027-01-03" })).status).not.toBe(429);
    });

    it("a letter that is being written stays shown, with its step", async () => {
      vi.setSystemTime(new Date("2027-01-02T20:05:00Z"));
      github([{ ...run(0, undefined, "in_progress"), created_at: "2027-01-02T19:58:00Z" }]);
      expect(await json(await lookWeekly(""))).toMatchObject({ reason: "running", closed: JANUARY, phase: "starting" });
    });

    it("the workflow's own rule has the same two ends", () => {
      const python = readFileSync(path.resolve(import.meta.dirname, "../../ingest/weekly_start.py"), "utf-8");
      expect(python).toContain("QUIET_FROM, QUIET_TO = (2, 20), (3, 12)");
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

  it("the steps of a run are read from the names weekly.yml gives them", () => {
    const file = readFileSync(path.resolve(import.meta.dirname, "../../.github/workflows/weekly.yml"), "utf-8");
    expect(file).toContain("\n  weekly:\n");
    const names = [...file.matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1]);
    const at = (name: string) => phaseOf([{ name: "Set up job", status: "completed" }, { name, status: "in_progress" }]);
    expect(names.map((n) => [n.split(/[ ,(]/)[0], at(n)])).toEqual([
      ["Stop", "starting"], ["May", "starting"], ["Restore", "starting"], ["The", "starting"],
      ["Reading", "reading"], ["The", "writing"], ["Writing", "writing"], ["Checking", "checking"], ["Writing", "retry"], ["Checking", "checking"], ["Remove", "checking"],
    ]);
  });

  it("the state names the step of the run's one job", async () => {
    const jobs = [{ name: "weekly", steps: [{ name: "Reading sources (counts only in the log)", status: "completed" }, { name: "Writing, the second attempt with the list of faults", status: "in_progress" }] }];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith("/jobs") ? { jobs } : { workflow_runs: [run(5, undefined, "in_progress")] }), { status: 200 })));
    expect(await json(await lookWeekly(""))).toMatchObject({ reason: "running", phase: "retry" });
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
