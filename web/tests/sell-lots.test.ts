// SPEC-0015 (PLAN-0003 §2.4): the unit tests of the Sell work — every hand-worked case of the plan's §2.6 whose file
// is `sell-lots` lives here under its exact name (a name starts with its case id: `npm run test -- sell-lots -t "H16"`).
import { describe, expect, it } from "vitest";
import { fifoInUsd, historyInUsd, saleProceedsUsd, usdRateOf } from "@/lib/multi-currency";
import type { Point } from "@/lib/observations";
import { lineFromSteps, type Lot, type Sale } from "@/lib/portfolio-math";
import { bookBrinsonPeriods, bookPeriods, brinsonLinked, contributionLinked } from "@/lib/wm/attribution";
import { realHistory } from "@/lib/wm/batch2";
import { BASIS_UNAVAILABLE, convertEntry, heldOn, landingDate, splitFactor, type TickerBasis } from "@/lib/wm/basis";
import { ADJUSTMENTS_LABEL, fifo, RETURN_LABEL, returnLabel, type MoneyLines } from "@/lib/wm/fifo";
import { bookSteps, buildBook, contributionsByYear, entryReturn, monthlyGrid, paidByYear, periodPerformance, receivedByYear, twrDaily, withdrawalsByYear, type Book } from "@/lib/wm/performance";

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

// ---------------------------------------------------------------- T18: FIFO and the five money lines (lib/wm/fifo.ts)

