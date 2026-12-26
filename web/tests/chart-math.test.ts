// D-016 (owner, 2026-11-20; T8): y-axis ticks in round steps, and the 1D and 1Y change in basis points.
import { describe, expect, it } from "vitest";
import { changesInBp, formatBp, minStepFor, roundTicks } from "@/lib/chart-math";
import { formatTick } from "@/lib/format";
import type { Point } from "@/lib/observations";

describe("round y-axis ticks", () => {
  it("use a 0.25 step for a narrow range", () => {
    expect(roundTicks(4.31, 4.92)).toEqual([4.25, 4.5, 4.75, 5]);
  });
  it("use a 0.5 step for a middle range", () => {
    expect(roundTicks(3.62, 5.08)).toEqual([3.5, 4, 4.5, 5, 5.5]);
  });
  it("use a 1.0 step for a wide range", () => {
    expect(roundTicks(0.52, 5.0)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("keep every tick a multiple of its step and cover the data", () => {
    for (const [lo, hi] of [[4.31, 4.92], [3.62, 5.08], [0.52, 5.0], [1.37, 4.98], [-0.4, 0.3]] as const) {
      const ticks = roundTicks(lo, hi);
      const step = ticks[1] - ticks[0];
      expect([0.25, 0.5, 1]).toContain(step);
      expect(ticks[0]).toBeLessThanOrEqual(lo);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(hi);
      expect(ticks.length).toBeLessThanOrEqual(8);
      for (const t of ticks) expect(Math.abs(t / step - Math.round(t / step))).toBeLessThan(1e-9);
    }
  });
  it("still give two ticks for a flat line", () => {
    expect(roundTicks(4.5, 4.5)).toEqual([4.5, 4.75]);
  });
  // a fund's net assets in lari: a step that stopped at 50,000 gave tens of thousands of labels, and the browser froze
  it("stay few for millions and billions, on round steps", () => {
    expect(roundTicks(8.31e9, 10.36e9)).toEqual([8e9, 8.5e9, 9e9, 9.5e9, 10e9, 10.5e9]);
    expect(roundTicks(1_689_000, 1_797_000)).toEqual([1_680_000, 1_700_000, 1_720_000, 1_740_000, 1_760_000, 1_780_000, 1_800_000]);
    for (const hi of [3e5, 7e6, 2.1e8, 4e11, 9e13]) expect(roundTicks(0, hi).length, String(hi)).toBeLessThanOrEqual(7);
  });
});

const p = (date: string, value: number): Point => ({ date, value });

describe("change in basis points", () => {
  const points = [p("2025-11-24", 4.4), p("2025-11-25", 4.42), p("2025-11-26", 4.41), p("2026-11-24", 4.82), p("2026-11-25", 4.85)];
  it("1D is the latest value against the observation before it", () => {
    expect(changesInBp(points).oneDay).toBe(3);
  });
  it("1Y is against the last observation on or before the same date a year earlier", () => {
    expect(changesInBp(points).oneYear).toBe(43); // 4.85 − 4.42
  });
  it("1Y uses the nearest earlier day when that date has no observation (a holiday)", () => {
    const holiday = [p("2025-11-24", 4.4), p("2025-11-26", 4.41), p("2026-11-25", 4.85)];
    expect(changesInBp(holiday).oneYear).toBe(45); // against 2025-11-24
  });
  it("is null when there is no earlier observation to compare with", () => {
    expect(changesInBp([p("2026-11-25", 4.85)])).toEqual({ oneDay: null, oneYear: null });
    expect(changesInBp([p("2026-11-24", 4.82), p("2026-11-25", 4.85)]).oneYear).toBeNull();
  });
  it("rounds away floating-point noise to whole basis points", () => {
    expect(changesInBp([p("2026-11-24", 0.1 + 0.2), p("2026-11-25", 0.3)]).oneDay).toBe(0);
  });
  it("is written with a sign and bp; a fall takes the minus sign U+2212 (owner, 2026-12-15)", () => {
    expect(formatBp(3)).toBe("+3 bp");
    expect(formatBp(-12)).toBe("−12 bp");
    expect(formatBp(0)).toBe("0 bp");
    expect(formatBp(null)).toBe("n/a");
  });
});

describe("y-axis step per series (owner, 2026-11-29)", () => {
  it("gives an exchange rate a 0.05 step and keeps 0.25 for rates and percent", () => {
    expect(minStepFor("Georgian lari per US dollar")).toBe(0.05);
    expect(minStepFor("Percent")).toBe(0.25);
    // by what the series is, not by a word in its unit: the decimals a country's entry gives it (lib/economy/digits.ts)
    expect(minStepFor("U.S. Dollars to One Euro", 4)).toBe(0.05);
    expect(minStepFor("Japanese Yen to One U.S. Dollar", 2)).toBe(0.25);
    expect(minStepFor("Yen per US dollar", 2)).toBe(0.25);
    expect(roundTicks(2.585, 2.75, 0.05)).toEqual([2.55, 2.6, 2.65, 2.7, 2.75]);
    expect(roundTicks(2.585, 2.75)).toEqual([2.5, 2.75]);
    expect(roundTicks(4.31, 4.92, 0.25)).toEqual([4.25, 4.5, 4.75, 5]);
  });
  it("widens the step when the range needs it, never below the minimum", () => {
    const t = roundTicks(2.5, 3.4, 0.05);
    expect(t[1] - t[0]).toBeCloseTo(0.25);
    expect(t.length - 1).toBeLessThanOrEqual(6);
  });
});

describe("axis labels of large values", () => {
  it("are written short, so that they fit beside the chart", () => {
    const billions = roundTicks(8.31e9, 10.36e9);
    expect(billions.map((t) => formatTick(t, "", billions))).toEqual(["8.0bn", "8.5bn", "9.0bn", "9.5bn", "10.0bn", "10.5bn"]);
    const millions = [1_600_000, 1_700_000, 1_800_000];
    expect(millions.map((t) => formatTick(t, "", millions))).toEqual(["1.6M", "1.7M", "1.8M"]);
    expect(formatTick(200_000, "", [0, 200_000]), "below a million: as before").toBe("200,000");
  });
});
