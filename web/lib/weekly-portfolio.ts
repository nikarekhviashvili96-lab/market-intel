// The Weekly letter's one sentence about the owner's portfolio (SPEC-0020 REQ-2004, AC-2003, AC-2013; ADR-0107;
// PLAN-0011 T8): the flagged portfolio's return and its blended benchmark's over the letter's week, in percent, and
// their difference. Computed here, on the site, in the owner's own session — never by the job, and no model sees or
// writes a figure: the two numbers come from the Portfolios page's own functions (the book's time-weighted steps,
// lib/wm/performance.ts; the blended benchmark's line, lib/wm/analytics.ts) and the sentence from one fixed template.
//
// The first row saved for a week (`portfolio.weekly_returns`: the week's Friday, two percentages, the time) is what
// every later opening shows; the table refuses a change. Nothing else is saved: no name, ticker, weight or amount.
//
// Who gets what: every record of the portfolio is read through `ownerOnly()` (lib/cached.ts; REVIEW.md's invariant,
// ADR-0104), which refuses any role but the owner before anything is looked up; a viewer or an account without a role
// is answered `null` before that — nothing read, computed, saved or shown.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedAnalyticsInputs, cachedPortfolios, cachedUsdRates, ownerOnly } from "./cached";
import { ISSUE_DATE_FORMAT } from "./issues";
import { currencyOf, gate, historyOf, type AnalyticsInputs, type Instrument } from "./load-portfolio";
import { CALENDARS } from "./market-hours";
import { signedPct } from "./money-format";
import { usdRateOf, type UsdRates } from "./multi-currency";
import type { Point } from "./observations";
import { lineFromSteps, type Lot, type Sale } from "./portfolio-math";
import { CLOSES_YEARS, usdSummary, yearsBack } from "./portfolio-summary";
import { todayPortfolio } from "./today";
import type { PortfolioSection } from "./weekly-issue";
import { benchmarkComposition, benchmarkLine } from "./wm/analytics";
import type { Basis } from "./wm/basis";
import { classifiedHoldings } from "./wm/holdings";
import { bookSteps, buildBook, type Book } from "./wm/performance";

/** The two fixed lines (REQ-2004, AC-2013): they name no holding and hold no number. */
export const NO_FLAGGED = "No figures for this week: no portfolio is flagged “Show on Today”.";
export const CLOSES_MISSING = "No figures for this week: holdings that make up a tenth or more of the flagged portfolio, or its benchmark, have no stored close at the start or the end of the week.";

/** Holdings without a close that together reach this share of the portfolio stop the figures (REQ-2004). */
export const MISSING_SHARE = 0.1;

export type WeekReturns = { kind: "ok"; portfolioPct: number; benchmarkPct: number } | { kind: "closes-missing" };
export type WeekOutcome = WeekReturns | { kind: "not-flagged" };
export type SavedWeek = { week: string; portfolioPct: number; benchmarkPct: number; computedAt: string };

const DAY_MS = 86_400_000;
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
/** A real calendar date that is a Friday — the only kind of week the table takes. */
const isFriday = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date && new Date(`${date}T00:00:00Z`).getUTCDay() === 5;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** The last day New York traded in the week that ends on this Friday: the Friday, or the day before it when the
 *  exchange was closed (lib/market-hours.ts, the table of docs/domain/market-hours.md; outside its years: the Friday). */
export function lastTradingDay(friday: string): string {
  const closed = CALENDARS["New York"]?.closed;
  let day = friday;
  for (let back = 0; back < 4 && closed?.has(day); back++) day = addDays(day, -1);
  return day;
}

/** Is there a close of its own for the end of the week that ends on `friday` — on its last trading day or after? */
const hasClose = (points: readonly Point[] | undefined, friday: string) => {
  const from = lastTradingDay(friday);
  return (points ?? []).some((p) => p.value > 0 && p.date >= from && p.date <= friday);
};
/** The index of the last of these ascending dates on or before `day`; −1 when there is none. */
function lastOnOrBefore(dates: readonly string[], day: string): number {
  let i = dates.length - 1;
  while (i >= 0 && dates[i] > day) i--;
  return i;
}

/** Do the holdings without a close of their own at this end of the week reach a tenth of the book's value there? */
function tenthWithoutClose(book: Book, history: ReadonlyMap<string, readonly Point[]>, i: number, friday: string): boolean {
  const total = book.value[i];
  if (!(total > 0)) return false;
  let without = 0;
  for (const [symbol, part] of book.parts) if (part.value[i] > 0 && !hasClose(history.get(symbol), friday)) without += part.value[i];
  return without / total >= MISSING_SHARE - 1e-12;
}

