// REQ-003, AC-003: the 2-business-day stale rule against US federal holidays (docs/domain/us-business-days.md).
import { describe, expect, it } from "vitest";
import { businessDayLag, easternDate, federalHolidays, isStale } from "@/lib/business-days";

// OPM's lists, as recorded in docs/domain/us-business-days.md (2026-11-28).
const OPM: Record<number, string[]> = {
  2026: ["2026-01-01", "2026-01-19", "2026-02-16", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07",
    "2026-10-12", "2026-11-11", "2026-11-26", "2026-12-25"],
  2027: ["2027-01-01", "2027-01-18", "2027-02-15", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06",
    "2027-10-11", "2027-11-11", "2027-11-25", "2027-12-24"],
  2025: ["2025-01-01", "2025-01-20", "2025-02-17", "2025-05-26", "2025-06-19", "2025-07-04", "2025-09-01",
    "2025-10-13", "2025-11-11", "2025-11-27", "2025-12-25"],
};

describe("US federal holidays", () => {
  for (const [year, dates] of Object.entries(OPM)) {
    it(`match OPM's list for ${year}`, () => {
      // New Year's Day 2028 is a Saturday: observed Fri 2027-12-31, which OPM lists under 2028.
      const extra = year === "2027" ? ["2027-12-31"] : [];
      expect([...federalHolidays(Number(year))].sort()).toEqual([...dates, ...extra]);
    });
  }

  it("observe a Saturday New Year's Day on the Friday before", () => {
    expect(federalHolidays(2022).has("2022-01-01")).toBe(false); // 2022-01-01 is a Saturday
    expect(federalHolidays(2021).has("2021-12-31")).toBe(true);
  });
});

describe("business-day lag and the stale rule", () => {
  it("is 0 on Monday when the latest point is Friday", () => {
    expect(businessDayLag("2026-11-20", "2026-11-23")).toBe(0);
  });

  it("is 2 on Tuesday when the latest point is Thursday — not stale", () => {
    expect(businessDayLag("2026-11-19", "2026-11-24")).toBe(2);
    expect(isStale("2026-11-19", "2026-11-24", 2)).toBe(false);
  });

  it("is 3 on Wednesday when the latest point is Thursday — stale", () => {
    expect(businessDayLag("2026-11-19", "2026-11-25")).toBe(3);
    expect(isStale("2026-11-19", "2026-11-25", 2)).toBe(true);
  });

  it("does not count a holiday or a weekend", () => {
    // Thanksgiving 2026-11-26: latest Wed 11-25, today Mon 11-30 → Fri 11-27 only.
    expect(businessDayLag("2026-11-25", "2026-11-30")).toBe(1);
    // A whole holiday weekend is not stale: latest Thu 2026-07-02, today Tue 07-07 → Mon 07-06 only (Fri 07-03 is the observed 4 July).
    expect(isStale("2026-07-02", "2026-07-07", 2)).toBe(false);
  });

  it("takes today's date in US Eastern time", () => {
    // 02:17 UTC on 28 Nov is still 27 Nov in New York.
    expect(easternDate(new Date("2026-11-28T02:17:00Z"))).toBe("2026-11-27");
    expect(easternDate(new Date("2026-11-28T15:00:00Z"))).toBe("2026-11-28");
  });
});
