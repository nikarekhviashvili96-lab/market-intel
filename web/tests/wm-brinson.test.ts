// Brinson fixes: a missing ETF return is never 0 %, the default benchmark rule, and one hand-computed example
// (also written out in the session notes). Pure functions of lib/wm/attribution.ts and lib/wm/benchmark.ts.
import { describe, expect, it } from "vitest";
import { brinsonLinked, brinsonPeriod, type BrinsonPeriod } from "@/lib/wm/attribution";
import { POLICY_MIX, selectBenchmark, targetsComplete } from "@/lib/wm/benchmark";

const m = (o: Record<string, number>) => new Map(Object.entries(o));

describe("Brinson: a hand-computed period", () => {
  // wp E .7 / B .3, rp E 2 % / B 0.5 %; wb .6 / .4, rb E 1.5 % / B 0.3 %.
  // R = .7 × .02 + .3 × .005 = .014 + .0015 = .0155; B = .6 × .015 + .4 × .003 = .009 + .0012 = .0102; R − B = .0053
  // allocation  E (.7 − .6)(.015 − .0102) = .1 × .0048 = .00048;  B (.3 − .4)(.003 − .0102) = −.1 × −.0072 = .00072; Σ .0012
  // selection   E .6 × (.02 − .015) = .003;                        B .4 × (.005 − .003) = .0008;                 Σ .0038
  // interaction E .1 × .005 = .0005;                               B −.1 × .002 = −.0002;                        Σ .0003
  // .0012 + .0038 + .0003 = .0053 = R − B
  const p: BrinsonPeriod = { wp: m({ us_equity: 0.7, us_ig_bonds: 0.3 }), rp: m({ us_equity: 0.02, us_ig_bonds: 0.005 }), wb: m({ us_equity: 0.6, us_ig_bonds: 0.4 }), rb: m({ us_equity: 0.015, us_ig_bonds: 0.003 }) };
  it("reproduces the hand numbers", () => {
    const e = brinsonPeriod(p);
    expect(e.get("us_equity")!.allocation).toBeCloseTo(0.00048, 15);
    expect(e.get("us_ig_bonds")!.allocation).toBeCloseTo(0.00072, 15);
    expect(e.get("us_equity")!.selection).toBeCloseTo(0.003, 15);
    expect(e.get("us_ig_bonds")!.selection).toBeCloseTo(0.0008, 15);
    expect(e.get("us_equity")!.interaction).toBeCloseTo(0.0005, 15);
    expect(e.get("us_ig_bonds")!.interaction).toBeCloseTo(-0.0002, 15);
    const b = brinsonLinked([p]);
    expect(b.portfolio).toBeCloseTo(0.0155, 15);
    expect(b.benchmark).toBeCloseTo(0.0102, 15);
    expect(b.active).toBeCloseTo(0.0053, 15);
    expect(b.totals.allocation).toBeCloseTo(0.0012, 15);
    expect(b.totals.selection).toBeCloseTo(0.0038, 15);
    expect(b.totals.interaction).toBeCloseTo(0.0003, 15);
    expect(b.totals.allocation + b.totals.selection + b.totals.interaction).toBeCloseTo(b.active, 15);
    expect(Math.abs(b.residual)).toBeLessThan(1e-15);
    expect(b.excluded).toEqual([]);
  });
});

