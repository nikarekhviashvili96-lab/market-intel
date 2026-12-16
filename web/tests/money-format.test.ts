// A table cell never shows blank (D-067): a value Yahoo does not give is "—".
import { describe, expect, it } from "vitest";
import { compactLocal, localMoney, signedLocalMoney } from "@/lib/fx";
import { pctOf, ratio } from "@/lib/company/format";
import { compactMoney, money, orDash, quantity, signedMoney, signedMoneyPct, signedPct, weightPct, wholeMoney } from "@/lib/money-format";
import { num, pct, pp, signedNum, signedPctOf } from "@/app/portfolio/analytics/fmt";

// Owner's decision, 2026-12-15: a negative number takes the minus sign U+2212, never the hyphen; one space before a bracket.
describe("one minus sign in every money and percentage format", () => {
  const HYPHEN_SIGN = /-[\d$£€¥.A-Z]/;
  it("negative values", () => {
    const shown = [
      money(-7.86), signedMoney(-7.86), signedPct(-1.11), weightPct(-12.3456), compactMoney(-3.66e12), quantity(-1.5), wholeMoney(-1234.6),
      localMoney(-126.7, "GBP"), localMoney(-1186, "CHF"), signedLocalMoney(-15, "JPY"), compactLocal(-5.33e9, "GBP"), compactLocal(-1.2e9, "CHF"),
      ratio(-1.5), pctOf(-0.0306), pct(-0.05), pp(-0.012), num(-1.234), signedNum(-1.234), signedPctOf(-0.05),
    ];
    for (const t of shown) {
      expect(t, t).not.toMatch(HYPHEN_SIGN);
      expect(t.startsWith("−"), t).toBe(true);
    }
    expect(money(-7.86)).toBe("−$7.86");
    expect(localMoney(-1186, "CHF")).toBe("−CHF 1,186.00");
    expect(compactMoney(-3.66e12)).toBe("−$3.66T");
    expect(weightPct(-12.3456)).toBe("−12.35%");
    expect(ratio(-1.5)).toBe("−1.50");
    expect(pctOf(-0.0306)).toBe("−3.06%");
  });
  it("zero carries no sign", () => {
    expect(money(0)).toBe("$0.00");
    expect(signedMoney(-0.001)).toBe("$0.00");
    expect(signedPct(0)).toBe("0.00%");
    expect(localMoney(0, "GBP")).toBe("£0.00");
  });
  it("positive values are unchanged", () => {
    expect(money(1234.5)).toBe("$1,234.50");
    expect(signedMoney(12.3)).toBe("+$12.30");
    expect(localMoney(1186, "CHF")).toBe("CHF 1,186.00");
    expect(localMoney(126.7, "GBP")).toBe("£126.70");
    expect(quantity(1.5)).toBe("1.5");
  });
  it("the bracket form: a space before the bracket, the minus sign in both parts", () => {
    expect(signedMoneyPct(-7.86, -1.11)).toBe("−$7.86 (−1.11%)");
    expect(signedMoneyPct(12.3, 1.23)).toBe("+$12.30 (+1.23%)");
    expect(signedMoneyPct(0, 0)).toBe("$0.00 (0.00%)");
    expect(signedMoneyPct(null, null)).toBe("—");
    expect(signedMoneyPct(-7.86, null)).toBe("−$7.86");
  });
});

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
