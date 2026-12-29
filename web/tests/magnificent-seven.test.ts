// The owner's order of 2026-12-28, "Magnificent 7" on Today (in place of SPEC-0023 REQ-2306): the seven companies, their
// order, the card's day, the average with its count, and the edge between an older close and a stale one.
import { describe, expect, it } from "vitest";
import { SEVEN, SEVEN_WINDOW_DAYS, sevenCard } from "@/lib/magnificent-seven";
import type { Point } from "@/lib/observations";

const NOW = new Date("2026-12-24T15:00:00Z"); // a Thursday; the last close is Wednesday's
const DAY = "2026-12-23";
type Stored = { points: Point[]; staleAfter: number };
/** Two closes: 100 on the day before `date`, then 100 plus the change in percent. */
const moved = (pct: number, date = DAY): Stored => ({
  staleAfter: 2,
  points: [{ date: new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10), value: 100 }, { date, value: 100 + pct }],
});
const ALL = { AAPL: moved(1), MSFT: moved(-2), GOOGL: moved(3), AMZN: moved(0), META: moved(-0.5), NVDA: moved(5), TSLA: moved(-4) };
const card = (change: Record<string, Stored | null> = {}, now = NOW) =>
  sevenCard(new Map(Object.entries({ ...ALL, ...change }).filter((e): e is [string, Stored] => e[1] !== null)), now)!;
const order = (c: ReturnType<typeof card>) => c.rows.map((r) => r.symbol);
const rowOf = (c: ReturnType<typeof card>, symbol: string) => c.rows.find((r) => r.symbol === symbol)!;

describe("the seven rows", () => {
  it("are the seven of the order, by their short names, whatever else is stored", () => {
    expect(SEVEN.map((s) => `${s.name} ${s.symbol}`)).toEqual(["Apple AAPL", "Microsoft MSFT", "Alphabet GOOGL", "Amazon AMZN", "Meta META", "Nvidia NVDA", "Tesla TSLA"]);
    expect(order(card({ JNJ: moved(50) })).sort()).toEqual(SEVEN.map((s) => s.symbol).sort());
  });
  it("stand by the day's change, the biggest rise on top", () => {
    expect(order(card())).toEqual(["NVDA", "GOOGL", "AAPL", "AMZN", "META", "MSFT", "TSLA"]);
    expect(rowOf(card(), "NVDA")).toMatchObject({ close: 105, pct: 5, date: DAY, state: "current" });
  });
  it("equal changes keep the order's own list; rows without a change come last, in that list's order", () => {
    expect(order(card({ TSLA: moved(1), NVDA: null, AAPL: null }))).toEqual(["GOOGL", "TSLA", "AMZN", "META", "MSFT", "AAPL", "NVDA"]);
  });
  it("carry a line of the last month, up to the last close, and no older day", () => {
    const points = ["2026-11-10", "2026-11-21", "2026-11-22", "2026-12-10", "2026-12-22", DAY].map((date, i) => ({ date, value: 100 + i }));
    expect(rowOf(card({ AAPL: { points, staleAfter: 2 } }), "AAPL").line.map((p) => p.date)).toEqual(["2026-11-22", "2026-12-10", "2026-12-22", DAY]);
    expect(SEVEN_WINDOW_DAYS).toBeGreaterThan(31 + 7);
  });
});

describe("the day of the card and the average", () => {
  it("are the newest close among the seven and the mean of the seven changes", () => {
    const c = card();
    expect(c.day).toBe(DAY);
    expect(c.counted).toBe(7);
    expect(c.average).toBeCloseTo((1 - 2 + 3 + 0 - 0.5 + 5 - 4) / 7, 10);
  });
  it("an older close says its day, does not count, and stands under the day's changes however much it moved", () => {
    const c = card({ TSLA: moved(40, "2026-12-22") });
    expect(c.day).toBe(DAY);
    expect(rowOf(c, "TSLA")).toMatchObject({ state: "older", date: "2026-12-22", close: 140, pct: 40 });
    expect(c.counted).toBe(6);
    expect(c.average).toBeCloseTo((1 - 2 + 3 + 0 - 0.5 + 5) / 6, 10);
    expect(order(c).at(-1)).toBe("TSLA");
  });
  it("one with a single close has a price and no change, and does not count", () => {
    const c = card({ META: { staleAfter: 2, points: [{ date: DAY, value: 600 }] } });
    expect(rowOf(c, "META")).toMatchObject({ close: 600, pct: null, state: "current" });
    expect(c.counted).toBe(6);
    expect(order(c).at(-1)).toBe("META");
  });
});

describe("no price is shown as today's when it is not", () => {
  it("the edge is the registry's rule: two business days behind is older, three is no price", () => {
    // Thursday 24 December; Monday's close misses Tuesday and Wednesday, Friday's misses Monday too
    expect(rowOf(card({ AAPL: moved(1, "2026-12-21") }), "AAPL")).toMatchObject({ state: "older", close: 101 });
    expect(rowOf(card({ AAPL: moved(1, "2026-12-18") }), "AAPL")).toEqual({ symbol: "AAPL", name: "Apple", state: "none", close: null, pct: null, date: "2026-12-18", line: [] });
    // the same close with a longer limit in the registry is still in date
    expect(rowOf(card({ AAPL: { ...moved(1, "2026-12-18"), staleAfter: 3 } }), "AAPL").state).toBe("older");
  });
  it("a company with nothing stored keeps its row, without a price or a day", () => {
    const c = card({ NVDA: null });
    expect(rowOf(c, "NVDA")).toEqual({ symbol: "NVDA", name: "Nvidia", state: "none", close: null, pct: null, date: null, line: [] });
    expect(c.rows).toHaveLength(7);
    expect(c.counted).toBe(6);
  });
  it("all stale: no day and no average, seven rows without a price", () => {
    const c = card({}, new Date("2027-01-20T15:00:00Z"));
    expect(c).toMatchObject({ day: null, average: null, counted: 0 });
    expect(c.rows.map((r) => r.close)).toEqual(Array(7).fill(null));
  });
  it("nothing of the seven stored for this reader: no card", () => {
    expect(sevenCard(new Map(), NOW)).toBeNull();
    expect(sevenCard(new Map([["JNJ", moved(1)]]), NOW)).toBeNull();
  });
});
