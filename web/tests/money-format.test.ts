// A table cell never shows blank (D-067): a value Yahoo does not give is "—".
import { describe, expect, it } from "vitest";
import { compactLocal } from "@/lib/fx";
import { compactMoney, money, orDash, signedPct, weightPct } from "@/lib/money-format";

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
