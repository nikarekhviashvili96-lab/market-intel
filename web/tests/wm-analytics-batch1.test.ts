// D-064 (owner's Batch 1): every new formula on a small fixed series whose answer was worked out by hand (written in
// the comments) or apart from this code (Python's math and statistics modules; the numbers are written out below).
import { describe, expect, it } from "vitest";
import { rolling, topDrawdowns, underwater } from "@/lib/wm/drawdowns";
import {
  calmar,
  captureRatios,
  dailyRate,
  downsideDeviation,
  excessKurtosis,
  expectedShortfall,
  histogram,
  skewness,
  sortino,
} from "@/lib/wm/metrics";
import { monthlyMoments, normalDraw, simulatePlan } from "@/lib/wm/planning";
import { closeAt, customShock, marketShock, riskContributions, stressTest, windowReturn, type StressWindow } from "@/lib/wm/risk";
import { seeded } from "@/lib/wm/simulate";

const R = [0.01, -0.02, 0.03, -0.01];

describe("Sortino = (Rp − Rf) / downside deviation", () => {
  it("Rf 0: downside = √((0.02² + 0.01²) / 4) × √252 = √0.000125 × 15.8745 = 0.177482", () => {
    expect(downsideDeviation(R, 0)).toBeCloseTo(0.1774823934929885, 12);
    // Rp = (1.01 × 0.98 × 1.03 × 0.99)^(252/4) − 1 = 1.00929906^63 − 1 = 0.791644; 0.791644 / 0.177482 = 4.460409
    expect(sortino(R, 0)).toBeCloseTo(4.460408946046131, 9);
  });
  it("Rf 4 %: τ = 1.04^(1/252) − 1 = 0.00015565, every day below τ counts (Python: 4.1958295)", () => {
    expect(dailyRate(0.04)).toBeCloseTo(0.0001556498627912628, 15);
    expect(downsideDeviation(R, 0.04)).toBeCloseTo(0.1791407521146546, 12);
    expect(sortino(R, 0.04)).toBeCloseTo(4.195829518571712, 9);
  });
  it("no down day: downside 0 → Sortino infinite, never a made-up number", () => expect(sortino([0.01, 0.02], 0)).toBe(Infinity));
});

describe("Calmar = annualised return / |max drawdown|", () => {
  it("12 % a year with a −20 % drawdown is 0.6", () => expect(calmar(0.12, -0.2)).toBeCloseTo(0.6, 12));
  it("no drawdown → NaN (shown as —)", () => expect(calmar(0.12, 0)).toBeNaN());
});

describe("expected shortfall 97.5 % = the mean of the worst ⌈0.025 · n⌉ days", () => {
  it("n = 80 → the worst 2: −5 % and −3 % → 4 %", () => {
    const xs = [...Array(78).fill(0.001), -0.05, -0.03];
    expect(expectedShortfall(xs)).toBeCloseTo(0.04, 12);
  });
  it("n = 10 → ⌈0.25⌉ = 1: the worst day alone", () => expect(expectedShortfall([0.01, -0.02, 0.0, -0.07, 0.03, 0, 0, 0, 0, 0])).toBeCloseTo(0.07, 12));
  it("n = 81 → ⌈2.025⌉ = 3 days", () => expect(expectedShortfall([...Array(78).fill(0), -0.06, -0.03, -0.03])).toBeCloseTo(0.04, 12));
});

describe("up / down capture on monthly returns (geometric means over the benchmark's up and down months)", () => {
  const P = [0.02, -0.01, 0.04, -0.03];
  const B = [0.01, -0.02, 0.02, -0.01];
  it("up: (√(1.02 × 1.04) − 1) / (√(1.01 × 1.02) − 1) = 0.029951 / 0.014987 = 1.9984", () => {
    expect(captureRatios(P, B).up).toBeCloseTo(1.998404413853467, 9);
  });
  it("down: (√(0.99 × 0.97) − 1) / (√(0.98 × 0.99) − 1) = −0.020051 / −0.015013 = 1.3356", () => {
    expect(captureRatios(P, B).down).toBeCloseTo(1.3356048218253738, 9);
  });
  it("the benchmark against itself is 100 % both ways", () => {
    const c = captureRatios(B, B);
    expect([c.up, c.down]).toEqual([1, 1]);
  });
  it("no down month → NaN", () => expect(captureRatios([0.01], [0.02]).down).toBeNaN());
});

