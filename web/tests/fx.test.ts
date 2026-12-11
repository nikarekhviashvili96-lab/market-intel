// SPEC-0010 AC-1012, AC-1013, AC-1015: minor units, the official cross rate, the rate in force on a date, and a mixed
// USD + GBP demo portfolio worked out by hand.
import { describe, expect, it } from "vitest";
import { fxSeriesFor, localMoney, majorUnits, nbgTodayUsdPer, rateOn, signedLocalMoney, stepAt, toUsd, usdPerUnit, compactLocal } from "@/lib/fx";
import { localViews, toUsdPortfolio } from "@/lib/multi-currency";
import { summarise } from "@/lib/portfolio-math";

const pts = (rows: [string, number][]) => rows.map(([date, value]) => ({ date, value }));

describe("minor units (REQ-1012)", () => {
  it("BGEO.L at 12,670 GBX is £126.70", () => {
    for (const code of ["GBX", "GBp"]) {
      const m = majorUnits(code)!;
      expect(m.currency).toBe("GBP");
      expect(12670 / m.divisor).toBeCloseTo(126.7, 12);
    }
  });
  it("ZAc → ZAR, ILA → ILS, EUR stays, junk → null", () => {
    expect(majorUnits("ZAc")).toEqual({ currency: "ZAR", divisor: 100 });
    expect(majorUnits("ILA")).toEqual({ currency: "ILS", divisor: 100 });
    expect(majorUnits("EUR")).toEqual({ currency: "EUR", divisor: 1 });
    expect(majorUnits("")).toBeNull();
  });
});

// NBG rows as they apply (ValidFromDate), GBP export of 2026-12-11: Friday 12/4's rate is valid from Saturday 12/5 and
// stays in force until Monday 12/7's rate applies on Tuesday 12/8.
const GEL_GBP = pts([["2026-12-04", 3.3614], ["2026-12-05", 3.3489], ["2026-12-08", 3.3652]]);
const GEL_USD = pts([["2026-12-04", 2.70], ["2026-12-05", 2.69], ["2026-12-08", 2.68]]);
const FX = new Map([["NBGGELGBP", GEL_GBP], ["NBGGELUSD", GEL_USD]]);

describe("the official cross (REQ-1013)", () => {
  it("USD per GBP = GEL per GBP / GEL per USD", () => {
    const usdPerGbp = usdPerUnit("GBP", FX);
    expect(usdPerGbp.map((p) => p.date)).toEqual(["2026-12-04", "2026-12-05", "2026-12-08"]);
    expect(usdPerGbp[0].value).toBeCloseTo(3.3614 / 2.7, 12);
  });
  it("a Monday price uses the rate valid from Saturday (set on Friday)", () => {
    const rate = rateOn("GBP", usdPerUnit("GBP", FX));
    expect(rate("2026-12-07")).toBeCloseTo(3.3489 / 2.69, 12); // Monday
    expect(rate("2026-12-08")).toBeCloseTo(3.3652 / 2.68, 12); // Tuesday: Monday's rate
  });
  it("legs that change on different dates are each carried forward", () => {
    const fx = new Map([["NBGGELGBP", pts([["2026-01-01", 3.4]])], ["NBGGELUSD", pts([["2026-01-01", 2.7], ["2026-01-03", 2.6]])]]);
    expect(usdPerUnit("GBP", fx)).toEqual([{ date: "2026-01-01", value: 3.4 / 2.7 }, { date: "2026-01-03", value: 3.4 / 2.6 }]);
  });
  it("before the first rate there is no USD value — never a guess", () => {
    const rate = rateOn("GBP", usdPerUnit("GBP", FX));
    expect(rate("2026-12-03")).toBeNull();
    expect(toUsd(pts([["2026-12-03", 100], ["2026-12-04", 100]]), rate).map((p) => p.date)).toEqual(["2026-12-04"]);
    expect(rateOn("USD", [])("1990-01-01")).toBe(1);
  });
  it("the ECB fallback for a currency NBG lacks: USD per MXN = USD per EUR / MXN per EUR", () => {
    expect(fxSeriesFor("MXN")).toEqual(["ECBEURMXN", "ECBEURUSD"]);
    const fx = new Map([["ECBEURMXN", pts([["2026-12-01", 21.358]])], ["ECBEURUSD", pts([["2026-12-01", 1.16]])]]);
    expect(usdPerUnit("MXN", fx)[0].value).toBeCloseTo(1.16 / 21.358, 12);
    expect(fxSeriesFor("GBP")).toEqual(["NBGGELGBP", "NBGGELUSD"]);
    expect(fxSeriesFor("USD")).toEqual([]);
    expect(fxSeriesFor("TWD")).toBeNull();
  });
  it("step lookup", () => {
    expect(stepAt(GEL_GBP, "2026-12-06")).toBe(3.3489);
    expect(stepAt([], "2026-12-06")).toBeNull();
  });
});

