// SPEC-0016 REQ-1631 / AC-1631 — the home page "Today": its helpers only choose from what the source pages' own
// functions return (the digest's four points, five Overview tiles),
// and its numbers come from the same functions as the pages it links to.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// lib/cached.ts (ADR-0104) keeps the Today block between requests in Next.js's data cache; here it keeps nothing, so
// every call below is the loader's own read
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => Promise<unknown>) => fn }));

import type { Digest } from "@/lib/load-digest";
import type { Instrument } from "@/lib/load-portfolio";
import type { SeriesData } from "@/lib/load-many";
import { buildTile, tileGroups, TILE_GROUPS } from "@/lib/overview";
import type { Lot } from "@/lib/portfolio-math";
import { summarise } from "@/lib/portfolio-math";
import { toUsdPortfolio } from "@/lib/multi-currency";
import { soldSummary, usdSummary } from "@/lib/portfolio-summary";
import { loadDayChange } from "@/lib/load-today";
import { COMPARE_FUNDS } from "@/lib/compare-funds";
import type { SeriesRow } from "@/lib/series-data";
import {
  cityTimes,
  dayBefore,
  digestHeadline,
  digestPoints,
  MARKET_IDS,
  MARKET_TILES,
  MARKETS_GROUP,
  marketTiles,
  needOlderCloses,
  publishedLately,
  RECENT_CLOSES_DAYS,
  tbilisiDay,
  tbilisiLongDate,
  todayCredits,
  todayPortfolio,
  writtenToday,
} from "@/lib/today";
import { HEADLINES_CREDIT } from "@/lib/registry";

describe("the day in Tbilisi (UTC+4)", () => {
  it("turns at 20:00 UTC", () => {
    expect(tbilisiDay("2026-12-13T19:59:59Z")).toBe("2026-12-13");
    expect(tbilisiDay("2026-12-13T20:00:00Z")).toBe("2026-12-14");
    expect(tbilisiDay(new Date("2026-12-31T21:00:00Z"))).toBe("2027-01-01");
    expect(dayBefore("2026-03-01")).toBe("2026-02-28");
    expect(dayBefore("2027-01-01")).toBe("2026-12-31");
    expect(tbilisiLongDate(new Date("2026-12-13T20:30:00Z"))).toBe("Monday, December 14");
  });
});

describe("the time in the three cities (SPEC-0023 AC-2303)", () => {
  const at = (iso: string) => cityTimes(new Date(iso)).map((c) => `${c.city} ${c.time}`);
  it("on both sides of the clock changes: London and New York move, on different days; Tbilisi never does", () => {
    expect(at("2027-01-12T12:00:00Z")).toEqual(["Tbilisi 16:00", "London 12:00", "New York 07:00"]);
    // 14 March 2027, 07:00 UTC: New York goes to summer time; London two weeks later
    expect(at("2027-03-14T06:59:00Z")).toEqual(["Tbilisi 10:59", "London 06:59", "New York 01:59"]);
    expect(at("2027-03-14T07:00:00Z")).toEqual(["Tbilisi 11:00", "London 07:00", "New York 03:00"]);
    expect(at("2027-03-28T00:59:00Z")).toEqual(["Tbilisi 04:59", "London 00:59", "New York 20:59"]);
    expect(at("2027-03-28T01:00:00Z")).toEqual(["Tbilisi 05:00", "London 02:00", "New York 21:00"]);
  });
  it("midnight reads 00:00", () => expect(at("2027-01-12T20:00:00Z")[0]).toBe("Tbilisi 00:00"));
});

