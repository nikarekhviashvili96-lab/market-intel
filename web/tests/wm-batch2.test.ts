// D-065 (owner's Batch 2): every new formula on a small fixed series whose answer was worked out by hand (written in the
// comments). Required by the owner: Brinson effects add up to the active return; MWR on a known cash-flow case; HHI;
// rebalancing.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { activeWeights, bookBrinsonPeriods, bookPeriods, brinsonLinked, brinsonPeriod, carino, contributionLinked } from "@/lib/wm/attribution";
import { effectiveN, hhi, rebalanceTrades, topWeight } from "@/lib/wm/concentration";
import { costsAndIncome, exposures, fundBucket, UNKNOWN } from "@/lib/wm/exposures";
import { factorExposure, ols, parseFrenchCsv, unzipFirst } from "@/lib/wm/factors";
import { checkIps, checkIpsForm, NO_LIMITS } from "@/lib/wm/ips";
import { parseProfile } from "@/lib/wm/load-batch2";
import { buildBook, contributionsByYear, monthlyGrid, periodPerformance, twrDaily, xirr, yearReturns } from "@/lib/wm/performance";
import { monthlySeries } from "@/lib/wm/series";
import { annualInflation, candidateScreen, mixStats, parseMix, realReturn } from "@/lib/wm/whatif";

const lot = (symbol: string, quantity: number, buyDate: string, i = 0) => ({ id: `${symbol}-${i}-${buyDate}`, symbol, quantity, buyPrice: 1, buyDate });

describe("MWR (XIRR, act/365) on known cash flows", () => {
  it("−1000, −1000 a year later, +2310 two years in → 10 %: 1000 × 1.1² + 1000 × 1.1 = 2310", () => {
    expect(xirr([{ date: "2021-01-01", amount: -1000 }, { date: "2022-01-01", amount: -1000 }, { date: "2023-01-01", amount: 2310 }])).toBeCloseTo(0.1, 10);
  });
  it("a withdrawal: −1000, +500 after a year, +660 after two → 10 % (1100 − 500 = 600 → 660)", () => {
    expect(xirr([{ date: "2021-01-01", amount: -1000 }, { date: "2022-01-01", amount: 500 }, { date: "2023-01-01", amount: 660 }])).toBeCloseTo(0.1, 10);
  });
  it("a loss: −1000 → +800 a year later is −20 %", () => expect(xirr([{ date: "2021-01-01", amount: -1000 }, { date: "2022-01-01", amount: 800 }])).toBeCloseTo(-0.2, 10));
  it("flows that never change sign have no rate → NaN", () => expect(xirr([{ date: "2021-01-01", amount: -1 }, { date: "2022-01-01", amount: -1 }])).toBeNaN());
});

