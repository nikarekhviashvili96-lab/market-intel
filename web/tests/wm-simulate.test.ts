// SPEC-0007 AC-701: the fee impact and the generator, by hand (the Planning Monte Carlo: wm-planning.test.ts).
import { describe, expect, it } from "vitest";
import { feeImpact, grow, percentile, seeded } from "@/lib/wm/simulate";

describe("the seeded generator and the percentile", () => {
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
