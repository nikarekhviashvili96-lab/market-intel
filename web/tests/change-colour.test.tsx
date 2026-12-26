// The owner's order of 2026-12-26, LOOK: "Colour of a change: green and red only for prices of things one can own
// (stocks, funds, gold, portfolio). Economy figures and exchange rates are neutral grey with their sign, because higher
// is not better there." One case per place that draws a change: SPY and GLD are coloured; VIX, the 10-year yield, CPI,
// GEL per USD and the ^FTSE index are grey, and every one keeps its sign.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, replace: () => {}, push: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/portfolio/actions", () => ({ addToWatchlist: async () => ({}), removeFromWatchlist: async () => {} }));

import { DigestTile } from "@/app/components/DigestCard";
import { ChangeItem } from "@/app/components/SeriesView";
import { toneOf } from "@/app/components/TileCard";
import { WatchRowView } from "@/app/portfolio/WatchlistTable";
import { badgeOf, digestTone, tickerTone } from "@/lib/change-tone";
import type { MiniTile } from "@/lib/load-digest";
import type { Tile } from "@/lib/overview";

afterEach(cleanup);

/** The colour a badge carries, read from its classes: "up", "down" or "grey". */
const colourOf = (e: Element) => (/\btext-up\b/.test(e.className) ? "up" : /\btext-down-text\b/.test(e.className) ? "down" : /\btext-muted-foreground\b|\btext-ink-2\b/.test(e.className) ? "grey" : "?");
const badgeIn = (e: HTMLElement) => e.querySelector('[data-slot="badge"]')!;

describe("the rule itself", () => {
  it("a thing one can own takes the colour of its sign; anything else is grey whatever the sign", () => {
    expect([1, -1, 0, null].map((s) => badgeOf("owned", s as 1 | -1 | 0 | null))).toEqual(["up", "down", "flat", "flat"]);
    expect([1, -1, 0, null].map((s) => badgeOf("neutral", s as 1 | -1 | 0 | null))).toEqual(["flat", "flat", "flat", "flat"]);
  });
  it("a stock or a fund is owned, an index is not", () => {
    expect(tickerTone(false)).toBe("owned"); // SPY, GLD
    expect(tickerTone(true)).toBe("neutral"); // ^FTSE
  });
  it("the digest: equities and commodities are owned; rates, exchange rates and macro figures are not", () => {
    expect(digestTone("equities")).toBe("owned");
    expect(digestTone("commodities")).toBe("owned");
    expect(digestTone("rates_fx")).toBe("neutral");
    expect(digestTone("macro")).toBe("neutral");
  });
});

describe("the Overview's tiles (TileCard toneOf)", () => {
  const tile = (key: string, ticker: string | null) => ({ key, ticker }) as Tile;
  it("SPY and GLD are owned; VIX, DGS10 and CPI are neutral", () => {
    expect(toneOf(tile("SPY", "SPY"))).toBe("owned");
    expect(toneOf(tile("GLD", "GLD"))).toBe("owned");
    for (const id of ["VIXCLS", "DGS10", "CPIAUCSL", "NBGUSDGEL"]) expect(toneOf(tile(id, null)), id).toBe("neutral");
  });
});

describe("a series page's changes (SeriesView ChangeItem)", () => {
  const draw = (owned: boolean, text: string) => {
    render(<ChangeItem testId="change-1d" label="1D" text={text} owned={owned} />);
    const item = screen.getByTestId("change-1d");
    return { tone: item.getAttribute("data-tone"), colour: colourOf(badgeIn(item)), text: badgeIn(item).textContent };
  };
  it("SPY up is green, GLD down is red", () => {
    expect(draw(true, "+1.20%")).toEqual({ tone: "owned", colour: "up", text: "+1.20%" });
    cleanup();
    expect(draw(true, "−0.80%")).toEqual({ tone: "owned", colour: "down", text: "−0.80%" });
  });
  it("VIX, DGS10, CPI and GEL per USD are grey, with their sign", () => {
    for (const text of ["+4.10%", "−0.03 pp", "+0.3%", "−0.0125"]) {
      expect(draw(false, text)).toEqual({ tone: "neutral", colour: "grey", text });
      cleanup();
    }
  });
});