// review C2 of pull request 2: the line of sources names Finnhub when a stored headline or its picture is shown
describe("the page's line of sources", () => {
  it("names each source once, in the order given, and no empty one", () => {
    expect(todayCredits(["a", "", "b", "a"], false)).toEqual(["a", "b"]);
    expect(todayCredits([], false)).toEqual([]);
  });
  it("names the headlines' source last when a stored headline or a story picture is shown, and never otherwise", () => {
    expect(todayCredits(["a"], true)).toEqual(["a", HEADLINES_CREDIT]);
    expect(todayCredits([], true)).toEqual([HEADLINES_CREDIT]);
    expect(todayCredits(["a"], false)).not.toContain(HEADLINES_CREDIT);
    expect(HEADLINES_CREDIT).toContain("Finnhub");
  });
});

describe("the Radar's items of today and yesterday", () => {
  const at = (iso: string) => ({ published_at: iso, title: iso });
  it("just after midnight in Tbilisi keeps the two Tbilisi days, not the last 48 hours and not the UTC days", () => {
    const now = new Date("2026-12-13T20:30:00Z"); // 00:30 on Dec 14 in Tbilisi
    const items = [
      at("2026-12-13T21:00:00Z"), // 01:00 on Dec 14, ahead of the clock: still today
      at("2026-12-13T20:10:00Z"), // 00:10 on Dec 14: today
      at("2026-12-13T19:50:00Z"), // 23:50 on Dec 13: yesterday
      at("2026-12-12T20:00:00Z"), // 00:00 on Dec 13: yesterday's first minute
      at("2026-12-12T19:59:59Z"), // 23:59:59 on Dec 12: the day before — out, though 24.5 hours old
      at("2026-12-11T12:00:00Z"),
      at("2026-12-14T20:00:00Z"), // Dec 15 in Tbilisi: tomorrow — out
    ];
    expect(publishedLately(items, now).map((i) => i.published_at)).toEqual([
      "2026-12-13T21:00:00Z", "2026-12-13T20:10:00Z", "2026-12-13T19:50:00Z", "2026-12-12T20:00:00Z",
    ]);
  });
  it("just before midnight keeps almost 48 hours, in the order given", () => {
    const now = new Date("2026-12-13T19:59:00Z"); // 23:59 on Dec 13
    const items = [at("2026-12-13T19:00:00Z"), at("2026-12-11T20:00:00Z"), at("2026-12-11T19:59:00Z")];
    expect(publishedLately(items, now)).toEqual(items.slice(0, 2));
    expect(publishedLately([], now)).toEqual([]);
  });
});

const digest = (createdAt: string): Digest =>
  ({
    id: 1,
    date: "2026-12-13",
    createdAt,
    model: "test",
    body: {
      headline: "Headline",
      sections: {
        equities: { text: "Stocks rose 0.4%.", cause_id: null },
        rates_fx: { text: "The 10-year eased to 4.12%.", cause_id: null },
        commodities: { text: "Gold at a 1-year high.", cause_id: null },
        macro: { text: "Payrolls on Friday.", cause_id: null },
      },
      watch_next: "",
      engine: {} as Digest["body"]["engine"],
      full: null,
      market_read: null,
      warnings: [],
    },
  }) satisfies Digest;

