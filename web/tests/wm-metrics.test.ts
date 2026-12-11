// SPEC-0007 AC-701: every metric on a small fixture whose answer was computed apart from this code (Python's
// statistics module, sample statistics, 252 days a year; the numbers are written out below), or by hand.
import { describe, expect, it } from "vitest";
import {
  annualisedReturn,
  beta,
  correlation,
  historicalVar95,
  informationRatio,
  jensenAlpha,
  maxDrawdown,
  sharpe,
  trackingError,
  volatility,
} from "@/lib/wm/metrics";

const P = [0.01, -0.02, 0.03, 0.0, 0.015, -0.005];
const B = [0.005, -0.01, 0.02, 0.005, 0.01, -0.002];
const RF = 0.04;

describe("annualised return (geometric)", () => {
  it("a year of equal days that grow 10 % in all is 10 % a year", () => {
    expect(annualisedReturn(Array(252).fill(1.1 ** (1 / 252) - 1))).toBeCloseTo(0.1, 12);
  });
  it("half a year that grows 21 % is 46.41 % a year (1.21² − 1)", () => {
    expect(annualisedReturn(Array(126).fill(1.21 ** (1 / 126) - 1))).toBeCloseTo(0.4641, 12);
  });
  it("the fixture", () => {
    expect(annualisedReturn(P)).toBeCloseTo(2.406430097835592, 10);
    expect(annualisedReturn(B)).toBeCloseTo(2.1975327960101962, 10);
  });
  it("no returns: NaN, never 0", () => expect(annualisedReturn([])).toBeNaN());
});

describe("volatility = daily sample σ × √252", () => {
  it("the fixture", () => expect(volatility(P)).toBeCloseTo(0.2749545416973504, 12));
  it("by hand: returns +1 % and −1 % → σ = √(0.0002 / 1) = 0.014142, × √252 = 0.224499", () => {
    expect(volatility([0.01, -0.01])).toBeCloseTo(0.2244994, 6);
  });
});

describe("Sharpe = (Rp − Rf) / σ", () => {
  it("the fixture, Rf 4 %", () => expect(sharpe(P, RF)).toBeCloseTo(8.606623055677264, 9));
});

describe("beta = cov(p, b) / var(b)", () => {
  it("the fixture", () => expect(beta(P, B)).toBeCloseTo(1.662420382165605, 12));
  it("a portfolio that is twice the benchmark has beta 2", () => expect(beta(B.map((r) => 2 * r), B)).toBeCloseTo(2, 12));
});

describe("Jensen's alpha = Rp − [Rf + β (Rb − Rf)]", () => {
  it("the fixture", () => expect(jensenAlpha(P, B, RF)).toBeCloseTo(-1.2202963974425045, 9));
  it("the benchmark itself has alpha 0", () => expect(jensenAlpha(B, B, RF)).toBeCloseTo(0, 12));
});

describe("tracking error and information ratio", () => {
  it("TE = σ of active returns × √252", () => expect(trackingError(P, B)).toBeCloseTo(0.11949895397031725, 12));
  it("IR = (Rp − Rb) / TE", () => expect(informationRatio(P, B)).toBeCloseTo(1.7481098778260802, 9));
});

describe("max drawdown", () => {
  it("the fixture: −2 % from the close after day 1 to day 2", () => {
    const dd = maxDrawdown(["d0", "d1", "d2", "d3", "d4", "d5", "d6"], P);
    expect(dd.depth).toBeCloseTo(-0.02, 12);
    expect([dd.peakDate, dd.troughDate]).toEqual(["d1", "d2"]);
  });
  it("by hand: 100 → 120 → 90 → 110 → 80 is −1/3 from the 120 peak", () => {
    const dd = maxDrawdown(["a", "b", "c", "d", "e"], [0.2, -0.25, 110 / 90 - 1, 80 / 110 - 1]);
    expect(dd.depth).toBeCloseTo(-1 / 3, 12);
    expect([dd.peakDate, dd.troughDate]).toEqual(["b", "e"]);
  });
  it("a line that only rises has no drawdown", () => expect(maxDrawdown(["a", "b"], [0.01]).depth).toBe(0));
});

describe("1-day historical VaR 95 %", () => {
  it("by hand: 40 returns −2.0 % … +1.9 % → the 3rd smallest (⌊0.05·40⌋ = 2) is −1.8 % → VaR 1.8 %", () => {
    expect(historicalVar95(Array.from({ length: 40 }, (_, i) => (i - 20) / 1000))).toBeCloseTo(0.018, 12);
  });
});

describe("correlation", () => {
  it("the fixture", () => expect(correlation(P, B)).toBeCloseTo(0.9819388074905944, 12));
  it("a mirror image is −1", () => expect(correlation(P, P.map((r) => -r))).toBeCloseTo(-1, 12));
});
