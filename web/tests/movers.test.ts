// SPEC-0023 AC-2313, AC-2314 — the watchlist's movers: the biggest rise and fall from stored closes, a stale ticker left
// out, and the narrow rule for "a headline about this company".
import { describe, expect, it } from "vitest";
import { biggestMoves, headlineFor, namesCompany, type Watched } from "@/lib/movers";

const NOW = new Date("2026-12-24T15:00:00Z"); // a Thursday
const w = (symbol: string, before: number, last: number, date = "2026-12-23", extra: Partial<Watched> = {}): Watched => ({
  symbol, name: `${symbol} Name`, staleAfter: 2, fundFamily: null,
  points: [{ date: "2026-12-01", value: before }, { date, value: last }], ...extra,
});
const syms = (list: Watched[]) => { const m = biggestMoves(list, NOW); return [m.up?.symbol ?? null, m.down?.symbol ?? null]; };

describe("the biggest rise and fall", () => {
  it("are taken by percent, not by money", () => {
    const m = biggestMoves([w("A", 100, 101), w("B", 10, 11), w("C", 100, 95), w("D", 10, 9)], NOW);
    expect(m.up).toMatchObject({ symbol: "B", pct: 10, close: 11, date: "2026-12-23" });
    expect(m.down).toMatchObject({ symbol: "D", pct: -10, close: 9 });
  });
  it("none positive, none negative, none moved", () => {
    expect(syms([w("A", 100, 99), w("B", 100, 98)])).toEqual([null, "B"]);
    expect(syms([w("A", 100, 101), w("B", 100, 102)])).toEqual(["B", null]);
    expect(syms([w("A", 100, 100)])).toEqual([null, null]);
  });
  it("one ticker, no ticker", () => {
    expect(syms([w("A", 100, 101)])).toEqual(["A", null]);
    expect(syms([])).toEqual([null, null]);
  });
  it("a ticker whose latest close is stale takes no part, nor one with a single close", () => {
    expect(syms([w("OLD", 10, 20, "2026-12-11"), w("A", 100, 101)])).toEqual(["A", null]);
    expect(syms([w("NEW", 1, 2, "2026-12-23", { points: [{ date: "2026-12-23", value: 2 }] })])).toEqual([null, null]);
  });
});

describe("a title names the company", () => {
  const ms = { symbol: "MSFT", name: "Microsoft Corporation", fundFamily: null };
  it("by its short name, whole words, case ignored", () => {
    expect(namesCompany("MICROSOFT raises its dividend", ms)).toBe(true);
    expect(namesCompany("Microsoft's cloud grows", ms)).toBe(true);
    expect(namesCompany("Microsoftware is not a company", ms)).toBe(false);
  });
  it("a look-alike name does not match", () => {
    expect(namesCompany("Lion Electric cuts jobs", { symbol: "BGEO.L", name: "Lion Finance Group PLC", fundFamily: null })).toBe(false);
    expect(namesCompany("Lion Finance reports record profit", { symbol: "BGEO.L", name: "Lion Finance Group PLC", fundFamily: null })).toBe(true);
  });
  it("by its ticker in brackets, after a dollar sign, after an exchange's name", () => {
    for (const t of ["Cloud firm (MSFT) gains", "Why $MSFT fell", "Deal closes (NASDAQ: MSFT)", "NYSE:MSFT slips"]) expect(namesCompany(t, ms), t).toBe(true);
    for (const t of ["MSFT gains", "Cloud firm (msft) gains", "$MSFTX fell", "(MSFTX) gains", "ratio: MSFT"]) expect(namesCompany(t, ms), t).toBe(false);
    expect(namesCompany("Bank rallies (BGEO)", { symbol: "BGEO.L", name: null, fundFamily: null })).toBe(true); // without the exchange ending
  });
  it.each([["ON", "ON Semiconductor Corporation"], ["ALL", "The Allstate Corporation"], ["IT", "Gartner, Inc."]])("an ordinary word standing bare is not the ticker %s", (symbol, name) => {
    const c = { symbol, name, fundFamily: null };
    for (const t of ["Bets on rates, all in: is it over?", "ALL EYES ON THE FED AS IT MEETS"]) expect(namesCompany(t, c), t).toBe(false);
    expect(namesCompany(`Shares jump (${symbol})`, c)).toBe(true);
  });
  it("a registry name that is only the ticker is no name", () => {
    expect(namesCompany("All eyes on the Fed", { symbol: "ALL", name: "ALL", fundFamily: null })).toBe(false);
  });
  it("the fund issuer alone never matches", () => {
    expect(namesCompany("Vanguard cuts its fees", { symbol: "VOO", name: "Vanguard S&P 500 ETF", fundFamily: "Vanguard" })).toBe(false);
    expect(namesCompany("Vanguard cuts its fees", { symbol: "VOO", name: "Vanguard", fundFamily: "Vanguard" })).toBe(false);
  });
});

describe("the headline under a mover", () => {
  const c = { symbol: "MSFT", name: "Microsoft Corporation", fundFamily: null };
  const item = (title: string, published_at: string) => ({ title, published_at, link: `https://example.test/${published_at}`, publisher: "Wire" });
  it("is the newest of the last three days that names it, whatever the order given", () => {
    const items = [item("Microsoft old", "2026-12-22T10:00:00Z"), item("Microsoft new", "2026-12-24T10:00:00Z"), item("Oil slips", "2026-12-24T14:00:00Z")];
    expect(headlineFor(c, items, NOW)?.title).toBe("Microsoft new");
  });
  it("is none when the only one is older than three days, or none names it", () => {
    expect(headlineFor(c, [item("Microsoft old", "2026-12-21T14:59:00Z")], NOW)).toBeNull();
    expect(headlineFor(c, [item("Oil slips", "2026-12-24T14:00:00Z")], NOW)).toBeNull();
  });
});
