// ADR-0106 (proposed): closes in one database answer. The parser of `markets.closes`' JSON and the reader that
// chooses between the function and the paged reads — both ways must give the same points for every asked series.
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { CLOSES_MAX_IDS, parseCloses, readCloses, type ObservationRow } from "@/lib/load-many";
import { PAGE } from "@/lib/paged";

describe("parseCloses", () => {
  it("turns the answer into points per asked id, an absent id into an empty list, and ignores a key nobody asked", () => {
    const answer = { SPY: [["2026-12-10", 684.25], ["2026-12-11", 690]], AGG: [["2026-12-11", "98.10"]], OTHER: [["2026-12-11", 1]] };
    const parsed = parseCloses(answer, ["AGG", "SPY", "NOROWS"]);
    expect([...parsed.keys()]).toEqual(["AGG", "SPY", "NOROWS"]);
    expect(parsed.get("SPY")).toEqual([{ date: "2026-12-10", value: 684.25 }, { date: "2026-12-11", value: 690 }]);
    expect(parsed.get("AGG")).toEqual([{ date: "2026-12-11", value: 98.1 }]); // a numeric sent as text is the same number
    expect(parsed.get("NOROWS")).toEqual([]);
  });

  it("takes an empty object as no rows for anyone (a viewer, an account without a role)", () => {
    expect(parseCloses({}, ["SPY"]).get("SPY")).toEqual([]);
  });

  it("does not read an inherited name as a series", () => {
    expect(parseCloses({}, ["constructor", "toString"]).get("constructor")).toEqual([]);
  });

  it.each([
    ["null", null],
    ["a list", [["2026-12-11", 1]]],
    ["text", "{}"],
    ["a series that is not a list", { SPY: { "2026-12-11": 1 } }],
    ["a point that is not a pair", { SPY: [["2026-12-11", 1, 2]] }],
    ["a point that is an object", { SPY: [{ date: "2026-12-11", value: 1 }] }],
    ["a date with a time", { SPY: [["2026-12-11T00:00:00Z", 1]] }],
    ["a missing value", { SPY: [["2026-12-11", null]] }],
    ["a value that is not a number", { SPY: [["2026-12-11", "n/a"]] }],
    ["an empty value", { SPY: [["2026-12-11", ""]] }],
    ["dates that go back", { SPY: [["2026-12-11", 1], ["2026-12-10", 2]] }],
    ["a date twice", { SPY: [["2026-12-11", 1], ["2026-12-11", 2]] }],
  ])("refuses %s instead of showing a shorter history", (_what, answer) => {
    expect(() => parseCloses(answer, ["SPY"])).toThrow(/could not read the closes/);
  });
});

/** A stand-in for the Supabase client holding one table of latest observations: it answers `markets.closes` as the
 *  function does (one object, dates ascending, at most 40 ids) and the paged reads of the view (1000 rows a request). */
function fakeClient(table: ObservationRow[], { rpcError = null as string | null } = {}) {
  const rpcs: { name: string; ids: string[]; since: string }[] = [];
  let pages = 0;
  const visible = (ids: string[], since: string) =>
    table
      .filter((r) => ids.includes(r.series_id) && r.observation_date >= since)
      .sort((a, b) => (a.series_id < b.series_id ? -1 : a.series_id > b.series_id ? 1 : a.observation_date.localeCompare(b.observation_date)));
  const client = {
    schema: (schema: string) => ({
      rpc: async (name: string, args: { p_ids: string[]; p_since: string }) => {
        rpcs.push({ name: `${schema}.${name}`, ids: args.p_ids, since: args.p_since });
        if (rpcError) return { data: null, error: { message: rpcError } };
        if (args.p_ids.length > 40) return { data: null, error: { message: "markets.closes: at most 40 ids in one call" } };
        const answer: Record<string, [string, number | string][]> = {};
        for (const r of visible(args.p_ids, args.p_since)) (answer[r.series_id] ??= []).push([r.observation_date, r.value]);
        return { data: answer, error: null };
      },
      from: () => ({
        select: (_columns: string, options?: { count?: string }) => {
          let ids: string[] = [];
          let since = "";
          const query = {
            in: (_c: string, v: string[]) => ((ids = v), query),
            gte: (_c: string, v: string) => ((since = v), query),
            order: () => query,
            range: async (from: number, to: number) => {
              pages++;
              const rows = visible(ids, since);
              return { data: rows.slice(from, Math.min(to + 1, from + PAGE)), error: null, count: options?.count ? rows.length : null };
            },
          };
          return query;
        },
      }),
    }),
  };
  return { client: client as unknown as SupabaseClient, rpcs, pages: () => pages };
}

