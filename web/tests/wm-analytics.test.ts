// SPEC-0007 fixes (D-050): the 1Y window on a real exchange calendar, the window's minimum, and VaR in USD on the
// holdings in the calculation only.
import { describe, expect, it } from "vitest";
import { computeAnalytics } from "@/lib/wm/analytics";
import { minObservations, observationsSince, windowStart } from "@/lib/wm/series";

// NYSE closures between 2025-12-10 and 2026-12-10 (the exchange's published holiday calendar)
const HOLIDAYS = new Set([
  "2025-12-25", "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03",
  "2026-09-07", "2026-11-26",
]);

function tradingDays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    if (d.getUTCDay() % 6 !== 0 && !HOLIDAYS.has(iso)) out.push(iso);
  }
  return out;
}

/** A deterministic wiggly price line on the given days. */
function closes(days: string[], seed: number) {
  let v = 100;
  return days.map((date, i) => ({ date, value: (v *= 1 + 0.01 * Math.sin(i * 0.7 + seed) + 0.0003) }));
}

describe("minObservations", () => {
  it("is 90 % of the window's expected trading days", () => {
    expect([minObservations("1Y"), minObservations("3Y"), minObservations("5Y")]).toEqual([226, 680, 1134]);
  });
});

describe("1Y on a real calendar", () => {
  const days = tradingDays("2025-12-10", "2026-12-10");
  const history = new Map([
    ["VOO", closes(days, 1)],
    ["AGG", closes(days, 2)],
    ["SPY", closes(days, 3)],
  ]);
  const holdings = [
    { symbol: "VOO", marketValue: 60_000, assetClass: "us_equity" as const },
    { symbol: "AGG", marketValue: 40_000, assetClass: "us_ig_bonds" as const },
  ];

  it("has fewer than 252 daily returns — the old fixed minimum left every holding out", () => {
    const n = observationsSince(history.get("VOO"), windowStart("2026-12-10", "1Y"));
    expect(n).toBe(251);
    expect(n).toBeLessThan(252);
  });

  it("now computes: every holding is in, nothing flagged", () => {
    const a = computeAnalytics({ holdings, history, riskFree: [], window: "1Y" });
    expect(a.kind).toBe("ok");
    if (a.kind !== "ok") return;
    expect(a.included).toEqual(["AGG", "VOO"]);
    expect(a.flagged).toEqual([]);
    expect(a.observations).toBe(251);
  });

  it("VaR in USD uses only the holdings in the calculation", () => {
    const young = closes(days.slice(-100), 4); // 99 returns: left out of 1Y
    const h = new Map([...history, ["NEW", young]]);
    const a = computeAnalytics({
      holdings: [...holdings, { symbol: "NEW", marketValue: 900_000, assetClass: "us_equity" }],
      history: h,
      riskFree: [],
      window: "1Y",
    });
    expect(a.kind).toBe("ok");
    if (a.kind !== "ok") return;
    expect(a.flagged.map((f) => f.symbol)).toEqual(["NEW"]);
    expect(a.metrics.includedValue).toBe(100_000);
    expect(a.metrics.var95Usd).toBeCloseTo(a.metrics.var95 * 100_000, 6);
    expect(a.value).toBe(1_000_000); // the whole portfolio is still reported as such
  });
});

// D-064 (Batch 1): the new outputs of computeAnalytics hang together — the risk parts add up to the totals, the
// underwater line's lowest point is the max drawdown, the table's weights add up to 100 %.
describe("Batch 1 outputs on a 3Y fixture", () => {
  const days = tradingDays("2023-12-08", "2026-12-10");
  const history = new Map([
    ["VOO", closes(days, 1)],
    ["AGG", closes(days, 2)],
    ["SPY", closes(days, 3)],
  ]);
  const holdings = [
    { symbol: "VOO", marketValue: 60_000, assetClass: "us_equity" as const },
    { symbol: "AGG", marketValue: 40_000, assetClass: "us_ig_bonds" as const },
  ];
  const a = computeAnalytics({ holdings, history, riskFree: [], window: "3Y" });
  if (a.kind !== "ok") throw new Error("expected a result");

  it("volatility and VaR parts sum to the portfolio's", () => {
    const sum = (k: "volatility" | "var95" | "share") => a.contributions.reduce((s, c) => s + c[k], 0);
    expect(sum("volatility")).toBeCloseTo(a.metrics.volatility, 12);
    expect(sum("var95")).toBeCloseTo(a.metrics.var95, 12);
    expect(sum("share")).toBeCloseTo(1, 12);
  });
  it("the underwater line's lowest point is the max drawdown", () => {
    expect(Math.min(...a.underwater.portfolio.map((p) => p.value))).toBeCloseTo(a.metrics.maxDrawdown.depth, 12);
    if (a.drawdowns.length) expect(a.drawdowns[0].depth).toBeCloseTo(a.metrics.maxDrawdown.depth, 12);
  });
  it("rolling 1Y starts one year of returns in; the holdings table's weights add up to 1", () => {
    expect(a.rolling.length).toBe(a.observations - 252 + 1);
    expect(a.holdingStats.reduce((s, h) => s + h.weight, 0)).toBeCloseTo(1, 12);
    expect(a.extra.histogram.reduce((s, b) => s + b.count, 0)).toBe(a.extra.months);
  });
  it("beta vs SPY is measured (SPY's closes are there)", () => expect(a.extra.betaSpy).not.toBeNull());
});
