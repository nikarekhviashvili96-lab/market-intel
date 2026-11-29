// SPEC-0005 AC-504, AC-505 — the money rules of the Portfolio section.
import { describe, expect, it } from "vitest";
import {
  dayMove,
  mergeLines,
  normalise,
  periodStart,
  portfolioLine,
  summarise,
  valueLot,
  type History,
  type Lot,
} from "@/lib/portfolio-math";

const lot = (id: string, symbol: string, quantity: number, buyPrice: number, buyDate: string): Lot => ({
  id,
  symbol,
  quantity,
  buyPrice,
  buyDate,
});
const pts = (pairs: [string, number][]) => pairs.map(([date, value]) => ({ date, value }));

const HISTORY: History = new Map([
  ["AAA", pts([["2026-11-25", 100], ["2026-11-26", 110], ["2026-11-27", 121]])],
  ["BBB", pts([["2026-11-25", 50], ["2026-11-26", 50], ["2026-11-27", 45]])],
]);

describe("one lot", () => {
  it("values it at the latest close", () => {
    const r = valueLot(lot("1", "AAA", 10, 100, "2026-01-02"), HISTORY.get("AAA"));
    expect(r.marketValue).toBe(1210);
    expect(r.cost).toBe(1000);
    expect(r.pnl).toBe(210);
    expect(r.pnlPct).toBeCloseTo(21, 10);
    expect(r.dayChange).toBe(110); // 10 × (121 − 110)
  });

  it("a lot bought on the latest close's date changes by the latest close minus its buy price", () => {
    expect(valueLot(lot("1", "AAA", 10, 118, "2026-11-27"), HISTORY.get("AAA")).dayChange).toBe(30);
  });

  it("a lot bought after the latest close has no day change yet", () => {
    expect(valueLot(lot("1", "AAA", 10, 118, "2026-11-28"), HISTORY.get("AAA")).dayChange).toBe(0);
  });

  it("a ticker without prices has no value, only its cost", () => {
    const r = valueLot(lot("1", "NEW", 5, 20, "2026-11-01"), undefined);
    expect(r).toMatchObject({ marketValue: null, pnl: null, dayChange: null, cost: 100 });
  });
});

describe("summary", () => {
  const lots = [
    lot("1", "AAA", 10, 100, "2026-01-02"),
    lot("2", "AAA", 10, 120, "2026-06-01"), // a second lot of the same ticker
    lot("3", "BBB", 20, 40, "2026-03-01"),
    lot("4", "NEW", 3, 10, "2026-11-01"), // still loading prices
  ];
  const s = summarise(lots, HISTORY);

  it("groups lots by ticker with the average buy price", () => {
    const a = s.holdings.find((h) => h.symbol === "AAA")!;
    expect(a.quantity).toBe(20);
    expect(a.avgBuyPrice).toBe(110);
    expect(a.marketValue).toBe(2420);
    expect(a.pnl).toBe(220);
    expect(a.lots.map((l) => l.id)).toEqual(["1", "2"]);
  });

  it("weights over the priced holdings sum to 100; an unpriced ticker has none and is named", () => {
    const weights = s.holdings.map((h) => h.weight).filter((w): w is number => w !== null);
    expect(weights.reduce((x, y) => x + y, 0)).toBeCloseTo(100, 10);
    expect(s.totals.weight).toBeCloseTo(100, 10);
    expect(s.holdings.find((h) => h.symbol === "AAA")!.weight).toBeCloseTo((2420 / 3320) * 100, 10);
    expect(s.unpriced).toEqual(["NEW"]);
    expect(s.holdings.map((h) => h.symbol)).toEqual(["AAA", "BBB", "NEW"]);
  });

  it("totals: value, cost, P&L and day change of the priced holdings", () => {
    expect(s.totals.marketValue).toBe(3320); // 2420 + 900
    expect(s.totals.cost).toBe(3000); // 2200 + 800; NEW's cost waits for its price
    expect(s.totals.pnl).toBe(320);
    expect(s.totals.dayChange).toBe(120); // AAA 20 × 11 = 220, BBB 20 × −5 = −100
    expect(s.totals.dayChangePct).toBeCloseTo((120 / 3200) * 100, 10);
  });

  it("an empty portfolio sums to zero, without dividing by zero", () => {
    expect(summarise([], HISTORY).totals).toMatchObject({ marketValue: 0, pnl: 0, pnlPct: null, weight: 0 });
  });
});

describe("watchlist day move", () => {
  it("$ and % from the last two closes", () => {
    expect(dayMove(HISTORY.get("BBB"))).toEqual({ price: 45, change: -5, changePct: -10 });
    expect(dayMove(pts([["2026-11-27", 9]]))).toEqual({ price: 9, change: null, changePct: null });
    expect(dayMove([])).toEqual({ price: null, change: null, changePct: null });
  });
});

describe("periods and tickers view", () => {
  it("period starts, with month ends clamped", () => {
    expect(periodStart("2026-11-30", "1M")).toBe("2026-10-30");
    expect(periodStart("2026-03-31", "1M")).toBe("2026-02-28");
    expect(periodStart("2026-11-30", "1Y")).toBe("2025-11-30");
    expect(periodStart("2026-11-30", "10Y")).toBe("2016-11-30");
  });

  it("each ticker = 100 at its first close in the period", () => {
    expect(normalise(HISTORY.get("AAA"), "2026-11-26").map((p) => p.value)).toEqual([100, 110]); // base 110, then 121
    expect(normalise(HISTORY.get("AAA"), "2027-01-01")).toEqual([]);
  });
});