describe("money in its own currency (REQ-1014)", () => {
  it("formats with the currency's symbol or code", () => {
    expect(localMoney(126.7, "GBP")).toBe("£126.70");
    expect(localMoney(3365, "JPY")).toBe("¥3,365");
    expect(localMoney(1186, "EUR")).toBe("€1,186.00");
    expect(localMoney(1186, "CHF")).toBe("CHF 1,186.00");
    expect(signedLocalMoney(-1.2, "GBP")).toBe("−£1.20");
    expect(compactLocal(5_327_680_512, "GBP")).toBe("£5.33B");
  });
});

describe("a mixed USD + GBP demo portfolio, checked by hand (AC-1015)", () => {
  // USD per GBP: 1.25 on the buy date, 1.30 today. SPY: 10 at $500 → $550. BGEO.L: 100 at £100 → £110.
  const rates = new Map([["GBP", pts([["2026-01-02", 1.25], ["2026-12-10", 1.3]])]]);
  const currencyOf = (s: string) => (s === "BGEO.L" ? "GBP" : "USD");
  const lots = [
    { id: "1", symbol: "SPY", quantity: 10, buyPrice: 500, buyDate: "2026-01-05" },
    { id: "2", symbol: "BGEO.L", quantity: 100, buyPrice: 100, buyDate: "2026-01-05" },
  ];
  const local = new Map([
    ["SPY", pts([["2026-01-05", 500], ["2026-12-09", 540], ["2026-12-10", 550]])],
    ["BGEO.L", pts([["2026-01-05", 100], ["2026-12-09", 108], ["2026-12-10", 110]])],
  ]);
  const usd = toUsdPortfolio(lots, local, currencyOf, rates, "2026-12-11");
  const s = summarise(usd.lots, usd.history);
  const views = localViews(lots, local, currencyOf, rates, "2026-12-11");

  it("cost in USD at the buy-date rate, value at today's rate", () => {
    // BGEO.L: cost 100 × £100 × 1.25 = $12,500; value 100 × £110 × 1.30 = $14,300. SPY: $5,000 → $5,500.
    const bgeo = s.holdings.find((h) => h.symbol === "BGEO.L")!;
    expect(bgeo.cost).toBeCloseTo(12_500, 9);
    expect(bgeo.marketValue).toBeCloseTo(14_300, 9);
    expect(s.totals.cost).toBeCloseTo(17_500, 9);
    expect(s.totals.marketValue).toBeCloseTo(19_800, 9);
    expect(s.totals.pnl).toBeCloseTo(2_300, 9);
    expect(s.holdings[0].symbol).toBe("BGEO.L"); // the larger USD value first
    expect(s.holdings[0].weight).toBeCloseTo((14_300 / 19_800) * 100, 9);
  });
  it("local, FX and USD returns: (1 + USD) = (1 + local) × (1 + FX)", () => {
    const v = views.get("BGEO.L")!;
    expect(v.localReturn).toBeCloseTo(0.1, 12); // £100 → £110
    expect(v.fxReturn).toBeCloseTo(0.04, 12); // 1.25 → 1.30
    expect(v.usdReturn).toBeCloseTo(0.144, 12); // 14,300 / 12,500 − 1
    expect(v.avgBuy).toBe(100);
    expect(v.currency).toBe("GBP");
    const spy = views.get("SPY")!;
    expect(spy.fxReturn).toBeCloseTo(0, 12);
    expect(spy.usdReturn).toBeCloseTo(0.1, 12);
  });
  it("a currency without a stored rate leaves the holding unpriced, not converted at a guess", () => {
    const none = toUsdPortfolio(lots, local, currencyOf, new Map(), "2026-12-11");
    expect(none.noRate).toEqual(["BGEO.L"]);
    expect(summarise(none.lots, none.history).unpriced).toEqual(["BGEO.L"]);
  });
});

// A new currency's first row (owner, 2026-12-11): NBG's latest rates, read from its JSON answer (shape of 2026-12-11)
describe("nbgTodayUsdPer", () => {
  const answer = (rows: { code: string; quantity: number; rate: number }[]) => [{ date: "2026-12-12T00:00:00.000Z", currencies: rows }];
  it("GEL per X ÷ GEL per USD, each per one unit", () => {
    expect(nbgTodayUsdPer(answer([{ code: "GBP", quantity: 1, rate: 3.3543 }, { code: "USD", quantity: 1, rate: 2.5876 }]), "GBP")).toBeCloseTo(1.29630, 5);
    expect(nbgTodayUsdPer(answer([{ code: "JPY", quantity: 100, rate: 1.6612 }, { code: "USD", quantity: 1, rate: 2.5876 }]), "JPY")).toBeCloseTo(0.0064199, 6);
  });
  it("a missing or broken rate → null, never a guess", () => {
    expect(nbgTodayUsdPer(answer([{ code: "USD", quantity: 1, rate: 2.5876 }]), "GBP")).toBeNull();
    expect(nbgTodayUsdPer(answer([{ code: "GBP", quantity: 1, rate: 0 }, { code: "USD", quantity: 1, rate: 2.5876 }]), "GBP")).toBeNull();
    expect(nbgTodayUsdPer(null, "GBP")).toBeNull();
    expect(nbgTodayUsdPer({ error: "x" }, "GBP")).toBeNull();
  });
});
