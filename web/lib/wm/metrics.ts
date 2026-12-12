// SPEC-0007 REQ-705: the risk metrics, each a pure function over daily simple returns (fractions, 0.01 = 1 %).
// Sample statistics (n − 1); 252 trading days a year. Tested on hand-computed fixtures in web/tests/wm-metrics.test.ts.

export const DAYS_PER_YEAR = 252;

export function mean(xs: readonly number[]): number {
  return xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : NaN;
}

/** Sample covariance (n − 1). */
export function covariance(xs: readonly number[], ys: readonly number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return NaN;
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let s = 0;
  for (let i = 0; i < n; i++) s += (xs[i] - mx) * (ys[i] - my);
  return s / (n - 1);
}

export const stdev = (xs: readonly number[]): number => Math.sqrt(covariance(xs, xs));

/** Geometric annualised return: (Π(1 + r))^(252 / n) − 1. */
export function annualisedReturn(returns: readonly number[]): number {
  if (!returns.length) return NaN;
  const growth = returns.reduce((g, r) => g * (1 + r), 1);
  return growth ** (DAYS_PER_YEAR / returns.length) - 1;
}

/** Daily σ × √252. */
export const volatility = (returns: readonly number[]): number => stdev(returns) * Math.sqrt(DAYS_PER_YEAR);

/** (Rp − Rf) / σ, all annual. */
export function sharpe(returns: readonly number[], riskFree: number): number {
  return (annualisedReturn(returns) - riskFree) / volatility(returns);
}

/** cov(p, b) / var(b). */
export function beta(portfolio: readonly number[], benchmark: readonly number[]): number {
  return covariance(portfolio, benchmark) / covariance(benchmark, benchmark);
}

/** Jensen's alpha, annual: Rp − [Rf + β (Rb − Rf)]. */
export function jensenAlpha(portfolio: readonly number[], benchmark: readonly number[], riskFree: number): number {
  return annualisedReturn(portfolio) - (riskFree + beta(portfolio, benchmark) * (annualisedReturn(benchmark) - riskFree));
}

export function activeReturns(portfolio: readonly number[], benchmark: readonly number[]): number[] {
  return portfolio.map((r, i) => r - benchmark[i]);
}

/** σ of daily active returns × √252. */
export const trackingError = (portfolio: readonly number[], benchmark: readonly number[]): number =>
  volatility(activeReturns(portfolio, benchmark));

/** Annualised active return (Rp − Rb) / tracking error. */
export function informationRatio(portfolio: readonly number[], benchmark: readonly number[]): number {
  return (annualisedReturn(portfolio) - annualisedReturn(benchmark)) / trackingError(portfolio, benchmark);
}

export type Drawdown = { depth: number; peakDate: string; troughDate: string };

/**
 * The deepest fall of the growth index from a running peak. `dates[0]` is the window's first close (index 1);
 * `returns[i]` is the return into `dates[i + 1]`. Depth is negative (−0.2 = −20 %); 0 when it never fell.
 */
export function maxDrawdown(dates: readonly string[], returns: readonly number[]): Drawdown {
  let index = 1;
  let peak = 1;
  let peakDate = dates[0];
  const worst: Drawdown = { depth: 0, peakDate: dates[0], troughDate: dates[0] };
  returns.forEach((r, i) => {
    index *= 1 + r;
    const date = dates[i + 1];
    if (index > peak) {
      peak = index;
      peakDate = date;
    }
    const depth = index / peak - 1;
    if (depth < worst.depth) Object.assign(worst, { depth, peakDate, troughDate: date });
  });
  return worst;
}

/**
 * 1-day historical VaR at 95 %: the loss at the 5th percentile of the daily returns, as a positive fraction. The
 * percentile is the lower empirical one: the ⌊0.05 · n⌋-th smallest return (0-based). Negative = no loss expected.
 */
export function historicalVar95(returns: readonly number[]): number {
  if (!returns.length) return NaN;
  const sorted = [...returns].sort((a, b) => a - b);
  return -sorted[Math.floor(0.05 * sorted.length)];
}

/** Pearson correlation. */
export function correlation(xs: readonly number[], ys: readonly number[]): number {
  return covariance(xs, ys) / Math.sqrt(covariance(xs, xs) * covariance(ys, ys));
}

// D-064 (owner's Batch 1): the further risk and return measures. Same conventions as above.

