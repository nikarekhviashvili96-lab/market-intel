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
