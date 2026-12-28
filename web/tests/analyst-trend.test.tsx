// The Analysts block of a company page (SPEC-0011 REQ-1116): the name of each earlier month (D-719, the second look).
// A month was written "Nov 26", which reads as the 26th of November; every other month on the site is "Nov 2026".
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import AnalystTrend from "@/app/company/[symbol]/AnalystTrend";

afterEach(cleanup);

const month = (monthsAgo: number) => ({ monthsAgo, strongBuy: 2, buy: 3, hold: 1, sell: 0, strongSell: 0 });

describe("the analysts' months", () => {
  it("an earlier month carries its whole year, never two digits that read as a day", () => {
    const { container } = render(<AnalystTrend months={[0, 1, 2, 3].map(month)} asOf={new Date("2026-12-11T21:00:00Z")} />);
    const names = [...container.querySelectorAll("ol li")].map((li) => li.firstElementChild?.textContent);
    expect(names).toEqual(["Sep 2026", "Oct 2026", "Nov 2026", "Now"]);
  });

  it("a month of the year before is named with that year", () => {
    const { container } = render(<AnalystTrend months={[0, 1, 2].map(month)} asOf={new Date("2027-01-15T12:00:00Z")} />);
    const names = [...container.querySelectorAll("ol li")].map((li) => li.firstElementChild?.textContent);
    expect(names).toEqual(["Nov 2026", "Dec 2026", "Now"]);
  });

  it("on the last day of a long month the month before is still the month before", () => {
    // 31 December less one month is no "31 November": the month is counted from its first day
    const { container } = render(<AnalystTrend months={[0, 1, 2].map(month)} asOf={new Date("2026-12-31T21:00:00Z")} />);
    const names = [...container.querySelectorAll("ol li")].map((li) => li.firstElementChild?.textContent);
    expect(names).toEqual(["Oct 2026", "Nov 2026", "Now"]);
  });
});
