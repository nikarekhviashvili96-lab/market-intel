// SPEC-0011 REQ-1117: the owner's position on the company page — made-up lots, never real holdings.
import { describe, expect, it } from "vitest";
import { positionIn } from "@/lib/company/position";

const lots = [
  { id: "1", symbol: "ABC.L", quantity: 10, buyPrice: 100, buyDate: "2026-01-05" },
  { id: "2", symbol: "ABC.L", quantity: 10, buyPrice: 120, buyDate: "2026-06-01" },
  { id: "3", symbol: "XYZ", quantity: 5, buyPrice: 200, buyDate: "2026-01-05" },
];
const history = new Map([
  ["ABC.L", [{ date: "2026-12-10", value: 130 }, { date: "2026-12-11", value: 132 }]],
  ["XYZ", [{ date: "2026-12-10", value: 210 }, { date: "2026-12-11", value: 220 }]],
]);
const ccy = (s: string) => (s === "ABC.L" ? "GBP" : "USD");
// USD per GBP: 1.25 from January, 1.30 from June
const rates = new Map([["GBP", [{ date: "2026-01-01", value: 1.25 }, { date: "2026-06-01", value: 1.3 }]]]);

describe("positionIn", () => {
  it("quantity, local and USD cost and value, the three returns and the weight", () => {
    const p = positionIn("ABC.L", { id: "p", name: "Sample" }, lots, history, ccy, rates, "2026-12-12")!;
    expect(p.quantity).toBe(20);
    expect(p.costLocal).toBe(2200);
    expect(p.valueLocal).toBe(2640);
    expect(p.costUsd).toBeCloseTo(10 * 100 * 1.25 + 10 * 120 * 1.3, 9);
    expect(p.valueUsd).toBeCloseTo(2640 * 1.3, 9);
    expect(p.localReturn).toBeCloseTo(2640 / 2200 - 1, 9);
    expect(1 + p.usdReturn!).toBeCloseTo((1 + p.localReturn!) * (1 + p.fxReturn!), 9);
    expect(p.weight).toBeCloseTo((2640 * 1.3 * 100) / (2640 * 1.3 + 5 * 220), 9);
  });
  it("a portfolio without the ticker → null; a missing rate leaves USD and weight blank", () => {
    expect(positionIn("NONE", { id: "p", name: "Sample" }, lots, history, ccy, rates, "2026-12-12")).toBeNull();
    const p = positionIn("ABC.L", { id: "p", name: "Sample" }, lots, history, ccy, new Map(), "2026-12-12")!;
    expect(p.costUsd).toBeNull();
    expect(p.weight).toBeNull();
    expect(p.localReturn).not.toBeNull();
  });
});