describe("the digest's four short points (SPEC-0023 AC-2315)", () => {
  it("are its four sections, in the digest's order, with the stored words untouched", () => {
    const points = digestPoints(digest("2026-12-13T05:00:00Z"));
    expect(points.map((p) => p.title)).toEqual(["Equities", "Rates & FX", "Commodities", "Macro"]);
    expect(points.map((p) => p.text)).toEqual(["Stocks rose 0.4%.", "The 10-year eased to 4.12%.", "Gold at a 1-year high.", "Payrolls on Friday."]);
  });
  it("each names the headline it cites — the one its tone is looked up by; none when it cites none or an unknown one", () => {
    const stored = digest("2026-12-13T05:00:00Z");
    stored.body.engine = { causes: { a1: { title: "Gold", link: "https://example.test/gold" } } } as unknown as Digest["body"]["engine"];
    stored.body.sections.commodities.cause_id = "a1";
    stored.body.sections.macro.cause_id = "constructor";
    expect(digestPoints(stored).map((p) => p.cites)).toEqual([null, null, "https://example.test/gold", null]);
  });
  // design/DESIGN.md "Figures": the minus sign U+2212, never a hyphen before a number (docs/perf/design-drift.md row 42);
  // the same conversion as the Overview's digest card, with trueMinus's own cases (tests/format.test.ts)
  it("a hyphen standing as a minus sign in a stored point or the headline is shown as the minus sign", () => {
    const stored = digest("2026-12-13T05:00:00Z");
    stored.body.headline = "Stocks slip -0.35% as the 10-year yield falls -6 bp";
    stored.body.sections.equities.text = "Small caps fell -0.35% (-9.10% this year), a loss of -$7.86.";
    stored.body.sections.rates_fx.text = "The well-known 10-year yield moved -6 bp on 2026-11-14.";
    stored.body.sections.commodities.text = "Brent held the 4.25-4.50% range; S&P-500 futures were flat.";
    expect(digestHeadline(stored)).toBe("Stocks slip −0.35% as the 10-year yield falls −6 bp");
    expect(digestPoints(stored).map((p) => p.text)).toEqual([
      "Small caps fell −0.35% (−9.10% this year), a loss of −$7.86.",
      "The well-known 10-year yield moved −6 bp on 2026-11-14.", // a word and a date keep their hyphens
      "Brent held the 4.25-4.50% range; S&P-500 futures were flat.", // a range and a name keep theirs
      "Payrolls on Friday.",
    ]);
  });
  it("the page shows the digest through these helpers, not the stored text", () => {
    const page = readFileSync(path.join(import.meta.dirname, "..", "app", "page.tsx"), "utf8");
    expect(page).toContain("{digestHeadline(digest)}");
    expect(page).not.toContain("digest.body.headline");
    expect(page).not.toMatch(/digest\.body\.sections/);
  });
  it("a digest is today's only when it was written on today's Tbilisi day", () => {
    const now = new Date("2026-12-13T20:30:00Z"); // Dec 14 in Tbilisi
    expect(writtenToday(digest("2026-12-13T20:05:00Z"), now)).toBe(true);
    expect(writtenToday(digest("2026-12-13T19:55:00Z"), now)).toBe(false); // written yesterday evening
  });
});

const NOW = new Date("2026-12-11T15:00:00Z");
function series(shareable: boolean): Map<string, SeriesData> {
  const out = new Map<string, SeriesData>();
  MARKET_IDS.forEach((id, i) => {
    const row = {
      id, source_id: "yahoo", title: id, short_title: id, units: "US dollars", unit_symbol: "", frequency: "Daily, Close",
      stale_after_business_days: 3, credit_line: "test",
    } as unknown as SeriesRow;
    const points = [
      { date: "2025-12-10", value: 90 + i },
      { date: "2026-12-09", value: 100 + i },
      { date: "2026-12-10", value: 101.5 + i * 2 },
    ];
    out.set(id, { row, shareable, points, lastUpdate: null });
  });
  return out;
}
const keysOf = (tiles: { key: string }[]) => tiles.map((t) => t["key"]);

