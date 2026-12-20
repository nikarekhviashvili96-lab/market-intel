// SPEC-0015 (PLAN-0003 §2.4): the unit tests of the Sell work — every hand-worked case of the plan's §2.6 whose file
// is `sell-lots` lives here under its exact name (a name starts with its case id: `npm run test -- sell-lots -t "H16"`).
import { describe, expect, it } from "vitest";
import type { Point } from "@/lib/observations";
import { BASIS_UNAVAILABLE, convertEntry, heldOn, landingDate, splitFactor, type TickerBasis } from "@/lib/wm/basis";

// ---------------------------------------------------------------- T14: the one conversion function (lib/wm/basis.ts)

describe("T14 the conversion function", () => {
  // a 2:1 split with ex-date x = Wednesday 2026-06-10; the day before is a trading day
  const BEFORE = "2026-06-09";
  const X = "2026-06-10";
  // adjusted closes: 100 throughout (the split-adjusted history); raw: 200 before x, 100 from x on
  const points: Point[] = [
    { date: "2026-06-08", value: 100 }, { date: BEFORE, value: 100 }, { date: X, value: 100 }, { date: "2026-06-11", value: 100 },
  ];
  const basis: TickerBasis = {
    firstDate: "2026-06-08",
    splits: [{ date: X, ratio: 2 }],
    rawClose: { "2026-06-08": 200, [BEFORE]: 200, [X]: 100, "2026-06-11": 100 },
  };

  it("H16 ex-date rule: 20 and 10 shares, a sale of 4 before x is 8, held on x is 30", () => {
    // 10 bought the day before x at 200 are 20 adjusted shares at 100
    const first = convertEntry({ quantity: 10, price: 200, date: BEFORE }, points, basis);
    expect(first).toEqual({ kind: "ok", landing: BEFORE, quantity: 20, price: 100, splitFactor: 2 });
    // 10 bought on x at the post-split price 100 are 10: an entry on the ex-date has S = 1
    const second = convertEntry({ quantity: 10, price: 100, date: X }, points, basis);
    expect(second).toEqual({ kind: "ok", landing: X, quantity: 10, price: 100, splitFactor: 1 });
    // a sale of 4 dated before x is entered in that date's shares and counts as 8 adjusted shares
    const sale = convertEntry({ quantity: 4, price: 200, date: BEFORE }, points, basis);
    expect(sale).toMatchObject({ kind: "ok", quantity: 8, price: 100 });

    const buys = [{ quantity: 10, date: BEFORE }, { quantity: 10, date: X }];
    // held on x, in x's shares: 20 + 10 = 30 — what the database accepts a sale up to (H17) and the Sell button pre-fills
    expect(heldOn(buys, [], basis, X)).toBe(30);
    expect(heldOn(buys, [], basis, "2026-06-11")).toBe(30);
    // the day before x the holding is counted in pre-split shares
    expect(heldOn(buys, [], basis, BEFORE)).toBe(10);
    // with the sale of 4 before x: 6 held that day, 12 + 10 = 22 on x — the remainder the button pre-fills
    expect(heldOn(buys, [{ quantity: 4, date: BEFORE }], basis, BEFORE)).toBe(6);
    expect(heldOn(buys, [{ quantity: 4, date: BEFORE }], basis, X)).toBe(22);
    // S(d) itself: 2 for a date before x, 1 on x and after
    expect(splitFactor(basis.splits, BEFORE)).toBe(2);
    expect(splitFactor(basis.splits, X)).toBe(1);
  });

  it("no raw close: adjusted basis unavailable and no number — never ratio 1", () => {
    const noRaw: TickerBasis = { ...basis, rawClose: {} };
    const out = convertEntry({ quantity: 10, price: 200, date: BEFORE }, points, noRaw);
    expect(out).toEqual({ kind: "unavailable", date: BEFORE, why: "no raw close" });
    expect(out).not.toHaveProperty("price");
    expect(out).not.toHaveProperty("quantity");
    // a ticker with no price-basis data at all, and one whose data starts after the entry
    expect(convertEntry({ quantity: 10, price: 200, date: BEFORE }, points, undefined)).toMatchObject({ kind: "unavailable", why: "split data does not reach back" });
    expect(convertEntry({ quantity: 10, price: 200, date: BEFORE }, points, { ...basis, firstDate: null })).toMatchObject({ kind: "unavailable" });
    expect(convertEntry({ quantity: 10, price: 200, date: BEFORE }, points, { ...basis, firstDate: X })).toMatchObject({ kind: "unavailable", why: "split data does not reach back" });
    // a stored raw close that is not a positive number is no raw close
    expect(convertEntry({ quantity: 10, price: 200, date: BEFORE }, points, { ...basis, rawClose: { [BEFORE]: 0 } })).toMatchObject({ kind: "unavailable", why: "no raw close" });
    // the holding cannot be counted either (the database: "split data for this ticker is not loaded yet")
    expect(heldOn([{ quantity: 10, date: BEFORE }], [], undefined, X)).toBeNull();
    expect(heldOn([{ quantity: 10, date: BEFORE }], [], { ...basis, firstDate: X }, X)).toBeNull();
    expect(heldOn([{ quantity: 10, date: "2026-06-11" }], [{ quantity: 1, date: BEFORE }], { ...basis, firstDate: X }, "2026-06-11")).toBeNull();
    expect(BASIS_UNAVAILABLE).toBe("adjusted basis unavailable");
  });

  it("a reverse split (ratio 0.5): 10 bought at 50 are 5 shares at 100", () => {
    const reverse: TickerBasis = { firstDate: "2026-06-08", splits: [{ date: X, ratio: 0.5 }], rawClose: { [BEFORE]: 50, [X]: 100 } };
    expect(convertEntry({ quantity: 10, price: 50, date: BEFORE }, points, reverse)).toEqual({ kind: "ok", landing: BEFORE, quantity: 5, price: 100, splitFactor: 0.5 });
    expect(heldOn([{ quantity: 10, date: BEFORE }], [], reverse, BEFORE)).toBe(10);
    expect(heldOn([{ quantity: 10, date: BEFORE }], [], reverse, X)).toBe(5);
  });

  it("the spec's dividend and split entries: 10 at 100 is 10 at 85; 10 at 200 is 20 at 100", () => {
    // dividend case (REQ-1515): raw 100, adjusted 85 on day d, no split
    const dividend = convertEntry({ quantity: 10, price: 100, date: "2026-06-08" }, [{ date: "2026-06-08", value: 85 }], { firstDate: "2026-06-08", splits: [], rawClose: { "2026-06-08": 100 } });
    expect(dividend).toEqual({ kind: "ok", landing: "2026-06-08", quantity: 10, price: 85, splitFactor: 1 });
    // combined case (AC-1518): raw 200, adjusted 90, a 2:1 split after → 20 at 90
    const combined = convertEntry({ quantity: 10, price: 200, date: BEFORE }, [{ date: BEFORE, value: 90 }], { ...basis, rawClose: { [BEFORE]: 200 } });
    expect(combined).toMatchObject({ kind: "ok", quantity: 20, price: 90 });
  });

  it("an entry on a day without a close lands on the next close; none yet is pending", () => {
    // Saturday 2026-06-06 lands on Monday 2026-06-08
    expect(landingDate(points, "2026-06-06")).toBe("2026-06-08");
    expect(convertEntry({ quantity: 1, price: 200, date: "2026-06-12" }, points, basis)).toEqual({ kind: "pending" });
    // dated on the weekend before the first price-basis row: the split data does not reach back to it
    expect(convertEntry({ quantity: 1, price: 200, date: "2026-06-06" }, points, basis)).toMatchObject({ kind: "unavailable", date: "2026-06-08" });
  });

  it("an entry older than the window the closes were read from is unavailable, not landed on the window's first close", () => {
    const windowed: TickerBasis = { ...basis, firstDate: "2020-01-02", closesFrom: "2026-06-08" };
    expect(convertEntry({ quantity: 10, price: 150, date: "2021-03-01" }, points, windowed)).toEqual({ kind: "unavailable", date: "2021-03-01", why: "older than the loaded closes" });
    expect(convertEntry({ quantity: 10, price: 200, date: "2026-06-08" }, points, windowed)).toMatchObject({ kind: "ok", quantity: 20, price: 100 });
    // the holding itself needs no close: it is still counted
    expect(heldOn([{ quantity: 10, date: "2021-03-01" }], [], windowed, X)).toBe(20);
  });

  it("a split between the entry's date and its landing date changes no money", () => {
    // entered on Saturday in pre-split shares at 200; the split's ex-date is Monday, the landing date
    const monday = "2026-06-15";
    const b: TickerBasis = { firstDate: "2026-06-08", splits: [{ date: monday, ratio: 2 }], rawClose: { [monday]: 100 } };
    const out = convertEntry({ quantity: 10, price: 200, date: "2026-06-13" }, [{ date: monday, value: 100 }], b);
    // 20 shares at 100: 2 000, the entered 10 × 200 — and the holding on Monday is the 20 the database counts
    expect(out).toEqual({ kind: "ok", landing: monday, quantity: 20, price: 100, splitFactor: 2 });
    expect(heldOn([{ quantity: 10, date: "2026-06-13" }], [], b, monday)).toBe(20);
  });
});
