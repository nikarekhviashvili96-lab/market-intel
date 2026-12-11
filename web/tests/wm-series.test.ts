// SPEC-0007 AC-701, SPEC-0010 AC-1014: windows, the union alignment, the constant mix and monthly returns — by hand.
import { describe, expect, it } from "vitest";
import { alignReturns, constantMix, indexLine, monthlyReturns, observationsSince, windowStart } from "@/lib/wm/series";

const pts = (rows: [string, number][]) => rows.map(([date, value]) => ({ date, value }));

describe("windowStart", () => {
  it("3Y back from a date", () => expect(windowStart("2026-12-10", "3Y")).toBe("2023-12-10"));
  it("29 February into a year without one → 28 February", () => expect(windowStart("2028-02-29", "1Y")).toBe("2027-02-28"));
});

describe("alignReturns (union of trading days, last close carried forward — SPEC-0010 AC-1014)", () => {
  const history = new Map([
    ["A", pts([["2026-01-02", 100], ["2026-01-05", 110], ["2026-01-06", 99], ["2026-01-07", 99]])],
    ["B", pts([["2026-01-02", 50], ["2026-01-06", 55], ["2026-01-07", 66]])], // no close on 01-05 (its holiday)
  ]);
  it("keeps every date either symbol traded; B's 01-02 close carries over its holiday", () => {
    const { dates, returns } = alignReturns(history, ["A", "B"], "2026-01-01");
    expect(dates).toEqual(["2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07"]);
    expect(returns.get("A")![0]).toBeCloseTo(0.1, 12);
    expect(returns.get("A")![1]).toBeCloseTo(-0.1, 12);
    expect(returns.get("B")![0]).toBe(0); // the holiday: no move
    expect(returns.get("B")![1]).toBeCloseTo(0.1, 12);
    expect(returns.get("B")![2]).toBeCloseTo(0.2, 12);
  });
  it("a London holiday no longer drops the US ticker's day (the old inner join would have)", () => {
    const h = new Map([
      ["SPY", pts([["2026-05-22", 100], ["2026-05-25", 101], ["2026-05-26", 102]])], // 05-25: UK bank holiday
      ["BGEO.L", pts([["2026-05-22", 50], ["2026-05-26", 51]])],
    ]);
    const { dates, returns } = alignReturns(h, ["SPY", "BGEO.L"], "2026-05-01");
    expect(dates).toContain("2026-05-25");
    expect(returns.get("SPY")!.reduce((g, r) => g * (1 + r), 1)).toBeCloseTo(1.02, 12); // all of SPY's move kept
    expect(returns.get("BGEO.L")![0]).toBe(0);
  });
  it("starts only once every symbol has a close, even one before the window", () => {
    const h = new Map([["A", pts([["2025-12-31", 1], ["2026-01-05", 2]])], ["C", pts([["2026-01-06", 3], ["2026-01-07", 3.3]])]]);
    expect(alignReturns(h, ["A", "C"], "2026-01-01").dates).toEqual(["2026-01-06", "2026-01-07"]);
  });
  it("the window's start cuts the earlier dates", () => {
    expect(alignReturns(history, ["A"], "2026-01-06").dates).toEqual(["2026-01-06", "2026-01-07"]);
  });
  it("observations = closes on or after the start − 1", () => {
    expect(observationsSince(history.get("A"), "2026-01-05")).toBe(2);
    expect(observationsSince(undefined, "2026-01-05")).toBe(0);
  });
});

describe("constantMix (rebalanced daily)", () => {
  it("weights 3 : 1 of +4 % and −4 % → +2 %", () => {
    const r = constantMix(new Map([["A", [0.04]], ["B", [-0.04]]]), new Map([["A", 75], ["B", 25]]));
    expect(r[0]).toBeCloseTo(0.02, 12);
  });
  it("as an index line 100 → 102", () => {
    expect(indexLine(["d0", "d1"], [0.02])).toEqual([{ date: "d0", value: 100 }, { date: "d1", value: 102 }]);
  });
});

describe("monthlyReturns", () => {
  it("compounds each whole month and drops a partial first and last month", () => {
    // window starts mid-January (partial), February is whole, March ends on Tue 2026-03-10 (partial)
    const dates = ["2026-01-15", "2026-01-30", "2026-02-10", "2026-02-27", "2026-03-10"];
    const r = [0.01, 0.1, 0.1, 0.05];
    expect(monthlyReturns(dates, r)).toHaveLength(1);
    expect(monthlyReturns(dates, r)[0]).toBeCloseTo(0.21, 12); // February: 1.1 × 1.1 − 1
  });
  it("keeps a first month that starts from the previous month's last close and a last month that ended", () => {
    const dates = ["2026-01-30", "2026-02-27", "2026-03-31"];
    expect(monthlyReturns(dates, [0.02, -0.01]).map((x) => +x.toFixed(10))).toEqual([0.02, -0.01]);
  });
});