describe("T18 FIFO and the money lines", () => {
  /** The five figures in the order the owner reads them: cost paid, market value or proceeds, price gain,
   *  dividends and adjustments (approx.), total gain or realised. */
  const five = (l: MoneyLines | null) => (l === null ? null : [l.costPaid, l.value, l.priceGain, l.adjustments, l.totalGain].map((x) => Math.round(x * 1e9) / 1e9));
  const flowsOf = (book: Book) => periodPerformance(book, "inception").flows.map((f) => Math.round(f.amount * 1e6) / 1e6);

  // the dividend case (SPEC-0015 §5): 10 at an entered 100 on day d, raw close 100, stored adjusted close 85; today 110
  const divPts = closes([D0, D1], [85, 110]);
  const divBasis: TickerBasis = { firstDate: D0, splits: [], rawClose: { [D0]: 100, [D1]: 110 } };
  const divLot = buy("V", 10, 100, D0);
  // the split case: 10 at an entered 200, raw close 200, a 2:1 split after (stored close of day d 100); today 105
  const splitPts = closes([D0, D1], [100, 105]);
  const splitBasis: TickerBasis = { firstDate: D0, splits: [{ date: D1, ratio: 2 }], rawClose: { [D0]: 200, [D1]: 105 } };
  const splitLot = buy("S", 10, 200, D0);

  it("H03 main example: realised +48, unrealised +90, sum 138", () => {
    const main = closes([D0, D1, D2, D3], [100, 110, 111, 115]);
    const lots = [buy("M", 10, 100, D0)];
    const sales = [sell("M", 4, 112, D2)];
    const basis = { M: rawIsAdjusted(main) };
    const out = fifo({ lots, sales, local: new Map([["M", main]]), basis });
    expect(out.realised).toBe(48); // 4 × (112 − 100)
    expect(out.unrealised).toBe(90); // 6 × 115 − 6 × 100
    expect(out.realised + out.unrealised).toBe(138);
    // … equal to the book's gain since inception (H02)
    const book = buildBook(lots, new Map([["M", main]]), undefined, { sales, basis });
    expect(periodPerformance(book, "inception").gain).toBe(out.realised + out.unrealised);
    expect(out.closed).toEqual([]); // Closed positions empty
    expect(out.holdings).toHaveLength(1);
    expect(out.holdings[0]).toMatchObject({ symbol: "M", quantity: 6, latestClose: 115, complete: true });
    // raw = adjusted: the cost paid is the adjusted cost and the adjustment line is 0
    expect(five(out.holdings[0].lines)).toEqual([600, 690, 90, 0, 90]);
    expect(five(out.sales[0].lines)).toEqual([400, 448, 48, 0, 48]);
    expect(out.sales[0].matches).toEqual([{ lotId: lots[0].id, quantity: 4 }]);
  });

  it("H07 dividend case: +29.4118 %, 1000 / 1100 / +100 / +150 / +250, never +10 %", () => {
    const local = new Map([["V", divPts]]);
    // on the adjusted basis: entry 85, cost 850, internal flows −850 / +1 100, no gap on day d (not −15 %)
    expect(convertEntry({ quantity: 10, price: 100, date: D0 }, divPts, divBasis)).toMatchObject({ kind: "ok", price: 85, quantity: 10 });
    const book = buildBook([divLot], local, undefined, { sales: [], basis: { V: divBasis } });
    expect(book.inflow[0]).toBe(850);
    expect(flowsOf(book)).toEqual([-850, 1100]);
    expect(entryReturn(book)).toBe(0); // the day-d return is 0 %, not 85 / 100 − 1
    expect(entryReturn(book)).not.toBeCloseTo(-0.15, 6);
    const p = periodPerformance(book, "inception");
    expect(p.twr).toBeCloseTo(110 / 85 - 1, 12);
    expect(p.twr).toBeCloseTo(0.294118, 6); // +29.4118 %
    expect(p.gain).toBe(250);
    // as shown: cost paid 1 000, market value 1 100, price gain +100, adjustments +150, total gain +250
    const out = fifo({ lots: [divLot], sales: [], local, basis: { V: divBasis } });
    const h = out.holdings[0];
    expect(five(h.lines)).toEqual([1000, 1100, 100, 150, 250]);
    expect(five(h.lots[0].lines)).toEqual([1000, 1100, 100, 150, 250]);
    expect(h.lines!.totalReturn).toBeCloseTo(0.294118, 6);
    expect(h.lines!.totalReturn).toBeCloseTo(p.twr, 12); // one number on both tabs
    // both views reconcile: 10 × 110 − 850 = 1 100 + 150 − 1 000
    expect(h.lines!.value - 850).toBe(h.lines!.value + h.lines!.adjustments - h.lines!.costPaid);
    expect(out.unrealised).toBe(250);
    expect(returnLabel(h.lines!.totalReturn)).toBe("+29.41 % Total return, dividends reinvested");
    // the false number: a ratio taken as 1 (raw close read as the adjusted 85's own price basis) gives +10 %
    expect(h.lines!.totalReturn).not.toBeCloseTo(0.1, 3);
    const ratioOne = fifo({ lots: [divLot], sales: [], local: new Map([["V", closes([D0, D1], [100, 110])]]), basis: { V: divBasis } });
    expect(ratioOne.holdings[0].lines!.totalReturn).toBeCloseTo(0.1, 12); // what the lost dividends look like
    // and without a stored raw close there is no number at all — never ratio 1 (REQ-1516)
    const noRaw = fifo({ lots: [divLot], sales: [], local, basis: { V: { ...divBasis, rawClose: {} } } });
    expect(noRaw.holdings[0]).toMatchObject({ lines: null, complete: false, quantity: 0 });
    expect(noRaw.holdings[0].lots[0]).toMatchObject({ status: "unavailable", date: D0, lines: null });
    expect(noRaw.unavailable).toEqual([{ symbol: "V", date: D0 }]);
  });

  it("H09 sale after the split: realised +25, unrealised +75, flows −2000 / +525 / +1575", () => {
    const local = new Map([["S", splitPts]]);
    const sales = [sell("S", 5, 105, D1)];
    const out = fifo({ lots: [splitLot], sales, local, basis: { S: splitBasis } });
    const sale = out.sales[0];
    expect(sale.quantity).toBe(5);
    expect(sale.lines!.value).toBe(525); // proceeds
    expect(sale.lines!.value - sale.lines!.totalGain).toBe(500); // FIFO matched cost 5 × 100
    expect(out.realised).toBe(25);
    expect(out.holdings[0].quantity).toBe(15);
    expect(out.holdings[0].lines!.value).toBe(1575);
    expect(out.unrealised).toBe(75);
    expect(out.realised + out.unrealised).toBe(100); // the split case's total gain (H08)
    const book = buildBook([splitLot], local, undefined, { sales, basis: { S: splitBasis } });
    expect(flowsOf(book)).toEqual([-2000, 525, 1575]);
    expect(periodPerformance(book, "inception").gain).toBe(100);
  });

  it("H11 combined case: +16.6667 %, +100 / +200 / +300, never −47.5 % or −55 %", () => {
    // 10 at an entered 200 (raw 200); a 2:1 split and dividends since: the stored close of day d is 90; today 105
    const pts = closes([D0, D1], [90, 105]);
    const local = new Map([["C", pts]]);
    const basis = { C: splitBasis };
    const lot = buy("C", 10, 200, D0);
    expect(convertEntry({ quantity: 10, price: 200, date: D0 }, pts, splitBasis)).toMatchObject({ kind: "ok", price: 90, quantity: 20 });
    const out = fifo({ lots: [lot], sales: [], local, basis });
    const h = out.holdings[0];
    expect(h.quantity).toBe(20);
    // cost paid 2 000 (adjusted cost 1 800, internal), value 2 100, price gain +100, adjustments +200, total gain +300
    expect(five(h.lines)).toEqual([2000, 2100, 100, 200, 300]);
    expect(h.lines!.costPaid - h.lines!.adjustments).toBe(1800);
    expect(h.lines!.totalReturn).toBeCloseTo(105 / 90 - 1, 12);
    expect(h.lines!.totalReturn).toBeCloseTo(0.166667, 6); // +16.6667 %
    const book = buildBook([lot], local, undefined, { sales: [], basis });
    expect(entryReturn(book)).toBe(0); // the day-d return is 0 %
    expect(periodPerformance(book, "inception").twr).toBeCloseTo(h.lines!.totalReturn!, 12);
    // the false numbers: 105 / 200 − 1 (price only) and 90 / 200 − 1 (adjusted close against the entered price)
    expect(h.lines!.totalReturn).not.toBeCloseTo(-0.475, 3);
    expect(h.lines!.totalReturn).not.toBeCloseTo(-0.55, 3);
    // dropping the split factor, or the ratio, turns it red
    const noFactor = fifo({ lots: [lot], sales: [], local, basis: { C: { ...splitBasis, splits: [] } } });
    expect(five(noFactor.holdings[0].lines)).not.toEqual([2000, 2100, 100, 200, 300]);
    const noRatio = fifo({ lots: [lot], sales: [], local, basis: { C: { ...splitBasis, rawClose: { [D0]: 90, [D1]: 105 } } } });
    expect(five(noRatio.holdings[0].lines)).not.toEqual([2000, 2100, 100, 200, 300]);
  });

  it("H12 dividend case, sell 4: 400 / 440 / +40 / +60 / +100, the rest +150", () => {
    const local = new Map([["V", divPts]]);
    const sales = [sell("V", 4, 110, D1)];
    const out = fifo({ lots: [divLot], sales, local, basis: { V: divBasis } });
    // the sale: cost paid 4 × 100, proceeds 440, price gain +40, adjustment 4 / 10 × 150, realised +100
    expect(five(out.sales[0].lines)).toEqual([400, 440, 40, 60, 100]);
    expect(out.realised).toBeCloseTo(4 * (110 - 85), 9); // the same on the adjusted basis
    // the remaining 6 as the spec lists them — market value 660, cost paid 600, price gain +60, adjustment 90, total +150
    const h = out.holdings[0];
    expect(h.quantity).toBe(6);
    expect(five(h.lines)).toEqual([600, 660, 60, 90, 150]);
    expect(out.unrealised).toBeCloseTo(150, 9);
    expect(out.realised + out.unrealised).toBeCloseTo(250, 9); // the dividend case's total gain
    expect(five(h.realised)).toEqual([400, 440, 40, 60, 100]);
    const book = buildBook([divLot], local, undefined, { sales, basis: { V: divBasis } });
    expect(periodPerformance(book, "inception").gain).toBeCloseTo(out.realised + out.unrealised, 9);
  });

  it("H13 split case, sell 5 as shown: 500 / 525 / +25 / 0 / +25", () => {
    const out = fifo({ lots: [splitLot], sales: [sell("S", 5, 105, D1)], local: new Map([["S", splitPts]]), basis: { S: splitBasis } });
    // cost paid 5 / 20 × 2 000, proceeds 525, price gain +25, adjustment 0 (no dividend), realised +25
    expect(five(out.sales[0].lines)).toEqual([500, 525, 25, 0, 25]);
    expect(out.sales[0].lines!.totalReturn).toBeCloseTo(0.05, 12);
    expect(five(out.holdings[0].lines)).toEqual([1500, 1575, 75, 0, 75]);
  });

  it("FIFO takes the oldest buys first, across lots, and a position sold in full moves to Closed positions", () => {
    // A: 10 at 100, then 10 at 120; 15 sold at 130 → 10 from the first lot, 5 from the second. B is sold in full.
    const a = closes([D0, D1, D2, D3], [100, 120, 130, 140]);
    const b = closes([D0, D1, D2, D3], [50, 50, 56, 60]);
    const local = new Map([["A", a], ["B", b]]);
    const basis = { A: rawIsAdjusted(a), B: rawIsAdjusted(b) };
    // given newest first: the order of the rows must not matter, the buy date does
    const lots = [buy("A", 10, 120, D1, 1), buy("A", 10, 100, D0), buy("B", 10, 50, D0)];
    const sales = [sell("A", 15, 130, D2), sell("B", 4, 56, D2), sell("B", 6, 60, D3, 1)];
    const out = fifo({ lots, sales, local, basis });
    const saleA = out.sales.find((s) => s.sale.symbol === "A")!;
    expect(saleA.matches).toEqual([{ lotId: lots[1].id, quantity: 10 }, { lotId: lots[0].id, quantity: 5 }]);
    expect(five(saleA.lines)).toEqual([1600, 1950, 350, 0, 350]); // 10 × 100 + 5 × 120
    const holdingA = out.holdings.find((h) => h.symbol === "A")!;
    expect(holdingA.quantity).toBe(5);
    expect(holdingA.lots.map((l) => l.held)).toEqual([5, 0]);
    expect(five(holdingA.lines)).toEqual([600, 700, 100, 0, 100]);
    expect(out.holdings.map((h) => h.symbol)).toEqual(["A"]);
    expect(out.closed.map((h) => h.symbol)).toEqual(["B"]);
    expect(out.closed[0]).toMatchObject({ quantity: 0, lines: null, complete: true });
    expect(five(out.closed[0].realised)).toEqual([500, 584, 84, 0, 84]); // 4 × 6 + 6 × 10
    expect(out.sales.map((s) => s.sale.saleDate)).toEqual([D3, D2, D2]); // the Sales list, newest first
    // realised + unrealised equals the book's gain since inception
    const book = buildBook(lots, local, undefined, { sales, basis });
    expect(out.realised + out.unrealised).toBeCloseTo(periodPerformance(book, "inception").gain, 9);
    expect(out.realised).toBe(434);
    expect(out.unrealised).toBe(100);
  });

  it("a pending sale is not applied; a ticker with a sale and a lot without a raw close has no numbers at all", () => {
    const m = closes([D0, D1], [100, 110]);
    const n = closes([D0, D1], [85, 110]);
    const local = new Map([["M", m], ["N", n]]);
    const lots = [buy("M", 10, 100, D0), buy("N", 10, 100, D0)];
    const sales = [sell("M", 4, 112, FRI), sell("N", 5, 110, D1)];
    const basis = { M: rawIsAdjusted(m), N: { firstDate: D0, splits: [], rawClose: { [D1]: 110 } } };
    const out = fifo({ lots, sales, local, basis });
    expect(out.salePending).toEqual(["M"]);
    const hm = out.holdings.find((h) => h.symbol === "M")!;
    expect(hm.quantity).toBe(10); // the holding is unchanged
    expect(hm.sales[0]).toMatchObject({ status: "pending", lines: null });
    expect(hm.complete).toBe(true);
    const hn = out.holdings.find((h) => h.symbol === "N")!;
    expect(hn).toMatchObject({ quantity: 0, lines: null, realised: null, complete: false });
    expect(hn.sales[0].lines).toBeNull();
    expect(out.unavailable).toEqual([{ symbol: "N", date: D0 }]);
    expect(out.closed).toEqual([]);
    // the same entries the book leaves out: the sums still agree
    const book = buildBook(lots, local, undefined, { sales, basis });
    expect(out.realised + out.unrealised).toBeCloseTo(periodPerformance(book, "inception").gain, 9);
    // a sale larger than the buys before it (the database refuses it) gets no number and consumes nothing
    const over = fifo({ lots: [lots[0]], sales: [sell("M", 11, 110, D1)], local, basis });
    expect(over.sales[0]).toMatchObject({ status: "unmatched", lines: null, matches: [] });
    expect(over.holdings[0].quantity).toBe(10);
    expect(over.holdings[0].complete).toBe(false);
  });

  it("the label function: sign, two decimals, the fixed words; no number is a dash", () => {
    expect(RETURN_LABEL).toBe("Total return, dividends reinvested");
    expect(ADJUSTMENTS_LABEL).toBe("Dividends and adjustments (approx.)");
    expect(returnLabel(0.05)).toBe("+5.00 % Total return, dividends reinvested");
    expect(returnLabel(-0.475)).toBe("−47.50 % Total return, dividends reinvested");
    expect(returnLabel(0)).toBe("0.00 % Total return, dividends reinvested");
    expect(returnLabel(null)).toBe("—");
    expect(returnLabel(NaN)).toBe("—");
  });
});

