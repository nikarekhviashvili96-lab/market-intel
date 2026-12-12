// D-064 item 1: the text of the methodology drawer. Every formula here is the one the code in web/lib/wm/ runs.
import { STRESS_WINDOWS } from "@/lib/wm/risk";

const F = ({ term, children }: { term: string; children: React.ReactNode }) => (
  <>
    <dt>{term}</dt>
    <dd className="mb-2 text-muted-foreground">{children}</dd>
  </>
);

export default function MethodologyText() {
  return (
    <>
      <section className="flex flex-col gap-2">
        <h3>The data</h3>
        <p>
          Daily simple returns from stored closes adjusted for dividends and splits, in US dollars (each close at the
          official rate of its own day). Both the portfolio and the benchmark are today&apos;s mix applied to history,
          rebalanced daily: neither is the portfolio&apos;s real past. The benchmark blends one ETF per asset class by
          today&apos;s weights. A year has 252 trading days. Sample statistics (n − 1) unless a line says otherwise.
        </p>
        <p>
          <strong>Holidays.</strong> The dates are every day any of the markets traded; a holding&apos;s last close is
          carried over its own market&apos;s holidays, so its return there is 0. These zero days slightly lower the
          measured volatility and correlation.
        </p>
        <p>
          <strong>Close times.</strong> Markets close at different times (Tokyo, then London, then New York): a
          day&apos;s close in one market can already reflect news another market prices only the next day, which
          lowers measured daily correlations between them.
        </p>
        <p>
          <strong>Short histories.</strong> A holding with fewer daily returns in the window than 90 % of its trading
          days (1Y 226, 3Y 680, 5Y 1,134) is left out of the window&apos;s figures and named; its numbers are never
          guessed. Missing values show &ldquo;—&rdquo;.
        </p>
      </section>
      <section>
        <h3>Return and risk</h3>
        <dl>
          <F term="Return, a year">Geometric: (Π(1 + r))^(252 / n) − 1.</F>
          <F term="Volatility">Standard deviation of daily returns × √252.</F>
          <F term="Sharpe">(Return − Rf) ÷ volatility; Rf = average 3-month Treasury yield (FRED DGS3MO) over the window.</F>
          <F term="Sortino">
            (Return − Rf) ÷ downside deviation; downside deviation = √(Σ min(r − τ, 0)² ÷ n) × √252, τ = the daily
            risk-free rate (1 + Rf)^(1/252) − 1, every day in n.
          </F>
          <F term="Calmar">Return, a year ÷ |max drawdown| over the same window.</F>
          <F term="Beta, alpha, tracking error, information ratio">
            β = cov(p, b) ÷ var(b); Jensen&apos;s alpha = Rp − [Rf + β(Rb − Rf)]; tracking error = σ(p − b) × √252;
            information ratio = (Rp − Rb) ÷ tracking error.
          </F>
          <F term="VaR 95 %, 1 day">Historical: the loss at the ⌊0.05 · n⌋-th worst day. In dollars: × the value of the holdings in the calculation.</F>
          <F term="Expected shortfall (CVaR) 97.5 %, 1 day">The average of the worst ⌈0.025 · n⌉ daily returns, as a loss.</F>
          <F term="Up / down capture">
            On whole calendar months: over the months the benchmark rose, the portfolio&apos;s geometric mean monthly
            return ÷ the benchmark&apos;s; the same over the months it fell. 100 % = moves like the benchmark.
          </F>
          <F term="Best / worst month, % positive months">Whole calendar months only (a month the window cuts is left out).</F>
          <F term="Skew and kurtosis">Of the monthly returns, population moments: skew = m3 ÷ m2^1.5; excess kurtosis = m4 ÷ m2² − 3 (0 for a normal distribution).</F>
        </dl>
      </section>
      <section>
        <h3>Risk decomposition</h3>
        <p className="text-muted-foreground">
          Euler contributions with weights w and the covariance matrix Σ of daily returns: σp = √(wᵀΣw); holding i adds
          w_i(Σw)_i ÷ σp to the volatility (× √252), so the parts add up to the total. Its share of the risk is
          w_i(Σw)_i ÷ σp², and its part of VaR is that share × the portfolio&apos;s VaR — the parts add up to the VaR.
        </p>
      </section>
      <section>
        <h3>Drawdowns and rolling figures</h3>
        <p className="text-muted-foreground">
          Underwater = growth index ÷ its running high − 1. A drawdown runs from a high, through its low, to the first
          day back at that high (&ldquo;not recovered&rdquo; when the window ends first); lengths in trading days.
          Rolling figures use the last 252 daily returns, one point a day; Rf for rolling Sharpe is the window&apos;s
          average.
        </p>
      </section>
      <section>
        <h3>Scenarios</h3>
        <p className="text-muted-foreground">
          Stress tests hold today&apos;s holdings unchanged through each window, from the last close on or before its
          start to the last on or before its end (an edge close more than a week old counts as no history: the holding
          is excluded). Holding i returns r_i; with w_i its share of the included value it adds w_i · r_i (pp) and
          value_i · r_i ($). Windows: {STRESS_WINDOWS.map((w) => `${w.label} (${w.detail})`).join("; ")}. No 2008: we
          keep ten years of prices. Custom shocks move each asset class&apos;s holdings by the given %. The market
          shock line is β × shock, β measured against SPY over the window.
        </p>
      </section>
      <section>
        <h3>Planning (Monte Carlo)</h3>
        <p className="text-muted-foreground">
          1,000 paths, monthly steps, a fixed seed. Each month: value = max(value × (1 + r) + contribution −
          withdrawal, 0). r is drawn with replacement from the window&apos;s whole monthly returns (bootstrap), or from
          a normal distribution with monthly μ = (1 + μ_year)^(1/12) − 1 and σ = σ_year ÷ √12. Real values divide by
          (1 + inflation)^(months ÷ 12). Percentiles are nearest-rank. Probability of loss: the final value is below
          the start plus contributions minus withdrawals. Illustrative, not a forecast.
        </p>
      </section>
    </>
  );
}