describe("the book of lots, TWR and MWR side by side", () => {
  // A: 100 → 110 → 121, a year apart. 10 units on day 1 (1 000 in), 1000/110 = 9.0909 units on day 2 (1 000 in).
  const history = new Map([["A", [{ date: "2021-01-01", value: 100 }, { date: "2022-01-01", value: 110 }, { date: "2023-01-01", value: 121 }]]]);
  const book = buildBook([lot("A", 10, "2021-01-01"), lot("A", 1000 / 110, "2022-01-01", 1)], history);
  it("values and flows: V = 1000, 2100, 2310; F = 1000, 1000, 0", () => {
    expect(book.value.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1000, 2100, 2310]);
    expect(book.flow.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1000, 1000, 0]);
  });
  it("TWR: r₁ = (2100 − 1000) / 1000 − 1 = 10 %, r₂ = 2310 / 2100 − 1 = 10 % → 21 % (10 % a year)", () => {
    const r = twrDaily(book.value, book.flow);
    expect(r[0]).toBeCloseTo(0.1, 12);
    expect(r[1]).toBeCloseTo(0.1, 12);
    const p = periodPerformance(book, "inception");
    expect(p.twr).toBeCloseTo(0.21, 12);
    expect(p.twrAnnual).toBeCloseTo(0.1, 12); // 1.21^(365/730) − 1
    expect(p.mwr).toBeCloseTo(0.1, 10);
    expect(p.mwrPeriod).toBeCloseTo(0.21, 9);
    expect(p).toMatchObject({ startValue: 1000, withdrawals: 0, days: 730 });
    expect(p.contributions).toBeCloseTo(1000, 9);
    expect(p.endValue).toBeCloseTo(2310, 9);
    expect(p.gain).toBeCloseTo(310, 9); // 2310 − 1000 − 1000
  });
  it("1Y starts at 2022-01-01 with 2100 in: TWR = MWR = 10 %; 3Y is longer than the portfolio → not covered", () => {
    const p = periodPerformance(book, "1Y");
    expect(p).toMatchObject({ covered: true, start: "2022-01-01" });
    expect(p.startValue).toBeCloseTo(2100, 9);
    expect(p.twr).toBeCloseTo(0.1, 12);
    expect(p.mwr).toBeCloseTo(0.1, 10);
    expect(periodPerformance(book, "3Y").covered).toBe(false);
    expect(periodPerformance(book, "3Y").twr).toBeNaN();
  });
  it("money put in by year", () => expect(contributionsByYear(book).map((c) => [c.year, Math.round(c.amount)])).toEqual([["2021", 1000], ["2022", 1000]]));
  it("MWR differs from TWR when money arrives before a fall: 1 unit at 100, +1 at 200, both end at 100", () => {
    // TWR: 100 → 200 → 100 = 0 %. MWR: −100 at t0, −200 at t1 (a year), +200 at t2: −100(1+r)² − 200(1+r) + 200 = 0 →
    // (1+r) = (−200 + √(40000 + 80000)) / 200 = 0.7320508 → r = −26.79 %
    const h = new Map([["B", [{ date: "2021-01-01", value: 100 }, { date: "2022-01-01", value: 200 }, { date: "2023-01-01", value: 100 }]]]);
    const p = periodPerformance(buildBook([lot("B", 1, "2021-01-01"), lot("B", 1, "2022-01-01", 1)], h), "inception");
    expect(p.twr).toBeCloseTo(0, 12);
    expect(p.mwr).toBeCloseTo(Math.sqrt(3) - 1 - 1, 9);
  });
  it("entries: a weekend buy enters at the next close; before history at the first close; after the last close: pending; no closes: excluded", () => {
    const h = new Map([
      ["C", [{ date: "2024-01-05", value: 10 }, { date: "2024-01-08", value: 11 }]],
      ["D", []],
    ]);
    const b = buildBook([lot("C", 1, "2024-01-06"), lot("C", 2, "2023-01-01", 1), lot("C", 1, "2024-02-01", 2), lot("D", 1, "2024-01-05")], h);
    expect(b.dates).toEqual(["2024-01-05", "2024-01-08"]);
    expect(b.flow).toEqual([20, 11]); // 2 × 10 at the first close; the Saturday lot at Monday's 11
    expect(b.value).toEqual([20, 33]);
    expect(b).toMatchObject({ early: ["C"], pending: ["C"], excluded: ["D"] });
  });
});

