// @vitest-environment node
// The newest stored close of a ticker (the owner's order of 2027-01-01, D-783): the one function every place of Companies reads the
// price from. Invented tickers and closes; a made-up database that filters, orders and limits as the real one does, and counts its reads.
import { beforeEach, describe, expect, it } from "vitest";
import { newestClose, newestCloses } from "@/lib/companies/newest-close";

type Row = Record<string, unknown>;
const db = { tables: {} as Record<string, Row[] | null>, reads: [] as string[] };

const supabase = {
  schema: (schema: string) => ({
    from: (table: string) => {
      const wanted: ((row: Row) => boolean)[] = [];
      const order: [string, boolean][] = [];
      let most = Infinity;
      const found = () => {
        db.reads.push(`${schema}.${table}`);
        const rows = db.tables[`${schema}.${table}`];
        if (!rows) return { data: null, error: { message: "down" }, count: null };
        const fitting = rows.filter((row) => wanted.every((fits) => fits(row)));
        fitting.sort((a, b) => order.reduce((so, [column, up]) => so || (up ? 1 : -1) * String(a[column]).localeCompare(String(b[column])), 0));
        return { data: fitting.slice(0, most), error: null, count: fitting.length };
      };
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (wanted.push((row) => row[column] === value), query),
        neq: (column: string, value: unknown) => (wanted.push((row) => Number(row[column]) !== Number(value)), query),
        in: (column: string, values: unknown[]) => (wanted.push((row) => values.includes(row[column])), query),
        gte: (column: string, value: string) => (wanted.push((row) => String(row[column]) >= value), query),
        lt: (column: string, value: string) => (wanted.push((row) => String(row[column]) < value), query),
        order: (column: string, { ascending }: { ascending: boolean }) => (order.push([column, ascending]), query),
        limit: (n: number) => ((most = n), query),
        range: async () => found(),
        then: (done: (answer: ReturnType<typeof found>) => unknown) => Promise.resolve(found()).then(done),
      };
      return query;
    },
  }),
} as never;

const close = (series_id: string, observation_date: string, raw_close: string, split_ratio = "1") => ({ series_id, observation_date, raw_close, split_ratio });
const TODAY = "2026-12-31";

beforeEach(() => {
  db.reads = [];
  db.tables = {
    "markets.price_basis_latest": [
      close("ZZA", "2026-11-02", "90.0000"), close("ZZA", "2026-12-29", "101.5000"), close("ZZA", "2026-12-30", "104.2500"),
      close("ZZB", "2026-12-30", "20.1000"),
      close("ZZOLD", "2026-06-01", "7.0000"), close("ZZOLD", "2026-06-02", "7.5000"), // a series that stopped: its newest close is months old
      // four shares for one on 28 December: 400 before it, 100 and 102 after it
      close("ZZSPLIT", "2026-12-23", "396.0000"), close("ZZSPLIT", "2026-12-24", "400.0000"), close("ZZSPLIT", "2026-12-28", "100.0000", "4"), close("ZZSPLIT", "2026-12-30", "102.0000"),
      // a split long before the last days, and a count from before it
      close("ZZFAR", "2026-09-10", "50.0000"), close("ZZFAR", "2026-09-11", "25.0000", "2"), close("ZZFAR", "2026-12-30", "30.0000"),
      close("ZZEUR", "2026-12-30", "12.0000"),
    ],
    "core.series": [{ id: "ZZA", currency: "USD" }, { id: "ZZB", currency: null }, { id: "ZZEUR", currency: "EUR" }],
  };
});

