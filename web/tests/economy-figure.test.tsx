// A figure of a country page and its tone (the owner's order of 2026-12-26): "green and red only for prices of things
// one can own (stocks, funds, gold, portfolio)"; "Economy figures and exchange rates are neutral grey with their sign".
// The coordinator's reading of 2026-12-26: a pension portfolio's return is the return of a fund one owns.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FigureCard, FigureRow } from "@/app/components/EconomyFigure";
import type { Tile } from "@/lib/overview";

afterEach(cleanup);

const TILE: Tile = {
  key: "sample", title: "Sample portfolio, YTD", ticker: null, logo: {}, href: "/series/SAMPLE", value: "+10.93%", date: "Dec 25, 2026",
  changes: [{ label: "1M", text: "+4.28%", sign: 1 }, { label: "1Y", text: "−1.10%", sign: -1 }, { label: "5Y", text: "0.00%", sign: 0 }],
  spark: [], stale: false, note: null,
};
const tones = () => screen.getAllByTestId("economy-change").map((c) => [c.getAttribute("data-tone"), c.querySelector(".tabular-nums")?.className.match(/text-(up|down-text|ink-2)/)?.[0]]);

describe("a country page's figure", () => {
  it("is neutral unless told otherwise: the ink's grey whatever the sign, with its arrow and its sign", () => {
    render(<FigureRow tile={TILE} />);
    expect(tones()).toEqual([["neutral", "text-ink-2"], ["neutral", "text-ink-2"], ["neutral", "text-ink-2"]]);
    expect(screen.getAllByTestId("economy-change")[0].textContent).toBe("1M▲+4.28%");
  });

  it("of something one owns: green up, red down, grey at zero — and still the arrow and the sign", () => {
    render(<FigureRow tile={TILE} tone="owned" />);
    expect(tones()).toEqual([["owned", "text-up"], ["owned", "text-down-text"], ["owned", "text-ink-2"]]);
    expect(screen.getAllByTestId("economy-change").map((c) => c.textContent)).toEqual(["1M▲+4.28%", "1Y▼−1.10%", "5Y0.00%"]);
  });

  it("a key figure's card is always neutral: it takes no tone", () => {
    render(<FigureCard tile={TILE} />);
    expect(tones().map(([tone]) => tone)).toEqual(["neutral", "neutral", "neutral"]);
  });
});