describe("Brinson–Fachler: the effects add up to the active return", () => {
  // wp A .6 B .4, rp A 10 % B 2 %; wb .5/.5, rb A 8 % B 3 %. R = .06 + .008 = .068; B = .04 + .015 = .055; active .013.
  // allocation: A .1 × (.08 − .055) = .0025, B −.1 × (.03 − .055) = .0025 → .005
  // selection:  A .5 × .02 = .01, B .5 × −.01 = −.005 → .005
  // interaction: A .1 × .02 = .002, B −.1 × −.01 = .001 → .003; .005 + .005 + .003 = .013 ✓
  const p1 = {
    wp: new Map([["A", 0.6], ["B", 0.4]]), rp: new Map([["A", 0.1], ["B", 0.02]]),
    wb: new Map([["A", 0.5], ["B", 0.5]]), rb: new Map([["A", 0.08], ["B", 0.03]]),
  };
  it("one period, by hand", () => {
    const e = brinsonPeriod(p1);
    expect(e.get("A")!.allocation).toBeCloseTo(0.0025, 15);
    expect(e.get("B")!.allocation).toBeCloseTo(0.0025, 15);
    expect(e.get("A")!.selection).toBeCloseTo(0.01, 15);
    expect(e.get("B")!.selection).toBeCloseTo(-0.005, 15);
    expect(e.get("A")!.interaction).toBeCloseTo(0.002, 15);
    expect(e.get("B")!.interaction).toBeCloseTo(0.001, 15);
    const one = brinsonLinked([p1]);
    expect(one.active).toBeCloseTo(0.013, 15);
    expect(one.totals.allocation).toBeCloseTo(0.005, 15);
    expect(one.totals.selection).toBeCloseTo(0.005, 15);
    expect(one.totals.interaction).toBeCloseTo(0.003, 15);
    expect(Math.abs(one.residual)).toBeLessThan(1e-15);
  });
  it("two periods linked with Cariño: the effects add up to (1 + R₁)(1 + R₂) − (1 + B₁)(1 + B₂), residual ~0", () => {
    // period 2: wp A .3 B .7, rp A −5 % B 4 %; wb .5/.5, rb A −2 % B 1 % → R₂ = −.015 + .028 = .013, B₂ = −.005
    const p2 = { wp: new Map([["A", 0.3], ["B", 0.7]]), rp: new Map([["A", -0.05], ["B", 0.04]]), wb: p1.wb, rb: new Map([["A", -0.02], ["B", 0.01]]) };
    const b = brinsonLinked([p1, p2]);
    const active = 1.068 * 1.013 - 1.055 * 0.995; // 1.081884 − 1.049725 = 0.032159
    expect(b.portfolio).toBeCloseTo(0.081884, 12);
    expect(b.benchmark).toBeCloseTo(0.049725, 12);
    expect(b.active).toBeCloseTo(active, 12);
    expect(b.totals.allocation + b.totals.selection + b.totals.interaction).toBeCloseTo(active, 14);
    expect(Math.abs(b.residual)).toBeLessThan(1e-14);
    expect(b.rows.reduce((a, r) => a + r.total, 0)).toBeCloseTo(active, 14);
  });
  it("Cariño's factor: (ln 1.068 − ln 1.055) / .013 = (0.0657880 − 0.0535408) / .013 = 0.942075; 1 / (1 + R) when R = B", () => {
    expect(carino(0.068, 0.055)).toBeCloseTo((Math.log(1.068) - Math.log(1.055)) / 0.013, 15);
    expect(carino(0.068, 0.055)).toBeCloseTo(0.942075, 6);
    expect(carino(0.05, 0.05)).toBeCloseTo(1 / 1.05, 15);
  });
  it("a benchmark class the portfolio does not hold: allocation −wb (rb − B), no selection", () => {
    // wp A 1; wb A .5 C .5; rp A 4 %; rb A 2 % C 6 % → B = .04, R = .04, active 0
    // A: alloc .5 × (.02 − .04) = −.01, sel .5 × .02 = .01, inter .5 × .02 = .01; C: alloc −.5 × (.06 − .04) = −.01
    const e = brinsonPeriod({ wp: new Map([["A", 1]]), rp: new Map([["A", 0.04]]), wb: new Map([["A", 0.5], ["C", 0.5]]), rb: new Map([["A", 0.02], ["C", 0.06]]) });
    expect(e.get("C")!.allocation).toBeCloseTo(-0.01, 15);
    expect(Math.abs(e.get("C")!.selection) + Math.abs(e.get("C")!.interaction)).toBe(0);
    const sum = [...e.values()].reduce((a, x) => a + x.allocation + x.selection + x.interaction, 0);
    expect(sum).toBeCloseTo(0, 15);
  });
  it("on a book: class parts against class ETFs, effects still add up", () => {
    const h = new Map([
      ["X", [{ date: "2024-01-02", value: 10 }, { date: "2024-01-03", value: 11 }, { date: "2024-01-04", value: 12 }]],
      ["Y", [{ date: "2024-01-02", value: 20 }, { date: "2024-01-03", value: 19 }, { date: "2024-01-04", value: 21 }]],
    ]);
    const cls = (s: string) => (s === "X" ? "eq" : "bd");
    const book = buildBook([lot("X", 10, "2024-01-02"), lot("Y", 5, "2024-01-03", 1)], h, cls);
    const etf = new Map([
      ["eq", [{ date: "2024-01-01", value: 100 }, { date: "2024-01-02", value: 100 }, { date: "2024-01-03", value: 102 }, { date: "2024-01-04", value: 101 }]],
      ["bd", [{ date: "2024-01-02", value: 50 }, { date: "2024-01-03", value: 50.5 }, { date: "2024-01-04", value: 50.5 }]],
    ]);
    const { periods } = bookBrinsonPeriods(book, new Map([["eq", 0.6], ["bd", 0.4]]), etf, "2024-01-01");
    expect(periods).toHaveLength(2);
    // day 1: only X held (w 1), r 10 %; day 2: X 110, Y 95 held → w .5366 / .4634, r X 12/11 − 1, Y 21/19 − 1
    expect(periods[0].wp.get("eq")).toBe(1);
    expect(periods[1].wp.get("bd")).toBeCloseTo(95 / 205, 12);
    const b = brinsonLinked(periods);
    const R = (1.1) * (1 + (110 / 205) * (12 / 11 - 1) + (95 / 205) * (21 / 19 - 1)) - 1;
    expect(b.portfolio).toBeCloseTo(R, 12);
    expect(periodPerformance(book, "inception").twr).toBeCloseTo(R, 12);
    expect(b.totals.allocation + b.totals.selection + b.totals.interaction + b.residual).toBeCloseTo(b.active, 15);
    expect(Math.abs(b.residual)).toBeLessThan(1e-14);
  });
});