describe("the newest stored close", () => {
  it("is the close of the newest stored day, as the database writes it, with that day", async () => {
    expect(await newestClose(supabase, "ZZA", "2026-10-30", TODAY)).toEqual({ close: "104.2500", day: "2026-12-30" });
    // a count of the very day of the newest close, and no count at all: the same close
    expect(await newestClose(supabase, "ZZA", "2026-12-30", TODAY)).toEqual({ close: "104.2500", day: "2026-12-30" });
    expect(await newestClose(supabase, "ZZA", null, TODAY)).toEqual({ close: "104.2500", day: "2026-12-30" });
  });

  it("a series whose newest close is older than the last days still gives it, with its own old day", async () => {
    expect(await newestClose(supabase, "ZZOLD", null, TODAY)).toEqual({ close: "7.5000", day: "2026-06-02" });
  });

  it("no stored close at all: none", async () => {
    expect(await newestClose(supabase, "ZZNONE", "2026-10-30", TODAY)).toBeNull();
  });

  it("a ticker that is no text a filter may hold, and no ticker: none, and nothing is asked", async () => {
    for (const ticker of ["ZZ,A", "ZZ A", 'ZZ"A', "ZZ(A)", "", null]) expect(await newestClose(supabase, ticker, null, TODAY)).toBeNull();
    expect(db.reads).toEqual([]);
  });

  it("a series that is not in US dollars gives none; one whose currency is not told, or cannot be read, is taken as the job takes it", async () => {
    expect(await newestClose(supabase, "ZZEUR", null, TODAY)).toBeNull();
    expect(await newestClose(supabase, "ZZB", null, TODAY)).toEqual({ close: "20.1000", day: "2026-12-30" });
    db.tables["core.series"] = null;
    expect(await newestClose(supabase, "ZZEUR", null, TODAY)).toEqual({ close: "12.0000", day: "2026-12-30" });
  });

  describe("a share split between the last count and the newest close", () => {
    it("gives the last close before the split, with its own day: a price after it never meets a count from before it", async () => {
      // counted on 30 October, split on 28 December: 102 a share would stand beside a count a quarter as large as today's
      expect(await newestClose(supabase, "ZZSPLIT", "2026-10-30", TODAY)).toEqual({ close: "400.0000", day: "2026-12-24" });
    });
    it("a count of the split's own day or after it is of the new shares: the newest close stands", async () => {
      expect(await newestClose(supabase, "ZZSPLIT", "2026-12-28", TODAY)).toEqual({ close: "102.0000", day: "2026-12-30" });
      expect(await newestClose(supabase, "ZZSPLIT", "2026-12-29", TODAY)).toEqual({ close: "102.0000", day: "2026-12-30" });
    });
    it("a count of the day before the split is of the old shares", async () => {
      expect(await newestClose(supabase, "ZZSPLIT", "2026-12-27", TODAY)).toEqual({ close: "400.0000", day: "2026-12-24" });
    });
    it("a split long before the last days is found all the same, and the close before it is read", async () => {
      expect(await newestClose(supabase, "ZZFAR", "2026-08-31", TODAY)).toEqual({ close: "50.0000", day: "2026-09-10" });
      expect(await newestClose(supabase, "ZZFAR", "2026-09-30", TODAY)).toEqual({ close: "30.0000", day: "2026-12-30" });
    });
    it("without a day of a count no count meets the close: the newest stands", async () => {
      expect(await newestClose(supabase, "ZZSPLIT", null, TODAY)).toEqual({ close: "102.0000", day: "2026-12-30" });
    });
  });

  it("all tickers of a page are read together: the closes, the splits and the currencies once each, whatever their number", async () => {
    const got = await newestCloses(supabase, [{ ticker: "ZZA", counted: "2026-10-30" }, { ticker: "ZZB", counted: "2026-09-30" }, { ticker: "ZZEUR", counted: null }, { ticker: "ZZ,A", counted: null }, { ticker: null, counted: null }], TODAY);
    expect(Object.fromEntries(got)).toEqual({ ZZA: { close: "104.2500", day: "2026-12-30" }, ZZB: { close: "20.1000", day: "2026-12-30" } });
    expect(db.reads.sort()).toEqual(["core.series", "markets.price_basis_latest", "markets.price_basis_latest"]);
  });

  it("closes that cannot be read: it throws, so that the caller keeps what is stored", async () => {
    db.tables["markets.price_basis_latest"] = null;
    await expect(newestClose(supabase, "ZZA", null, TODAY)).rejects.toThrow(/could not read/);
  });
});