// ---------------------------------------------------------------- T19: currency (lib/multi-currency.ts)

describe("T19 sales in another currency", () => {
  const currencyOf = (symbol: string) => (symbol === "EURO" ? "EUR" : "USD");
  /** USD per euro, each on the day it applies from. */
  const eur = (points: Point[]) => new Map([["EUR", points]]);
  /** The Analytics book of a euro share: USD closes, the conversion on the local closes, each entry at its own date's rate. */
  const usdBook = (lots: Lot[], sales: Sale[], local: Map<string, Point[]>, basis: Record<string, TickerBasis>, rates: Map<string, Point[]>) =>
    buildBook(lots, historyInUsd(local, currencyOf, rates), undefined, { sales, basis, local, usdRate: usdRateOf(currencyOf, rates) });

  it("H14 euro share sold: 1.10 → 1.44, +0.34, +20 % price, +9.09 % FX, +30.91 % USD", () => {
    // one euro share bought at 1.00 EUR when EUR/USD was 1.10, sold at 1.20 EUR when it was 1.20
    const pts = closes([D0, D1], [1.0, 1.2]);
    const local = new Map([["EURO", pts]]);
    const rates = eur([{ date: D0, value: 1.1 }, { date: D1, value: 1.2 }]);
    const lots = [buy("EURO", 1, 1.0, D0)];
    const sales = [sell("EURO", 1, 1.2, D1)];
    const basis = { EURO: rawIsAdjusted(pts) };
    const out = fifoInUsd(lots, sales, local, basis, currencyOf, rates, D1);
    const sale = out.sales[0];
    expect(sale.status).toBe("ok");
    expect(sale.lines!.costPaid).toBeCloseTo(1.1, 12); // cost at the buy date's rate
    expect(sale.lines!.value).toBeCloseTo(1.44, 12); // proceeds at the sale date's rate
    expect(sale.lines!.totalGain).toBeCloseTo(0.34, 12); // realised
    expect(out.realised).toBeCloseTo(0.34, 12);
    expect(sale.localReturn).toBeCloseTo(0.2, 12); // price +20 %
    expect(sale.fxReturn).toBeCloseTo(1.2 / 1.1 - 1, 12);
    expect(sale.fxReturn).toBeCloseTo(0.0909, 4); // FX +9.09 %
    expect(sale.usdReturn).toBeCloseTo(1.44 / 1.1 - 1, 12);
    expect(sale.usdReturn).toBeCloseTo(0.3091, 4); // USD +30.91 %
    expect((1 + sale.localReturn!) * (1 + sale.fxReturn!) - 1).toBeCloseTo(sale.usdReturn!, 12); // 1.20 × 1.0909 − 1
    expect(saleProceedsUsd(sales[0], currencyOf, rates)).toBeCloseTo(1.44, 12);
    expect(out.closed.map((h) => h.symbol)).toEqual(["EURO"]);
    // Analytics: money put in at the buy date's rate, taken out at the sale date's — the same gain
    const p = periodPerformance(usdBook(lots, sales, local, basis, rates), "inception");
    expect(p.flows.map((f) => Math.round(f.amount * 1e9) / 1e9)).toEqual([-1.1, 1.44, 0]);
    expect(p.gain).toBeCloseTo(0.34, 12);
  });

  it("H15 euro share held: unrealised 0.15 on both tabs", () => {
    // bought at 1.00 EUR at 1.10; still held, the price unchanged, today's rate 1.25
    const pts = closes([D0, D1], [1.0, 1.0]);
    const local = new Map([["EURO", pts]]);
    const rates = eur([{ date: D0, value: 1.1 }, { date: D1, value: 1.25 }]);
    const lots = [buy("EURO", 1, 1.0, D0)];
    const basis = { EURO: rawIsAdjusted(pts) };
    // Portfolios: cost at the buy date's rate, the value at today's
    const out = fifoInUsd(lots, [], local, basis, currencyOf, rates, D1);
    expect(out.unrealised).toBeCloseTo(0.15, 12); // 1.25 − 1.10
    expect(out.holdings[0].lines).toMatchObject({ costPaid: 1.1, value: 1.25 });
    expect(out.holdings[0].localReturn).toBeCloseTo(0, 12);
    expect(out.holdings[0].fxReturn).toBeCloseTo(1.25 / 1.1 - 1, 12);
    // Analytics: the gain since inception of the book is the same figure
    const p = periodPerformance(usdBook(lots, [], local, basis, rates), "inception");
    expect(p.gain).toBeCloseTo(0.15, 12);
    expect(p.gain).toBeCloseTo(out.realised + out.unrealised, 12);
  });

  it("a day without a published rate uses the rate in force", () => {
    // rates applying from Monday and from Thursday; the sale is on Wednesday: Monday's 1.10 is in force
    const pts = closes([D0, D1, D2, D3], [1.0, 1.0, 1.2, 1.2]);
    const local = new Map([["EURO", pts]]);
    const rates = eur([{ date: D0, value: 1.1 }, { date: D3, value: 1.3 }]);
    const sale = sell("EURO", 1, 1.2, D2);
    expect(saleProceedsUsd(sale, currencyOf, rates)).toBeCloseTo(1.2 * 1.1, 12);
    const out = fifoInUsd([buy("EURO", 1, 1.0, D0)], [sale], local, { EURO: rawIsAdjusted(pts) }, currencyOf, rates, D3);
    expect(out.sales[0].lines!.value).toBeCloseTo(1.32, 12);
    expect(out.sales[0].fxReturn).toBeCloseTo(0, 12); // the same rate on both dates
    expect(usdRateOf(currencyOf, rates)("EURO", "2026-06-07")).toBe(1.3); // a Sunday keeps Thursday's rate
    expect(usdRateOf(currencyOf, rates)("USDSHARE", "1999-01-01")).toBe(1); // a USD ticker needs none
  });

  it("a date before the first stored rate is refused: no USD value, never a guess", () => {
    const pts = closes([D0, D1, D2], [1.0, 1.1, 1.2]);
    const local = new Map([["EURO", pts]]);
    const basis = { EURO: rawIsAdjusted(pts) };
    // the first rate applies from Wednesday; the buy and the sale are before it
    const rates = eur([{ date: D2, value: 1.2 }]);
    const lots = [buy("EURO", 1, 1.0, D0)];
    const sales = [sell("EURO", 1, 1.1, D1)];
    expect(saleProceedsUsd(sales[0], currencyOf, rates)).toBeNull();
    expect(saleProceedsUsd(sales[0], currencyOf, new Map())).toBeNull(); // a currency with no stored rate at all
    const out = fifoInUsd(lots, sales, local, basis, currencyOf, rates, D2);
    expect(out.noRate).toEqual(["EURO"]);
    expect(out.sales[0]).toMatchObject({ status: "no rate", lines: null, usdReturn: null });
    expect(out.holdings[0]).toMatchObject({ lines: null, complete: false });
    expect(out.realised + out.unrealised).toBe(0);
    // the book leaves the ticker out the same way
    const book = usdBook(lots, sales, local, basis, rates);
    expect(book.noRate).toEqual(["EURO"]);
    expect(book.dates).toEqual([]);
  });
});