function daily(id: string, days: number, end = "2026-12-11"): ObservationRow[] {
  const last = Date.parse(`${end}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => ({
    series_id: id,
    observation_date: new Date(last - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10),
    value: i + id.length + 0.25,
    as_of: "2026-12-12T03:00:00Z",
  }));
}

describe("readCloses", () => {
  const ids = ["VOO", "MSFT", "BGEO.L", "^FTSE", "AGG", "IEUR", "EWJ", "SPY", "QQQ", "GLD", "TLT", "DGS3MO"];
  const table = ids.flatMap((id) => daily(id, 700)); // 8,400 rows: nine pages the old way

  it("reads every series with one call and gives the same points as the paged reads", async () => {
    const one = fakeClient(table);
    const viaFunction = await readCloses(one.client, [...ids, "NOROWS"], "2025-06-01", true);
    expect(one.rpcs).toHaveLength(1);
    expect(one.rpcs[0]).toMatchObject({ name: "markets.closes", since: "2025-06-01" });
    expect(one.pages()).toBe(0);

    const paged = fakeClient(table);
    const viaPages = await readCloses(paged.client, [...ids, "NOROWS"], "2025-06-01", false);
    expect(paged.rpcs).toHaveLength(0);
    expect(paged.pages()).toBeGreaterThan(1);

    expect([...viaFunction.keys()]).toEqual([...viaPages.keys()]);
    for (const id of viaPages.keys()) expect(viaFunction.get(id)).toEqual(viaPages.get(id));
    expect(viaFunction.get("SPY")).toHaveLength(table.filter((r) => r.series_id === "SPY" && r.observation_date >= "2025-06-01").length);
    expect(viaFunction.get("NOROWS")).toEqual([]);
  });

  it("asks a series once although it is named twice, and nothing at all for no series", async () => {
    const { client, rpcs } = fakeClient(table);
    const closes = await readCloses(client, ["SPY", "SPY"], "2026-12-01", true);
    expect(rpcs.map((r) => r.ids)).toEqual([["SPY"]]);
    expect(closes.get("SPY")).toHaveLength(11);
    expect((await readCloses(client, [], "2026-12-01", true)).size).toBe(0);
    expect(rpcs).toHaveLength(1);
  });

  it("sends more series than the function takes as several calls and loses none", async () => {
    const many = Array.from({ length: CLOSES_MAX_IDS * 2 + 3 }, (_, i) => `S${String(i).padStart(3, "0")}`);
    const { client, rpcs } = fakeClient(many.flatMap((id) => daily(id, 3)));
    const closes = await readCloses(client, many, "2026-12-01", true);
    expect(rpcs.map((r) => r.ids.length)).toEqual([40, 40, 3]);
    expect(closes.size).toBe(many.length);
    for (const id of many) expect(closes.get(id)).toHaveLength(3);
  });

  it("fails loudly when the function refuses or is missing — no quiet fall back to paging", async () => {
    const { client, pages } = fakeClient(table, { rpcError: "Could not find the function markets.closes" });
    await expect(readCloses(client, ["SPY"], "2026-12-01", true)).rejects.toThrow(/could not read the closes: Could not find the function/);
    expect(pages()).toBe(0);
  });
});
