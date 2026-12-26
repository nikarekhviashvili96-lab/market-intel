// REQ-009, AC-004: every date and number on the page is formatted for en-US.
import { describe, expect, it } from "vitest";
import { formatBp } from "@/lib/chart-math";
import { digitsFor, formatAxisDate, formatDate, formatPp, formatValue, MINUS, trueMinus, withBracket } from "@/lib/format";

describe("en-US formatting", () => {
  it("writes a date like Nov 14, 2026", () => {
    expect(formatDate("2026-11-14")).toBe("Nov 14, 2026");
    expect(formatDate("2016-01-04")).toBe("Jan 4, 2016");
  });

  it("does not shift the day by the machine's time zone", () => {
    expect(formatDate("2026-01-01")).toBe("Jan 1, 2026");
    expect(formatDate("2025-12-31")).toBe("Dec 31, 2025");
  });

  it("writes axis dates as month and year", () => {
    expect(formatAxisDate("2026-11-14")).toBe("Nov 2026");
  });

  it("writes values with two decimals, en-US separators and the unit symbol", () => {
    expect(formatValue(4.1, "%")).toBe("4.10%");
    expect(formatValue(1234.5, "")).toBe("1,234.50");
    expect(formatValue(-0.25, "%")).toBe("−0.25%");
  });
});

// Owner's decision, 2026-12-15: one minus sign everywhere (U+2212), and a clear space before a bracket.
describe("the minus sign and the bracket form", () => {
  it("MINUS is U+2212, not the hyphen", () => {
    expect(MINUS).toBe("−");
    expect(MINUS).not.toBe("-");
  });
  it("trueMinus: negative, zero, positive", () => {
    expect(trueMinus("-7.86")).toBe("−7.86");
    expect(trueMinus("-$7.86")).toBe("−$7.86");
    expect(trueMinus("-CHF 5.00")).toBe("−CHF 5.00");
    expect(trueMinus("-.5")).toBe("−.5");
    expect(trueMinus("0.00")).toBe("0.00");
    expect(trueMinus("+1.20%")).toBe("+1.20%");
    expect(trueMinus("$7.86 (-1.11%)")).toBe("$7.86 (−1.11%)");
    expect(trueMinus("fell to -3%")).toBe("fell to −3%");
  });
  it("trueMinus leaves a hyphen that is not a sign: a date, a range, a word", () => {
    expect(trueMinus("2026-11-14")).toBe("2026-11-14");
    expect(trueMinus("Index 1982-1984=100")).toBe("Index 1982-1984=100");
    expect(trueMinus("S&P-500 well-known")).toBe("S&P-500 well-known");
    expect(trueMinus("—")).toBe("—");
  });
  it("withBracket puts one space before the bracket and fixes both signs", () => {
    expect(withBracket("−$7.86", "−1.11%")).toBe("−$7.86 (−1.11%)");
    expect(withBracket("-$7.86", "-1.11%")).toBe("−$7.86 (−1.11%)");
    expect(withBracket("$0.00", "0.00%")).toBe("$0.00 (0.00%)");
    expect(withBracket("+$12.30", "+1.23%")).toBe("+$12.30 (+1.23%)");
  });
  it("formatValue, formatPp and formatBp never show a hyphen for a negative number", () => {
    expect(formatValue(-1234.5, "")).toBe("−1,234.50");
    expect(formatValue(0, "%")).toBe("0.00%");
    expect(formatPp(-0.31)).toBe("−0.3 pp");
    expect(formatPp(-0.04)).toBe("0.0 pp");
    expect(formatPp(0.31)).toBe("+0.3 pp");
    expect(formatBp(-12)).toBe("−12 bp");
    expect(formatBp(0)).toBe("0 bp");
    expect(formatBp(3)).toBe("+3 bp");
  });
});

describe("decimal places by unit (SPEC-0003)", () => {
  it("give an exchange rate four places and a percent or index two", () => {
    expect(digitsFor("Georgian lari per US dollar")).toBe(4);
    expect(digitsFor("Percent")).toBe(2);
    expect(digitsFor("Percent change from a year earlier")).toBe(2);
    expect(digitsFor("Index 1982-1984=100")).toBe(2);
    expect(formatValue(2.5911, "", 4)).toBe("2.5911");
    expect(formatValue(-0.0006, "", 4)).toBe("−0.0006");
  });

  // review finding C2 of the three-economies figures: a rate whose unit has no "per" showed two decimals
  it("an exchange rate has four places by what it is, not by a word in its unit", () => {
    expect(digitsFor("U.S. Dollars to One Euro"), "the wording alone does not say it").toBe(2);
    expect(digitsFor("U.S. Dollars to One Euro", true)).toBe(4);
    expect(digitsFor("Japanese Yen to One U.S. Dollar", true)).toBe(4);
    expect(digitsFor("Percent", false)).toBe(2);
  });
});