// ---------------------------------------------------------------- T20: contributions and Brinson (lib/wm/attribution.ts)

describe("T20 contributions and Brinson with sales", () => {
  const sum = (xs: readonly number[]) => xs.reduce((a, x) => a + x, 0);
  /** One period's contribution of a key: weight × return (0 when the key has no weight that day). */
  const part = (p: { w: Map<string, number>; r: Map<string, number> }, key: string) => (p.w.get(key) ?? 0) * (p.r.get(key) ?? 0);

  // SPEC-0015 §5, the full sale with two holdings: A 10 at 100, B 10 at 50 (its close stays 50);
  // A closes 100 / 110 / 111 / 115 and is sold in full at 112 on day 2
  const a = closes([D0, D1, D2, D3], [100, 110, 111, 115]);
  const b = closes([D0, D1, D2, D3], [50, 50, 50, 50]);
  const history = new Map([["A", a], ["B", b]]);
  const lots = [buy("A", 10, 100, D0), buy("B", 10, 50, D0)];
  const sales = [sell("A", 10, 112, D2)];
  const basis = { A: rawIsAdjusted(a), B: rawIsAdjusted(b) };
  const classOf = (s: string) => (s === "A" ? "Equity" : "Bonds");
  // a benchmark of 60 % equity and 40 % bonds with ETF closes of its own
  const benchWeights = new Map([["Equity", 0.6], ["Bonds", 0.4]]);
  const etfByClass = new Map([["Equity", closes([D0, D1, D2, D3], [200, 206, 204, 210])], ["Bonds", closes([D0, D1, D2, D3], [80, 80.4, 80.2, 80.6])]]);

  it("H06 full sale: TWR +8.0 %, A contributes nothing after its sale, Brinson adds up", () => {
    const book = buildBook(lots, history, undefined, { sales, basis });
    expect(book.value).toEqual([1500, 1600, 500, 500]);
    expect(book.flow).toEqual([1500, 0, -1120, 0]); // F = −1 120 on day 2
    const r = twrDaily(book.value, book.flow, book.outflow);
    expect(r[0]).toBeCloseTo(0.066667, 6); // +6.6667 %
    expect(r[1]).toBeCloseTo(0.0125, 12); // (500 + 1 120) / 1 600 − 1 = +1.25 %
    expect(r[2]).toBe(0);
    expect(twrOf(book)).toBeCloseTo(0.08, 12); // +8.0 %
    // per-key flows are signed, and a key sold in full keeps its flows and the value 0 (REQ-1511 item 6)
    expect(book.parts.get("A")).toEqual({ value: [1000, 1100, 0, 0], flow: [1000, 0, -1120, 0], inflow: [1000, 0, 0, 0], outflow: [0, 0, 1120, 0] });
    // A's daily contributions: (1 000 / 1 500) × 10 % = 6.6667 %; (1 100 / 1 600) × (1 120 / 1 100 − 1) = 1.25 % — the
    // sale's own gap between 112 and the close 111 counts on the sale date; day 3: 0, not held. B: 0 throughout.
    const periods = bookPeriods(book);
    expect(periods).toHaveLength(3);
    expect(part(periods[0], "A")).toBeCloseTo(0.066667, 6);
    expect(part(periods[0], "A")).toBeCloseTo((1000 / 1500) * 0.1, 12);
    expect(part(periods[1], "A")).toBeCloseTo(0.0125, 12);
    expect(periods[1].r.get("A")).toBeCloseTo(1120 / 1100 - 1, 12);
    expect(part(periods[2], "A")).toBe(0);
    expect(periods[2].w.has("A")).toBe(false); // weights from the remaining holdings only
    expect(periods[2].w.get("B")).toBe(1);
    expect(periods.map((p) => part(p, "B"))).toEqual([0, 0, 0]);
    // linked (Cariño), the contributions add up to the TWR
    const linked = contributionLinked(periods);
    expect(linked.total).toBeCloseTo(0.08, 12);
    expect(Math.abs(linked.residual)).toBeLessThan(1e-9);
    expect(linked.rows.find((x) => x.key === "A")!.contribution).toBeCloseTo(0.08, 9);
    expect(linked.rows.find((x) => x.key === "B")!.contribution).toBe(0);
    // MWR flows −1 500 / +1 120 / +500
    const p = periodPerformance(book, "inception");
    expect(p.flows.map((f) => f.amount)).toEqual([-1500, 1120, 500]);
    // realised +120 (10 × (112 − 100)); A leaves Holdings and is under Closed positions
    const out = fifo({ lots, sales, local: history, basis });
    expect(out.realised).toBe(120);
    expect(out.holdings.map((h) => h.symbol)).toEqual(["B"]);
    expect(out.closed.map((h) => h.symbol)).toEqual(["A"]);
    expect(out.closed[0].realised!.totalGain).toBe(120);
    expect(out.realised + out.unrealised).toBe(p.gain);
    // Brinson by class: the effects add up to the active return, residual 0 (to 1e-9)
    const byClass = buildBook(lots, history, classOf, { sales, basis });
    const brinson = brinsonLinked(bookBrinsonPeriods(byClass, benchWeights, etfByClass, D0).periods);
    expect(brinson.periods).toBe(3);
    expect(brinson.portfolio).toBeCloseTo(0.08, 12);
    expect(brinson.active).toBeCloseTo(brinson.portfolio - brinson.benchmark, 15);
    expect(Math.abs(brinson.residual)).toBeLessThan(1e-9);
    expect(sum(brinson.rows.map((x) => x.total))).toBeCloseTo(brinson.active, 9);
    expect(brinson.benchmark).not.toBe(0); // a real comparison, not 0 = 0
    // the whole thing through the page's function
    const h = realHistory({ lots, history, classOf, etfByClass, benchWeights, window: "5Y", sell: { sales, basis } });
    expect(h.kind).toBe("ok");
    if (h.kind !== "ok") return;
    expect(h.contribution.total).toBeCloseTo(0.08, 12);
    expect(h.brinsonTwr).toBeCloseTo(0.08, 12);
    expect(Math.abs(h.brinson!.residual)).toBeLessThan(1e-9);
  });

  it("the entry day's gap is a contribution: a first lot entered at 98 against a close of 100 (REQ-1508 a)", () => {
    // example A with a second holding entered at its close: M 10 at 98 (close 100 → 102), N 10 at 50 (close 50 → 50)
    const m = closes([D0, D1], [100, 102]);
    const n = closes([D0, D1], [50, 50]);
    const hist = new Map([["M", m], ["N", n]]);
    const sellInput = { sales: [], basis: { M: rawIsAdjusted(m), N: rawIsAdjusted(n) } };
    const two = [buy("M", 10, 98, D0), buy("N", 10, 50, D0)];
    const book = buildBook(two, hist, undefined, sellInput);
    const periods = bookPeriods(book);
    expect(periods).toHaveLength(2); // day 0 itself, then day 1
    // day 0: M's weight is its share of the money put in, its return the gap 1 000 / 980 − 1
    expect(periods[0].w.get("M")).toBeCloseTo(980 / 1480, 12);
    expect(periods[0].r.get("M")).toBeCloseTo(1000 / 980 - 1, 12);
    expect(part(periods[0], "N")).toBe(0);
    expect(sum([...periods[0].w.keys()].map((k) => part(periods[0], k)))).toBeCloseTo(entryReturn(book), 12);
    const linked = contributionLinked(periods);
    expect(linked.total).toBeCloseTo(periodPerformance(book, "inception").twr, 12); // 1 520 / 1 480 − 1
    expect(linked.total).toBeCloseTo(1520 / 1480 - 1, 12);
    expect(Math.abs(linked.residual)).toBeLessThan(1e-9);
    // a window that starts after the first day does not count it: the value then is the start
    expect(bookPeriods(book, 1)).toHaveLength(0);
    // Brinson from the first day: the gap is the portfolio's, the benchmark enters at its close
    const classes = (s: string) => (s === "M" ? "Equity" : "Bonds");
    const etfs = new Map([["Equity", closes([D0, D1], [200, 206])], ["Bonds", closes([D0, D1], [80, 80.4])]]);
    const brinson = brinsonLinked(bookBrinsonPeriods(buildBook(two, hist, classes, sellInput), benchWeights, etfs, D0).periods);
    expect(brinson.periods).toBe(2);
    expect(brinson.portfolio).toBeCloseTo(1520 / 1480 - 1, 12);
    expect(brinson.benchmark).toBeCloseTo(0.6 * 0.03 + 0.4 * 0.005, 12);
    expect(Math.abs(brinson.residual)).toBeLessThan(1e-9);
    // every lot entered at its close: no day-0 period, the periods of before SPEC-0015
    const atClose = buildBook([buy("M", 10, 100, D0), buy("N", 10, 50, D0)], hist, undefined, sellInput);
    expect(bookPeriods(atClose)).toHaveLength(1);
    expect(bookPeriods(buildBook(two, hist))).toHaveLength(1);
  });

  it("a later lot of a holding not held the day before: its gap counts on its entry day (REQ-1508 b)", () => {
    // M held from day 0; N bought on day 1 at 49 against a close of 50 — its own gain of 10 lands in that day's return
    const m = closes([D0, D1, D2], [100, 100, 100]);
    const n = closes([D0, D1, D2], [50, 50, 55]);
    const hist = new Map([["M", m], ["N", n]]);
    const book = buildBook([buy("M", 10, 100, D0), buy("N", 10, 49, D1)], hist, undefined, { sales: [], basis: { M: rawIsAdjusted(m), N: rawIsAdjusted(n) } });
    const r = twrDaily(book.value, book.flow, book.outflow);
    expect(r[0]).toBeCloseTo(10 / 1000, 12); // (1 500 − 490) / 1 000 − 1
    const periods = bookPeriods(book);
    expect(part(periods[0], "N")).toBeCloseTo(0.01, 12); // counts F (490), not V (500)
    expect(part(periods[0], "M")).toBe(0);
    expect(part(periods[1], "N")).toBeCloseTo(50 / 1500, 12);
    const linked = contributionLinked(periods);
    expect(linked.total).toBeCloseTo(r.reduce((g, x) => g * (1 + x), 1) - 1, 12);
    expect(Math.abs(linked.residual)).toBeLessThan(1e-9);
    expect(linked.rows.find((x) => x.key === "M")!.contribution).toBe(0);
  });

  it("sold in full and bought again: the day after nothing was held starts from the money put in", () => {
    const pts = closes([D0, D1, D2, D3], [100, 110, 100, 105]);
    const book = buildBook([buy("M", 10, 100, D0), buy("M", 10, 98, D2, 1)], new Map([["M", pts]]), undefined, { sales: [sell("M", 10, 110, D1)], basis: { M: rawIsAdjusted(pts) } });
    const periods = bookPeriods(book);
    expect(periods).toHaveLength(3);
    expect(periods[1].r.get("M")).toBeCloseTo(1000 / 980 - 1, 12); // V / F − 1 on the re-entry day
    expect(contributionLinked(periods).total).toBeCloseTo(twrOf(book), 12);
  });
});