describe("contribution to return per holding (Cariño-linked)", () => {
  it("one period: w × r — A .6 × 10 % = 6 pp, B .4 × 2 % = 0.8 pp, total 6.8 %", () => {
    const c = contributionLinked([{ w: new Map([["A", 0.6], ["B", 0.4]]), r: new Map([["A", 0.1], ["B", 0.02]]) }]);
    expect(c.total).toBeCloseTo(0.068, 15);
    expect(c.rows[0]).toEqual({ key: "A", contribution: expect.closeTo(0.06, 15) });
    expect(c.rows[1].contribution).toBeCloseTo(0.008, 15);
  });
  it("on a book: the parts add up to the compounded TWR", () => {
    const h = new Map([
      ["X", [{ date: "2024-01-02", value: 10 }, { date: "2024-01-03", value: 11 }, { date: "2024-01-04", value: 12 }]],
      ["Y", [{ date: "2024-01-02", value: 20 }, { date: "2024-01-03", value: 19 }, { date: "2024-01-04", value: 21 }]],
    ]);
    const book = buildBook([lot("X", 10, "2024-01-02"), lot("Y", 5, "2024-01-02", 1)], h);
    const c = contributionLinked(bookPeriods(book));
    // V: 200 → 205 → 225 → TWR 12.5 %
    expect(c.total).toBeCloseTo(0.125, 12);
    expect(c.rows.reduce((a, r) => a + r.contribution, 0) + c.residual).toBeCloseTo(0.125, 15);
    expect(Math.abs(c.residual)).toBeLessThan(1e-15);
  });
});

describe("active weights and active share", () => {
  it("p A .7 B .3 vs b A .5 B .3 C .2 → A +.2, B 0, C −.2; active share ½ Σ|a| = .2", () => {
    const a = activeWeights(new Map([["A", 0.7], ["B", 0.3]]), new Map([["A", 0.5], ["B", 0.3], ["C", 0.2]]));
    expect(a.rows.map((r) => [r.key, Math.round(r.active * 100) / 100])).toEqual([["A", 0.2], ["B", 0], ["C", -0.2]]);
    expect(a.activeShare).toBeCloseTo(0.2, 15);
  });
});