describe("skewness and excess kurtosis (population moments)", () => {
  // [1, 2, 3, 10]: μ = 4; deviations −3, −2, −1, 6; m2 = 50/4 = 12.5; m3 = 180/4 = 45; m4 = 1394/4 = 348.5
  it("skew = 45 / 12.5^1.5 = 45 / 44.19417 = 1.018233", () => expect(skewness([1, 2, 3, 10])).toBeCloseTo(45 / 12.5 ** 1.5, 12));
  it("kurtosis = 348.5 / 156.25 − 3 = −0.7696", () => expect(excessKurtosis([1, 2, 3, 10])).toBeCloseTo(-0.7696, 12));
  it("symmetric → skew 0", () => expect(skewness([-1, 0, 1])).toBeCloseTo(0, 12));
  it("too few values or no spread → NaN", () => {
    expect(skewness([1, 2])).toBeNaN();
    expect(excessKurtosis([1, 1, 1, 1])).toBeNaN();
  });
});

describe("histogram of monthly returns in 1 % bins", () => {
  it("−1.5 %, 0.3 %, 0.7 %, 3 % → bins [−2,−1) 1, [−1,0) 0, [0,1) 2, [1,2) 0, [2,3) 0, [3,4) 1", () => {
    const bins = histogram([-0.015, 0.003, 0.007, 0.03], 0.01);
    expect(bins.map((b) => b.count)).toEqual([1, 0, 2, 0, 0, 1]);
    expect(bins[0].from).toBeCloseTo(-0.02, 12);
    expect(bins.at(-1)!.to).toBeCloseTo(0.04, 12);
  });
});

// levels 1 → 1.1 → 0.99 → 1.045 → 1.1 → 1.21 → 1.1495: two drawdowns, −10 % (recovered) and −5 % (open)
const D = ["d0", "d1", "d2", "d3", "d4", "d5", "d6"];
const LEVELS = [1, 1.1, 0.99, 1.045, 1.1, 1.21, 1.1495];
const RET = LEVELS.slice(1).map((v, i) => v / LEVELS[i] - 1);

describe("underwater line = index / running peak − 1", () => {
  it("0, 0, −10 %, −5 %, 0, 0, −5 %", () => {
    expect(underwater(D, RET).map((p) => +p.value.toFixed(10))).toEqual([0, 0, -0.1, -0.05, 0, 0, -0.05]);
  });
});

describe("top drawdowns (depth, start, trough, recovery, length, recovery time)", () => {
  const eps = topDrawdowns(D, RET);
  it("the −10 %: peak d1, trough d2, back at 1.1 on d4 — 3 trading days long, 2 to recover", () => {
    expect(eps[0].depth).toBeCloseTo(-0.1, 10);
    expect(eps[0]).toMatchObject({ start: "d1", trough: "d2", recovery: "d4", length: 3, recoveryDays: 2 });
  });
  it("the −5 %: peak d5, trough d6, not recovered — 1 day so far", () => {
    expect(eps[1].depth).toBeCloseTo(-0.05, 10);
    expect(eps[1]).toMatchObject({ start: "d5", trough: "d6", recovery: null, length: 1, recoveryDays: null });
  });
  it("only the deepest `top` come back, deepest first", () => expect(topDrawdowns(D, RET, 1)).toHaveLength(1));
  it("a line that only rises has none", () => expect(topDrawdowns(["a", "b"], [0.01])).toEqual([]));
});

describe("rolling volatility, Sharpe and beta (window 3 on the six-day fixture; Python statistics)", () => {
  const P = [0.01, -0.02, 0.03, 0.0, 0.015, -0.005];
  const B = [0.005, -0.01, 0.02, 0.005, 0.01, -0.002];
  const dates = ["t0", "t1", "t2", "t3", "t4", "t5", "t6"];
  const pts = rolling(dates, P, B, 0.04, 3);
  it("one point per full window, dated at its last return", () => expect(pts.map((p) => p.date)).toEqual(["t3", "t4", "t5", "t6"]));
  it("the first window [1 %, −2 %, 3 %]", () => {
    expect(pts[0].volatility).toBeCloseTo(0.3994996871087636, 12);
    expect(pts[0].sharpe).toBeCloseTo(10.067314917122928, 8);
    expect(pts[0].beta).toBeCloseTo(1.6666666666666665, 12);
  });
  it("the last window [0 %, 1.5 %, −0.5 %]", () => {
    expect(pts[3].volatility).toBeCloseTo(0.16522711641858306, 12);
    expect(pts[3].sharpe).toBeCloseTo(7.579739654261053, 8);
    expect(pts[3].beta).toBeCloseTo(1.6055045871559632, 12);
  });
});

