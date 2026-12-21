// SPEC-0015 REQ-1510 (PLAN-0003 T22) — what the owner types for a sale.
import { describe, expect, it } from "vitest";
import { checkSale, heldLine } from "@/lib/sale-input";

const TODAY = "2026-11-30";

describe("checkSale", () => {
  it("accepts a held ticker, numbers with separators and a past date", () => {
    expect(checkSale(" bgeo.l ", "1,000", "$112.50", "2026-03-16", TODAY)).toEqual({
      ok: true,
      value: { symbol: "BGEO.L", quantity: 1000, salePrice: 112.5, saleDate: "2026-03-16" },
    });
    expect(checkSale("ZMAIN", "0.5", "1", TODAY, TODAY).ok).toBe(true);
  });

  it.each([
    ["", "4", "112", "2026-03-16", "Choose the holding to sell."],
    ["ZM AIN", "4", "112", "2026-03-16", "Choose the holding to sell."],
    ["ZMAIN,ZDIV", "4", "112", "2026-03-16", "Choose the holding to sell."],
    ["ZMAIN", "0", "112", "2026-03-16", "Quantity must be a number above 0."],
    ["ZMAIN", "-4", "112", "2026-03-16", "Quantity must be a number above 0."],
    ["ZMAIN", "four", "112", "2026-03-16", "Quantity must be a number above 0."],
    ["ZMAIN", "4", "", "2026-03-16", "Sale price must be a number above 0."],
    ["ZMAIN", "4", "0", "2026-03-16", "Sale price must be a number above 0."],
    ["ZMAIN", "4", "1e13", "2026-03-16", "Sale price is too large."],
    ["ZMAIN", "4", "112", "2026-02-30", "Sale date must be a date (YYYY-MM-DD)."],
    ["ZMAIN", "4", "112", "16/03/2026", "Sale date must be a date (YYYY-MM-DD)."],
    ["ZMAIN", "4", "112", "2026-12-01", "Sale date cannot be in the future."],
    ["ZMAIN", "4", "112", "1969-12-31", "Sale date is too early."],
  ])("%s: %s × %s on %s → %s", (s, q, p, d, message) => {
    expect(checkSale(s, q, p, d, TODAY)).toEqual({ ok: false, message });
  });
});

describe("heldLine", () => {
  it("names the quantity held, or says it cannot be counted", () => {
    expect(heldLine(6, String)).toBe("You hold 6 on that date");
    expect(heldLine(0, String)).toBe("You hold 0 on that date");
    expect(heldLine(null, String)).toContain("cannot be counted");
  });
});
