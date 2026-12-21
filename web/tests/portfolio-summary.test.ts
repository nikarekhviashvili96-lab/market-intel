// PLAN-0003 T21 — the Portfolios tab's totals once sales count (lib/portfolio-summary.ts `sellView`): added up from
// the FIFO result, the day change scaled to what is held today.
import { describe, expect, it } from "vitest";
import { sellView } from "@/lib/portfolio-summary";
import { summarise, type Lot, type Sale } from "@/lib/portfolio-math";
import { fifo } from "@/lib/wm/fifo";

const closes = [
  { date: "2026-03-02", value: 100 },
  { date: "2026-03-03", value: 110 },
  { date: "2026-03-04", value: 111 },
  { date: "2026-03-05", value: 115 },
];
const lots: Lot[] = [
  { id: "a", symbol: "ZMAIN", quantity: 10, buyPrice: 100, buyDate: "2026-03-02" },
  { id: "b", symbol: "ZNOB", quantity: 10, buyPrice: 50, buyDate: "2026-03-02" },
];
const history = new Map([["ZMAIN", closes], ["ZNOB", closes]]);
const basis = { ZMAIN: { firstDate: "2026-03-02", splits: [], rawClose: { "2026-03-02": 100, "2026-03-04": 111 } } };

describe("sellView", () => {
  it("the spec's main example after its sale: 6 held, and a lot without a number is in no total", () => {
    const sales: Sale[] = [{ id: "s", symbol: "ZMAIN", quantity: 4, salePrice: 112, saleDate: "2026-03-04" }];
    const { totals, weights } = sellView(fifo({ lots, sales, local: history, basis }), summarise(lots, history));
    expect(totals.cost).toBeCloseTo(600, 9);
    expect(totals.marketValue).toBeCloseTo(690, 9);
    expect(totals.pnl).toBeCloseTo(90, 9);
    expect(totals.pnlPct).toBeCloseTo(15, 9);
    expect(totals.dayChange).toBeCloseTo(6 * 4, 9); // 6 shares × (115 − 111), not the 10 once bought
    expect(totals.dayChangePct).toBeCloseTo((24 / 666) * 100, 9);
    expect(weights).toEqual({ ZMAIN: 100, ZNOB: null });
    expect(totals.weight).toBe(100);
  });

  it("without a sale the day change is summarise's own figure", () => {
    const one = lots.slice(0, 1);
    const summary = summarise(one, history);
    const { totals } = sellView(fifo({ lots: one, sales: [], local: history, basis }), summary);
    expect(totals.dayChange).toBe(summary.totals.dayChange);
    expect(totals.marketValue).toBeCloseTo(summary.totals.marketValue, 9);
  });
});
