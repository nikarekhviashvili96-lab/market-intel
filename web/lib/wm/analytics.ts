// SPEC-0007: one call that turns a portfolio's current holdings, the stored closes, the benchmark ETFs' closes and
// DGS3MO into everything the Analytics tab shows. Runs on the server; the result is plain data (no owner data is logged).
import type { Point } from "../observations";
import { ASSET_CLASSES, classInfo, type AssetClass } from "./classes";
import { rolling, topDrawdowns, underwater, type Episode, type RollingPoint } from "./drawdowns";
import {
  annualisedReturn,
  beta,
  calmar,
  captureRatios,
  correlation,
  excessKurtosis,
  expectedShortfall,
  histogram,
  historicalVar95,
  skewness,
  sortino,
  type Bin,
  informationRatio,
  jensenAlpha,
  maxDrawdown,
  mean,
  sharpe,
  trackingError,
  volatility,
  type Drawdown,
} from "./metrics";
import { riskContributions, type Contribution } from "./risk";
import { alignReturns, constantMix, indexLine, monthlyReturns, minObservations, observationsSince, windowStart, type Window } from "./series";

export type HoldingInput = { symbol: string; marketValue: number; assetClass: AssetClass };
export type Composition = { etf: string; assetClass: AssetClass; label: string; weight: number }[];

/** Benchmark weights = the holdings' current market-value weights summed by their class's ETF (%; largest first). */
export function benchmarkComposition(holdings: readonly HoldingInput[]): Composition {
  const total = holdings.reduce((a, h) => a + h.marketValue, 0);
  if (total <= 0) return [];
  const byClass = new Map<AssetClass, number>();
  for (const h of holdings) byClass.set(h.assetClass, (byClass.get(h.assetClass) ?? 0) + h.marketValue);
  return [...byClass.entries()]
    .map(([assetClass, v]) => ({ etf: classInfo(assetClass).etf, assetClass, label: classInfo(assetClass).label, weight: (v / total) * 100 }))
    .sort((a, b) => b.weight - a.weight || a.etf.localeCompare(b.etf));
}

export type Metrics = {
  portfolioReturn: number;
  benchmarkReturn: number;
  riskFree: number;
  sharpe: number;
  alpha: number;
  beta: number;
  trackingError: number;
  volatility: number;
  maxDrawdown: Drawdown;
  informationRatio: number;
  var95: number;
  /** VaR % × the value of the holdings in the calculation (left-out holdings are not in it). */
  var95Usd: number;
  /** That value, USD. */
  includedValue: number;
};
/** The same headline figures for the blended benchmark (the KPI strip's differences). */
export type BenchmarkMetrics = { ret: number; volatility: number; sharpe: number; sortino: number; maxDrawdown: number; var95: number };

/** D-064: the further measures. Monthly figures use whole calendar months only. */
export type Extra = {
  sortino: number;
  calmar: number;
  /** 1-day expected shortfall at 97.5 %, a positive loss fraction. */
  es975: number;
  es975Usd: number;
  upCapture: number;
  downCapture: number;
  bestMonth: number;
  worstMonth: number;
  positiveMonths: number;
  skew: number;
  kurtosis: number;
  histogram: Bin[];
  months: number;
  /** Beta of the portfolio vs SPY (the market-shock line), on its own SPY-aligned dates; null without SPY's closes. */
  betaSpy: number | null;
};

export type HoldingStat = {
  symbol: string;
  weight: number;
  ret: number;
  volatility: number;
  sharpe: number;
  bestMonth: number;
  worstMonth: number;
  positiveMonths: number;
  months: number;
};

/** Best, worst and share of positive months (NaN without any whole month). */
function monthStats(monthly: readonly number[]) {
  if (!monthly.length) return { bestMonth: NaN, worstMonth: NaN, positiveMonths: NaN, months: 0 };
  return {
    bestMonth: Math.max(...monthly),
    worstMonth: Math.min(...monthly),
    positiveMonths: monthly.filter((r) => r > 0).length / monthly.length,
    months: monthly.length,
  };
}

export type ScatterPoint = { label: string; kind: "holding" | "portfolio" | "benchmark"; volatility: number; ret: number; weight: number };