/**
 * The two figures of one week, from the Friday before (`week` − 7 days) to the week's Friday, each end at the last
 * stored close on or before it — with the calls of the Portfolios page (app/portfolio/portfolios/page.tsx): the lots
 * and closes in US dollars, the book with the recorded sales and entered prices, its time-weighted steps chained; and
 * the blended benchmark at the weights that page shows today. `closes-missing`: holdings of a tenth or more (or a
 * holding that cannot be valued at all, whose share is therefore unknown), or a benchmark fund, have no close at
 * either end — or nothing was held in the week.
 */
export function weeklyReturns(input: {
  week: string;
  today: string;
  lots: readonly Lot[];
  sales: readonly Sale[];
  basis: Basis;
  instruments: Map<string, Instrument>;
  rates: UsdRates;
  inputs: AnalyticsInputs;
}): WeekReturns {
  const MISSING = { kind: "closes-missing" } as const;
  const { week, today, lots, sales, basis, instruments, rates, inputs } = input;
  const before = addDays(week, -7);
  const { usd, summary } = usdSummary(lots, instruments, rates, today);
  const book = buildBook(lots, usd.history, undefined, { sales, basis, local: historyOf(instruments), usdRate: usdRateOf(currencyOf(instruments), rates) });
  const unvalued = new Set([...book.excluded, ...book.pending, ...book.noRate, ...usd.noRate, ...book.unavailable.map((u) => u.symbol)]);
  if (lots.some((l) => l.buyDate <= week && unvalued.has(l.symbol))) return MISSING;
  const end = lastOnOrBefore(book.dates, week);
  const start = lastOnOrBefore(book.dates, before);
  if (end < 0 || book.dates[end] <= before) return MISSING;
  if (tenthWithoutClose(book, usd.history, end, week) || (start >= 0 && tenthWithoutClose(book, usd.history, start, before))) return MISSING;
  // a book that begins inside the week starts from the money put in on its first day (lineFromSteps)
  const line = lineFromSteps(bookSteps(book), start >= 0 ? book.dates[start] : addDays(before, 1)).filter((p) => p.date <= week);
  const last = line.at(-1);
  if (!last) return MISSING;
  const portfolio = last.value / (start >= 0 ? line[0].value : 100) - 1;

  const composition = benchmarkComposition(classifiedHoldings(summary.holdings, instruments, inputs.overrides));
  if (!composition.length) return MISSING;
  const funds = composition.map((c) => inputs.benchmarks.get(c.etf) ?? []);
  if (funds.some((points) => !hasClose(points, before) || !hasClose(points, week))) return MISSING;
  const from = funds.flatMap((points) => points.filter((p) => p.date <= before).map((p) => p.date)).reduce((m, d) => (d > m ? d : m), "");
  const bench = benchmarkLine(composition, inputs.benchmarks, from).filter((p) => p.date <= week);
  const [first, latest] = [bench.at(0), bench.at(-1)];
  if (!first || !latest || first.date > before || latest.date <= before) return MISSING;
  const benchmark = latest.value / first.value - 1;
  if (!Number.isFinite(portfolio) || !Number.isFinite(benchmark)) return MISSING;
  return { kind: "ok", portfolioPct: portfolio * 100, benchmarkPct: benchmark * 100 };
}

/** The sentence, from one fixed template: the two saved figures, their difference (a subtraction made here) in
 *  percentage points, and the day they were computed. No other number. */
export function portfolioSentence(saved: SavedWeek): string {
  const difference = signedPct(round2(saved.portfolioPct) - round2(saved.benchmarkPct)).replace("%", "");
  const day = ISSUE_DATE_FORMAT.format(new Date(saved.computedAt));
  return `Your portfolio returned ${signedPct(saved.portfolioPct)} in this week and its blended benchmark ${signedPct(saved.benchmarkPct)}: a difference of ${difference} percentage points. Computed on ${day}.`;
}

export type SectionSteps = {
  isOwner: () => Promise<boolean>;
  /** The week's saved row, or null. */
  readSaved: (week: string) => Promise<SavedWeek | null>;
  compute: (week: string) => Promise<WeekOutcome>;
  /** Saves the week's row and gives back the row that now stands for the week; null when none could be saved. */
  save: (week: string, portfolioPct: number, benchmarkPct: number) => Promise<SavedWeek | null>;
};

