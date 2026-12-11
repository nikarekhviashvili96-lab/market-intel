// SPEC-0007 AC-701: windows, the inner join, the constant mix and monthly returns — by hand.
import { describe, expect, it } from "vitest";
import { alignReturns, constantMix, indexLine, monthlyReturns, observationsSince, windowStart } from "@/lib/wm/series";

const pts = (rows: [string, number][]) => rows.map(([date, value]) => ({ date, value }));

describe("windowStart", () => {
  it("3Y back from a date", () => expect(windowStart("2026-12-10", "3Y")).toBe("2023-12-10"));
  it("29 February into a year without one → 28 February", () => expect(windowStart("2028-02-29", "1Y")).toBe("2027-02-28"));
});

describe("alignReturns (inner join)", () => {
  const history = new Map([
    ["A", pts([["2026-01-02", 100], ["2026-01-05", 110], ["2026-01-06", 99], ["2026-01-07", 99]])],
    ["B", pts([["2026-01-02", 50], ["2026-01-06", 55], ["2026-01-07", 66]])], // no close on 01-05
  ]);
  it("keeps only the dates every symbol has and returns from one kept date to the next", () => {
    const { dates, returns } = alignReturns(history, ["A", "B"], "2026-01-01");
    expect(dates).toEqual(["2026-01-02", "2026-01-06", "2026-01-07"]);
    expect(returns.get("A")![0]).toBeCloseTo(-0.01, 12); // 100 → 99 across the gap
    expect(returns.get("A")![1]).toBeCloseTo(0, 12);
    expect(returns.get("B")).toEqual([0.10000000000000009, 0.19999999999999996]);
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
