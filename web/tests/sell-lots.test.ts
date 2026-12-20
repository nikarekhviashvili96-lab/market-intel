// SPEC-0015 (PLAN-0003 §2.4): the unit tests of the Sell work — every hand-worked case of the plan's §2.6 whose file
// is `sell-lots` lives here under its exact name (a name starts with its case id: `npm run test -- sell-lots -t "H16"`).
import { describe, expect, it } from "vitest";
import type { Point } from "@/lib/observations";
import type { Lot, Sale } from "@/lib/portfolio-math";
import { BASIS_UNAVAILABLE, convertEntry, heldOn, landingDate, splitFactor, type TickerBasis } from "@/lib/wm/basis";
import { buildBook, contributionsByYear, entryReturn, periodPerformance, twrDaily, withdrawalsByYear, type Book } from "@/lib/wm/performance";

// ---------------------------------------------------------------- helpers of T16 on: plain data, no dividend, no split
const buy = (symbol: string, quantity: number, buyPrice: number, buyDate: string, i = 0): Lot => ({ id: `${symbol}-buy-${i}-${buyDate}`, symbol, quantity, buyPrice, buyDate });
const sell = (symbol: string, quantity: number, salePrice: number, saleDate: string, i = 0): Sale => ({ id: `${symbol}-sale-${i}-${saleDate}`, symbol, quantity, salePrice, saleDate });
const closes = (dates: readonly string[], values: readonly number[]): Point[] => dates.map((date, i) => ({ date, value: values[i] }));
/** Price-basis data of a ticker whose raw close equals its stored close on every day (no dividend, no split). */
const rawIsAdjusted = (points: readonly Point[]): TickerBasis => ({ firstDate: points[0].date, splits: [], rawClose: Object.fromEntries(points.map((p) => [p.date, p.value])) });
/** The book's time-weighted return since its first day: the entry day's own return chained with the daily ones. */
const twrOf = (book: Book): number => twrDaily(book.value, book.flow, book.outflow).reduce((g, r) => g * (1 + r), 1 + entryReturn(book)) - 1;

// Monday to Thursday, then the next Monday (2026-06-06 and 07 are a weekend)
const D0 = "2026-06-01";
const D1 = "2026-06-02";
const D2 = "2026-06-03";
const D3 = "2026-06-04";
const FRI = "2026-06-05";
const SUN = "2026-06-07";
const MON = "2026-06-08";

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

// ---------------------------------------------------------------- T16: the book and TWR (lib/wm/performance.ts)

