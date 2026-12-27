// PLAN-0011 T8 (SPEC-0020 REQ-2004, AC-2003, AC-2013 page; ADR-0107): the portfolio sentence of the Weekly letter. One
// made-up portfolio — lots, a sale inside the week, a holding quoted in euros — whose week is small enough to work out
// by hand; the two saved figures must equal the hand figures AND what the Portfolios page's own functions give for the
// same week. Then the save step: first row wins, nothing for anyone but the owner, the two fixed lines.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { AnalyticsInputs, Instrument } from "@/lib/load-portfolio";
import { historyOf, currencyOf } from "@/lib/load-portfolio";
import { usdRateOf } from "@/lib/multi-currency";
import type { Point } from "@/lib/observations";
import { lineFromSteps, type Lot, type Sale } from "@/lib/portfolio-math";
import { usdSummary } from "@/lib/portfolio-summary";
import { benchmarkComposition, benchmarkLine } from "@/lib/wm/analytics";
import type { Basis } from "@/lib/wm/basis";
import { classifiedHoldings } from "@/lib/wm/holdings";
import { bookSteps, buildBook } from "@/lib/wm/performance";
import { PORTFOLIO_HEADING } from "@/lib/weekly-issue";
import { CLOSES_MISSING, NO_FLAGGED, lastTradingDay, portfolioSentence, weeklyPortfolioSection, weeklyReturns, type SavedWeek, type SectionSteps } from "@/lib/weekly-portfolio";

// lib/cached.ts (ADR-0104) keeps data in Next.js's data cache; nothing here reaches it
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => Promise<unknown>) => fn }));

const WEEK = "2026-12-18"; // a Friday
const TODAY = "2026-12-19";
const DAYS = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
const BUY = "2026-11-02";
/** A close on the buy date and on every weekday of the two weeks: `early` up to `from`, `late` from it on. */
const closes = (early: number, late: number, from: string): Point[] => [BUY, ...DAYS].map((date) => ({ date, value: date >= from ? late : early }));
const instrument = (symbol: string, currency: string, points: Point[]) => ({ symbol, name: `Sample ${symbol}`, quote: null, points, currency, type: "EQUITY", exchange: null, logo: {} }) as unknown as Instrument;

// AAA in dollars: 100, then 110 from Wednesday the 16th; 10 bought, 4 sold on the 16th at that day's close.
// EEE in euros: 200 all along; 5 held. One euro is 1.00 dollar, then 1.10 from Thursday the 17th.
// SPY 400, then 412 from the 15th (+3%); IEUR 50, then 49.50 from the 17th (−1%).
const fixture = () => {
  const instruments = new Map([
    ["AAA", instrument("AAA", "USD", closes(100, 110, "2026-12-16"))],
    ["EEE", instrument("EEE", "EUR", closes(200, 200, BUY))],
  ]);
  const lots: Lot[] = [
    { id: "l1", symbol: "AAA", quantity: 10, buyPrice: 100, buyDate: BUY },
    { id: "l2", symbol: "EEE", quantity: 5, buyPrice: 200, buyDate: BUY },
  ];
  const sales: Sale[] = [{ id: "s1", symbol: "AAA", quantity: 4, salePrice: 110, saleDate: "2026-12-16" }];
  const basis: Basis = {
    AAA: { firstDate: "2026-10-01", splits: [], rawClose: { [BUY]: 100, "2026-12-16": 110 } },
    EEE: { firstDate: "2026-10-01", splits: [], rawClose: { [BUY]: 200 } },
  };
  const rates = new Map<string, Point[]>([["EUR", [{ date: "2026-10-01", value: 1 }, { date: "2026-12-17", value: 1.1 }]]]);
  const inputs: AnalyticsInputs = {
    overrides: new Map([["AAA", "us_equity"], ["EEE", "europe_equity"]]),
    targets: new Map(),
    benchmarks: new Map([["SPY", closes(400, 412, "2026-12-15")], ["IEUR", closes(50, 49.5, "2026-12-17")]]),
    riskFree: [],
  };
  return { week: WEEK, today: TODAY, lots, sales, basis, instruments, rates, inputs };
};