describe("five markets", () => {
  it("are the first five tiles of the Overview's Markets group, each exactly what buildTile makes for the Overview", () => {
    const data = series(true);
    const tiles = marketTiles(tileGroups(data, "owner", NOW, [MARKETS_GROUP]));
    expect(tiles).toHaveLength(MARKET_TILES);
    expect(MARKETS_GROUP).toBe(TILE_GROUPS[0]);
    expect(MARKETS_GROUP.title).toBe("Markets");
    expect(tiles).toEqual(MARKETS_GROUP.tiles.slice(0, MARKET_TILES).map((def) => buildTile(def, data, "owner", NOW)));
    // and the same five the Overview itself gets when it builds every group
    expect(tiles).toEqual(tileGroups(data, "owner", NOW)[0].tiles.slice(0, MARKET_TILES));
    expect(tiles[0].changes[0].text).toBe("+$1.50 (+1.50%)");
  });
  it("a fall is written with the minus sign before the dollar and a space before the bracket (owner, 2026-12-15)", () => {
    const data = series(true);
    const id = MARKET_IDS[0];
    const s = data.get(id)!;
    data.set(id, { ...s, points: [{ date: "2025-12-10", value: 90 }, { date: "2026-12-09", value: 100 }, { date: "2026-12-10", value: 98.5 }] });
    const tile = marketTiles(tileGroups(data, "owner", NOW, [MARKETS_GROUP]))[0];
    expect(tile.changes[0].text).toBe("−$1.50 (−1.50%)");
    expect(tile.changes[0].sign).toBe(-1);
    expect(tile.changes[0].text).not.toMatch(/-|\$−/);
    // flat: no sign at all
    data.set(id, { ...s, points: [{ date: "2025-12-10", value: 90 }, { date: "2026-12-09", value: 100 }, { date: "2026-12-10", value: 100 }] });
    const flat = marketTiles(tileGroups(data, "owner", NOW, [MARKETS_GROUP]))[0];
    expect(flat.changes[0].text).toBe("$0.00 (0.00%)");
    expect(flat.changes[0].sign).toBe(0);
  });
  it("a viewer gets no value from a non-shareable source", () => {
    const tiles = marketTiles(tileGroups(series(false), "viewer", NOW, [MARKETS_GROUP]));
    expect(tiles.filter((t) => t.value !== null)).toEqual([]);
  });
  it("an ETF without data is left out, as on the Overview, and the next tile moves up", () => {
    const data = series(true);
    data.get(MARKET_IDS[1])!.points = [];
    const tiles = marketTiles(tileGroups(data, "owner", NOW, [MARKETS_GROUP]));
    expect(keysOf(tiles)).toEqual(keysOf(tileGroups(data, "owner", NOW)[0].tiles.slice(0, MARKET_TILES)));
    expect(keysOf(tiles).some((k) => k.startsWith(`${MARKET_IDS[1]}-`))).toBe(false);
  });
});

// ---------------------------------------------------------------- the portfolio's day change

function weekdays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}
const TODAY = "2026-12-11";
const DAYS = weekdays("2024-01-01", "2026-12-10");
const instrument = (symbol: string, currency: string, start: number, step: number, days = DAYS): Instrument => ({
  symbol, name: symbol, quote: null, currency, type: "EQUITY", exchange: null, logo: {},
  points: days.map((date, i) => ({ date, value: Math.round((start + Math.sin(i / 7) * step + i * 0.01) * 100) / 100 })),
});
const FULL = new Map<string, Instrument>([
  ["AAA", instrument("AAA", "USD", 100, 3)],
  ["BBB.L", instrument("BBB.L", "GBP", 20, 1)],
  // has not traded for months: its last two closes are older than the short window
  ["OLD", instrument("OLD", "USD", 50, 2, DAYS.filter((d) => d < "2026-06-01"))],
]);
const RATES = new Map([["GBP", DAYS.map((date, i) => ({ date, value: 1.25 + Math.cos(i / 11) * 0.03 }))]]);
const LOTS: Lot[] = [
  { id: "1", symbol: "AAA", quantity: 10, buyPrice: 95, buyDate: "2024-03-01" },
  { id: "2", symbol: "AAA", quantity: 5, buyPrice: 104, buyDate: "2026-12-10" }, // bought on the latest close's date
  { id: "3", symbol: "BBB.L", quantity: 300, buyPrice: 19.5, buyDate: "2025-02-03" },
  { id: "4", symbol: "OLD", quantity: 40, buyPrice: 48, buyDate: "2024-05-06" },
];
const since = new Date(Date.parse(`${TODAY}T00:00:00Z`) - RECENT_CLOSES_DAYS * 86_400_000).toISOString().slice(0, 10);
const recent = () => new Map([...FULL].map(([s, i]) => [s, { ...i, points: i.points.filter((p) => p.date >= since) }]));

