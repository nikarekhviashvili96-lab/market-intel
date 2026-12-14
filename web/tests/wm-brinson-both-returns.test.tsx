// SPEC-0016 AC-1653: when a class is left out for want of an ETF return, the Brinson card shows the Brinson portfolio
// return and the time-weighted return side by side, each named, with the reason. One hand-computed case.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BrinsonTable } from "@/app/portfolio/analytics/Performance";
import { realHistory } from "@/lib/wm/batch2";

afterEach(cleanup);

const DATES = ["2024-01-02", "2024-01-03", "2024-01-04"];
const closes = (values: number[]) => values.map((value, i) => ({ date: DATES[i], value }));
const lot = (symbol: string) => ({ id: symbol, symbol, quantity: 10, buyPrice: 100, buyDate: DATES[0] });

// 10 × X (class "eq") at 100 → 110 → 121 and 10 × Y (class "bd") at 100 → 100 → 90.
// The whole book: 2000 → 2100 → 2110, no money added after the start, so TWR = 2110 / 2000 − 1 = 5.5 %.
// The benchmark is 100 % "eq", whose ETF goes 100 → 105 → 110.25 (5 % a day): B = 1.05² − 1 = 10.25 %.
// "bd" has no ETF close at all: it is left out of both daily periods, the held weights renormalise to eq = 1, so the
// Brinson portfolio return is X alone: 1.1² − 1 = 21 %. Active = 21 − 10.25 = 10.75 pp, all of it selection.
// The gap between the two portfolio returns: 21 − 5.5 = 15.5 pp.
const history = new Map([["X", closes([100, 110, 121])], ["Y", closes([100, 100, 90])]]);
const classOf = (s: string) => (s === "X" ? "eq" : "bd");
const input = { lots: [lot("X"), lot("Y")], history, classOf, benchWeights: new Map([["eq", 1]]), window: "1Y" as const };
const withGap = realHistory({ ...input, etfByClass: new Map([["eq", closes([100, 105, 110.25])]]) });
// the same book with an ETF for "bd" too (100 → 101 → 102.01): nothing is left out
const noGap = realHistory({ ...input, etfByClass: new Map([["eq", closes([100, 105, 110.25])], ["bd", closes([100, 101, 102.01])]]) });

describe("Brinson portfolio return and time-weighted return (REQ-1653)", () => {
  it("a class left out: Brinson 21 %, time-weighted 5.5 %, the class named", () => {
    if (withGap.kind !== "ok" || !withGap.brinson) throw new Error("expected a Brinson result");
    expect(withGap.brinsonFrom).toBe(DATES[0]);
    expect(withGap.brinson.portfolio).toBeCloseTo(0.21, 12);
    expect(withGap.brinsonTwr).toBeCloseTo(0.055, 12);
    expect(withGap.brinson.benchmark).toBeCloseTo(0.1025, 12);
    expect(withGap.brinson.active).toBeCloseTo(0.1075, 12);
    expect(withGap.brinson.totals.selection).toBeCloseTo(0.1075, 12);
    expect(withGap.brinson.excluded).toEqual([{ key: "bd", periods: 2 }]);
    expect(withGap.brinson.skipped).toBe(0);
  });
  it("nothing left out: the two returns are the same number", () => {
    if (noGap.kind !== "ok" || !noGap.brinson) throw new Error("expected a Brinson result");
    expect(noGap.brinson.excluded).toEqual([]);
    expect(noGap.brinson.portfolio).toBeCloseTo(0.055, 12);
    expect(noGap.brinsonTwr).toBeCloseTo(noGap.brinson.portfolio, 12);
  });
  it("no benchmark ETF close in the window: no Brinson start, no time-weighted figure for it", () => {
    const none = realHistory({ ...input, etfByClass: new Map() });
    expect(none.kind === "ok" && [none.brinson, none.brinsonFrom, none.brinsonTwr]).toEqual([null, null, null]);
  });
});

describe("the Brinson card", () => {
  const labelOf = (k: string) => (k === "bd" ? "Bonds" : "Equity");
  it("a class left out: both returns, each named, and the reason for the gap", () => {
    if (withGap.kind !== "ok" || !withGap.brinson) throw new Error("expected a Brinson result");
    const { getByTestId } = render(<BrinsonTable b={withGap.brinson} labelOf={labelOf} twr={withGap.brinsonTwr} />);
    const summary = getByTestId("brinson-summary").textContent!;
    expect(summary).toContain("Brinson portfolio return21.00%");
    expect(summary).toContain("Time-weighted return5.50%");
    const gap = getByTestId("brinson-gap").textContent!;
    expect(gap).toContain("+15.50 pp");
    expect(gap).toContain("it leaves out Bonds in 2 of 2 daily periods");
    expect(gap).toContain("The time-weighted return counts every holding on every day");
  });
  it("nothing left out: both returns shown, equal, and no gap note", () => {
    if (noGap.kind !== "ok" || !noGap.brinson) throw new Error("expected a Brinson result");
    const { getByTestId, queryByTestId } = render(<BrinsonTable b={noGap.brinson} labelOf={labelOf} twr={noGap.brinsonTwr} />);
    expect(getByTestId("brinson-portfolio").textContent).toBe("5.50%");
    expect(getByTestId("brinson-twr").textContent).toBe("5.50%");
    expect(queryByTestId("brinson-gap")).toBeNull();
  });
});
