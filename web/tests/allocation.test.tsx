// design/DESIGN.md section 5 "Allocation": one stacked bar, 24px tall, 2px gaps between slices, 4px rounded ends; below
// it the labelled list (swatch, ticker, proportional bar, %), "Other" naming its tickers in a sentence
// (docs/perf/design-drift.md row 25). The bar's segments are the list's rows: same order, same colours, same grouping.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Allocation, { allocationSlices, SEGMENT_MIN_PX } from "@/app/portfolio/portfolios/Allocation";
import { colorAt, OTHER_COLOR } from "@/app/portfolio/portfolios/colors";
import { weightPct } from "@/lib/money-format";

afterEach(cleanup);

const HOLDINGS = [
  { symbol: "VOO", weight: 40 },
  { symbol: "MSFT", weight: 25 },
  { symbol: "GLD", weight: 15 },
  { symbol: "TLT", weight: 10 },
  { symbol: "AAPL", weight: 6 },
  { symbol: "KO", weight: 3 },
  { symbol: "PEP", weight: 1 },
  { symbol: "NEW", weight: null }, // no price yet: no share, no segment
  { symbol: "GONE", weight: 0 },
];
const colorOf = (symbol: string) => colorAt(HOLDINGS.findIndex((h) => h.symbol === symbol));

describe("the allocation's segments", () => {
  it("are the five coloured tickers in the order given, then one Other with the rest", () => {
    const { slices, rest } = allocationSlices(HOLDINGS, colorOf);
    expect(slices.map((s) => s.label)).toEqual(["VOO", "MSFT", "GLD", "TLT", "AAPL", "Other"]);
    expect(slices.map((s) => s.color)).toEqual([0, 1, 2, 3, 4].map(colorAt).concat(OTHER_COLOR));
    expect(slices.map((s) => s.weight)).toEqual([40, 25, 15, 10, 6, 4]);
    expect(rest.map((h) => h.symbol)).toEqual(["KO", "PEP"]);
  });

  it("have widths that add up to 100 % of the bar, each in proportion to its weight", () => {
    const { slices } = allocationSlices(HOLDINGS, colorOf);
    expect(slices.map((s) => s.share)).toEqual([40, 25, 15, 10, 6, 4]);
    expect(slices.reduce((a, s) => a + s.share, 0)).toBeCloseTo(100, 9);
    // weights that stop short of 100 (rounding, a holding without a price) still fill the bar
    const short = allocationSlices([{ symbol: "A", weight: 50 }, { symbol: "B", weight: 30 }], (s) => colorAt(s === "A" ? 0 : 1)).slices;
    expect(short.map((s) => s.share)).toEqual([62.5, 37.5]);
    expect(short.map((s) => s.weight)).toEqual([50, 30]); // the list still shows the real weights
  });

  it("no priced holding: no segment", () => {
    expect(allocationSlices([{ symbol: "NEW", weight: null }], colorOf).slices).toEqual([]);
  });
});

describe("the Allocation block", () => {
  it("draws one stacked bar — 24px tall, 2px gaps, 4px ends — and no donut", () => {
    const { container } = render(<Allocation holdings={HOLDINGS} colorOf={colorOf} />);
    expect(container.querySelector("svg, circle")).toBeNull();
    const bars = container.querySelectorAll("[data-testid=allocation-bar]");
    expect(bars).toHaveLength(1);
    const bar = bars[0] as HTMLElement;
    expect(bar.getAttribute("role")).toBe("img");
    expect(bar.getAttribute("aria-label")).toBe("Allocation by ticker");
    const classes = bar.className.split(/\s+/);
    expect(classes).toContain("flex");
    expect(classes).toContain("h-6"); // 24px
    expect(classes).toContain("gap-0.5"); // 2px
    expect(classes).toContain("rounded-[4px]");
    expect(classes).toContain("overflow-hidden"); // the ends are the bar's, whatever the first and last segment
    expect(classes).toContain("w-full");
  });

  it("a segment per row of the list: same order, same colour, width by share, never thinner than 2px", () => {
    const { container } = render(<Allocation holdings={HOLDINGS} colorOf={colorOf} />);
    const segments = [...container.querySelectorAll<HTMLElement>("[data-testid=allocation-bar] > span")];
    const rows = [...container.querySelectorAll<HTMLElement>("[data-testid=allocation-row]")];
    expect(segments).toHaveLength(6);
    expect(rows).toHaveLength(6);
    expect(segments.map((s) => s.title)).toEqual(["VOO", "MSFT", "GLD", "TLT", "AAPL", "Other"].map((l, i) => `${l} ${weightPct([40, 25, 15, 10, 6, 4][i])}`));
    rows.forEach((row, i) => expect(row.textContent).toBe(segments[i].title.replace(" ", "")));
    expect(segments.map((s) => s.style.background)).toEqual(rows.map((r) => (r.querySelector("span > span") as HTMLElement).style.background));
    expect(segments.map((s) => Number(s.style.flexGrow))).toEqual([40, 25, 15, 10, 6, 4]);
    expect(segments.reduce((a, s) => a + Number(s.style.flexGrow), 0)).toBeCloseTo(100, 9);
    for (const s of segments) {
      expect(s.style.flexBasis).toBe("0px"); // so the 2px gaps come off the bar, and the shares split what is left
      expect(s.style.minWidth).toBe(`${SEGMENT_MIN_PX}px`);
    }
    expect(SEGMENT_MIN_PX).toBe(2);
    expect(container.querySelector("[data-testid=allocation-other]")?.textContent).toBe(`Other: KO ${weightPct(3)}, PEP ${weightPct(1)}.`);
  });

  it("the bar comes before the list", () => {
    const { container } = render(<Allocation holdings={HOLDINGS} colorOf={colorOf} />);
    const bar = container.querySelector("[data-testid=allocation-bar]")!;
    const list = container.querySelector("ul")!;
    expect(bar.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