export type Analytics =
  | { kind: "empty"; reason: string; window: Window; minimum: number; flagged: { symbol: string; observations: number }[] }
  | {
      kind: "ok";
      window: Window;
      minimum: number;
      start: string;
      asOf: string;
      observations: number;
      included: string[];
      flagged: { symbol: string; observations: number }[];
      composition: Composition;
      metrics: Metrics;
      correlation: { symbols: string[]; matrix: number[][] };
      scatter: ScatterPoint[];
      monthly: number[];
      value: number;
      lines: { portfolio: Point[]; benchmark: Point[] };
      benchmark: BenchmarkMetrics;
      extra: Extra;
      holdingStats: HoldingStat[];
      contributions: Contribution[];
      underwater: { portfolio: Point[]; benchmark: Point[] };
      drawdowns: Episode[];
      rolling: RollingPoint[];
    };

/** The latest date on which every one of these symbols has a close (the window ends there). */
function commonLatest(history: Map<string, readonly Point[]>, symbols: readonly string[]): string | null {
  let latest: string | null = null;
  for (const s of symbols) {
    const d = history.get(s)?.at(-1)?.date;
    if (!d) return null;
    if (latest === null || d < latest) latest = d;
  }
  return latest;
}

export function computeAnalytics(input: {
  holdings: readonly HoldingInput[];
  history: Map<string, readonly Point[]>;
  riskFree: readonly Point[];
  window: Window;
}): Analytics {
  const { holdings, history, window } = input;
  const value = holdings.reduce((a, h) => a + h.marketValue, 0);
  const priced = holdings.filter((h) => h.marketValue > 0 && (history.get(h.symbol)?.length ?? 0) > 0);
  const latest = commonLatest(history, priced.map((h) => h.symbol));
  if (!priced.length || !latest) return { kind: "empty", reason: "No priced holdings yet.", window, minimum: minObservations(window), flagged: [] };
  const start = windowStart(latest, window);
  const minimum = minObservations(window);
  const flagged = priced
    .map((h) => ({ symbol: h.symbol, observations: observationsSince(history.get(h.symbol), start) }))
    .filter((f) => f.observations < minimum);
  const included = priced.filter((h) => !flagged.some((f) => f.symbol === h.symbol));
  if (!included.length) {
    return { kind: "empty", reason: `No holding has ${minimum} daily returns in this window.`, window, minimum, flagged };
  }
  const composition = benchmarkComposition(included);
  const etfs = composition.map((c) => c.etf);
  const shortEtf = etfs.find((e) => observationsSince(history.get(e), start) < minimum);
  if (shortEtf) {
    return { kind: "empty", reason: `The benchmark ETF ${shortEtf} has no ${window} history yet — it arrives with the next daily update.`, window, minimum, flagged };
  }
  const symbols = [...new Set([...included.map((h) => h.symbol), ...etfs])];
  const end = commonLatest(history, symbols) ?? latest;
  const { dates, returns } = alignReturns(history, symbols, start, end);
  if (dates.length < 3) return { kind: "empty", reason: "Too few common dates in this window.", window, minimum, flagged };

  const rp = constantMix(returns, new Map(included.map((h) => [h.symbol, h.marketValue])));
  const rb = constantMix(returns, new Map(composition.map((c) => [c.etf, c.weight])));
  const rf = input.riskFree.filter((p) => p.date >= dates[0] && p.date <= end).map((p) => p.value / 100);
  const riskFree = rf.length ? mean(rf) : 0;
  const var95 = historicalVar95(rp);
  const includedValue = included.reduce((a, h) => a + h.marketValue, 0);
  const metrics: Metrics = {
    portfolioReturn: annualisedReturn(rp),
    benchmarkReturn: annualisedReturn(rb),
    riskFree,
    sharpe: sharpe(rp, riskFree),
    alpha: jensenAlpha(rp, rb, riskFree),
    beta: beta(rp, rb),
    trackingError: trackingError(rp, rb),
    volatility: volatility(rp),
    maxDrawdown: maxDrawdown(dates, rp),
    informationRatio: informationRatio(rp, rb),
    var95,
    var95Usd: var95 * includedValue,
    includedValue,
  };

  const monthly = monthlyReturns(dates, rp);
  const monthlyB = monthlyReturns(dates, rb);
  const capture = captureRatios(monthly, monthlyB);
  const es975 = expectedShortfall(rp, 0.975);
  const rbDrawdown = maxDrawdown(dates, rb).depth;
  const benchmark: BenchmarkMetrics = {
    ret: metrics.benchmarkReturn,
    volatility: volatility(rb),
    sharpe: sharpe(rb, riskFree),
    sortino: sortino(rb, riskFree),
    maxDrawdown: rbDrawdown,
    var95: historicalVar95(rb),
  };
  const extra: Extra = {
    sortino: sortino(rp, riskFree),
    calmar: calmar(metrics.portfolioReturn, metrics.maxDrawdown.depth),
    es975,
    es975Usd: es975 * includedValue,
    upCapture: capture.up,
    downCapture: capture.down,
    ...monthStats(monthly),
    skew: skewness(monthly),
    kurtosis: excessKurtosis(monthly),
    histogram: histogram(monthly, 0.01),
    betaSpy: betaToSpy(history, included, start, end),
  };
  const holdingStats: HoldingStat[] = included
    .map((h) => {
      const r = returns.get(h.symbol)!;
      return {
        symbol: h.symbol,
        weight: h.marketValue / includedValue,
        ret: annualisedReturn(r),
        volatility: volatility(r),
        sharpe: sharpe(r, riskFree),
        ...monthStats(monthlyReturns(dates, r)),
      };
    })
    .sort((a, b) => b.weight - a.weight);

  const held = included.map((h) => h.symbol).sort();
  const matrix = held.map((a) => held.map((b) => (a === b ? 1 : correlation(returns.get(a)!, returns.get(b)!))));
  const scatter: ScatterPoint[] = [
    ...included.map((h) => ({
      label: h.symbol,
      kind: "holding" as const,
      volatility: volatility(returns.get(h.symbol)!),
      ret: annualisedReturn(returns.get(h.symbol)!),
      weight: (h.marketValue / includedValue) * 100,
    })),
    { label: "Portfolio", kind: "portfolio", volatility: metrics.volatility, ret: metrics.portfolioReturn, weight: 0 },
    { label: "Benchmark", kind: "benchmark", volatility: volatility(rb), ret: metrics.benchmarkReturn, weight: 0 },
  ];

  return {
    kind: "ok",
    window,
    minimum,
    start: dates[0],
    asOf: end,
    observations: rp.length,
    included: held,
    flagged,
    composition,
    metrics,
    correlation: { symbols: held, matrix },
    scatter,
    monthly,
    value,
    lines: { portfolio: indexLine(dates, rp), benchmark: indexLine(dates, rb) },
    benchmark,
    extra,
    holdingStats,
    contributions: riskContributions(returns, included, var95).sort((a, b) => b.share - a.share),
    underwater: { portfolio: underwater(dates, rp), benchmark: underwater(dates, rb) },
    drawdowns: topDrawdowns(dates, rp, 5),
    rolling: rolling(dates, rp, rb, riskFree),
  };
}

