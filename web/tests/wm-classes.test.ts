// SPEC-0007 AC-703: a ticker's default asset class, the owner's override, and the blended benchmark's weights.
import { describe, expect, it } from "vitest";
import { benchmarkComposition, classWeights, computeAnalytics } from "@/lib/wm/analytics";
import { classify, defaultClass } from "@/lib/wm/classes";

describe("defaultClass", () => {
  it("a well-known ETF by its ticker", () => {
    expect(defaultClass("BND", "ETF", null)).toEqual({ assetClass: "us_ig_bonds", guessed: false });
    expect(defaultClass("BIL", "ETF", null).assetClass).toBe("cash");
  });
  it("an ETF by Yahoo's fund category, high yield and EM bonds before plain bonds", () => {
    expect(defaultClass("XHY", "ETF", "High Yield Bond").assetClass).toBe("us_high_yield");
    expect(defaultClass("XEMB", "ETF", "Emerging Markets Bond").assetClass).toBe("em_bonds");
    expect(defaultClass("XEM", "ETF", "Diversified Emerging Mkts").assetClass).toBe("em_equity");
    expect(defaultClass("XEU", "ETF", "Europe Stock").assetClass).toBe("europe_equity");
    expect(defaultClass("XAU", "ETF", "Commodities Focused").assetClass).toBe("gold_commodities");
    expect(defaultClass("XB", "ETF", "Intermediate Core Bond").assetClass).toBe("us_ig_bonds");
    expect(defaultClass("XC", "ETF", "Ultrashort Bond").assetClass).toBe("cash");
  });
  it("a stock: US equity; on a European exchange: Europe equity", () => {
    expect(defaultClass("GOOG", "EQUITY", null)).toEqual({ assetClass: "us_equity", guessed: false });
    expect(defaultClass("SAP.DE", "EQUITY", null).assetClass).toBe("europe_equity");
  });
  it("SPEC-0010: a stock by its country, then by the exchange suffix; the three new classes", () => {
    expect(defaultClass("SHEL.L", "EQUITY", null, "United Kingdom").assetClass).toBe("uk_equity");
    expect(defaultClass("7203.T", "EQUITY", null, "Japan").assetClass).toBe("japan_equity");
    expect(defaultClass("ASML.AS", "EQUITY", null, "Netherlands").assetClass).toBe("europe_equity");
    expect(defaultClass("SHOP.TO", "EQUITY", null, "Canada").assetClass).toBe("dev_ex_us_equity");
    expect(defaultClass("NPN.JO", "EQUITY", null, "South Africa").assetClass).toBe("em_equity");
    expect(defaultClass("BABA", "EQUITY", null, "China").assetClass).toBe("em_equity"); // US-listed, Chinese company
    expect(defaultClass("VUKE.L", "ETF", null).assetClass).toBe("uk_equity"); // a fund: no country, the suffix
    expect(defaultClass("1306.T", "ETF", null).assetClass).toBe("japan_equity");
    expect(defaultClass("XEF", "ETF", "Foreign Large Blend").assetClass).toBe("dev_ex_us_equity");
    expect(defaultClass("XJ", "ETF", "Japan Stock").assetClass).toBe("japan_equity");
    expect(defaultClass("EWU", "ETF", null).assetClass).toBe("uk_equity");
    expect(classify("SHEL.L", "EQUITY", null, "em_equity", "United Kingdom").assetClass).toBe("em_equity"); // override wins
  });
  it("SPEC-0016 AC-1652: TBCG.L and BGEO.L are emerging-market equity by default; the owner's class still wins", () => {
    for (const bank of ["TBCG.L", "BGEO.L"]) {
      // Yahoo says "United Kingdom" (the listing) and the suffix says UK: the fixed list comes first
      expect(defaultClass(bank, "EQUITY", null, "United Kingdom")).toEqual({ assetClass: "em_equity", guessed: false });
      expect(defaultClass(bank, "EQUITY", null)).toEqual({ assetClass: "em_equity", guessed: false });
      expect(classify(bank, "EQUITY", null, undefined, "United Kingdom")).toEqual({ assetClass: "em_equity", guessed: false, overridden: false });
      expect(classify(bank, "EQUITY", null, "uk_equity", "United Kingdom")).toEqual({ assetClass: "uk_equity", guessed: false, overridden: true });
    }
  });
  it("nothing known: US equity, marked as a guess", () => {
    expect(defaultClass("ZZZ", null, null)).toEqual({ assetClass: "us_equity", guessed: true });
  });
});