/**
 * The save step (REQ-2004): a saved week is shown as it was saved — nothing is computed again; a week without a row
 * is computed once and saved, both figures rounded to two decimals, and the saved row is what is shown. With no
 * flagged portfolio or with closes missing nothing is saved and the fixed line is the answer. null — nothing at all —
 * for anyone but the owner, for a week that is not over (the table takes a week from the day after its Friday) and
 * when the row could not be saved: an unsaved figure is never shown, it could differ the next time.
 */
export async function weeklyPortfolioSection(week: string | null, today: string, steps: SectionSteps): Promise<PortfolioSection | null> {
  if (!week || !isFriday(week) || week >= today) return null;
  if (!(await steps.isOwner())) return null;
  const figures = (saved: SavedWeek): PortfolioSection => ({ kind: "figures", text: portfolioSentence(saved) });
  const saved = await steps.readSaved(week);
  if (saved) return figures(saved);
  const outcome = await steps.compute(week);
  if (outcome.kind === "not-flagged") return { kind: "none", text: NO_FLAGGED };
  if (outcome.kind !== "ok" || !Number.isFinite(outcome.portfolioPct) || !Number.isFinite(outcome.benchmarkPct)) return { kind: "none", text: CLOSES_MISSING };
  const row = await steps.save(week, round2(outcome.portfolioPct), round2(outcome.benchmarkPct));
  return row ? figures(row) : null;
}

const COLUMNS = "week, portfolio_pct, benchmark_pct, computed_at";

function savedRow(raw: unknown): SavedWeek | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const [portfolioPct, benchmarkPct] = [Number(r.portfolio_pct), Number(r.benchmark_pct)];
  if (typeof r.week !== "string" || typeof r.computed_at !== "string" || !Number.isFinite(Date.parse(r.computed_at))) return null;
  if (r.portfolio_pct === null || r.benchmark_pct === null || !Number.isFinite(portfolioPct) || !Number.isFinite(benchmarkPct)) return null;
  return { week: r.week, portfolioPct, benchmarkPct, computedAt: r.computed_at };
}

/**
 * The section for the letter of the week that ends on `week` (its Friday, "YYYY-MM-DD"), in the signed-in session of
 * `supabase`. The saved row and every record the figures are computed from are read through `ownerOnly()`; the one
 * write is the insert of the week's row, which the database lets only the owner make, once per week. A week another
 * request saved a moment earlier is read back and shown. A failure never stops the letter: the section is left out.
 */
export async function loadWeeklyPortfolio(supabase: SupabaseClient, week: string | null, now: Date): Promise<PortfolioSection | null> {
  const readSaved = (wanted: string) =>
    ownerOnly<SavedWeek | null>(
      supabase,
      // a week without a row is asked again; a saved row never changes, so it may be kept
      { what: "weekly-return", params: { week: wanted }, tags: ["portfolio"], age: "portfolio", keep: (v) => v !== null },
      async () => {
        const answer = await supabase.schema("portfolio").from("weekly_returns").select(COLUMNS).eq("week", wanted).limit(1);
        if (answer.error) throw new Error("weekly returns: the saved week could not be read");
        return savedRow((answer.data as unknown[])[0]);
      },
    );
  const today = now.toISOString().slice(0, 10);
  try {
    return await weeklyPortfolioSection(week, today, {
      isOwner: async () => (await gate(supabase)) === null,
      readSaved,
      compute: async (wanted) => {
        // the Portfolios page's own window: a lot's price basis is read for the day the lot lands on
        const since = yearsBack(now, CLOSES_YEARS);
        const data = await cachedPortfolios(supabase, null, since, { choose: todayPortfolio });
        if (data.kind !== "ok") throw new Error("weekly returns: the portfolios could not be read");
        if (!data.selected) return { kind: "not-flagged" };
        const { lots, sales, basis, instruments } = data;
        const [rates, inputs] = await Promise.all([
          cachedUsdRates(supabase, instruments.values(), since),
          cachedAnalyticsInputs(supabase, null, yearsBack(now, 5), historyOf(instruments)),
        ]);
        return weeklyReturns({ week: wanted, today, lots, sales, basis, instruments, rates, inputs });
      },
      save: async (wanted, portfolioPct, benchmarkPct) => {
        const answer = await supabase.schema("portfolio").from("weekly_returns").insert({ week: wanted, portfolio_pct: portfolioPct, benchmark_pct: benchmarkPct }).select(COLUMNS);
        if (!answer.error) return savedRow((answer.data as unknown[])[0]);
        // the week has a row already (another request was first): that row stands
        return answer.error.code === "23505" ? readSaved(wanted) : null;
      },
    });
  } catch {
    console.error("weekly letter: the portfolio section could not be prepared"); // a fixed text: no figure, no holding
    return null;
  }
}
