// SPEC-0007 AC-701: the Monte Carlo and the fee impact, by hand.
import { describe, expect, it } from "vitest";
import { feeImpact, grow, monteCarlo, percentile, seeded } from "@/lib/wm/simulate";

describe("monteCarlo (bootstrap, fixed seed)", () => {
  it("one historical month of +10 %: every path is 100 → 120 → 142 with 10 a month", () => {
    const mc = monteCarlo([0.1], 100, 10, 2)!;
    expect(mc.fan.map((f) => +f.p50.toFixed(10))).toEqual([100, 120, 142]);
    expect([mc.bad, mc.median, mc.good].map((v) => +v.toFixed(10))).toEqual([142, 142, 142]);
    expect(mc.invested).toBe(120);
    expect(mc.doubled).toBe(0); // 142 < 2 × 120
  });
  it("+100 % a month: 100 → 210 → 430 ≥ 240, every path doubles", () => {
    expect(monteCarlo([1], 100, 10, 2)!.doubled).toBe(1);
  });
  it("draws from the history with replacement, the same paths for the same seed", () => {
    const a = monteCarlo([-0.05, 0.0, 0.05], 1000, 0, 24)!;
    const b = monteCarlo([-0.05, 0.0, 0.05], 1000, 0, 24)!;
    expect(a).toEqual(b);
    expect(a.bad).toBeLessThan(a.median);
    expect(a.median).toBeLessThan(a.good);
    expect(monteCarlo([-0.05, 0.0, 0.05], 1000, 0, 24, 1000, 7)!.fan[24]).not.toEqual(a.fan[24]);
  });
  it("no history → no simulation", () => expect(monteCarlo([], 100, 0, 12)).toBeNull());
  it("the generator is in [0, 1) and repeats for a seed", () => {
    const r1 = seeded(1);
    const r2 = seeded(1);
    const xs = Array.from({ length: 1000 }, () => r1());
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(r2()).toBe(xs[0]);
  });
  it("nearest-rank percentile", () => expect(percentile([1, 2, 3, 4, 5], 0.9)).toBe(5));
});

describe("fee impact", () => {
  it("1,000 at 7 % with 1 % a year for 10 years = 1,000 × (1.07 × 0.99)^10 = 1,779.06", () => {
    expect(grow(1000, 0.07, 0.01, 10)).toBeCloseTo(1779.0564263619256, 8);
  });
  it("against 0.03 %: 1,961.26 − 1,779.06 = 182.20 at 10 years", () => {
    const row = feeImpact(1000, 0.07, 0.01).find((r) => r.years === 10)!;
    expect(row.cheap).toBeCloseTo(1961.257863810469, 8);
    expect(row.cost).toBeCloseTo(182.2014374485434, 8);
    expect(feeImpact(1000, 0.07, 0.01).map((r) => r.years)).toEqual([5, 10, 15, 20]);
  });
});