describe("the digest's tiles (DigestCard DigestTile)", () => {
  const mini = (id: string, name: string, change: string, direction: "up" | "down"): MiniTile => ({ id, name, value: "100.00", change, direction }) as MiniTile;
  const draw = (section: Parameters<typeof digestTone>[0], t: MiniTile) => {
    render(<DigestTile tile={t} section={section} />);
    const tile = screen.getByTestId("digest-tile");
    const badge = badgeIn(tile);
    const seen = { tone: tile.getAttribute("data-tone"), colour: colourOf(badge), text: badge.textContent, arrow: badge.querySelector("svg") !== null };
    cleanup();
    return seen;
  };
  it("SPY (equities) and GLD (commodities) are coloured", () => {
    expect(draw("equities", mini("SPY", "S&P 500", "+1.20%", "up"))).toEqual({ tone: "owned", colour: "up", text: "+1.20%", arrow: true });
    expect(draw("commodities", mini("GLD", "Gold", "-0.80%", "down"))).toEqual({ tone: "owned", colour: "down", text: "−0.80%", arrow: true });
  });
  it("a yield, the 2s10s spread, GEL per USD and CPI are grey; the arrow and the sign stay", () => {
    expect(draw("rates_fx", mini("DGS10", "10-year yield", "+0.05 pp", "up"))).toEqual({ tone: "neutral", colour: "grey", text: "+0.05 pp", arrow: true });
    expect(draw("rates_fx", mini("DGS2", "2-year yield", "-0.02 pp", "down"))).toEqual({ tone: "neutral", colour: "grey", text: "−0.02 pp", arrow: true });
    expect(draw("rates_fx", mini("T10Y2Y", "2s10s", "+0.03 pp", "up"))).toEqual({ tone: "neutral", colour: "grey", text: "+0.03 pp", arrow: true });
    expect(draw("rates_fx", mini("NBGUSDGEL", "GEL per USD", "-0.0125", "down"))).toEqual({ tone: "neutral", colour: "grey", text: "−0.0125", arrow: true });
    expect(draw("macro", mini("CPIAUCSL", "CPI", "+0.3%", "up"))).toEqual({ tone: "neutral", colour: "grey", text: "+0.3%", arrow: true });
  });
});

describe("the watchlist's rows (WatchlistTable)", () => {
  const row = (symbol: string, isIndex: boolean, from: number, to: number) => ({
    symbol, name: symbol, currency: "USD", usdRate: 1, isIndex, marketCap: null, low52w: null, high52w: null,
    points: [{ date: "2026-12-23", value: from }, { date: "2026-12-24", value: to }],
  });
  const draw = (r: ReturnType<typeof row>) => {
    render(
      <table>
        <tbody>
          <WatchRowView r={r} listId="l" remove={async () => {}} />
        </tbody>
      </table>,
    );
    const tr = screen.getByRole("row");
    const badge = badgeIn(tr);
    const seen = { tone: badge.getAttribute("data-tone"), colour: colourOf(badge), sign: badge.textContent!.slice(0, 1), dot: within(tr).queryByTestId("spark-dot") !== null || tr.querySelector("svg[data-trend]") !== null };
    cleanup();
    return seen;
  };
  it("SPY up is green and GLD down is red, each with the coloured end of its line", () => {
    expect(draw(row("SPY", false, 100, 101))).toEqual({ tone: "owned", colour: "up", sign: "+", dot: true });
    expect(draw(row("GLD", false, 100, 99))).toEqual({ tone: "owned", colour: "down", sign: "−", dot: true });
  });
  it("the ^FTSE index is grey up and down, with its sign and no coloured dot", () => {
    expect(draw(row("^FTSE", true, 100, 101))).toEqual({ tone: "neutral", colour: "grey", sign: "+", dot: false });
    expect(draw(row("^FTSE", true, 100, 99))).toEqual({ tone: "neutral", colour: "grey", sign: "−", dot: false });
  });
});

describe("Today's movers (app/page.tsx)", () => {
  // the page is a server component that reads the database, so its one line is held by its text: the badge takes its
  // colour from the same rule as the watchlist's row, by the mover's own "is an index" mark
  it("the mover's badge asks the rule, with the mover's index mark", () => {
    const src = readFileSync(join(import.meta.dirname, "..", "app", "page.tsx"), "utf8");
    const line = src.split("\n").find((l) => l.includes('data-testid="mover-pct"'))!;
    expect(line).toContain("badgeOf(tickerTone(m.isIndex), signOf(m.pct))");
    expect(line).toContain("signedPct(m.pct)");
    expect(line).not.toMatch(/variant=\{[^}]*\? "up" : "down"\}/);
  });
});