// By hand. Friday the 11th: 10 × 100 + 5 × 200 × 1.00 = 2000. The 16th: 6 × 110 + 1000 = 1660 after 440 taken out:
// (1660 + 440) / 2000 = 1.05. The 17th: 660 + 5 × 200 × 1.10 = 1760: 1760 / 1660. Week: 1.05 × 1760 / 1660 − 1 = 11.3253%.
const BY_HAND_PORTFOLIO = (1.05 * 1760 / 1660 - 1) * 100;
// The benchmark at today's weights as the Portfolios page takes them (10 × 110 and 5 × 220: half and half):
// (1 + 0.5 × 3%) × (1 − 0.5 × 1%) − 1 = 0.9925%.
const BY_HAND_BENCHMARK = (1.015 * 0.995 - 1) * 100;

describe("the week's two figures (AC-2003)", () => {
  it("equal the figures worked out by hand, to two decimals: a sale inside the week is no loss, the euro's move counts", () => {
    const got = weeklyReturns(fixture());
    expect(got.kind).toBe("ok");
    if (got.kind !== "ok") return;
    expect(got.portfolioPct).toBeCloseTo(BY_HAND_PORTFOLIO, 6);
    expect(got.benchmarkPct).toBeCloseTo(BY_HAND_BENCHMARK, 6);
    expect([got.portfolioPct.toFixed(2), got.benchmarkPct.toFixed(2)]).toEqual(["11.33", "0.99"]);
  });

  it("equal what the Portfolios page's own lines show from the Friday before to the week's Friday", () => {
    const f = fixture();
    const got = weeklyReturns(f);
    // exactly the calls of app/portfolio/portfolios/page.tsx
    const { usd, summary } = usdSummary(f.lots, f.instruments, f.rates, f.today);
    const steps = bookSteps(buildBook(f.lots, usd.history, undefined, { sales: f.sales, basis: f.basis, local: historyOf(f.instruments), usdRate: usdRateOf(currencyOf(f.instruments), f.rates) }));
    const page = lineFromSteps(steps, "2026-12-11").filter((p) => p.date <= WEEK);
    const composition = benchmarkComposition(classifiedHoldings(summary.holdings, f.instruments, f.inputs.overrides));
    const bench = benchmarkLine(composition, f.inputs.benchmarks, "2026-12-11").filter((p) => p.date <= WEEK);
    expect(page[0]).toEqual({ date: "2026-12-11", value: 100 });
    expect(bench[0]).toEqual({ date: "2026-12-11", value: 100 });
    expect(got).toEqual({ kind: "ok", portfolioPct: expect.closeTo(page.at(-1)!.value - 100, 9), benchmarkPct: expect.closeTo(bench.at(-1)!.value - 100, 9) });
  });

  it("a lot bought after the week, and a close stored after it, change nothing", () => {
    const f = fixture();
    const before = weeklyReturns(f);
    f.instruments.get("AAA")!.points.push({ date: "2026-12-21", value: 150 });
    f.basis.AAA.rawClose["2026-12-21"] = 150;
    f.lots.push({ id: "l3", symbol: "AAA", quantity: 3, buyPrice: 150, buyDate: "2026-12-21" });
    const after = weeklyReturns({ ...f, today: "2026-12-22" });
    expect(after.kind).toBe("ok");
    if (before.kind !== "ok" || after.kind !== "ok") return;
    expect(after.portfolioPct).toBeCloseTo(before.portfolioPct, 9);
  });

  it("holdings of a tenth or more without a close at the end of the week: no figures", () => {
    const f = fixture();
    // EEE (well over a tenth) has no close on the week's Friday
    f.instruments.get("EEE")!.points.pop();
    expect(weeklyReturns(f)).toEqual({ kind: "closes-missing" });
  });

  it("holdings of a tenth or more without a close at the start of the week: no figures", () => {
    const f = fixture();
    const points = f.instruments.get("EEE")!.points;
    points.splice(points.findIndex((p) => p.date === "2026-12-11"), 1);
    expect(weeklyReturns(f)).toEqual({ kind: "closes-missing" });
  });

  it("a holding under a tenth without a close does not stop the figures", () => {
    const f = fixture();
    f.instruments.set("TINY", instrument("TINY", "USD", closes(10, 10, BUY).slice(0, -1))); // 1 × 10 of about 1770: under a tenth
    f.lots.push({ id: "l4", symbol: "TINY", quantity: 1, buyPrice: 10, buyDate: BUY });
    f.basis.TINY = { firstDate: "2026-10-01", splits: [], rawClose: { [BUY]: 10 } };
    f.inputs.overrides.set("TINY", "us_equity");
    expect(weeklyReturns(f).kind).toBe("ok");
  });

  it("a holding that cannot be valued at all, a benchmark fund without the week's closes, a week not yet stored: no figures", () => {
    const unpriced = fixture();
    unpriced.instruments.set("NONE", instrument("NONE", "USD", []));
    unpriced.lots.push({ id: "l5", symbol: "NONE", quantity: 1, buyPrice: 10, buyDate: BUY });
    expect(weeklyReturns(unpriced)).toEqual({ kind: "closes-missing" });
    const noFund = fixture();
    noFund.inputs.benchmarks.set("IEUR", noFund.inputs.benchmarks.get("IEUR")!.slice(0, -1));
    expect(weeklyReturns(noFund)).toEqual({ kind: "closes-missing" });
    expect(weeklyReturns({ ...fixture(), week: "2027-01-08" })).toEqual({ kind: "closes-missing" });
    expect(weeklyReturns({ ...fixture(), lots: [], sales: [] })).toEqual({ kind: "closes-missing" });
  });

  it("the end of a week whose Friday New York is closed is its Thursday", () => {
    expect(lastTradingDay("2026-12-18")).toBe("2026-12-18");
    expect(lastTradingDay("2026-12-25")).toBe("2026-12-24");
    expect(lastTradingDay("2026-07-03")).toBe("2026-07-02");
  });
});