describe("the portfolio Today shows (owner, 2026-12-20 — PLAN-0003 T24)", () => {
  const p = (id: string, showOnToday: boolean) => ({ id, name: id, showOnToday });

  it("is the one flagged Show on Today, wherever it stands in the list", () => {
    expect(todayPortfolio([p("a", false), p("b", true), p("c", false)])?.id).toBe("b");
    expect(todayPortfolio([p("a", true)])?.id).toBe("a");
  });

  it("is none when nothing is flagged — the state after the migration — never the first portfolio as a stand-in", () => {
    expect(todayPortfolio([p("a", false), p("b", false)])).toBeNull();
    expect(todayPortfolio([])).toBeNull();
  });

  it("with no portfolio flagged the loader reads the list of portfolios and nothing else, and answers not-flagged", async () => {
    const asked: string[] = [];
    // the least of a data client the loader touches: the role, then the list of portfolios — every row unflagged
    const client = {
      // the signed-in account's id (lib/cached.ts ownerOnly() keys the owner's entries with it)
      auth: { getSession: async () => ({ data: { session: { access_token: `x.${Buffer.from(JSON.stringify({ sub: "user-1" })).toString("base64url")}.x` } } }) },
      rpc: async (name: string) => (asked.push(`rpc ${name}`), { data: "owner", error: null }),
      schema: (schema: string) => ({
        rpc: async (name: string) => (asked.push(`rpc ${schema}.${name}`), { data: "owner", error: null }),
        from: (table: string) => {
          asked.push(`${schema}.${table}`);
          if (`${schema}.${table}` !== "portfolio.portfolios") throw new Error(`read ${schema}.${table} with no portfolio flagged`);
          return { select: () => ({ order: async () => ({ data: [{ id: "a", name: "First", show_on_today: false }, { id: "b", name: "Second" }], error: null }) }) };
        },
      }),
    };
    const answer = await loadDayChange(client as never, new Date("2026-12-20T10:00:00Z"));
    expect(answer).toEqual({ kind: "not-flagged" });
    expect(asked.filter((a) => !a.startsWith("rpc "))).toEqual(["portfolio.portfolios"]);
  });
});