describe("classify", () => {
  it("the owner's override wins; an unknown override is ignored", () => {
    expect(classify("GOOG", "EQUITY", null, "em_equity")).toEqual({ assetClass: "em_equity", guessed: false, overridden: true });
    expect(classify("GOOG", "EQUITY", null, "crypto").overridden).toBe(false);
  });
});

describe("benchmarkComposition", () => {
  it("current weights summed by benchmark ETF, largest first", () => {
    const c = benchmarkComposition([
      { symbol: "VOO", marketValue: 500, assetClass: "us_equity" },
      { symbol: "MSFT", marketValue: 100, assetClass: "us_equity" },
      { symbol: "AGG", marketValue: 400, assetClass: "us_ig_bonds" },
    ]);
    expect(c.map((x) => [x.etf, x.weight])).toEqual([["SPY", 60], ["AGG", 40]]);
  });
  it("class weights list all eleven classes", () => {
    const w = classWeights([{ symbol: "AGG", marketValue: 1, assetClass: "us_ig_bonds" }]);
    expect(w).toHaveLength(11);
    expect(w.find((x) => x.assetClass === "us_ig_bonds")!.weight).toBe(100);
  });
});

describe("computeAnalytics", () => {
  // 300 weekdays of two holdings and the two ETFs; one young holding with 100 closes is flagged and left out
  const days = Array.from({ length: 300 }, (_, i) => new Date(Date.UTC(2025, 0, 1 + Math.floor(i / 5) * 7 + (i % 5))).toISOString().slice(0, 10));
  const walk = (k: number) => days.map((date, i) => ({ date, value: 100 * (1 + 0.001 * k) ** i * (1 + 0.01 * Math.sin(i * k)) }));
  const history = new Map([
    ["VOO", walk(1)], ["AGG", walk(2)], ["SPY", walk(3)],
    ["NEW", walk(4).slice(-100)],
  ]);
  const result = computeAnalytics({
    holdings: [
      { symbol: "VOO", marketValue: 600, assetClass: "us_equity" },
      { symbol: "AGG", marketValue: 400, assetClass: "us_ig_bonds" },
      { symbol: "NEW", marketValue: 100, assetClass: "us_equity" },
    ],
    history,
    riskFree: days.map((date) => ({ date, value: 4 })),
    window: "1Y",
  });
  it("flags the young holding and keeps it out of the correlation and the scatter", () => {
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.flagged).toEqual([{ symbol: "NEW", observations: 99 }]);
    expect(result.correlation.symbols).toEqual(["AGG", "VOO"]);
    expect(result.scatter.map((p) => p.label)).toEqual(["VOO", "AGG", "Portfolio", "Benchmark"]);
    expect(result.metrics.riskFree).toBeCloseTo(0.04, 12);
    expect(result.metrics.var95Usd).toBeCloseTo(result.metrics.var95 * result.metrics.includedValue, 9); // on the included holdings only (D-050)
    expect(result.metrics.includedValue).toBeLessThan(1100);
    expect(result.observations).toBe(result.lines.portfolio.length - 1);
  });
  it("names a benchmark ETF that has no history yet instead of computing", () => {
    const r = computeAnalytics({
      holdings: [{ symbol: "VOO", marketValue: 1, assetClass: "cash" }],
      history: new Map([["VOO", walk(1)]]),
      riskFree: [],
      window: "1Y",
    });
    expect(r.kind === "empty" && r.reason).toMatch(/BIL/);
  });
});

describe("rebalancer targets", async () => {
  const { checkTargets, driftTable, targetsOff } = await import("@/lib/wm/targets");
  const label = (k: string) => k;
  it("blank is 0, a trailing % is allowed, and the total is checked against 100", () => {
    const r = checkTargets((k) => ({ us_equity: "60", us_ig_bonds: "40 %" })[k as string] ?? "", label);
    expect(r.ok && [r.value.get("us_equity"), r.value.get("us_ig_bonds"), r.value.get("cash")]).toEqual([60, 40, 0]);
    expect(r.ok && targetsOff(r.value)).toBe(false);
    expect(targetsOff(new Map([["us_equity", 90]]))).toBe(true);
  });
  it("text, a negative or more than 100 is refused, naming the class", () => {
    for (const bad of ["abc", "-5", "101", "1.234"]) {
      const r = checkTargets((k) => (k === "cash" ? bad : ""), label);
      expect(r).toEqual({ ok: false, message: "cash: a percentage from 0 to 100, at most two decimals." });
    }
  });
  it("drift = current − target, none without a target", () => {
    const rows = driftTable([{ assetClass: "cash", label: "Cash", weight: 12 }, { assetClass: "us_equity", label: "US equity", weight: 88 }], new Map([["cash", 10]]));
    expect(rows.map((r) => r.drift)).toEqual([2, null]);
  });
});