describe("risk decomposition (Euler): the parts add up to the portfolio's volatility and VaR", () => {
  // r1 = [2 %, −2 %, 0], r2 = [1 %, 1 %, −2 %], half each. Means 0. var1 = 8e-4 / 2 = 4e-4, var2 = 6e-4 / 2 = 3e-4,
  // cov = (2 − 2 + 0)e-4 / 2 = 0. Σw = [2e-4, 1.5e-4]; w·Σw = [1e-4, 0.75e-4]; σp² = 1.75e-4 → shares 4/7 and 3/7.
  // σp a year = √(1.75e-4 × 252) = √0.0441 = 0.21 → 0.12 and 0.09.
  const returns = new Map([
    ["A", [0.02, -0.02, 0]],
    ["B", [0.01, 0.01, -0.02]],
  ]);
  const parts = riskContributions(returns, [{ symbol: "A", marketValue: 500 }, { symbol: "B", marketValue: 500 }], 0.02);
  it("shares 4/7 and 3/7", () => {
    expect(parts[0].share).toBeCloseTo(4 / 7, 12);
    expect(parts[1].share).toBeCloseTo(3 / 7, 12);
  });
  it("volatility parts 0.12 + 0.09 = 0.21", () => {
    expect(parts[0].volatility).toBeCloseTo(0.12, 12);
    expect(parts[1].volatility).toBeCloseTo(0.09, 12);
  });
  it("VaR 2 % on $1,000 = $20: A 4/7 × 20 = $11.43, B $8.57", () => {
    expect(parts[0].var95Usd).toBeCloseTo(80 / 7, 10);
    expect(parts[1].var95Usd).toBeCloseTo(60 / 7, 10);
    expect(parts[0].var95 + parts[1].var95).toBeCloseTo(0.02, 12);
  });
});

describe("stress tests on today's mix", () => {
  const W: StressWindow = { id: "x", label: "X", detail: "", start: "2020-02-19", end: "2020-03-23" };
  const history = new Map([
    // A: 100 → 70 (−30 %); B: 50 → 45 (−10 %); C: starts after the window began → excluded
    ["A", [{ date: "2020-02-18", value: 99 }, { date: "2020-02-19", value: 100 }, { date: "2020-03-23", value: 70 }, { date: "2020-03-24", value: 80 }]],
    ["B", [{ date: "2020-02-14", value: 50 }, { date: "2020-03-20", value: 45 }]],
    ["C", [{ date: "2020-03-01", value: 10 }, { date: "2020-03-23", value: 8 }]],
    ["SPY", [{ date: "2020-02-19", value: 338 }, { date: "2020-03-23", value: 222 }]],
  ]);
  const s = stressTest(W, [{ symbol: "A", marketValue: 600 }, { symbol: "B", marketValue: 400 }, { symbol: "C", marketValue: 1000 }], history);
  it("C has no close at the start: excluded, never guessed", () => expect(s.excluded).toEqual(["C"]));
  it("A: 60 % × −30 % = −18 pp = −$180; B: 40 % × −10 % = −4 pp = −$40; total −22 % = −$220", () => {
    const a = s.rows.find((r) => r.symbol === "A")!;
    const b = s.rows.find((r) => r.symbol === "B")!;
    expect(a.pp).toBeCloseTo(-18, 10);
    expect(a.usd).toBeCloseTo(-180, 10);
    expect(b.pp).toBeCloseTo(-4, 10);
    expect(b.usd).toBeCloseTo(-40, 10);
    expect(s.total).toBeCloseTo(-0.22, 12);
    expect(s.totalUsd).toBeCloseTo(-220, 10);
    expect(s.includedValue).toBe(1000);
  });
  it("SPY over the window: 222 / 338 − 1 = −34.32 %", () => expect(s.spy).toBeCloseTo(222 / 338 - 1, 12));
  it("an edge close more than a week old does not count", () => {
    expect(closeAt([{ date: "2020-02-10", value: 1 }], "2020-02-19")).toBeNull();
    expect(closeAt([{ date: "2020-02-12", value: 1 }], "2020-02-19")).toEqual({ date: "2020-02-12", value: 1 });
    expect(windowReturn([{ date: "2020-02-19", value: 1 }], "2020-02-19", "2020-03-23")).toBeNull();
  });
});

