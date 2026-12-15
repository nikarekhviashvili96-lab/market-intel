// A table cell never shows blank (D-067): a value Yahoo does not give is "—".
import { describe, expect, it } from "vitest";
import { compactLocal } from "@/lib/fx";
import { compactMoney, money, orDash, signedPct, weightPct, wholeMoney } from "@/lib/money-format";

// D-086: a 20-year projection is not known to the cent, and the cents made the fee table too wide for a phone
describe("whole dollars for projections", () => {
  it("rounds to the dollar and shows no cents", () => {
    expect(wholeMoney(5483912.07)).toBe("$5,483,912");
    expect(wholeMoney(46494.65)).toBe("$46,495");
    expect(wholeMoney(0.4)).toBe("$0");
    expect(wholeMoney(-1234.6)).toBe("−$1,235");
  });
  it("null is a dash, and money itself still shows cents", () => {
    expect(wholeMoney(null)).toBe("—");
    expect(money(46494.65)).toBe("$46,494.65");
  });
});

describe("empty cells show a dash", () => {
  it("orDash turns empty text into a dash and leaves a value alone", () => {
    expect(orDash("")).toBe("—");
    expect(orDash("  ")).toBe("—");
    expect(orDash(null)).toBe("—");
    expect(orDash(undefined)).toBe("—");
    expect(orDash("£5.33B")).toBe("£5.33B");
  });
  it("a market cap Yahoo does not give: compactLocal is empty, so the Watchlist cell shows a dash", () => {
    expect(compactLocal(null, "GBP")).toBe("");
    expect(orDash(compactLocal(null, "GBP"))).toBe("—");
    expect(orDash(compactMoney(null))).toBe("—");
  });
  it("the other formatters already give a dash for null", () => {
    expect([money(null), signedPct(null), weightPct(null)]).toEqual(["—", "—", "—"]);
  });
});
