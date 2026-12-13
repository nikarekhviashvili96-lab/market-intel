// D-084: a batched read must keep every row although the data API answers at most 1000 rows per request — a read
// that silently stops at the first page is a wrong number on the page.
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { idsPerRead, readObservations, type ObservationRow } from "@/lib/load-many";
import { chunked, PAGE, readAllRows, type AskPage } from "@/lib/paged";

/** A stand-in for one ordered query over `rows`, answering at most `cap` rows per request, as the data API does. */
function server<T>(rows: T[], { cap = PAGE, counts = true }: { cap?: number; counts?: boolean } = {}) {
  const asked: { from: number; to: number; counted: boolean }[] = [];
  const ask: AskPage<T> = async (from, to, counted) => {
    asked.push({ from, to, counted });
    return { data: rows.slice(from, Math.min(to + 1, from + cap)), error: null, count: counted && counts ? rows.length : null };
  };
  return { ask, asked };
}

const numbers = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("readAllRows", () => {
  it("keeps every row of a read longer than one page, in order, with the later pages asked once each", async () => {
    const rows = numbers(2537);
    const { ask, asked } = server(rows);
    expect(await readAllRows(ask, "the rows")).toEqual(rows);
    expect(asked.map((a) => a.from)).toEqual([0, 1000, 2000]);
    expect(asked.map((a) => a.counted)).toEqual([true, false, false]);
  });

  it.each([0, 1, 999, 1000, 1001, 2000, 2001, 10_000])("returns exactly %i rows", async (n) => {
    const { ask, asked } = server(numbers(n));
    expect(await readAllRows(ask, "the rows")).toEqual(numbers(n));
    expect(asked.length).toBe(Math.max(1, Math.ceil(n / PAGE)));
  });

  it("keeps every row when the server answers fewer rows per request than were asked for", async () => {
    const { ask, asked } = server(numbers(2537), { cap: 400 });
    expect(await readAllRows(ask, "the rows")).toEqual(numbers(2537));
    expect(asked.length).toBe(7);
  });

  it("goes on page by page when the answer carries no count", async () => {
    const { ask, asked } = server(numbers(2537), { counts: false });
    expect(await readAllRows(ask, "the rows")).toEqual(numbers(2537));
    expect(asked.map((a) => a.from)).toEqual([0, 1000, 2000]);
  });

  it("reads again when rows arrived while the pages were being read", async () => {
    const rows = numbers(2500);
    let calls = 0;
    const ask: AskPage<number> = async (from, to, counted) => {
      if (++calls === 2) rows.push(2500, 2501); // an ingest run lands between the first page and the rest
      return { data: rows.slice(from, to + 1), error: null, count: counted ? rows.length : null };
    };
    expect(await readAllRows(ask, "the rows")).toEqual(numbers(2502));
  });

  it("refuses the whole read when one page fails", async () => {
    const good = server(numbers(2537)).ask;
    const ask: AskPage<number> = async (from, to, counted) => (from === 2000 ? { data: null, error: { message: "boom" } } : good(from, to, counted));
    await expect(readAllRows(ask, "the rows")).rejects.toThrow("could not read the rows: boom");
  });
});

describe("chunked", () => {
  it("splits in order and loses nothing", () => {
    expect(chunked([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunked([], 3)).toEqual([]);
    expect(chunked([1, 2], 0)).toEqual([[1], [2]]);
  });
});

/** A stand-in for the Supabase client: `markets.observations_latest` filtered by `in` and `gte`, ordered by series
 *  then date, at most 1000 rows per request, the exact count on request. Records each request. */
function fakeClient(table: ObservationRow[]) {
  const requests: { ids: string[]; from: number }[] = [];
  const client = {
    schema: () => ({
      from: () => ({
        select: (_columns: string, options?: { count?: string }) => {
          let ids: string[] = [];
          let since = "";
          const query = {
            in: (_c: string, v: string[]) => ((ids = v), query),
            gte: (_c: string, v: string) => ((since = v), query),
            order: () => query,
            range: async (from: number, to: number) => {
              requests.push({ ids, from });
              const rows = table
                .filter((r) => ids.includes(r.series_id) && r.observation_date >= since)
                .sort((a, b) => (a.series_id < b.series_id ? -1 : a.series_id > b.series_id ? 1 : a.observation_date.localeCompare(b.observation_date)));
              return { data: rows.slice(from, Math.min(to + 1, from + PAGE)), error: null, count: options?.count ? rows.length : null };
            },
          };
          return query;
        },
      }),
    }),
  };
  return { client: client as unknown as SupabaseClient, requests };
}

function daily(id: string, days: number, end = "2026-12-11"): ObservationRow[] {
  const last = Date.parse(`${end}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => ({
    series_id: id,
    observation_date: new Date(last - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10),
    value: i + id.length,
    as_of: "2026-12-12T03:00:00Z",
  }));
}

describe("readObservations", () => {
  const now = new Date("2026-12-13T10:00:00Z");

  it("reads a dozen series in one query and keeps every row beyond the first page", async () => {
    const ids = ["VOO", "MSFT", "BGEO.L", "^FTSE", "BTC-USD", "AGG", "IEUR", "EWJ", "SPY", "QQQ", "GLD", "TLT"];
    const table = ids.flatMap((id) => daily(id, 300));
    const { client, requests } = fakeClient(table);
    const rows = await readObservations(client, ids, "2026-01-01");
    const expected = [...ids].sort().flatMap((id) => table.filter((r) => r.series_id === id && r.observation_date >= "2026-01-01"));
    expect(rows).toEqual(expected); // by series, then date; nothing lost, nothing twice
    expect(rows.length).toBeGreaterThan(3 * PAGE);
    expect(requests.length).toBe(Math.ceil(rows.length / PAGE)); // one query, its pages — not one query per series
    expect(new Set(requests.map((r) => r.ids.join())).size).toBe(1);
  });

  it("leaves out rows before the window and series that were not asked for", async () => {
    const { client } = fakeClient([...daily("AAA", 50), ...daily("BBB", 50)]);
    const rows = await readObservations(client, ["AAA", "AAA"], "2026-12-01");
    expect(rows.map((r) => r.series_id)).toEqual(Array(11).fill("AAA"));
    expect(rows[0].observation_date).toBe("2026-12-01");
  });

  it("splits a ten-year window into groups of series and still returns every row", async () => {
    const ids = ["A", "B", "C", "D", "E", "F", "G"];
    const table = ids.flatMap((id) => daily(id, 2600));
    const { client, requests } = fakeClient(table);
    const rows = await readObservations(client, ids, "2016-12-03");
    expect(rows.length).toBe(7 * 2600);
    expect(rows).toEqual(table);
    expect(new Set(requests.map((r) => r.ids.join())).size).toBeGreaterThan(1);
    expect(Math.max(...requests.map((r) => r.from))).toBeLessThan(10_000);
  });

  it("makes no request for no series", async () => {
    const { client, requests } = fakeClient([]);
    expect(await readObservations(client, [], "2026-01-01")).toEqual([]);
    expect(requests.length).toBe(0);
  });

  it("sizes a read by the window's length", () => {
    expect(idsPerRead("2025-11-08", now)).toBe(34); // 400 days: about 287 rows a series
    expect(idsPerRead("2016-12-03", now)).toBe(3); // ten years: about 2,600 rows a series
    expect(idsPerRead("1990-01-01", now)).toBe(1);
    expect(idsPerRead("2026-12-13", now)).toBe(100); // never more series than fit the request's address
  });
});