/** The daily rate equivalent to an annual one: (1 + R)^(1/252) − 1. */
export const dailyRate = (annual: number): number => (1 + annual) ** (1 / DAYS_PER_YEAR) - 1;

/**
 * Downside deviation, annual: √(Σ min(r − τ, 0)² / n) × √252, τ = the daily risk-free rate (every day counts in n).
 */
export function downsideDeviation(returns: readonly number[], riskFree: number): number {
  if (!returns.length) return NaN;
  const tau = dailyRate(riskFree);
  const s = returns.reduce((a, r) => a + Math.min(r - tau, 0) ** 2, 0);
  return Math.sqrt(s / returns.length) * Math.sqrt(DAYS_PER_YEAR);
}

/** Sortino: (Rp − Rf) / downside deviation. */
export function sortino(returns: readonly number[], riskFree: number): number {
  return (annualisedReturn(returns) - riskFree) / downsideDeviation(returns, riskFree);
}

/** Calmar: annualised return / |max drawdown| over the same window (NaN when it never fell). */
export function calmar(annualReturn: number, maxDrawdownDepth: number): number {
  return maxDrawdownDepth < 0 ? annualReturn / Math.abs(maxDrawdownDepth) : NaN;
}

/**
 * Expected shortfall (CVaR) at `level` (0.975): the average of the worst ⌈(1 − level) · n⌉ daily returns (at least
 * one), as a positive loss.
 */
export function expectedShortfall(returns: readonly number[], level = 0.975): number {
  if (!returns.length) return NaN;
  const sorted = [...returns].sort((a, b) => a - b);
  const k = Math.max(1, Math.ceil((1 - level) * sorted.length - 1e-9));
  return -mean(sorted.slice(0, k));
}

/** Geometric mean return per period: (Π(1 + r))^(1/n) − 1. */
const geoMean = (rs: readonly number[]): number => rs.reduce((g, r) => g * (1 + r), 1) ** (1 / rs.length) - 1;

/**
 * Up and down capture on monthly returns (Morningstar's form): over the months the benchmark rose, the portfolio's
 * geometric mean monthly return ÷ the benchmark's; the same over the months it fell. 1 = 100 %. NaN without such months.
 */
export function captureRatios(portfolio: readonly number[], benchmark: readonly number[]): { up: number; down: number } {
  const pick = (up: boolean) => {
    const idx = benchmark.flatMap((b, i) => ((up ? b > 0 : b < 0) && i < portfolio.length ? [i] : []));
    if (!idx.length) return NaN;
    return geoMean(idx.map((i) => portfolio[i])) / geoMean(idx.map((i) => benchmark[i]));
  };
  return { up: pick(true), down: pick(false) };
}

/** Population central moment k: Σ(x − μ)^k / n. */
function moment(xs: readonly number[], k: number): number {
  const m = mean(xs);
  return xs.reduce((a, x) => a + (x - m) ** k, 0) / xs.length;
}

/** Skewness, population moments: m3 / m2^1.5 (NaN under three values or no spread). */
export function skewness(xs: readonly number[]): number {
  if (xs.length < 3) return NaN;
  const m2 = moment(xs, 2);
  return m2 > 0 ? moment(xs, 3) / m2 ** 1.5 : NaN;
}

/** Excess kurtosis, population moments: m4 / m2² − 3 (0 for a normal distribution). */
export function excessKurtosis(xs: readonly number[]): number {
  if (xs.length < 4) return NaN;
  const m2 = moment(xs, 2);
  return m2 > 0 ? moment(xs, 4) / m2 ** 2 - 3 : NaN;
}

export type Bin = { from: number; to: number; count: number };

/** Equal-width bins [from, to) on multiples of `width`, from the lowest value's bin to the highest's, empty ones kept. */
export function histogram(xs: readonly number[], width: number): Bin[] {
  if (!xs.length || !(width > 0)) return [];
  const bin = (x: number) => Math.floor(x / width + 1e-9);
  const lo = Math.min(...xs.map(bin));
  const hi = Math.max(...xs.map(bin));
  const out: Bin[] = [];
  for (let b = lo; b <= hi; b++) out.push({ from: b * width, to: (b + 1) * width, count: 0 });
  for (const x of xs) out[bin(x) - lo].count++;
  return out;
}