describe("the portfolio's day change", () => {
  it("counts what is held after a sale: soldSummary's day change is the close's move on the quantity held today", () => {
    // 10 AAA bought, 4 sold: the day change is 6 × the last close's move, not 10 ×
    const lots: Lot[] = [{ id: "1", symbol: "AAA", quantity: 10, buyPrice: 95, buyDate: "2024-03-01" }];
    const points = FULL.get("AAA")!.points;
    const rawClose = Object.fromEntries(points.map((q) => [q.date, q.value]));
    const basis = { AAA: { firstDate: points[0].date, splits: [], rawClose } };
    const saleDate = points[points.length - 5].date;
    const sales = [{ id: "s", symbol: "AAA", quantity: 4, salePrice: 100, saleDate }];
    const instruments = new Map([["AAA", FULL.get("AAA")!]]);
    const before = soldSummary({ lots, sales: [], basis }, instruments, RATES, TODAY);
    const after = soldSummary({ lots, sales, basis }, instruments, RATES, TODAY);
    expect(before.totals.dayChange).toBe(before.summary.totals.dayChange);
    expect(before.totals.dayChange).not.toBe(0);
    expect(after.totals.dayChange).toBeCloseTo(before.totals.dayChange * 0.6, 9);
    expect(after.sold.holdings[0].quantity).toBe(6);
  });

  it("is the Portfolios page's own sum: toUsdPortfolio then summarise, nothing else", () => {
    const { usd, summary } = usdSummary(LOTS, FULL, RATES, TODAY);
    const history = new Map([...FULL].map(([s, i]) => [s, i.points]));
    const byHand = toUsdPortfolio(LOTS, history, (s) => FULL.get(s)!.currency, RATES, TODAY);
    expect(usd).toEqual(byHand);
    expect(summary).toEqual(summarise(byHand.lots, byHand.history));
    expect(summary.totals.dayChange).not.toBe(0);
  });

  it("read over the short window, with the thin holdings read again in full, equals the full ten-year read", () => {
    const full = usdSummary(LOTS, FULL, RATES, TODAY).summary;
    const short = recent();
    const thin = needOlderCloses([...short.keys()], short);
    expect(thin).toEqual(["OLD"]);
    // without the second read the day change would be wrong — the case the second read exists for
    expect(usdSummary(LOTS, short, RATES, TODAY).summary.totals.dayChange).not.toBe(full.totals.dayChange);
    for (const s of thin) short.set(s, FULL.get(s)!);
    const today = usdSummary(LOTS, short, RATES, TODAY).summary;
    expect(today.totals.dayChange).toBe(full.totals.dayChange);
    expect(today.totals.dayChangePct).toBe(full.totals.dayChangePct);
    expect(today.totals.marketValue).toBe(full.totals.marketValue);
    expect(today.unpriced).toEqual(full.unpriced);
  });

  it("names a holding with fewer than two recent closes, and none when every holding has two", () => {
    const pts = (n: number) => ({ points: Array.from({ length: n }, (_, i) => ({ date: `2026-12-0${i + 1}`, value: 1 })) });
    expect(needOlderCloses(["A", "B", "C", "D"], new Map([["A", pts(2)], ["B", pts(1)], ["C", pts(0)]]))).toEqual(["B", "C", "D"]);
    expect(needOlderCloses(["A"], new Map([["A", pts(5)]]))).toEqual([]);
  });
});

// ---------------------------------------------------------------- the same functions as the source pages

const read = (file: string) => readFileSync(path.resolve(__dirname, "..", file), "utf-8");
const imported = (source: string, from: string): string[] =>
  [...source.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"([^"]+)"/g)]
    .filter((m) => m[2] === from)
    .flatMap((m) => m[1].split(",").map((n) => n.trim()).filter(Boolean));

