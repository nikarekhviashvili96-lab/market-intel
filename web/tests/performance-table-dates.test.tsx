// Analytics → Performance, the periods table (D-719, the second look): a period's start is written as every other
// date of the page is — "Dec 25, 2025" — not as the stored "2025-12-25". Asked for by the correctness review: without
// this test the old form could come back with every check green.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PerformanceTable } from "@/app/portfolio/analytics/Performance";
import type { PerformancePeriod, PeriodPerformance } from "@/lib/wm/performance";

afterEach(cleanup);

const period = (name: PerformancePeriod, covered: boolean, start: string): PeriodPerformance => ({
  period: name, covered, start, end: "2026-12-25", days: covered ? 365 : 0,
  twr: 0.07, twrAnnual: 0.07, mwr: 0.07, mwrPeriod: 0.07,
  startValue: 1000, contributions: 0, withdrawals: 0, endValue: 1070, gain: 70, flows: [],
  paid: { start: 1000, putIn: 0, takenOut: 0, priceGain: 70, adjustments: 0 },
});

describe("the periods of the Performance table", () => {
  it("a covered period names its start in the site's date form; an uncovered one names no date", () => {
    const { container } = render(<PerformanceTable periods={[period("1Y", true, "2025-12-25"), period("5Y", false, "2021-12-24")]} byYear={[]} />);
    const heads = [...container.querySelectorAll('[data-testid="performance-row"] th')].map((th) => th.textContent);
    expect(heads).toEqual(["1 yearfrom Dec 25, 2025", "5 yearsportfolio is younger"]);
    expect(container.textContent).not.toContain("2025-12-25");
  });
});
