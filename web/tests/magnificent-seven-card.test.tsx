// The owner's order of 2026-12-28, "Magnificent 7" on Today: what a row and the head of the card say
// (app/components/MagnificentSeven.tsx), and that the page reads the seven for the owner alone and from the store.
import { cleanup, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import MagnificentSeven from "@/app/components/MagnificentSeven";
import { SEVEN, type SevenCard, type SevenRow } from "@/lib/magnificent-seven";

const DAY = "2026-12-23";
const LINE = [{ date: "2026-12-01", value: 90 }, { date: DAY, value: 100 }];
const row = (i: number, extra: Partial<SevenRow> = {}): SevenRow => ({ ...SEVEN[i], close: 1234.5, pct: 1.234, date: DAY, state: "current", line: LINE, ...extra });
const seven = (extra: Record<number, Partial<SevenRow>> = {}, card: Partial<SevenCard> = {}): SevenCard => ({
  rows: SEVEN.map((_, i) => row(i, extra[i])), day: DAY, average: 0.426, counted: 7, ...card,
});
const draw = (card: SevenCard) => {
  render(<MagnificentSeven card={card} logos={new Map()} />);
  return screen.getAllByTestId("seven-row");
};
const words = (e: HTMLElement) => (e.textContent ?? "").replace(/\s+/g, " ").trim();

afterEach(cleanup);

describe("a row", () => {
  it("is one link to the company's page, with its name, ticker, line, close and change", () => {
    const rows = draw(seven());
    expect(rows).toHaveLength(7);
    for (const [i, li] of rows.entries()) {
      const links = within(li).getAllByRole("link");
      expect(links).toHaveLength(1);
      expect(links[0].getAttribute("href")).toBe(`/company/${SEVEN[i].symbol}`);
      expect(li.children).toHaveLength(1); // nothing of the row stands outside the link
      expect(words(links[0])).toContain(`${SEVEN[i].name} ${SEVEN[i].symbol}`);
      expect(words(within(li).getByTestId("seven-close"))).toBe("$1,234.50");
      expect(within(li).getByTestId("seven-line").querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      expect(within(li).queryByText(/Dec 23/), "the day stands once, in the head").toBeNull();
    }
  });
  it("shows the change with its sign, green, red or grey", () => {
    const rows = draw(seven({ 1: { pct: -0.5 }, 2: { pct: 0 } }));
    const pct = rows.map((r) => within(r).getByTestId("seven-pct"));
    expect(words(pct[0])).toBe("+1.23%");
    expect(pct[0].className).toContain("text-up");
    expect(words(pct[1])).toBe("−0.50%");
    expect(pct[1].className).toContain("text-down-text");
    expect(words(pct[2])).toMatch(/^0\.00%$/);
    expect(pct[2].className).not.toMatch(/text-(up|down)/);
  });
  it("with an older close says its day; without a price shows a dash and never the old figure", () => {
    const rows = draw(seven({
      5: { state: "older", date: "2026-12-22" },
      6: { state: "none", date: "2026-12-10", close: null, pct: null, line: [] },
      0: { state: "none", date: null, close: null, pct: null, line: [] },
    }, { average: 0.4, counted: 4 }));
    expect(words(within(rows[5]).getByTestId("seven-older"))).toBe("close of Dec 22, 2026");
    expect(words(within(rows[6]).getByTestId("seven-older"))).toBe("no close since Dec 10, 2026");
    for (const i of [0, 6]) {
      expect(words(within(rows[i]).getByTestId("seven-close"))).toMatch(/^—$/);
      expect(within(rows[i]).queryByTestId("seven-pct")).toBeNull();
      expect(rows[i].querySelector("svg")).toBeNull();
    }
    expect(within(rows[0]).queryByTestId("seven-older")).toBeNull();
  });
});

describe("the head of the card", () => {
  it("holds the day once and the average of the seven", () => {
    draw(seven());
    expect(words(screen.getByTestId("seven-head"))).toBe("Close of Dec 23, 2026Average +0.43%");
  });
  it("says of how many the average is when it is fewer than seven", () => {
    draw(seven({}, { average: -1, counted: 6 }));
    expect(words(screen.getByTestId("seven-head"))).toContain("Average of 6 −1.00%");
  });
  it("is left out when no close is in date, and the average when nobody has a change", () => {
    draw(seven({}, { day: null, average: null, counted: 0 }));
    expect(screen.queryByTestId("seven-head")).toBeNull();
    cleanup();
    draw(seven({}, { average: null, counted: 0 }));
    expect(words(screen.getByTestId("seven-head"))).toBe("Close of Dec 23, 2026");
  });
});

describe("the page (app/page.tsx)", () => {
  const src = readFileSync(join(import.meta.dirname, "..", "app", "page.tsx"), "utf8");
  it("asks who reads before it reads the seven, through the cached store and no watchlist", () => {
    const read = src.slice(src.indexOf("const sevenCompanies = cache("), src.indexOf("async function SevenBlock"));
    expect(read.indexOf('if ((await readRole()) !== "owner") return null;')).toBeGreaterThan(0);
    expect(read.indexOf('if ((await readRole()) !== "owner") return null;')).toBeLessThan(read.indexOf("loadMany("));
    expect(src).not.toMatch(/WatchedSymbols|NewsSince|lib\/movers/);
  });
});