describe("concentration: HHI, 1/HHI, top-N weight", () => {
  it("50 / 30 / 20 → HHI .25 + .09 + .04 = .38; 1/.38 = 2.6316; top 2 = 80 %", () => {
    expect(hhi([50, 30, 20])).toBeCloseTo(0.38, 15);
    expect(effectiveN([50, 30, 20])).toBeCloseTo(1 / 0.38, 12);
    expect(topWeight([20, 50, 30], 2)).toBeCloseTo(0.8, 15);
    expect(topWeight([20, 50, 30])).toBeCloseTo(1, 15);
  });
  it("four equal holdings → HHI .25, effective number 4; none → NaN", () => {
    expect(effectiveN([1, 1, 1, 1])).toBeCloseTo(4, 12);
    expect(hhi([])).toBeNaN();
  });
});

describe("rebalancing trades to target weights", () => {
  // total 1000: US equity 800 (X 600 @ 10, Y 200 @ 20), bonds 200 (Z @ 50). Targets 60 / 30 / cash 10 (BIL @ 100).
  // equity gap 600 − 800 = −200 → X −150 (−15 units), Y −50 (−2.5); bonds 300 − 200 = +100 → Z +2 units; cash +100 → BIL 1 unit
  const holdings = [
    { symbol: "X", assetClass: "us_equity" as const, marketValue: 600, price: 10 },
    { symbol: "Y", assetClass: "us_equity" as const, marketValue: 200, price: 20 },
    { symbol: "Z", assetClass: "us_ig_bonds" as const, marketValue: 200, price: 50 },
  ];
  it("units and dollars, by hand; the trades add up to 0", () => {
    const r = rebalanceTrades(holdings, new Map([["us_equity", 60], ["us_ig_bonds", 30], ["cash", 10]]), (c) => ({ symbol: c === "cash" ? "BIL" : "?", price: 100 }));
    const by = Object.fromEntries(r.trades.map((t) => [t.symbol, [Math.round(t.amount * 1e6) / 1e6, Math.round(t.units * 1e6) / 1e6, t.viaEtf]]));
    expect(by).toEqual({ X: [-150, -15, false], Y: [-50, -2.5, false], Z: [100, 2, false], BIL: [100, 1, true] });
    expect(r.trades.reduce((a, t) => a + t.amount, 0)).toBeCloseTo(0, 9);
  });
  it("a class ETF without a price is named, never guessed", () => {
    const r = rebalanceTrades(holdings, new Map([["us_equity", 60], ["us_ig_bonds", 30], ["cash", 10]]), () => ({ symbol: "BIL", price: null }));
    expect(r.unpriced).toEqual(["BIL"]);
  });
});

