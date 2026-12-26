// The time axis (owner, 2026-11-29): ticks on Jan 1, one label per year, none skipped or repeated, UTC only.
import { describe, expect, it } from "vitest";
import { timeTicks, timeTicksOf, toTime } from "@/lib/time-axis";

const labels = (from: string, to: string, max?: number) => {
  const t = timeTicks(toTime(from), toTime(to), max);
  return t.ticks.map(t.format);
};

describe("time-axis ticks", () => {
  it("label every year once over the Economy page's 10-year inflation window (2020 and 2024 included)", () => {
    expect(labels("2016-11-01", "2026-10-01")).toEqual([
      "2017", "2018", "2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026",
    ]);
  });

  it("label every year once over the 5-year payrolls window (no 2023 or 2026 twice)", () => {
    const got = labels("2021-11-01", "2026-10-01");
    expect(got).toEqual(["2022", "2023", "2024", "2025", "2026"]);
    expect(new Set(got).size).toBe(got.length);
  });

  it("put every yearly tick on Jan 1 at midnight UTC, inside the span", () => {
    const from = toTime("2016-11-29");
    const to = toTime("2026-11-27");
    for (const t of timeTicks(from, to).ticks) {
      const d = new Date(t);
      expect([d.getUTCMonth(), d.getUTCDate(), d.getUTCHours()]).toEqual([0, 1, 0]);
      expect(t).toBeGreaterThanOrEqual(from);
      expect(t).toBeLessThanOrEqual(to);
    }
  });

  it("include Jan 1 itself when the span starts on it", () => {
    expect(labels("2020-01-01", "2022-06-30")[0]).toBe("2020");
  });

  it("place the March 2020 drop after the 2020 tick, not at 2019", () => {
    const t = timeTicks(toTime("2016-11-01"), toTime("2026-10-01"));
    const at2020 = t.ticks[t.ticks.map(t.format).indexOf("2020")];
    expect(toTime("2020-03-01")).toBeGreaterThan(at2020);
    expect(toTime("2020-03-01") - at2020).toBeLessThan(365 * 86_400_000);
  });

  it("thin a long span to every 2nd year, aligned to even years, never more than the maximum", () => {
    const got = labels("2001-03-01", "2026-10-01");
    expect(got.length).toBeLessThanOrEqual(11);
    expect(got.every((y) => Number(y) % 5 === 0)).toBe(true);
    expect(labels("2012-01-01", "2026-10-01")).toEqual(["2012", "2014", "2016", "2018", "2020", "2022", "2024", "2026"]);
  });

  it("use quarter starts for a span under two years (the 1Y range)", () => {
    expect(labels("2025-11-28", "2026-11-27")).toEqual(["Jan 2026", "Apr 2026", "Jul 2026", "Oct 2026"]);
  });

  // review of the country template, C4: the quarterly branch ignored the maximum, and on a phone the US inflation
  // chart (Jan 2025 … Nov 2026, eight quarters) printed eight month labels over each other
  it("thin the quarters to the maximum, and to four month labels on a phone, so no two labels' boxes overlap", () => {
    const from = toTime("2025-01-01");
    const to = toTime("2026-11-01");
    expect(labels("2025-01-01", "2026-11-01")).toHaveLength(8); // a computer: every quarter, as before
    const phone = timeTicks(from, to, 6);
    expect(phone.ticks.map(phone.format)).toEqual(["Jan 2025", "Jul 2025", "Jan 2026", "Jul 2026"]);
    // the plot of a 375 px page is about 250 px wide, and a label like "Jan 2026" at 12 px about 56 px
    const PLOT = 250;
    const LABEL = 56;
    const x = phone.ticks.map((t) => ((t - from) / (to - from)) * PLOT);
    for (let i = 1; i < x.length; i++) expect(x[i] - x[i - 1], `${phone.format(phone.ticks[i])} against the label before it`).toBeGreaterThanOrEqual(LABEL);
    expect(timeTicks(from, to, 3).ticks.length).toBeLessThanOrEqual(3);
    // a span of one year keeps its four quarters on a phone
    expect(labels("2025-11-28", "2026-11-27", 6)).toEqual(["Jan 2026", "Apr 2026", "Jul 2026", "Oct 2026"]);
  });

  it("give an empty list no ticks", () => {
    expect(timeTicksOf([]).ticks).toEqual([]);
  });

  it("read an ISO date as midnight UTC whatever the machine's zone", () => {
    expect(toTime("2020-01-01")).toBe(Date.UTC(2020, 0, 1));
    expect(new Date(toTime("2024-12-31")).getUTCFullYear()).toBe(2024);
  });
});