describe("the sentence (REQ-2004)", () => {
  const saved: SavedWeek = { week: WEEK, portfolioPct: 11.33, benchmarkPct: 0.99, computedAt: "2026-12-19T06:05:00Z" };

  it("holds the two figures, their difference by subtraction, the day computed, and no other number", () => {
    const text = portfolioSentence(saved);
    expect(text).toBe("Your portfolio returned +11.33% in this week and its blended benchmark +0.99%: a difference of +10.34 percentage points. Computed on December 19, 2026.");
    expect(text.replace("December 19, 2026", "").match(/\d+(\.\d+)?/g)).toEqual(["11.33", "0.99", "10.34"]);
  });

  it("writes a loss and a lag with a true minus, and a zero without a sign", () => {
    expect(portfolioSentence({ ...saved, portfolioPct: -2.5, benchmarkPct: -2.5 })).toBe(
      "Your portfolio returned −2.50% in this week and its blended benchmark −2.50%: a difference of 0.00 percentage points. Computed on December 19, 2026.",
    );
    expect(portfolioSentence({ ...saved, portfolioPct: 0.1, benchmarkPct: 0.3 })).toContain("a difference of −0.20 percentage points");
  });

  it("the two fixed lines and the heading name no holding and hold no number (AC-2013)", () => {
    for (const line of [NO_FLAGGED, CLOSES_MISSING, PORTFOLIO_HEADING]) {
      expect(line).not.toMatch(/\d/);
      for (const word of ["AAA", "EEE", "Sample"]) expect(line).not.toContain(word);
    }
    expect(NO_FLAGGED).not.toBe(CLOSES_MISSING);
  });
});