describe("what-if and the candidate screen", () => {
  it("annual inflation from CPI: 100 → 105 over 12 months = 5 %; real return 1.10 / 1.05 − 1 = 4.7619 %", () => {
    const cpi = [{ date: "2020-01-01", value: 100 }, { date: "2020-07-01", value: 102 }, { date: "2021-01-01", value: 105 }];
    expect(annualInflation(cpi, "2020-01-15", "2021-02-01")).toBeCloseTo(0.05, 12);
    // 6 months 100 → 102: 1.02² − 1 = 4.04 %
    expect(annualInflation(cpi, "2020-01-31", "2020-07-31")).toBeCloseTo(0.0404, 12);
    expect(realReturn(0.1, 0.05)).toBeCloseTo(1.1 / 1.05 - 1, 15);
  });
  it("candidate: p [1, −1, 2] %, X [2, 0, −1] % at 50 % → mixed [1.5, −0.5, 0.5] %, σ 1 % a day → 15.87 %; correlation −1/7", () => {
    const c = candidateScreen([0.01, -0.01, 0.02], [0.02, 0, -0.01], 0.5, 0);
    // mixed mean .005, deviations .01, −.01, 0 → sample variance .0002 / 2 = .0001 → σ .01 × √252 = .158745
    expect(c.after.volatility).toBeCloseTo(0.01 * Math.sqrt(252), 12);
    // Σ dp·dx = −6.6667e-5, Σ dp² = Σ dx² = 4.6667e-4 → −1/7
    expect(c.correlation).toBeCloseTo(-1 / 7, 12);
    expect(c.weight).toBe(0.5);
  });
  it("mix stats: two assets 50/50 equal the candidate's mixed series; Monte Carlo needs whole months", () => {
    const dates = ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05"];
    const returns = new Map([["P", [0.01, -0.01, 0.02]], ["X", [0.02, 0, -0.01]]]);
    const m = mixStats({ dates, returns, weights: new Map([["P", 1], ["X", 1]]), riskFree: 0, inflation: 0.02, start: 1000 })!;
    expect(m.volatility).toBeCloseTo(0.01 * Math.sqrt(252), 12);
    // the path 1.015 × 0.995 × 1.005 → peak 1.015, trough 1.015 × .995 → −0.5 %
    expect(m.maxDrawdown).toBeCloseTo(-0.005, 12);
    expect(m.realReturn).toBeCloseTo((1 + m.ret) / 1.02 - 1, 12);
    expect(m.mc).toBeNull();
  });
  it("parseMix: 'voo:40, AGG:60%' → VOO 40, AGG 60; bad parts are refused by name", () => {
    const ok = parseMix("voo:40, AGG:60%");
    expect(ok.ok && [...ok.value.entries()]).toEqual([["VOO", 40], ["AGG", 60]]);
    expect(parseMix("VOO=40")).toEqual({ ok: false, message: expect.stringContaining("VOO=40") });
    expect(parseMix("VOO:140").ok).toBe(false);
    expect(parseMix("").ok).toBe(false);
  });
});

describe("exposures and costs & income", () => {
  const rows = [
    { symbol: "S1", marketValue: 300, isFund: false, classLabel: "US equity", currency: "USD", sector: "Technology", country: "United States" },
    { symbol: "S2", marketValue: 100, isFund: false, classLabel: "UK equity", currency: "GBP", sector: null, country: "United Kingdom" },
    { symbol: "F1", marketValue: 600, isFund: true, classLabel: "US IG bonds", currency: "USD", sector: null, country: null },
  ];
  it("funds are one bucket by class, never split; a missing sector is said so; currency for all", () => {
    const e = exposures(rows);
    expect(e.sector.map((b) => [b.key, b.weight])).toEqual([["Technology", 0.3], [UNKNOWN, 0.1], [fundBucket("US IG bonds"), 0.6]]);
    expect(e.country.map((b) => b.key)).toEqual(["United States", "United Kingdom", fundBucket("US IG bonds")]);
    expect(e.currency.map((b) => [b.key, b.weight])).toEqual([["USD", 0.9], ["GBP", 0.1]]);
  });
  it("weighted expense ratio and income: F1 600 × 0.03 % = $0.18; income 300 × 1 % + 600 × 4 % = $27", () => {
    const c = costsAndIncome([
      { symbol: "S1", marketValue: 300, isFund: false, expenseRatio: null, yield: 0.01 },
      { symbol: "S2", marketValue: 100, isFund: false, expenseRatio: null, yield: null },
      { symbol: "F1", marketValue: 600, isFund: true, expenseRatio: 0.0003, yield: 0.04 },
    ]);
    expect(c.fundExpenseRatio).toBeCloseTo(0.0003, 15);
    expect(c.portfolioExpenseRatio).toBeCloseTo(0.18 / 1000, 15);
    expect(c.annualCost).toBeCloseTo(0.18, 12);
    expect(c.income).toBeCloseTo(27, 12);
    expect(c.yieldOnKnown).toBeCloseTo(27 / 900, 15);
    expect(c.missingYield).toEqual(["S2"]);
    expect(c.missingExpense).toEqual([]);
  });
  it("a fund without an expense ratio: the whole-portfolio figure is unknown, not 0", () => {
    const c = costsAndIncome([{ symbol: "F", marketValue: 1, isFund: true, expenseRatio: null, yield: null }]);
    expect(c.portfolioExpenseRatio).toBeNaN();
    expect(c.missingExpense).toEqual(["F"]);
  });
});