describe("time-weighted portfolio line", () => {
  // A rises 1% a day, B is flat then falls; 10 business days.
  const days = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10"];
  const A = days.map((d, i) => ({ date: d, value: 100 * 1.01 ** i }));
  const B = days.map((d, i) => ({ date: d, value: i < 3 ? 50 : 50 - (i - 2) }));
  const history: History = new Map([
    ["A", A],
    ["B", B],
  ]);

  it("one ticker in two lots — the second bought mid-period at another price — follows the ticker exactly", () => {
    const lots = [lot("1", "A", 10, 90, "2026-10-01"), lot("2", "A", 1000, 250, "2026-11-05")];
    const line = portfolioLine(lots, history, "2026-11-02");
    const ticker = normalise(A, "2026-11-02");
    expect(line.points.map((p) => p.date)).toEqual(days);
    line.points.forEach((p, i) => expect(p.value).toBeCloseTo(ticker[i].value, 9));
    // no jump on the buy date: the day's move is A's 1%, although the value grew 100-fold
    const onBuy = line.points.findIndex((p) => p.date === "2026-11-05");
    expect(line.points[onBuy].value / line.points[onBuy - 1].value).toBeCloseTo(1.01, 12);
    expect(line.missing).toEqual([]);
  });

  it("a second ticker bought mid-period enters from the next day's return: the chain of daily returns", () => {
    const lots = [lot("1", "A", 10, 100, "2026-10-01"), lot("2", "B", 40, 47, "2026-11-05")];
    const line = portfolioLine(lots, history, "2026-11-02");
    const v = (d: number, qa: number, qb: number) => qa * A[d].value + qb * B[d].value;
    let expected = 100;
    const chain = [100];
    for (let d = 1; d < days.length; d++) {
      const qb = days[d - 1] >= "2026-11-05" ? 40 : 0; // held at the previous close?
      expected *= v(d, 10, qb) / v(d - 1, 10, qb);
      chain.push(expected);
    }
    line.points.forEach((p, i) => expect(p.value).toBeCloseTo(chain[i], 9));
    const onBuy = days.indexOf("2026-11-05");
    expect(line.points[onBuy].value / line.points[onBuy - 1].value).toBeCloseTo(1.01, 12); // A alone moved that day
  });

  it("starts at the first close at which something priced is held", () => {
    const line = portfolioLine([lot("1", "A", 1, 1, "2026-11-04")], history, "2026-11-02");
    expect(line.points[0]).toEqual({ date: "2026-11-04", value: 100 });
  });

  it("names a ticker whose history starts after it was bought, and leaves it out until then", () => {
    const late: History = new Map([
      ["A", [{ date: "2026-10-26", value: 99 }, ...A]],
      ["C", pts([["2026-11-06", 20], ["2026-11-09", 22], ["2026-11-10", 22]])],
    ]);
    const lots = [lot("1", "A", 10, 1, "2026-10-01"), lot("2", "C", 50, 1, "2026-10-01"), lot("3", "D", 1, 1, "2026-10-01")];
    const line = portfolioLine(lots, late, "2026-10-26"); // C starts 11 days late
    expect(line.missing).toEqual([
      { symbol: "C", firstDate: "2026-11-06" },
      { symbol: "D", firstDate: null },
    ]);
    // C's first close is not a return: on Nov 6 only A moves
    const i6 = line.points.findIndex((p) => p.date === "2026-11-06");
    expect(line.points[i6].value / line.points[i6 - 1].value).toBeCloseTo(1.01, 12);
    // from Nov 9 C counts: (10·A9 + 50·22) / (10·A6 + 50·20)
    const i9 = i6 + 1;
    expect(line.points[i9].value / line.points[i6].value).toBeCloseTo(
      (10 * A[5].value + 50 * 22) / (10 * A[4].value + 50 * 20),
      12,
    );
  });

  it("a history that starts a few days after the period's first date is not called missing (10Y edge)", () => {
    const h: History = new Map([["A", pts([["2016-11-29", 10], ["2016-11-30", 11]])]]);
    const lots = [lot("1", "A", 1, 1, "2010-01-04")];
    expect(portfolioLine(lots, h, "2016-11-27").missing).toEqual([]);
    expect(portfolioLine(lots, h, "2016-11-20").missing).toEqual([{ symbol: "A", firstDate: "2016-11-29" }]);
  });

  it("no lots → no line", () => {
    expect(portfolioLine([], history, "2026-11-02")).toEqual({ points: [], missing: [] });
  });
});

describe("chart rows", () => {
  it("one row per date, null where a line has no point", () => {
    expect(
      mergeLines([
        { key: "A", points: pts([["2026-01-02", 100], ["2026-01-05", 101]]) },
        { key: "B", points: pts([["2026-01-05", 100]]) },
      ]),
    ).toEqual([
      { date: "2026-01-02", A: 100, B: null },
      { date: "2026-01-05", A: 101, B: 100 },
    ]);
  });
});