describe("the save step (AC-2003)", () => {
  const steps = (over: Partial<SectionSteps> = {}) => {
    const rows: SavedWeek[] = [];
    const s: SectionSteps = {
      isOwner: vi.fn(async () => true),
      readSaved: vi.fn(async (week: string) => rows.find((r) => r.week === week) ?? null),
      compute: vi.fn(async () => ({ kind: "ok" as const, portfolioPct: BY_HAND_PORTFOLIO, benchmarkPct: BY_HAND_BENCHMARK })),
      save: vi.fn(async (week: string, portfolioPct: number, benchmarkPct: number) => {
        const row = { week, portfolioPct, benchmarkPct, computedAt: "2026-12-19T06:05:00Z" };
        rows.push(row);
        return row;
      }),
      ...over,
    };
    return { s, rows };
  };
  const SENTENCE = "Your portfolio returned +11.33% in this week and its blended benchmark +0.99%: a difference of +10.34 percentage points. Computed on December 19, 2026.";

  it("a week without a saved row: computed once, one row of two figures rounded to two decimals, the sentence shown", async () => {
    const { s, rows } = steps();
    expect(await weeklyPortfolioSection(WEEK, TODAY, s)).toEqual({ kind: "figures", text: SENTENCE });
    expect(rows).toEqual([{ week: WEEK, portfolioPct: 11.33, benchmarkPct: 0.99, computedAt: "2026-12-19T06:05:00Z" }]);
  });

  it("opened again after a lot was changed: the same figures, nothing computed, no second row", async () => {
    const { s, rows } = steps();
    await weeklyPortfolioSection(WEEK, TODAY, s);
    // the book has changed: a new computation would give other figures
    s.compute = vi.fn(async () => ({ kind: "ok" as const, portfolioPct: 55, benchmarkPct: 44 }));
    expect(await weeklyPortfolioSection(WEEK, "2026-12-30", s)).toEqual({ kind: "figures", text: SENTENCE });
    expect(s.compute).not.toHaveBeenCalled();
    expect(s.save).toHaveBeenCalledTimes(1);
    expect(rows).toHaveLength(1);
  });

  it("no flagged portfolio, or closes missing: the fixed line, and no row", async () => {
    for (const [kind, text] of [["not-flagged", NO_FLAGGED], ["closes-missing", CLOSES_MISSING]] as const) {
      const { s, rows } = steps({ compute: vi.fn(async () => ({ kind })) });
      expect(await weeklyPortfolioSection(WEEK, TODAY, s)).toEqual({ kind: "none", text });
      expect(s.save).not.toHaveBeenCalled();
      expect(rows).toEqual([]);
    }
  });

  it("a viewer or an account without a role: nothing is read, computed, saved or shown", async () => {
    const { s } = steps({ isOwner: vi.fn(async () => false) });
    expect(await weeklyPortfolioSection(WEEK, TODAY, s)).toBeNull();
    expect(s.readSaved).not.toHaveBeenCalled();
    expect(s.compute).not.toHaveBeenCalled();
    expect(s.save).not.toHaveBeenCalled();
  });

  it("a week that is not over, a day that is no Friday, no week at all: nothing, and not even the role is asked", async () => {
    for (const [week, today] of [[WEEK, WEEK], [WEEK, "2026-12-17"], ["2026-12-17", TODAY], ["2026-13-45", TODAY], ["x", TODAY], [null, TODAY]] as const) {
      const { s } = steps();
      expect(await weeklyPortfolioSection(week, today, s), `${week} on ${today}`).toBeNull();
      expect(s.isOwner).not.toHaveBeenCalled();
      expect(s.save).not.toHaveBeenCalled();
    }
  });

  it("a row that could not be saved is not shown; figures that are no numbers are never saved", async () => {
    const refused = steps({ save: vi.fn(async () => null) });
    expect(await weeklyPortfolioSection(WEEK, TODAY, refused.s)).toBeNull();
    const broken = steps({ compute: vi.fn(async () => ({ kind: "ok" as const, portfolioPct: NaN, benchmarkPct: 1 })) });
    expect(await weeklyPortfolioSection(WEEK, TODAY, broken.s)).toEqual({ kind: "none", text: CLOSES_MISSING });
    expect(broken.s.save).not.toHaveBeenCalled();
  });
});

describe("the portfolio is read only through ownerOnly() (REVIEW.md, ADR-0104)", () => {
  const source = readFileSync(path.resolve(__dirname, "../lib/weekly-portfolio.ts"), "utf-8");

  it("the module takes its portfolio reads from lib/cached.ts and names no portfolio table but the saved returns", () => {
    // the loaders that read lots, sales and portfolios are not imported here: only their cached, owner-only doors
    expect(source).not.toMatch(/\b(loadPortfolios|loadAnalyticsInputs|loadWatchlist|loadBasis|loadInstruments|loadSplits)\b/);
    expect(source).toMatch(/import \{[^}]*\bownerOnly\b[^}]*\} from "\.\/cached"/);
    const tables = [...source.matchAll(/\.from\("(\w+)"\)/g)].map((m) => m[1]);
    expect(new Set(tables)).toEqual(new Set(["weekly_returns"]));
    // one read of the saved row, inside ownerOnly(); one insert
    expect(tables).toHaveLength(2);
    expect(source.match(/\.select\(/g)).toHaveLength(2);
    expect(source).not.toMatch(/\.(update|delete|upsert|rpc)\(/);
  });
});