describe("custom shocks by asset class and the market shock", () => {
  it("US equity $600 at −30 % and bonds $400 at +5 %: −180 + 20 = −$160 = −16 %", () => {
    const r = customShock(
      [{ assetClass: "us_equity", marketValue: 400 }, { assetClass: "us_equity", marketValue: 200 }, { assetClass: "us_ig_bonds", marketValue: 400 }],
      new Map([["us_equity", -0.3], ["us_ig_bonds", 0.05]]),
    );
    expect(r.totalUsd).toBeCloseTo(-160, 10);
    expect(r.total).toBeCloseTo(-0.16, 12);
    expect(r.rows.find((x) => x.assetClass === "us_equity")!.usd).toBeCloseTo(-180, 10);
  });
  it("β 0.8 and a −20 % market on $10,000: −16 % = −$1,600; 100 % equity −20 % = −$2,000", () => {
    const m = marketShock(0.8, -0.2, 10000);
    expect(m.portfolio).toBeCloseTo(-0.16, 12);
    expect(m.portfolioUsd).toBeCloseTo(-1600, 9);
    expect(m.equityUsd).toBeCloseTo(-2000, 9);
  });
});

describe("Planning Monte Carlo", () => {
  const base = { start: 100, contribution: 10, withdrawal: 0, months: 2, inflation: 0, target: 140, model: { kind: "bootstrap" as const, monthly: [0.1] } };
  it("one historical month of +10 %: every path is 100 → 120 → 142", () => {
    const p = simulatePlan(base)!;
    expect(p.nominal.map((b) => +b.p50.toFixed(10))).toEqual([100, 120, 142]);
    expect([p.nominal[2].p5, p.nominal[2].p95].map((v) => +v.toFixed(10))).toEqual([142, 142]);
    expect(p.probTarget).toBe(1); // 142 ≥ 140
    expect(p.probLoss).toBe(0); // 142 ≥ 120 put in
    expect(p.netInvested).toBe(120);
  });
  it("inflation 1 % a month (12.6825 % a year): real = 142 / 1.0201 = 139.20 < 140 → target missed", () => {
    const p = simulatePlan({ ...base, inflation: 1.01 ** 12 - 1 })!;
    expect(p.real[2].p50).toBeCloseTo(142 / 1.0201, 9);
    expect(p.probTarget).toBe(0);
  });
  it("withdrawals: 100 at 0 % less 60 a month → 40 → 0 (never below), depleted", () => {
    const p = simulatePlan({ ...base, contribution: 0, withdrawal: 60, model: { kind: "bootstrap", monthly: [0] } })!;
    expect(p.nominal.map((b) => b.p50)).toEqual([100, 40, 0]);
    expect(p.probDepleted).toBe(1);
  });
  it("a −10 % month: 100 → 90 < 100 put in → probability of loss 1", () => {
    expect(simulatePlan({ ...base, contribution: 0, months: 1, model: { kind: "bootstrap", monthly: [-0.1] } })!.probLoss).toBe(1);
  });
  it("custom μ 12.6825 %, σ 0: 1 % a month exactly → 100 → 101 → 102.01", () => {
    const p = simulatePlan({ ...base, contribution: 0, model: { kind: "normal", mu: 1.01 ** 12 - 1, sigma: 0 } })!;
    expect(p.nominal[2].p50).toBeCloseTo(102.01, 9);
  });
  it("μ, σ a year → a month: (1 + μ)^(1/12) − 1 and σ / √12", () => {
    const m = monthlyMoments(0.1, 0.12);
    expect(m.mu).toBeCloseTo(1.1 ** (1 / 12) - 1, 15);
    expect(m.sigma).toBeCloseTo(0.12 / Math.sqrt(12), 15);
  });
  it("fixed seed: the same inputs draw the same paths; P5 ≤ P25 ≤ P50 ≤ P75 ≤ P95", () => {
    const input = { ...base, months: 24, model: { kind: "bootstrap" as const, monthly: [-0.05, 0, 0.05] } };
    const a = simulatePlan(input)!;
    expect(simulatePlan(input)).toEqual(a);
    const end = a.nominal[24];
    expect(end.p5 <= end.p25 && end.p25 <= end.p50 && end.p50 <= end.p75 && end.p75 <= end.p95).toBe(true);
    expect(a.samples).toHaveLength(20);
    expect(a.samples[0]).toHaveLength(25);
  });
  it("the normal draws have mean ≈ 0 and σ ≈ 1 (10,000 draws, seeded)", () => {
    const rand = seeded(1);
    const xs = Array.from({ length: 10000 }, () => normalDraw(rand));
    const m = xs.reduce((a, x) => a + x, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
    expect(Math.abs(m)).toBeLessThan(0.03);
    expect(Math.abs(sd - 1)).toBeLessThan(0.03);
  });
  it("no history → no simulation", () => expect(simulatePlan({ ...base, model: { kind: "bootstrap", monthly: [] } })).toBeNull());
});
