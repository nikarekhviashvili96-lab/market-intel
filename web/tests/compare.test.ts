// SPEC-0023 AC-2316 — "How the markets compare": every line reads 100 on the first day all of them have a close.
import { describe, expect, it } from "vitest";
import { compareLines, PERIODS } from "@/lib/compare";
import { COMPARE_FUNDS } from "@/lib/compare-funds";

const f = (id: string, points: [string, number][]) => ({ id, points: points.map(([date, value]) => ({ date, value })) });

describe("the comparison chart", () => {
  it("shows US stocks, gold, bonds and oil by the Overview's funds, for 1M, 3M and 1Y", () => {
    expect(COMPARE_FUNDS.map((x) => [x.id, x.word])).toEqual([["SPY", "US stocks"], ["GLD", "Gold"], ["TLT", "Bonds"], ["BNO", "Oil"]]);
    expect(PERIODS).toEqual(["1M", "3M", "1Y"]);
  });
  it("rebases each line to 100 on the first common day of the period", () => {
    const got = compareLines([
      f("SPY", [["2026-11-20", 500], ["2026-11-24", 600], ["2026-11-25", 612], ["2026-12-24", 630]]),
      f("GLD", [["2026-11-25", 200], ["2026-12-24", 190]]), // no close on Nov 24: the first common day is Nov 25
    ], "1M");
    expect(got.start).toBe("2026-11-25");
    expect(got.rows).toEqual([{ date: "2026-11-25", SPY: 100, GLD: 100 }, { date: "2026-12-24", SPY: 102.94, GLD: 95 }]);
    expect(got.last).toEqual({ SPY: 102.94, GLD: 95 });
    expect(got.missing).toEqual([]);
  });
  it("the period counts back from the newest close", () => {
    const daily = f("SPY", [["2025-12-23", 1], ["2025-12-24", 2], ["2026-09-23", 3], ["2026-09-24", 4], ["2026-11-24", 5], ["2026-12-24", 6]]);
    expect(PERIODS.map((p) => compareLines([daily], p).start)).toEqual(["2026-11-24", "2026-09-24", "2025-12-24"]);
  });
  it("a fund without closes in the period is left out and named, and does not hold the others back", () => {
    const got = compareLines([f("SPY", [["2026-12-01", 100], ["2026-12-24", 110]]), f("GLD", []), f("TLT", [["2026-03-02", 90]])], "3M");
    expect(got.missing).toEqual(["GLD", "TLT"]);
    expect(got.last).toEqual({ SPY: 110 });
  });
  it("a day one fund lacks holds null for it, never 0", () => {
    const got = compareLines([f("SPY", [["2026-12-01", 100], ["2026-12-02", 101]]), f("GLD", [["2026-12-01", 50]])], "1M");
    expect(got.rows[1]).toEqual({ date: "2026-12-02", SPY: 101, GLD: null });
  });
  it("nothing stored: no rows, all named", () => {
    expect(compareLines([f("SPY", [])], "1Y")).toEqual({ rows: [], start: null, last: {}, missing: ["SPY"] });
  });
});