describe("T16 the book with sales and entered prices", () => {
  // SPEC-0015 §5, the main example: buy 10 at 100 (close 100), close 110, close 111 and 4 sold at 112, close 115
  const main = closes([D0, D1, D2, D3], [100, 110, 111, 115]);
  const mainBook = (sales: Sale[] = [sell("M", 4, 112, D2)]) =>
    buildBook([buy("M", 10, 100, D0)], new Map([["M", main]]), undefined, { sales, basis: { M: rawIsAdjusted(main) } });

  it("H01 main example: values, flows and TWR +15.414 %", () => {
    const book = mainBook();
    expect(book.dates).toEqual([D0, D1, D2, D3]);
    expect(book.value).toEqual([1000, 1100, 666, 690]);
    // the sale is money leaving: F = −448 on day 2 (4 × 112), carried as an outflow, never netted into a buy
    expect(book.flow).toEqual([1000, 0, -448, 0]);
    expect(book.inflow).toEqual([1000, 0, 0, 0]);
    expect(book.outflow).toEqual([0, 0, 448, 0]);
    expect(entryReturn(book)).toBe(0); // entered at the close: no gap on day 0
    const r = twrDaily(book.value, book.flow, book.outflow);
    expect(r).toHaveLength(3);
    expect(r[0]).toBeCloseTo(0.1, 12); // +10.0000 %
    expect(r[1]).toBeCloseTo(1114 / 1100 - 1, 12);
    expect(r[1]).toBeCloseTo(0.012727, 6); // +1.2727 %
    expect(r[2]).toBeCloseTo(690 / 666 - 1, 12);
    expect(r[2]).toBeCloseTo(0.036036, 6); // +3.6036 %
    expect(twrOf(book)).toBeCloseTo(1.1 * (1114 / 1100) * (690 / 666) - 1, 12);
    expect(twrOf(book)).toBeCloseTo(0.15414, 5); // +15.414 %
    expect(book.parts.get("M")).toEqual({ value: book.value, flow: book.flow, inflow: book.inflow, outflow: book.outflow });
    expect(book).toMatchObject({ pending: [], salePending: [], unavailable: [], excluded: [] });
  });

  it("a sale's sign flipped turns H01 red: counted as money put in, day 2 reads −80 %", () => {
    const book = mainBook();
    const flipped = book.flow.map((f) => (f < 0 ? -f : f));
    const r = twrDaily(book.value, flipped);
    expect(r[1]).toBeCloseTo((666 - 448) / 1100 - 1, 12);
    expect(r.reduce((g, x) => g * (1 + x), 1) - 1).not.toBeCloseTo(0.15414, 2);
  });

  it("H08 split case: 20 shares at 100, +5.0000 %, never −47.5 %", () => {
    // buy 10 at an entered 200 on day d (raw close 200); a 2:1 split follows, so the stored close of day d is 100
    const pts = closes([D0, D1], [100, 105]);
    const basis: TickerBasis = { firstDate: D0, splits: [{ date: D1, ratio: 2 }], rawClose: { [D0]: 200, [D1]: 105 } };
    const lots = [buy("S", 10, 200, D0)];
    const book = buildBook(lots, new Map([["S", pts]]), undefined, { sales: [], basis: { S: basis } });
    // 20 shares at 100: cost 2 000 (the entered 10 × 200 — a split changes no money), value 2 100
    expect(book.inflow).toEqual([2000, 0]);
    expect(book.value).toEqual([2000, 2100]);
    expect(book.value[0] / pts[0].value).toBe(20);
    expect(entryReturn(book)).toBe(0); // not −50 % on day one
    expect(twrDaily(book.value, book.flow, book.outflow)[0]).toBeCloseTo(0.05, 12); // +5.0000 %
    expect(twrOf(book)).toBeCloseTo(0.05, 12);
    expect(book.value[1] - book.inflow[0]).toBe(100); // gain +100
    // the false number: the entered 200 against today's 105, or 10 shares instead of 20
    expect(twrOf(book)).not.toBeCloseTo(105 / 200 - 1, 2);
    const noFactor = buildBook(lots, new Map([["S", pts]]), undefined, { sales: [], basis: { S: { ...basis, splits: [] } } });
    expect(noFactor.value[1] - noFactor.inflow[0]).toBe(10 * 105 - 1000); // without the split rows the same code gives nonsense — the factor matters
  });

  it("a Sunday sale lands on Monday's close", () => {
    const pts = closes([D3, FRI, MON], [100, 101, 103]);
    const book = buildBook([buy("M", 10, 100, D3)], new Map([["M", pts]]), undefined, { sales: [sell("M", 4, 104, SUN)], basis: { M: rawIsAdjusted(pts) } });
    expect(book.dates).toEqual([D3, FRI, MON]);
    expect(book.outflow).toEqual([0, 0, 416]);
    expect(book.value).toEqual([1000, 1010, 618]);
    expect(book.salePending).toEqual([]);
  });

  it("a sale dated after the last stored close is 'sale pending' and leaves the holding unchanged", () => {
    const book = mainBook([sell("M", 4, 112, "2026-06-05")]);
    expect(book.salePending).toEqual(["M"]);
    expect(book.pending).toEqual([]);
    expect(book.value).toEqual([1000, 1100, 1110, 1150]);
    expect(book.outflow).toEqual([0, 0, 0, 0]);
    expect(book.flow).toEqual([1000, 0, 0, 0]);
  });

  it("a buy and a full sale on one day keep their flows (REQ-1511 items 1 and 2)", () => {
    // 10 bought at 100 and sold at 105 on the same day (close 102); another holding keeps the book's dates going
    const a = closes([D0, D1], [102, 103]);
    const b = closes([D0, D1], [50, 50]);
    const history = new Map([["A", a], ["B", b]]);
    const basis = { A: rawIsAdjusted(a), B: rawIsAdjusted(b) };
    const book = buildBook([buy("A", 10, 100, D0), buy("B", 10, 50, D0)], history, undefined, { sales: [sell("A", 10, 105, D0)], basis });
    expect(book.inflow).toEqual([1500, 0]);
    expect(book.outflow).toEqual([1050, 0]);
    expect(book.flow).toEqual([450, 0]); // the net figure alone would hide both
    expect(book.value).toEqual([500, 500]);
    expect(book.parts.get("A")).toEqual({ value: [0, 0], flow: [-50, 0], inflow: [1000, 0], outflow: [1050, 0] });
    // day 0 returns what came out and what is left over what went in: (500 + 1 050) / 1 500 − 1
    expect(entryReturn(book)).toBeCloseTo(1550 / 1500 - 1, 12);
    // alone in a book: nothing is held at the end of the day, the day and its flows are still there
    const alone = buildBook([buy("A", 10, 100, D0)], new Map([["A", a]]), undefined, { sales: [sell("A", 10, 105, D0)], basis });
    expect(alone.dates).toEqual([D0, D1]);
    expect(alone.value).toEqual([0, 0]);
    expect(alone.inflow).toEqual([1000, 0]);
    expect(alone.outflow).toEqual([1050, 0]);
    expect(entryReturn(alone)).toBeCloseTo(0.05, 12);
    expect(twrDaily(alone.value, alone.flow, alone.outflow)).toEqual([0]);
  });

  it("the first day after a day with nothing held returns V / F − 1, not 0 (REQ-1511 item 7)", () => {
    // sold in full on day 1, bought again on day 2 at 98 against a close of 100
    const pts = closes([D0, D1, D2, D3], [100, 110, 100, 105]);
    const book = buildBook([buy("M", 10, 100, D0), buy("M", 10, 98, D2, 1)], new Map([["M", pts]]), undefined, { sales: [sell("M", 10, 110, D1)], basis: { M: rawIsAdjusted(pts) } });
    expect(book.value).toEqual([1000, 0, 1000, 1050]);
    expect(book.flow).toEqual([1000, -1100, 980, 0]);
    const r = twrDaily(book.value, book.flow, book.outflow);
    expect(r[0]).toBeCloseTo(0.1, 12); // (0 + 1 100) / 1 000 − 1
    expect(r[1]).toBeCloseTo(1000 / 980 - 1, 12); // V / F − 1 = +2.0408 %
    expect(r[2]).toBeCloseTo(0.05, 12);
    // without the flows the old rule stays: nothing held the day before and nothing put in is 0
    expect(twrDaily([0, 0, 10], [0, 0, 0])).toEqual([0, 0]);
  });

  it("the entered price is the flow: 10 entered at 98 against a close of 100 start at 980, +2.0408 % on day 0", () => {
    const pts = closes([D0, D1], [100, 102]);
    const book = buildBook([buy("M", 10, 98, D0)], new Map([["M", pts]]), undefined, { sales: [], basis: { M: rawIsAdjusted(pts) } });
    expect(book.inflow).toEqual([980, 0]);
    expect(book.value).toEqual([1000, 1020]);
    expect(entryReturn(book)).toBeCloseTo(0.020408, 6);
  });

  it("a lot without a raw close is left out and named with its date — never entered at ratio 1 (REQ-1516)", () => {
    const m = closes([D0, D1], [100, 110]);
    const n = closes([D0, D1], [85, 110]);
    const history = new Map([["M", m], ["N", n]]);
    const book = buildBook([buy("M", 10, 100, D0), buy("N", 10, 100, D0)], history, undefined, { sales: [], basis: { M: rawIsAdjusted(m) } });
    expect(book.unavailable).toEqual([{ symbol: "N", date: D0 }]);
    expect(book.value).toEqual([1000, 1100]);
    expect([...book.parts.keys()]).toEqual(["M"]);
    // a holding with a sale and an entry that cannot be converted is left out whole: its sale has no lot to come from
    const sold = buildBook([buy("M", 10, 100, D0), buy("N", 10, 100, D0)], history, undefined, {
      sales: [sell("N", 5, 110, D1)], basis: { M: rawIsAdjusted(m), N: { firstDate: D0, splits: [], rawClose: { [D1]: 110 } } },
    });
    expect(sold.unavailable).toEqual([{ symbol: "N", date: D0 }]);
    expect(sold.value).toEqual([1000, 1100]);
    expect(sold.outflow).toEqual([0, 0]);
  });

  it("without sales and with every lot entered at its close, the book is the one built before SPEC-0015", () => {
    const x = closes([D0, D1, D2], [10, 11, 12]);
    const y = closes([D1, D2], [19, 21]);
    const history = new Map([["X", x], ["Y", y]]);
    const lots = [buy("X", 10, 10, D0), buy("Y", 5, 19, D1)];
    const before = buildBook(lots, history);
    const now = buildBook(lots, history, undefined, { sales: [], basis: { X: rawIsAdjusted(x), Y: rawIsAdjusted(y) } });
    expect(now.dates).toEqual(before.dates);
    expect(now.value).toEqual(before.value);
    expect(now.flow).toEqual(before.flow);
    expect(before.inflow).toEqual(before.flow);
    expect(before.outflow).toEqual([0, 0, 0]);
    expect(before).toMatchObject({ salePending: [], unavailable: [] });
  });
});

