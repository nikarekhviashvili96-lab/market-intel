// docs/perf/design-drift.md (review of 2026-12-16): the rows that design/DESIGN.md settles with one value, held here
// so they do not drift back. Each case names its row.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Sparkline from "@/app/components/Sparkline";
import { buttonClass } from "@/app/portfolio/ui";

afterEach(cleanup);

const WEB = join(import.meta.dirname, "..");
const read = (...p: string[]) => readFileSync(join(WEB, ...p), "utf8");

describe("design drift: buttons (DESIGN.md sections 3 and 5)", () => {
  const classes = buttonClass("primary").split(/\s+/);

  it("row 14: the control height, with the 44 px minimum on a phone only", () => {
    expect(classes).toContain("h-[var(--ctl-h)]");
    expect(classes).toContain("min-h-11");
    expect(classes).toContain("sm:min-h-0");
  });

  it("row 15: Schibsted 13/600", () => {
    expect(classes).toContain("text-[13px]");
    expect(classes).toContain("font-semibold");
    expect(classes).not.toContain("text-sm");
  });

  it("row 46: no dead capitals or letter-spacing classes on any button", () => {
    for (const file of [
      ["app", "portfolio", "ui.tsx"],
      ["app", "login", "page.tsx"],
      ["app", "account", "password", "page.tsx"],
      ["app", "portfolio", "analytics", "page.tsx"],
      ["app", "portfolio", "analytics", "Methodology.tsx"],
      ["app", "portfolio", "analytics", "factsheet", "page.tsx"],
    ]) {
      expect(read(...file), file.join("/")).not.toMatch(/dark:uppercase|dark:tracking-\[/);
    }
  });

  it("row 21: the error page's button is the shared secondary button", () => {
    const src = read("app", "error.tsx");
    for (const c of ["h-[var(--ctl-h)]", "rounded-ctl", "border-ctl-border", "bg-ctl", "text-[13px]", "font-semibold"]) expect(src).toContain(c);
  });
});

describe("design drift: radii and marks (DESIGN.md sections 4 and 5)", () => {
  // Until 2026-12-26 this row read "no 14 px radius in the app" (a panel was 10 px). The owner's order of that day:
  // "Every block is a card: card fill, 1 px line on all four sides, radius 14". So 14 px is now the panel token's
  // value, and these files still take their radius from a token, never from Tailwind's own "rounded-xl".
  it("row 12: the card's 14 px radius is the panel token, not a class of its own", () => {
    expect(read("app", "globals.css")).toMatch(/--radius-panel:\s*14px/);
    for (const file of [["app", "components", "Skeleton.tsx"], ["app", "components", "NotShared.tsx"]]) {
      expect(read(...file), file.join("/")).not.toContain("rounded-xl");
    }
  });

  it("row 13: legend swatches have a 2 px radius", () => {
    for (const file of [
      ["app", "portfolio", "analytics", "CompositionBar.tsx"],
      ["app", "portfolio", "analytics", "Performance.tsx"],
      ["app", "components", "Donut.tsx"],
    ]) {
      const src = read(...file);
      expect(src, file.join("/")).toMatch(/size-2\.5[^"]*rounded-\[2px\]/);
      expect(src, file.join("/")).not.toMatch(/size-2\.5[^"]*rounded-sm/);
    }
  });

  it("row 29: the sparkline's end dot is 6 px wide (r = 3) with a 1.5 px ring in the surface colour", () => {
    const { getByTestId } = render(<Sparkline points={[{ date: "2026-01-02", value: 1 }, { date: "2026-12-01", value: 2 }]} />);
    const dot = getByTestId("spark-dot").className.split(/\s+/);
    expect(dot).toContain("size-[6px]");
    expect(dot).toContain("ring-[1.5px]");
    expect(dot).toContain("ring-[var(--spark-surface,var(--panel))]");
    // Until 2026-12-26 the light Overview tile sat on the page background. The owner's order of that day: "Every block
    // is a card: card fill, 1 px line on all four sides" — so the tile is a card in both themes, and the ring is the card's
    const tile = read("app", "components", "TileCard.tsx");
    expect(tile).toContain("[--spark-surface:var(--card)]");
    expect(tile).not.toContain("dark:[--spark-surface");
  });

  it("row 28: the 52-week range is a 2 px track in rule with a 10 px ringed accent dot and 11 px ink3 labels", () => {
    const src = read("app", "portfolio", "WatchlistTable.tsx");
    expect(src).toContain('className="relative h-0.5 rounded-full bg-[var(--rule)]"');
    expect(src).toMatch(/size-2\.5 [^"]*rounded-full bg-accent ring-2 ring-\[var\(--card\)\]/);
    expect(src).toContain("text-[11px] text-ink-3");
  });
});

describe("design drift: chart colours (DESIGN.md sections 2 and 5)", () => {
  // Until 2026-12-26: latest in ink, a month ago in line-2, a year ago in ink3. The owner's order of that day names
  // three chart lines for each theme ("chart lines #2B5A9E, #C08A3E, #8A93A3"), the tokens --line-a, --line-b, --line-c.
  it("row 26: the yield curve draws latest in line-a, a month ago in line-b and a year ago in line-c, dashed", () => {
    const src = read("app", "markets", "page.tsx");
    expect(src).toMatch(/key: "latest",[^\n]*color: "var\(--line-a\)"/);
    expect(src).toMatch(/key: "monthAgo",[^\n]*color: "var\(--line-b\)"/);
    expect(src).toMatch(/key: "yearAgo",[^\n]*color: "var\(--line-c\)", dashed: true/);
  });

  it("row 27: single-series bars use bar-fill", () => {
    expect(read("app", "company", "[symbol]", "FinancialBars.tsx")).toContain('color: "var(--bar-fill)"');
    expect(read("app", "portfolio", "analytics", "Histogram.tsx")).toContain('color: "var(--bar-fill)"');
    expect(read("app", "components", "DigestTrends.tsx")).toContain('up: { label: "Tiles up", color: "var(--bar-fill)" }');
    expect(read("lib", "economy", "united-states.ts")).toMatch(/series: "PAYEMS"[^}]*color: "var\(--bar-fill\)"/);
  });
});

describe("design drift: tables and the minus sign", () => {
  it("row 7: a table row takes the hover token, after the zebra and with zero specificity", () => {
    const css = read("app", "globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const hover = css.indexOf(":where(table > tbody > tr:hover)");
    expect(hover).toBeGreaterThan(css.indexOf("tr:nth-child(even)"));
    expect(css.slice(hover, hover + 90)).toContain("background: var(--hover)");
  });

  it("row 44: the payrolls tooltip passes through trueMinus", () => {
    expect(read("app", "components", "BarsLineChart.tsx")).toContain('trueMinus(`${Math.round(v).toLocaleString("en-US")}K`)');
  });

  it("row 20: the Analytics inputs keep the control height (no 36 px override)", () => {
    expect(read("app", "portfolio", "analytics", "Controls.tsx")).not.toMatch(/inputClass, "[^"]*\bh-9\b/);
    expect(read("app", "portfolio", "analytics", "Shocks.tsx")).not.toMatch(/inputClass, "[^"]*\bh-9\b/);
  });

  it("row 23 (series page): the chart's period picker has an 11 px track and 8 px segments", () => {
    const src = read("app", "components", "SeriesView.tsx");
    expect(src).toContain('label="Chart range" tone="muted" className="w-fit rounded-[11px]');
    expect(src).toContain("min-h-11 min-w-14 rounded-[8px]");
  });

  it("row 35 (the tile's 1Y label): meta text is at least 11 px", () => {
    expect(read("app", "components", "TileCard.tsx")).not.toContain("text-[10px]");
  });

  it("row 45: the custom shock starts with a true minus", () => {
    const src = read("app", "portfolio", "analytics", "Shocks.tsx");
    expect(src).toContain('EQUITY.has(c) ? "\u221220" : "0"');
    expect(src).not.toContain('"-20"');
  });
});