describe("Brinson: a missing ETF return is not 0 %", () => {
  // class B has no ETF return in the period: it is left out and both weight sets renormalise over A.
  const missing: BrinsonPeriod = { wp: m({ A: 0.6, B: 0.4 }), rp: m({ A: 0.1, B: 0.02 }), wb: m({ A: 0.5, B: 0.5 }), rb: m({ A: 0.08 }) };
  const full: BrinsonPeriod = { wp: m({ A: 0.6, B: 0.4 }), rp: m({ A: -0.01, B: 0.02 }), wb: m({ A: 0.5, B: 0.5 }), rb: m({ A: -0.02, B: 0.01 }) };
  it("the period's benchmark is the ETF's 8 %, not half of it (B read as 0 % would give 4 %)", () => {
    const b = brinsonLinked([missing]);
    expect(b.benchmark).toBeCloseTo(0.08, 15);
    expect(b.portfolio).toBeCloseTo(0.1, 15); // A alone: held weight .6 renormalised to 1
    expect(b.excluded).toEqual([{ key: "B", periods: 1 }]);
    expect(b.rows.map((r) => r.key)).toEqual(["A"]);
    expect(b.totals.selection).toBeCloseTo(0.02, 15);
    expect(b.totals.allocation).toBeCloseTo(0, 15);
  });
  it("the residual stays ~0 over periods with and without the gap, and the exclusions are counted", () => {
    const b = brinsonLinked([full, missing, full, missing]);
    expect(b.excluded).toEqual([{ key: "B", periods: 2 }]);
    expect(b.periods).toBe(4);
    expect(b.skipped).toBe(0);
    expect(Math.abs(b.residual)).toBeLessThan(1e-14);
    expect(b.totals.allocation + b.totals.selection + b.totals.interaction).toBeCloseTo(b.active, 14);
  });
  it("a non-finite return is missing too, and a held class outside the benchmark with no ETF return is excluded", () => {
    const nan: BrinsonPeriod = { wp: m({ A: 0.5, C: 0.5 }), rp: m({ A: 0.03, C: 0.9 }), wb: m({ A: 1 }), rb: m({ A: 0.02, C: Number.NaN }) };
    const b = brinsonLinked([nan]);
    expect(b.excluded).toEqual([{ key: "C", periods: 1 }]);
    expect(b.portfolio).toBeCloseTo(0.03, 15);
    expect(Math.abs(b.residual)).toBeLessThan(1e-15);
  });
  it("a period with nothing left to compare is skipped and counted", () => {
    const none: BrinsonPeriod = { wp: m({ A: 1 }), rp: m({ A: 0.01 }), wb: m({ B: 1 }), rb: m({}) };
    const b = brinsonLinked([none, full]);
    expect(b.skipped).toBe(1);
    expect(b.periods).toBe(1);
  });
});

describe("the default benchmark rule", () => {
  const today = m({ us_equity: 0.9, cash: 0.1 });
  const complete = m({ us_equity: 70, us_ig_bonds: 30 });
  const off = m({ us_equity: 70, us_ig_bonds: 20 });
  it("the policy mix is 40 / 15 / 5 / 40 and adds up to 1", () => {
    expect([...POLICY_MIX.entries()]).toEqual([["us_equity", 0.4], ["dev_ex_us_equity", 0.15], ["em_equity", 0.05], ["us_ig_bonds", 0.4]]);
    expect([...POLICY_MIX.values()].reduce((a, v) => a + v, 0)).toBeCloseTo(1, 15);
  });
  it("complete targets are the default (no or unknown choice) and as an explicit choice", () => {
    for (const req of [undefined, "blend", "nonsense", "targets"]) {
      const s = selectBenchmark(req, complete, today);
      expect(s.used).toBe("targets");
      expect(s.weights.get("us_equity")).toBeCloseTo(0.7, 15);
      expect(s.noTargets).toBe(false);
    }
  });
  it("incomplete or no targets: the policy mix, flagged", () => {
    for (const t of [off, m({})]) {
      for (const req of [undefined, "targets", "garbage"]) {
        const s = selectBenchmark(req, t, today);
        expect(s.used).toBe("policy");
        expect(s.noTargets).toBe(true);
        expect([...s.weights.entries()]).toEqual([...POLICY_MIX.entries()]);
      }
    }
    expect(targetsComplete(off)).toBe(false);
    expect(targetsComplete(complete)).toBe(true);
  });
  it("explicit policy and explicit today's mix (hindsight) are honoured whatever the targets", () => {
    expect(selectBenchmark("policy", complete, today)).toMatchObject({ used: "policy", noTargets: false });
    const t = selectBenchmark("today", complete, today);
    expect(t.used).toBe("today");
    expect([...t.weights.entries()]).toEqual([...today.entries()]);
  });
});