/** β of today's mix vs SPY, aligned on its own dates (the holdings and SPY); null without SPY's closes in the window. */
function betaToSpy(history: Map<string, readonly Point[]>, included: readonly HoldingInput[], start: string, end: string): number | null {
  if (!history.get("SPY")?.some((p) => p.date >= start)) return null;
  const { returns } = alignReturns(history, [...new Set([...included.map((h) => h.symbol), "SPY"])], start, end);
  const rp = constantMix(returns, new Map(included.map((h) => [h.symbol, h.marketValue])));
  const b = beta(rp, returns.get("SPY")!);
  return Number.isFinite(b) ? b : null;
}

/** The blended benchmark alone as a line = 100 at the first common date on or after `start` (the Portfolios chart). */
export function benchmarkLine(composition: Composition, history: Map<string, readonly Point[]>, start: string): Point[] {
  if (!composition.length) return [];
  const etfs = composition.map((c) => c.etf);
  const { dates, returns } = alignReturns(history, etfs, start);
  return indexLine(dates, constantMix(returns, new Map(composition.map((c) => [c.etf, c.weight]))));
}

/** Current weights by asset class (% of the given holdings' value), every class listed. */
export function classWeights(holdings: readonly HoldingInput[]): { assetClass: AssetClass; label: string; weight: number }[] {
  const total = holdings.reduce((a, h) => a + h.marketValue, 0);
  return ASSET_CLASSES.map((c) => ({
    assetClass: c.key,
    label: c.label,
    weight: total > 0 ? (holdings.filter((h) => h.assetClass === c.key).reduce((a, h) => a + h.marketValue, 0) / total) * 100 : 0,
  }));
}