describe("Yahoo profile → sector, country, expense ratio, yield (saved real answers, fixtures/yahoo)", () => {
  const load = (f: string) => (JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "yahoo", f), "utf8")) as { quoteSummary: { result: Record<string, unknown>[] } }).quoteSummary.result[0];
  it("MSFT: Technology, United States, dividend yield 0.89 %", () => {
    expect(parseProfile(load("quotesummary-MSFT.json"))).toMatchObject({ sector: "Technology", country: "United States", dividendYield: 0.0089 });
  });
  it("VWRA.L (accumulating fund): no sector, distribution yield 0, no expense ratio given → null (shown —)", () => {
    expect(parseProfile(load("quotesummary-VWRA.L.json"))).toMatchObject({ sector: null, fundYield: 0, expenseRatio: null });
  });
  it("nothing from Yahoo → null", () => expect(parseProfile(null)).toBeNull());
});

describe("IPS-lite", () => {
  const label = (c: string) => c;
  it("no limits → unset", () => expect(checkIps(NO_LIMITS, { volatility: 0.1, drawdown: -0.1, weights: new Map() }, label).status).toBe("unset"));
  it("volatility 14 % vs max 15 % is near (≥ 90 %); drawdown −30 % vs 25 % is a breach; US equity 59.5 % in 40–60 is near", () => {
    const s = checkIps(
      { maxVolatility: 0.15, maxDrawdown: 0.25, ranges: new Map([["us_equity", { min: 40, max: 60 }], ["cash", { min: 0, max: 10 }]]) },
      { volatility: 0.14, drawdown: -0.3, weights: new Map([["us_equity", 59.5], ["cash", 5]]) },
      label,
    );
    expect(s.checks.map((c) => [c.key, c.state])).toEqual([["volatility", "near"], ["drawdown", "breach"], ["us_equity", "near"], ["cash", "ok"]]);
    expect(s.status).toBe("breach");
  });
  it("the form: blank = no limit; one side of a range → 0 or 100; min above max refused", () => {
    const f = (v: Record<string, string>) => checkIpsForm((n) => v[n] ?? "", label);
    const ok = f({ maxVolatility: "15", us_equity_min: "40", cash_max: "10" });
    expect(ok.ok && ok.value.maxVolatility).toBeCloseTo(0.15, 15);
    expect(ok.ok && ok.value.maxDrawdown).toBeNull();
    expect(ok.ok && [...ok.value.ranges.entries()]).toEqual([["us_equity", { min: 40, max: 100 }], ["cash", { min: 0, max: 10 }]]);
    expect(f({ us_equity_min: "60", us_equity_max: "40" }).ok).toBe(false);
    expect(f({ maxDrawdown: "0" }).ok).toBe(false);
  });
});

