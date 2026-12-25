// SPEC-0023 AC-2305, AC-2306 — the lari cards: the rate in force today (the last "applies from" date on or before
// today in Tbilisi), the change against the rate before it in words, never by colour, and the line of the past year.
import { describe, expect, it } from "vitest";
import { lariCard, LARI_CARDS } from "@/lib/lari";

const p = (date: string, value: number) => ({ date, value });

describe("the lari cards", () => {
  it("are the dollar, the euro and the pound, in this order", () => {
    expect(LARI_CARDS.map((c) => [c.id, c.name])).toEqual([["NBGGELUSD", "US dollar"], ["NBGGELEUR", "Euro"], ["NBGGELGBP", "Pound"]]);
  });
  it("the rate in force: tomorrow's rate, already published, is not today's", () => {
    const card = lariCard([p("2026-12-23", 2.7), p("2026-12-24", 2.71), p("2026-12-25", 2.72)], "2026-12-24")!;
    expect(card.rate).toBe("2.7100");
    expect(card.date).toBe("2026-12-24");
    expect(card.line.at(-1)!.date).toBe("2026-12-24");
  });
  it("on a day without a row of its own the last rate still applies", () => {
    expect(lariCard([p("2026-12-19", 2.7), p("2026-12-22", 2.69)], "2026-12-25")!.date).toBe("2026-12-22");
  });
  it("fewer lari per unit than before: the lari is stronger", () => {
    // 2.7000 → 2.6865: −0.0135, −0.50 %
    expect(lariCard([p("2026-12-23", 2.7), p("2026-12-24", 2.6865)], "2026-12-24")!.change).toEqual({ words: "Lari stronger by", amount: "0.0135", pct: "0.50%" });
  });
  it("more lari per unit than before: the lari is weaker; the amount carries no sign", () => {
    expect(lariCard([p("2026-12-23", 2.7), p("2026-12-24", 2.7135)], "2026-12-24")!.change).toEqual({ words: "Lari weaker by", amount: "0.0135", pct: "0.50%" });
  });
  it("the same rate: Unchanged, with no amount", () => {
    expect(lariCard([p("2026-12-23", 2.7), p("2026-12-24", 2.7)], "2026-12-24")!.change).toEqual({ words: "Unchanged", amount: null, pct: null });
  });
  it("a single stored rate has no change; no rate in force, no card", () => {
    expect(lariCard([p("2026-12-24", 2.7)], "2026-12-24")!.change).toBeNull();
    expect(lariCard([p("2026-12-25", 2.7)], "2026-12-24")).toBeNull();
    expect(lariCard([], "2026-12-24")).toBeNull();
  });
  it("the line holds the 365 days up to today: first and last day", () => {
    const line = lariCard([p("2025-12-23", 1), p("2025-12-24", 2), p("2026-06-01", 3), p("2026-12-24", 4), p("2026-12-25", 5)], "2026-12-24")!.line;
    expect(line.map((x) => x.date)).toEqual(["2025-12-24", "2026-06-01", "2026-12-24"]);
  });
});
