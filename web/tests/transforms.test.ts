// SPEC-0002 AC-102: each derived figure against a value worked out by hand, and its gap case.
import { describe, expect, it } from "vitest";
import {
  annualizedGrowth,
  changes,
  monthlyStep,
  percentChanges,
  rowsByDate,
  curveDates,
  difference,
  monthlyAverage,
  monthsBefore,
  spread,
  yoy,
} from "@/lib/transforms";

const p = (date: string, value: number) => ({ date, value });

describe("2s10s spread", () => {
  it("is 10Y − 2Y on shared dates only", () => {
    const dgs10 = [p("2026-11-24", 4.8), p("2026-11-25", 4.85)];
    const dgs2 = [p("2026-11-25", 4.61), p("2026-11-26", 4.6)];
    expect(spread(dgs10, dgs2)).toEqual([p("2026-11-25", 0.24)]);
  });
});

describe("year-on-year", () => {
  it("compares with the same month a year earlier", () => {
    const cpi = [p("2025-10-01", 324.8), p("2025-11-01", 325.0), p("2026-10-01", 334.544)];
    expect(yoy(cpi)).toEqual([p("2026-10-01", 3)]);
  });
  it("gives no point for a month without its year-ago value", () => {
    expect(yoy([p("2025-09-01", 100), p("2026-10-01", 103)])).toEqual([]);
  });
});

describe("GDP growth, annualised", () => {
  it("compounds the quarter's growth four times", () => {
    // 1% in a quarter → 1.01^4 − 1 = 4.060401 %
    expect(annualizedGrowth([p("2026-04-01", 100), p("2026-07-01", 101)], 4)).toEqual([p("2026-07-01", 4.060401)]);
  });
  it("has nothing for a single quarter", () => {
    expect(annualizedGrowth([p("2026-07-01", 101)], 4)).toEqual([]);
  });
});

describe("payrolls change", () => {
  it("is the month-on-month difference", () => {
    expect(difference([p("2026-08-01", 159000), p("2026-09-01", 159120), p("2026-10-01", 159293)])).toEqual([
      p("2026-09-01", 120),
      p("2026-10-01", 173),
    ]);
  });
});

describe("monthly average", () => {
  it("averages each calendar month, dated the 1st", () => {
    expect(monthlyAverage([p("2026-10-30", 3.9), p("2026-10-31", 4.0), p("2026-11-01", 3.88)])).toEqual([
      p("2026-10-01", 3.95),
      p("2026-11-01", 3.88),
    ]);
  });
});

describe("tile changes", () => {
  it("1D against the previous observation, 1Y against the last one on or before a year earlier", () => {
    const pts = [p("2025-11-24", 4.4), p("2025-11-26", 4.5), p("2026-11-24", 4.8), p("2026-11-25", 4.85)];
    // a year before 2026-11-25 is 2025-11-25 → the last point on or before it is 2025-11-24
    expect(changes(pts)).toEqual({ previous: 0.05, oneYear: 0.45 });
  });
  it("has no 1Y change without a year of history, and nothing for an empty series", () => {
    expect(changes([p("2026-11-24", 4.8), p("2026-11-25", 4.85)])).toEqual({ previous: 0.05, oneYear: null });
    expect(changes([])).toEqual({ previous: null, oneYear: null });
  });
});

describe("yield curve dates", () => {
  it("uses only dates on which every tenor has a value", () => {
    const short = [p("2025-11-25", 4), p("2026-10-24", 4.2), p("2026-10-27", 4.2), p("2026-11-25", 4.3), p("2026-11-26", 4.3)];
    const long = [p("2025-11-25", 4.5), p("2026-10-27", 4.8), p("2026-11-25", 4.9)];
    // 2026-11-26 lacks the long tenor; a month before 2026-11-25 is 2026-10-25 → 2026-10-24 lacks it too → none ≤ it
    // except 2025-11-25
    expect(curveDates([short, long])).toEqual({ latest: "2026-11-25", monthAgo: "2025-11-25", yearAgo: "2025-11-25" });
  });
  it("is null when a tenor has no data", () => {
    expect(curveDates([[p("2026-11-25", 4)], []])).toBeNull();
  });
  it("steps a month back to the month's last day when the day does not exist", () => {
    expect(monthsBefore("2026-03-31", 1)).toBe("2026-02-28");
    expect(monthsBefore("2026-01-15", 1)).toBe("2025-12-15");
  });
});

describe("monthlyStep (SPEC-0003: the NBG policy rate beside monthly CPI)", () => {
  const decisions = [
    { date: "2026-03-25", value: 8 },
    { date: "2026-05-06", value: 8.25 },
    { date: "2026-05-20", value: 8.5 },
  ];
  it("carries the rate in force at each month's end, dated the 1st, never interpolated", () => {
    expect(monthlyStep(decisions, "2026-07-01")).toEqual([
      { date: "2026-03-01", value: 8 },
      { date: "2026-04-01", value: 8 },
      { date: "2026-05-01", value: 8.5 },
      { date: "2026-06-01", value: 8.5 },
      { date: "2026-07-01", value: 8.5 },
    ]);
  });
  it("crosses a year end and returns nothing for no decisions", () => {
    expect(monthlyStep([{ date: "2025-11-05", value: 8 }], "2026-01-01").map((p) => p.date)).toEqual([
      "2025-11-01",
      "2025-12-01",
      "2026-01-01",
    ]);
    expect(monthlyStep([], "2026-01-01")).toEqual([]);
  });
});

describe("rowsByDate", () => {
  it("joins series by date with null where one has no value, from a date on", () => {
    const rows = rowsByDate(
      { a: [{ date: "2026-01-01", value: 1 }, { date: "2026-02-01", value: 2 }], b: [{ date: "2026-02-01", value: 5 }] },
      "2026-01-15",
    );
    expect(rows).toEqual([{ date: "2026-02-01", a: 2, b: 5 }]);
    expect(rowsByDate({ a: [{ date: "2026-01-01", value: 1 }], b: [] }, "2025-01-01")).toEqual([
      { date: "2026-01-01", a: 1, b: null },
    ]);
  });
});

describe("percentChanges (SPEC-0003: ETF 1D % and 1Y %)", () => {
  it("compares the latest close with the one before and with the last on or before a year earlier", () => {
    const pts = [
      { date: "2025-11-26", value: 600 },
      { date: "2025-11-28", value: 640 },
      { date: "2026-11-25", value: 716.7 },
      { date: "2026-11-27", value: 728.32 },
    ];
    const c = percentChanges(pts);
    expect(c.previous).toBeCloseTo(1.621320, 5);
    expect(c.oneYear).toBeCloseTo(21.386667, 5); // against 2025-11-26 (the 27th was a holiday), not the 28th
  });
  it("has no change without an earlier close", () => {
    expect(percentChanges([{ date: "2026-11-27", value: 728.32 }])).toEqual({ previous: null, oneYear: null });
    expect(percentChanges([])).toEqual({ previous: null, oneYear: null });
  });
});