describe("Today's numbers come from the same functions as the pages it links to (AC-1631)", () => {
  const today = read("app/page.tsx");
  const loader = read("lib/load-today.ts");
  const helpers = read("lib/today.ts");

  it("markets: the Overview and Today read the same funds over the same window, and Today has no tiles of its own", () => {
    const overview = read("app/markets/page.tsx");
    for (const page of [overview, today]) {
      expect(imported(page, "@/lib/overview")).toEqual(expect.arrayContaining(["DAILY_WINDOW_DAYS", "daysBefore"]));
      expect(page).toMatch(/since: daysBefore\(now, DAILY_WINDOW_DAYS\)/);
    }
    expect(imported(overview, "@/lib/overview")).toContain("tileGroups");
    expect(overview).toMatch(/tileGroups\(loaded\.series, loaded\.role, now/);
    // SPEC-0023 REQ-2301: the five tiles are gone from Today; its chart shows funds the Overview has
    expect(today).not.toMatch(/tileGroups|marketTiles|KeyFigures/);
    const onOverview = TILE_GROUPS.flatMap((g) => g.tiles.map((t) => JSON.stringify(t)));
    for (const { id } of COMPARE_FUNDS) expect(onOverview.some((t) => t.includes(`"${id}"`)), id).toBe(true);
  });

  it("portfolio: the Portfolios page and the day-change loader (unused since SPEC-0023) both sum with soldSummary, after the same loaders and the same windows", () => {
    // PLAN-0003 T24: the one call is soldSummary — usdSummary, FIFO in US dollars, sellView — so a portfolio with
    // sales, a split or a lot without a price basis has the same day change on both pages
    const portfolios = read("app/portfolio/portfolios/page.tsx");
    const summary = read("lib/portfolio-summary.ts");
    expect(imported(portfolios, "@/lib/portfolio-summary")).toEqual(expect.arrayContaining(["soldSummary", "yearsBack", "CLOSES_YEARS"]));
    expect(portfolios).toMatch(/soldSummary\(data, instruments, rates, today\)/);
    expect(portfolios).toMatch(/loadUsdRates\(supabase, instruments\.values\(\), since\)/);
    expect(portfolios).toMatch(/const since = yearsBack\(now, CLOSES_YEARS\)/);
    expect(portfolios).toMatch(/loadPortfolios\(supabase, typeof wanted === "string" \? wanted : null, since\)/);
    expect(imported(loader, "./portfolio-summary")).toEqual(expect.arrayContaining(["soldSummary", "yearsBack", "CLOSES_YEARS"]));
    expect(loader).toMatch(/soldSummary\(data, instruments, rates, /);
    expect(loader).toMatch(/const full = yearsBack\(now, CLOSES_YEARS\)/);
    expect(loader).toMatch(/loadUsdRates\(supabase, instruments\.values\(\), full\)/);
    // no `?p=`, and the page's own window (the price basis is read for the day a lot lands on): the flagged portfolio
    expect(loader).toMatch(/loadPortfolios\(supabase, null, full, \{ choose: todayPortfolio \}\)/);
    expect(imported(loader, "./today")).toContain("todayPortfolio");
    // neither page sums with anything else on the way
    for (const source of [portfolios, loader]) expect(source).not.toMatch(/sellView\(|usdSummary\(|fifoInUsd\(/);
    expect(summary).toMatch(/return \{ usd, summary, sold, \.\.\.sellView\(sold, summary\) \}/);
    // SPEC-0023 REQ-2301: the portfolio block is gone from Today
    expect(today).not.toMatch(/load-today|loadDayChange|loadPortfolios|dayChange/);
    expect(portfolios).toMatch(/signedMoney\(totals\.dayChange\)/);
    expect(portfolios).toMatch(/signedPct\(totals\.dayChangePct\)/);
  });

  it("digest and Radar: the same loaders and the Radar's own order", () => {
    // since ADR-0104 (night N3, ec58b81) Today reads both through the cache module, which wraps those same loaders
    const cached = read("lib/cached.ts");
    expect(imported(today, "@/lib/cached")).toEqual(expect.arrayContaining(["cachedDigests as loadDigests", "cachedFeed as loadFeed"]));
    expect(imported(cached, "./load-digest")).toContain("loadDigests");
    expect(imported(cached, "./load-feed")).toContain("loadFeed");
    expect(imported(today, "@/lib/radar-query")).toContain("applyRadar");
  });

  it("Today computes nothing itself: no module that does arithmetic on values is imported, and none is written", () => {
    // "fx" stands for its rate arithmetic; the page takes only its one format, localMoney, which the Watchlist uses too
    expect(imported(today, "@/lib/fx")).toEqual(["localMoney"]);
    const calculators = ["transforms", "portfolio-math", "multi-currency", "chart-math", "fx", "observations"];
    for (const source of [today, helpers, loader]) {
      const values = [...source.matchAll(/import\s+(type\s+)?\{[^}]*\}\s+from\s+"([^"]+)"/g)].filter((m) => !m[1] && !(source === today && m[2] === "@/lib/fx")).map((m) => m[2]);
      for (const c of calculators) expect(values.filter((v) => v.endsWith(`/${c}`))).toEqual([]);
      expect(source).not.toMatch(/Math\.|toFixed|Number\(|parseFloat/);
    }
    // the page reaches the database only through the source pages' loaders
    expect(today).not.toMatch(/\.schema\(|\.from\(|fetch\(/);
    expect(loader).not.toMatch(/\.schema\(|\.from\(|fetch\(/);
  });
});