describe("Fama–French: the library's CSV, its zip, and the regression", () => {
  const csv = [
    "This file was created using the 202610 CRSP database.",
    "",
    ",Mkt-RF,SMB,HML,RF",
    "202401,    1.00,   -0.50,    0.20,    0.40",
    "202402,    2.00,    0.50,   -0.10,    0.40",
    "",
    " Annual Factors: January-December ",
    ",Mkt-RF,SMB,HML,RF",
    "2024,   10.00,    1.00,    2.00,    5.00",
  ].join("\r\n");
  it("reads the monthly table only, in fractions", () => {
    expect(parseFrenchCsv(csv)).toEqual([
      { month: "2024-01", values: { "Mkt-RF": 0.01, SMB: -0.005, HML: 0.002, RF: 0.004 } },
      { month: "2024-02", values: { "Mkt-RF": 0.02, SMB: 0.005, HML: -0.001, RF: 0.004 } },
    ]);
  });
  it("unzips a stored and a deflated archive", () => {
    for (const method of [0, 8] as const) {
      const text = unzipFirst(zip("F-F.csv", csv, method));
      expect(text).toBe(csv);
    }
    expect(unzipFirst(new Uint8Array([1, 2, 3]))).toBeNull();
  });
  it("OLS by hand: x 1..4, y 1, 2, 2, 3 → slope Σdxdy / Σdx² = 3 / 5 = .6, intercept 2 − .6 × 2.5 = .5, R² = 1 − .2 / 2 = .9", () => {
    const f = ols([1, 2, 2, 3], [[1, 2, 3, 4]])!;
    expect(f.coef[0]).toBeCloseTo(0.5, 12);
    expect(f.coef[1]).toBeCloseTo(0.6, 12);
    expect(f.r2).toBeCloseTo(0.9, 12);
    // s² = SSR / (n − 2) = .2 / 2 = .1; se(slope) = √(.1 / 5) = .141421 → t = 4.242641
    expect(f.se[1]).toBeCloseTo(Math.sqrt(0.02), 12);
    expect(f.t[1]).toBeCloseTo(0.6 / Math.sqrt(0.02), 9);
  });
  it("recovers exact loadings: Rp − RF = .001 + 1.2 Mkt − .3 SMB + .5 HML", () => {
    const months = Array.from({ length: 12 }, (_, i) => `2024-${String(i + 1).padStart(2, "0")}`);
    const f = months.map((month, i) => ({ month, values: { "Mkt-RF": Math.sin(i) / 20, SMB: Math.cos(2 * i) / 50, HML: ((i % 3) - 1) / 40, RF: 0.003 } }));
    const p = f.map((m) => ({ month: m.month, ret: 0.003 + 0.001 + 1.2 * m.values["Mkt-RF"] - 0.3 * m.values.SMB + 0.5 * m.values.HML }));
    const r = factorExposure(p, f, "FF3")!;
    expect(r.alphaMonthly).toBeCloseTo(0.001, 12);
    expect(r.alphaAnnual).toBeCloseTo(1.001 ** 12 - 1, 12);
    expect(r.loadings.map((l) => Math.round(l.beta * 1e9) / 1e9)).toEqual([1.2, -0.3, 0.5]);
    expect(r.r2).toBeCloseTo(1, 12);
    expect(r).toMatchObject({ months: 12, first: "2024-01", last: "2024-12" });
    expect(factorExposure(p.slice(0, 5), f, "FF3")).toBeNull(); // fewer than factors + 3 months
  });
});

describe("monthly returns: the heatmap grid and the labelled whole months", () => {
  const dates = ["2024-01-30", "2024-01-31", "2024-02-01", "2024-02-29", "2024-03-01"];
  const r = [0.01, 0.02, 0.03, -0.01];
  it("grid: January partial (starts inside it), February 1.02 × 1.03 − 1, March partial", () => {
    const g = monthlyGrid(dates, r);
    expect(g.map((c) => [c.month, Math.round(c.ret * 1e6) / 1e6, c.partial])).toEqual([[1, 0.01, true], [2, 0.0506, false], [3, -0.01, true]]);
    const y = yearReturns(g);
    expect(y[0].ret).toBeCloseTo(1.01 * 1.0506 * 0.99 - 1, 12);
    expect(y[0].partial).toBe(true);
  });
  it("monthlySeries keeps the whole months with their labels", () => {
    expect(monthlySeries(dates, r).map((m) => [m.month, Math.round(m.ret * 1e6) / 1e6])).toEqual([["2024-02", 0.0506]]);
  });
});

/** A one-file zip archive, stored (0) or deflated (8). */
function zip(name: string, text: string, method: 0 | 8): Uint8Array {
  const raw = Buffer.from(text, "latin1");
  const data = method === 8 ? deflateRawSync(raw) : raw;
  const n = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(n.length, 28);
  central.writeUInt32LE(0, 42);
  const cdOffset = local.length + n.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + n.length, 12);
  end.writeUInt32LE(cdOffset, 16);
  return new Uint8Array(Buffer.concat([local, n, data, central, n, end]));
}