// ---------------------------------------------------------------- T17: period performance, MWR, money in and out

describe("T17 period performance with sales and entered prices", () => {
  const round = (flows: readonly { date: string; amount: number }[]) => flows.map((f) => [f.date, Math.round(f.amount * 1e6) / 1e6]);

  it("H02 main example: flows −1000 / +448 / +690, taken out 448, gain 138, rate is a dash", () => {
    const main = closes([D0, D1, D2, D3], [100, 110, 111, 115]);
    const book = buildBook([buy("M", 10, 100, D0)], new Map([["M", main]]), undefined, { sales: [sell("M", 4, 112, D2)], basis: { M: rawIsAdjusted(main) } });
    const p = periodPerformance(book, "inception");
    // the investor's side: money put in negative, the sale's proceeds and the end value positive
    expect(round(p.flows)).toEqual([[D0, -1000], [D2, 448], [D3, 690]]);
    expect(p).toMatchObject({ covered: true, start: D0, end: D3, days: 3, startValue: 1000, contributions: 0, withdrawals: 448, endValue: 690 });
    expect(p.gain).toBe(138); // 448 + 690 − 1 000
    expect(p.twr).toBeCloseTo(0.15414, 5);
    // over three days the yearly rate is far outside the solver's bound: no rate, and the page prints "—" for it
    expect(p.mwr).toBeNaN();
    expect(p.mwrPeriod).toBeNaN();
    expect(withdrawalsByYear(book)).toEqual([{ year: "2026", amount: 448 }]);
    expect(contributionsByYear(book)).toEqual([{ year: "2026", amount: 1000 }]);
  });

  it("H04 example A: first lot at 98 — +2.0408 %, TWR +4.0816 %, same on Portfolios", () => {
    const pts = closes([D0, D1], [100, 102]);
    const basis = rawIsAdjusted(pts);
    const lot = buy("M", 10, 98, D0);
    const book = buildBook([lot], new Map([["M", pts]]), undefined, { sales: [], basis: { M: basis } });
    expect(entryReturn(book)).toBeCloseTo(1000 / 980 - 1, 12);
    expect(entryReturn(book)).toBeCloseTo(0.020408, 6); // +2.0408 %, not 0
    expect(twrDaily(book.value, book.flow, book.outflow)[0]).toBeCloseTo(0.02, 12);
    const p = periodPerformance(book, "inception");
    expect(p.twr).toBeCloseTo(1020 / 980 - 1, 12);
    expect(p.twr).toBeCloseTo(0.040816, 6); // +4.0816 %
    expect(round(p.flows)).toEqual([[D0, -980], [D1, 1020]]);
    expect(p.startValue).toBe(980); // the start is the money put in, not the first close's value
    expect(p.contributions).toBe(0);
    expect(p.withdrawals).toBe(0);
    expect(p.gain).toBe(40);
    // Portfolios shows close ÷ the adjusted entry price − 1 for the lot (REQ-1508 c), through the same conversion
    const entered = convertEntry({ quantity: lot.quantity, price: lot.buyPrice, date: lot.buyDate }, pts, basis);
    expect(entered.kind).toBe("ok");
    const portfolios = entered.kind === "ok" ? pts[1].value / entered.price - 1 : NaN;
    expect(portfolios).toBeCloseTo(0.040816, 6); // 102 / 98 − 1
    expect(p.twr).toBeCloseTo(portfolios, 12);
  });

  it("H05 example B: second lot at 104 — +3.4314 %, TWR +7.6531 %, gain 75", () => {
    const pts = closes([D0, D1, D2], [100, 102, 105]);
    const lots = [buy("M", 10, 98, D0), buy("M", 5, 104, D2, 1)];
    const book = buildBook(lots, new Map([["M", pts]]), undefined, { sales: [], basis: { M: rawIsAdjusted(pts) } });
    expect(book.value).toEqual([1000, 1020, 1575]);
    expect(book.inflow).toEqual([980, 0, 520]); // F = 5 × 104, the entered amount — not 5 × 105
    const r = twrDaily(book.value, book.flow, book.outflow);
    expect(r[1]).toBeCloseTo(1055 / 1020 - 1, 12);
    expect(r[1]).toBeCloseTo(0.034314, 6); // +3.4314 %
    // entered at the close it would be 1 050 / 1 020 − 1 = +2.9412 %: the lot's own gain of 5 adds 0.4902 points
    expect(r[1]).not.toBeCloseTo(0.029412, 4);
    expect(r[1] - (1050 / 1020 - 1)).toBeCloseTo(0.004902, 6);
    const p = periodPerformance(book, "inception");
    expect(p.twr).toBeCloseTo(1055 / 980 - 1, 12);
    expect(p.twr).toBeCloseTo(0.076531, 6); // +7.6531 %
    expect(round(p.flows)).toEqual([[D0, -980], [D2, -520], [D2, 1575]]);
    expect(p.startValue).toBe(980);
    expect(p.contributions).toBe(520); // put in after the start
    expect(p.gain).toBe(75); // 1 575 − 980 − 520 = 10 × (105 − 98) + 5 × (105 − 104)
    // the same lots entering at their closes — the book before SPEC-0015 — give the other number
    const atClose = buildBook(lots, new Map([["M", pts]]));
    expect(twrDaily(atClose.value, atClose.flow)[1]).toBeCloseTo(0.029412, 6);
  });

  it("a rate inside the solver's bound is still found with a sale among the flows: −1000, +500 after a year, +660 after two → 10 %", () => {
    // 10 at 100; a year later the close is 110 and 500 / 110 shares are sold at 110; a year later the close is 121
    const pts = closes(["2021-01-01", "2022-01-01", "2023-01-01"], [100, 110, 121]);
    const book = buildBook([buy("M", 10, 100, "2021-01-01")], new Map([["M", pts]]), undefined, { sales: [sell("M", 500 / 110, 110, "2022-01-01")], basis: { M: rawIsAdjusted(pts) } });
    const p = periodPerformance(book, "inception");
    expect(round(p.flows)).toEqual([["2021-01-01", -1000], ["2022-01-01", 500], ["2023-01-01", 660]]);
    expect(p.mwr).toBeCloseTo(0.1, 9);
    expect(p.twr).toBeCloseTo(0.21, 12);
    expect(p.withdrawals).toBeCloseTo(500, 9);
    expect(p.gain).toBeCloseTo(160, 9); // 660 − 1 000 + 500
    // a window that starts after the sale: the value then is the start, nothing was taken out in it
    const y = periodPerformance(book, "1Y");
    expect(y).toMatchObject({ covered: true, start: "2022-01-01", contributions: 0, withdrawals: 0 });
    expect(y.startValue).toBeCloseTo(600, 9);
    expect(y.gain).toBeCloseTo(60, 9);
    expect(y.mwr).toBeCloseTo(0.1, 9);
    expect(withdrawalsByYear(book).map((c) => [c.year, Math.round(c.amount)])).toEqual([["2022", 500]]);
    expect(contributionsByYear(book).map((c) => [c.year, Math.round(c.amount)])).toEqual([["2021", 1000]]);
  });

  it("a sale on the book's first day is money taken out, and the money put in that day is the start", () => {
    const a = closes([D0, D1], [102, 103]);
    const b = closes([D0, D1], [50, 50]);
    const book = buildBook([buy("A", 10, 100, D0), buy("B", 10, 50, D0)], new Map([["A", a], ["B", b]]), undefined, {
      sales: [sell("A", 10, 105, D0)], basis: { A: rawIsAdjusted(a), B: rawIsAdjusted(b) },
    });
    const p = periodPerformance(book, "inception");
    expect(round(p.flows)).toEqual([[D0, -1500], [D0, 1050], [D1, 500]]);
    expect(p).toMatchObject({ startValue: 1500, contributions: 0, withdrawals: 1050, endValue: 500, gain: 50 });
    expect(p.twr).toBeCloseTo(1550 / 1500 - 1, 12);
  });
});
