// design/DESIGN.md section 3 "Figures": a negative number shows the minus sign U+2212, never a hyphen. The digest is
// stored with hyphens (the engine's figures and the writer's prose), so the page converts them where it shows them
// (docs/perf/design-drift.md rows 37–43). A hyphen that is not a sign — "10-year", a date, a range — stays.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import DigestCard from "@/app/components/DigestCard";
import DigestFull from "@/app/components/DigestFull";
import DigestTrends from "@/app/components/DigestTrends";
import { signedNumber } from "@/lib/format";
import type { AssetView, Digest } from "@/lib/load-digest";

afterEach(cleanup);

/** A hyphen standing as a sign before a figure: at the start, after a space or after an opening bracket. */
const HYPHEN_SIGN = /(?:^|[\s(])-(?:[A-Z]{3}\s?|[$£€¥₾])?\.?\d/;

const asset: AssetView = {
  id: "SPX",
  name: "S&P 500",
  news: { label: "Bearish", count: 4, counts: { Bullish: 1, Neutral: 0, Bearish: 3 }, net: -50 },
  positioning: {
    asset: "SPX",
    market: "E-mini S&P 500",
    group: "leveraged funds",
    report_date: "2026-11-24",
    report_text: "Nov 24, 2026",
    net: -248360,
    side: "short",
    net_text: "-248,360 contracts",
    percentile: 31,
    percentile_text: "31st percentile",
    crowding: "neutral",
    crowding_text: "neutral (net -248,360)",
    weeks: 156,
    change: -3870,
    change_text: "-3,870",
  },
  overall: "mixed",
};

const digest: Digest = {
  id: 1,
  date: "2026-11-30",
  createdAt: "2026-11-30T12:40:00Z",
  model: "sample",
  body: {
    headline: "Stocks slip -0.35% as the 10-year yield falls -6 bp",
    sections: {
      equities: { text: "Short equities: small caps fell -0.35%.", cause_id: null },
      rates_fx: { text: "Short rates: the 10-year yield moved -6 bp.", cause_id: null },
      commodities: { text: "Short commodities: Brent fell -2.93%.", cause_id: null },
      macro: { text: "Short macro: payrolls changed by -12K on 2026-11-14.", cause_id: null },
    },
    watch_next: "Watch whether the 2s10s spread, at -3 bp on the day, holds the 4.25-4.50% range.",
    engine: {
      close_date: "2026-11-28",
      sections: {
        equities: [
          { id: "IWM", name: "Russell 2000 (IWM)", value: "231.04", change: "-0.35%", direction: "down", context: "1W -0.80% · 1M +0.95% · YTD -6.10%" },
        ],
        rates_fx: [{ id: "DGS10", name: "10-Year Treasury", value: "4.12%", change: "-6 bp", direction: "down", context: "1W -11 bp · 1M -19 bp" }],
        commodities: [],
        macro: [],
      },
      vix: { level_text: "17.85", band: "normal" },
      breadth: { up: 4, down: 8, flat: 1, total: 13, text: "4 of 13 up" },
      sentiment: { counts: { Bullish: 1, Neutral: 1, Bearish: 4 }, total: 6, net: -50, top_bullish: [], top_bearish: [] },
      causes: {},
      changes: {
        since_close_date: "2026-11-27",
        net: { now: -50, prev: -18, delta: -32 },
        vix_band: { now: "normal", prev: "normal", now_level: "17.85", prev_level: "16.20" },
        breadth: { now: "4 of 13 up", prev: "7 of 13 up" },
      },
      assets: [asset],
    },
    full: {
      sections: {
        equities: { text: "Full equities: over the month small caps are down -4.20% (-9.10% this year).", cause_id: null },
        rates_fx: { text: "Full rates: the 2-year yield moved -3 bp.", cause_id: null },
        commodities: { text: "Full commodities: Brent is -6.75% over the month.", cause_id: null },
        macro: { text: "Full macro: the well-known year-over-year rate eased.", cause_id: null },
      },
      our_read: { text: "Our view: a -6 bp move in the 10-year is not a flight to safety.", cause_id: null },
      risks: [{ text: "A payrolls print below -50K would test the rally.", cause_id: null }],
    },
    market_read: { text: "Market view: breadth is narrow and net sentiment is -50.", cause_id: null },
    warnings: [],
  },
};

describe("signedNumber", () => {
  it("a plus for a rise, the minus sign U+2212 for a fall, nothing for zero", () => {
    expect(signedNumber(17)).toBe("+17");
    expect(signedNumber(-3)).toBe("−3");
    expect(signedNumber(-100)).toBe("−100");
    expect(signedNumber(-0.5)).toBe("−0.5");
    expect(signedNumber(0)).toBe("0");
  });
});

describe("the digest shows no hyphen as a minus sign", () => {
  it("the fixture itself is stored with hyphens", () => {
    expect(HYPHEN_SIGN.test(JSON.stringify(digest.body).replace(/"/g, " "))).toBe(true);
  });

  it("the Overview card: headline, section texts, Market read, net score, watch next", () => {
    const { container } = render(<DigestCard digest={digest} title="Today's digest" pageLink owner={false} />);
    const text = container.textContent ?? "";
    // the owner's order of 2026-12-27: the card leads to the digest's page and names no archive; no dated address
    const links = [...container.querySelectorAll("a")].filter((a) => a.getAttribute("href")?.startsWith("/markets/digest"));
    expect(links.map((a) => a.getAttribute("href"))).toEqual(expect.arrayContaining(["/markets/digest"]));
    expect(links.map((a) => a.textContent)).toContain("Full digest");
    expect(links.every((a) => a.getAttribute("href") === "/markets/digest")).toBe(true);
    expect(text).not.toMatch(/archive/i);
    expect(text).toContain("Stocks slip −0.35% as the 10-year yield falls −6 bp");
    expect(text).toContain("small caps fell −0.35%");
    expect(text).toContain("payrolls changed by −12K on 2026-11-14"); // the date keeps its hyphens
    expect(text).toContain("net sentiment is −50");
    expect(text).toContain("net −50"); // the AI-scored headlines' net score
    expect(text).toContain("at −3 bp on the day, holds the 4.25-4.50% range"); // a range keeps its hyphen
    for (const node of container.querySelectorAll("h2, p, li, span, dd")) {
      expect(node.textContent ?? "", "a hyphen stands as a minus sign").not.toMatch(HYPHEN_SIGN);
    }
  });

  it("the full digest: context lines, full texts, Our read, what changed, positioning, risks", () => {
    const { container } = render(<DigestFull digest={digest} owner={false} />);
    const text = container.textContent ?? "";
    expect(text).toContain("1W −0.80% · 1M +0.95% · YTD −6.10%");
    expect(text).toContain("down −4.20% (−9.10% this year)");
    expect(text).toContain("a −6 bp move in the 10-year");
    expect(text).toContain("the well-known year-over-year rate"); // words keep their hyphens
    expect(text).toContain("below −50K");
    const changes = container.querySelector("[data-testid=digest-changes]")?.textContent ?? "";
    expect(changes).toContain("−18");
    expect(changes).toContain("−50");
    expect(changes).toContain("−32");
    const card = container.querySelector("[data-testid=asset-card]")?.textContent ?? "";
    expect(card).toContain("Speculators net short −248,360 contracts");
    expect(card).toContain("Neutral (net −248,360)");
    expect(card).toContain("−3,870 vs last week");
    for (const node of container.querySelectorAll("h2, p, li, span, dd")) {
      expect(node.textContent ?? "", "a hyphen stands as a minus sign").not.toMatch(HYPHEN_SIGN);
    }
  });

  it("sentiment over time: the table of the same figures", () => {
    const points = [
      { date: "2026-11-27", label: "Nov 27", net: -18, vix: 16.2, up: 7, total: 13 },
      { date: "2026-11-28", label: "Nov 28", net: -50, vix: 17.85, up: 4, total: 13 },
    ];
    const { container } = render(<DigestTrends points={points} />);
    const cells = [...container.querySelectorAll("tbody td")].map((td) => td.textContent ?? "");
    expect(cells).toContain("−18");
    expect(cells).toContain("−50");
    for (const cell of cells) expect(cell).not.toMatch(HYPHEN_SIGN);
  });
});