// ---------------------------------------------------------------- T23: what the pages read from the book with sales

describe("T23 the monthly grid, the year returns and the chart line count the entry day", () => {
  const noBench = { classOf: () => "eq", etfByClass: new Map<string, Point[]>(), benchWeights: new Map([["eq", 1]]), window: "5Y" as const };

  it("example A: the first month and the first year are +4.0816 %, the TWR since inception — not +2.0000 %", () => {
    // 10 shares entered at 98; the day's close is 100, the next day's 102 (spec §5 example A, H04)
    const pts = closes([D0, D1], [100, 102]);
    const h = realHistory({ lots: [buy("M", 10, 98, D0)], history: new Map([["M", pts]]), ...noBench, sell: { sales: [], basis: { M: rawIsAdjusted(pts) } } });
    expect(h.kind).toBe("ok");
    if (h.kind !== "ok") return;
    const inception = h.periods.find((p) => p.period === "inception")!;
    expect(inception.twr).toBeCloseTo(0.040816, 6);
    expect(h.years).toHaveLength(1);
    expect(h.years[0].ret).toBeCloseTo(0.040816, 6); // 1 020 / 980 − 1
    expect(h.years[0].ret).toBeCloseTo(inception.twr, 12);
    expect(h.months).toHaveLength(1);
    expect(h.months[0]).toMatchObject({ year: 2026, month: 6, partial: true });
    expect(h.months[0].ret).toBeCloseTo(0.040816, 6);
    expect(h.months[0].ret).not.toBeCloseTo(0.02, 4); // the daily returns alone: 102 / 100 − 1
  });

  it("an entry day at a month's end gets its own cell, and the months still chain to the TWR", () => {
    const pts = closes(["2026-05-29", "2026-06-01", "2026-06-02"], [100, 102, 103]);
    const h = realHistory({ lots: [buy("M", 10, 98, "2026-05-29")], history: new Map([["M", pts]]), ...noBench, sell: { sales: [], basis: { M: rawIsAdjusted(pts) } } });
    if (h.kind !== "ok") throw new Error("no history");
    expect(h.months.map((c) => [c.year, c.month])).toEqual([[2026, 5], [2026, 6]]);
    expect(h.months[0].ret).toBeCloseTo(100 / 98 - 1, 12);
    expect(h.months[0].partial).toBe(true);
    expect(h.months.reduce((g, c) => g * (1 + c.ret), 1) - 1).toBeCloseTo(h.periods.find((p) => p.period === "inception")!.twr, 12);
    expect(h.years[0].ret).toBeCloseTo(1030 / 980 - 1, 12);
  });

  it("a book with no entered-price gap gives exactly the old grid", () => {
    const m = closes(["2026-05-28", "2026-05-29", "2026-06-01", "2026-06-02"], [100, 101, 103, 102]);
    const lots = [buy("M", 10, 100, "2026-05-28")];
    const history = new Map([["M", m]]);
    const before = realHistory({ lots, history, ...noBench });
    const now = realHistory({ lots, history, ...noBench, sell: { sales: [], basis: { M: rawIsAdjusted(m) } } });
    if (before.kind !== "ok" || now.kind !== "ok") throw new Error("no history");
    expect(now.months).toEqual(before.months);
    expect(now.years).toEqual(before.years);
    expect(before.months).toEqual(monthlyGrid(m.map((p) => p.date), [101 / 100 - 1, 103 / 101 - 1, 102 / 103 - 1]));
  });

  it("the performance table's money is what was paid and received, the adjustment its own line (REQ-1517)", () => {
    // the dividend case (H07): 10 entered at 100 on a day with raw close 100 and adjusted close 85; the latest close 110
    const div = closes([D0, D1], [85, 110]);
    const divBook = buildBook([buy("V", 10, 100, D0)], new Map([["V", div]]), undefined, { sales: [], basis: { V: { firstDate: D0, splits: [], rawClose: { [D0]: 100, [D1]: 110 } } } });
    expect(divBook.inflow).toEqual([850, 0]); // the basis the returns use
    expect(divBook.paid).toEqual([1000, 0]); // what the owner paid
    const p = periodPerformance(divBook, "inception");
    expect(p.paid.start).toBe(1000);
    expect(p.paid.putIn).toBe(0);
    expect(p.paid.priceGain).toBeCloseTo(100, 9);
    expect(p.paid.adjustments).toBeCloseTo(150, 9);
    expect(p.paid.priceGain + p.paid.adjustments).toBeCloseTo(p.gain, 9); // +250, the total gain
    expect(p.twr).toBeCloseTo(0.294118, 6);
    expect(paidByYear(divBook)).toEqual([{ year: "2026", amount: 1000 }]);
    // the main example (H02): paid 1 000, received 448, price gain 138, nothing adjusted
    const main = closes([D0, D1, D2, D3], [100, 110, 111, 115]);
    const book = buildBook([buy("M", 10, 100, D0), buy("M", 5, 104, D3, 1)], new Map([["M", main]]), undefined, { sales: [sell("M", 4, 112, D2)], basis: { M: rawIsAdjusted(main) } });
    const q = periodPerformance(book, "inception");
    expect(q.paid).toMatchObject({ start: 1000, putIn: 520, takenOut: 448 });
    expect(q.paid.priceGain).toBeCloseTo(q.gain, 9);
    expect(q.paid.adjustments).toBeCloseTo(0, 9);
    expect(receivedByYear(book)).toEqual([{ year: "2026", amount: 448 }]);
    // a book without a SellInput: paid is the money put in at the closes, as before
    const old = buildBook([buy("M", 10, 100, D0)], new Map([["M", main]]));
    expect(old.paid).toEqual(old.inflow);
    expect(old.received).toEqual([0, 0, 0, 0]);
  });

  it("the chart line: 100 is the money put in, so its last point is the TWR since inception; a later start begins at 100", () => {
    // the main example (H01): values 1 000 / 1 100 / 666 / 690, TWR +15.414 %
    const main = closes([D0, D1, D2, D3], [100, 110, 111, 115]);
    const book = buildBook([buy("M", 10, 100, D0)], new Map([["M", main]]), undefined, { sales: [sell("M", 4, 112, D2)], basis: { M: rawIsAdjusted(main) } });
    const steps = bookSteps(book);
    expect(steps.map((s) => s.date)).toEqual([D0, D1, D2, D3]);
    const line = lineFromSteps(steps, "2026-01-01");
    expect(line[0]).toEqual({ date: D0, value: 100 });
    expect(line.at(-1)!.value / 100 - 1).toBeCloseTo(0.15414, 5);
    expect(line.at(-1)!.value / 100 - 1).toBeCloseTo(periodPerformance(book, "inception").twr, 12);
    // the sale does not move the line: without it the line would fall with the value (666 / 1 100)
    expect(line[2].value).toBeCloseTo(110 * (1 + 0.012727), 3);
    // a period that starts later: 100 at its first day, the entry day's return is not in it
    expect(lineFromSteps(steps, D1).map((p) => p.date)).toEqual([D1, D2, D3]);
    expect(lineFromSteps(steps, D1)[0].value).toBe(100);
    // example A: the first point carries the entry day's gain
    const a = closes([D0, D1], [100, 102]);
    const bookA = buildBook([buy("M", 10, 98, D0)], new Map([["M", a]]), undefined, { sales: [], basis: { M: rawIsAdjusted(a) } });
    const lineA = lineFromSteps(bookSteps(bookA), D0);
    expect(lineA[0].value).toBeCloseTo(100 * (1000 / 980), 9);
    expect(lineA[1].value / 100 - 1).toBeCloseTo(0.040816, 6);
    expect(lineFromSteps([], D0)).toEqual([]);
  });
});
