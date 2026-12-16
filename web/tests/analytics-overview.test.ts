// Owner's decisions of 2026-12-15 for the Analytics Overview: the benchmark bar gives every segment its own colour
// (five, then one "Other"), and the top row carries the details the Risk block used to repeat.
import { describe, expect, it } from "vitest";
import { MIX_SLOTS, mixSegments } from "@/app/portfolio/analytics/fmt";
import { kpis } from "@/app/portfolio/analytics/KpiStrip";
import { colorAt } from "@/app/portfolio/portfolios/colors";
import type { BenchmarkMetrics, Composition, Extra, Metrics } from "@/lib/wm/analytics";

const seg = (etf: string, assetClass: string, weight: number) => ({ etf, assetClass, label: `${etf} class`, weight }) as Composition[number];

describe("benchmark mix: a colour per segment shown", () => {
  it("EFA and GLD, the 6th and the 10th asset class, no longer share the grey", () => {
    const c: Composition = [seg("SPY", "us_equity", 50), seg("EFA", "dev_ex_us_equity", 30), seg("GLD", "gold_commodities", 20)];
    const colours = mixSegments(c).map((s) => colorAt(s.slot));
    expect(colours).toEqual(["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"]);
    expect(new Set(colours).size).toBe(3);
  });
  it("five segments: five colours, no Other", () => {
    const c = ["A", "B", "C", "D", "E"].map((e) => seg(e, "us_equity", 20));
    const s = mixSegments(c);
    expect(s.map((x) => x.name)).toEqual(["A", "B", "C", "D", "E"]);
    expect(new Set(s.map((x) => colorAt(x.slot))).size).toBe(MIX_SLOTS);
  });
  it("seven segments: the 6th and 7th are one Other segment that names them and adds their weights", () => {
    const c = ["A", "B", "C", "D", "E", "F", "G"].map((e, i) => seg(e, "us_equity", i < 5 ? 18 : 5));
    const s = mixSegments(c);
    expect(s).toHaveLength(6);
    expect(s[5]).toMatchObject({ name: "Other", label: "F, G", weight: 10, slot: -1 });
    expect(colorAt(s[5].slot)).toBe("var(--cat-other)");
    expect(new Set(s.map((x) => colorAt(x.slot))).size).toBe(6);
    expect(s.reduce((a, x) => a + x.weight, 0)).toBeCloseTo(100, 9);
  });
  it("an empty composition has no segment", () => {
    expect(mixSegments([])).toEqual([]);
  });
});

describe("the top row carries the Risk block's details", () => {
  const m = {
    portfolioReturn: 0.1, volatility: 0.2, sharpe: 0.3, riskFree: 0.0432, var95: -0.0211, var95Usd: -1234.5,
    maxDrawdown: { depth: -0.15, peakDate: "2026-02-03", troughDate: "2026-04-08" },
  } as unknown as Metrics;
  const x = { sortino: 0.5 } as unknown as Extra;
  const b: BenchmarkMetrics = { ret: 0.08, volatility: 0.15, sharpe: 0.25, sortino: 0.4, maxDrawdown: -0.1, var95: -0.015 };
  const by = (label: string) => kpis(m, x, b).find((k) => k.label === label)!;

  it("six tiles, with the same values as before", () => {
    expect(kpis(m, x, b).map((k) => `${k.label}: ${k.value}`)).toEqual([
      "Return, a year: 10.00%", "Volatility: 20.00%", "Sharpe: 0.30", "Sortino: 0.50", "Max drawdown: −15.00%", "VaR 95%, 1 day: −2.11%",
    ]);
  });
  it("Sharpe shows the risk-free rate, Max drawdown its dates, VaR its dollars", () => {
    expect(by("Sharpe").detail).toBe("Rf 4.32% (avg 3M T-bill)");
    expect(by("Max drawdown").detail).toBe("Feb 3, 2026 → Apr 8, 2026");
    expect(by("VaR 95%, 1 day").detail).toBe("−$1,234.50 in one day");
    expect(by("Volatility").detail).toBeUndefined();
  });
  it("no drawdown in the window says so", () => {
    const flat = { ...m, maxDrawdown: { depth: 0, peakDate: "2026-02-03", troughDate: "2026-02-03" } } as unknown as Metrics;
    expect(kpis(flat, x, b).find((k) => k.label === "Max drawdown")!.detail).toBe("none in the window");
  });
});
