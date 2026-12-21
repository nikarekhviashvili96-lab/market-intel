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
      <section>
        <h3>Performance on the real lots (D-065)</h3>
        <dl>
          <F term="The book">
            Each lot enters on its ticker&apos;s first close on or after its buy date (the first stored close when bought earlier) at the
            price you entered, not at that day&apos;s close; from then on it is worth quantity × each day&apos;s close (carried over the
            ticker&apos;s holidays), in US dollars. Money put in on day d is the lots entering that day at their entered prices; money
            taken out is the proceeds of the sales landing on it. F(d) = money put in − money taken out.
          </F>
          <F term="Sales (the flow convention)">
            A recorded sale is money leaving the portfolio at the close of its sale date (the first stored close on or after it): F(d) is
            negative by quantity × sale price, and the holding is smaller from that close on. A sale never counts as a loss and a buy never
            as a gain. A sale dated after the latest stored close is &ldquo;sale pending&rdquo;: it is applied when that close arrives. In
            another currency a sale is converted at the rate in force on its own date, a buy at its buy date&apos;s.
          </F>
          <F term="The adjusted basis">
            Stored closes are adjusted for dividends and splits, so every return is a total return with dividends reinvested. An entered
            price is put on that basis before it is compared with a close: adjusted price = entered price × adjusted close ÷ unadjusted
            close of the same day; a quantity entered before a split is multiplied by the split ratios after it. A lot whose day has no
            stored unadjusted close is &ldquo;adjusted basis unavailable&rdquo;: it is left out and named, never computed with a guess.
          </F>
          <F term="FIFO and the money lines">
            A sale is matched to the oldest lots of its ticker first (first in, first out). Cost paid is quantity × the price you entered;
            price gain is value (or proceeds) − cost paid; &ldquo;Dividends and adjustments (approx.)&rdquo; is what the price adjustment
            adds to it — not the cash dividends received; total gain = price gain + that line, the gain on the adjusted basis. Realised
            (sold) + unrealised (held) = the gain since inception.
          </F>
          <F term="TWR">
            Daily r(d) = (V(d) − F(d)) ÷ V(d − 1) − 1, chained: Π(1 + r) − 1; a year: (1 + TWR)^(365 ÷ days) − 1. The first day, and the
            first day after everything was sold, starts from the money put in: r = (V + money taken out that day) ÷ money put in − 1 —
            the gap between the entered price and that day&apos;s close. It is part of the return since inception, of the first month and of
            the first year.
          </F>
          <F term="MWR (XIRR)">
            The rate r with Σ CF_k ÷ (1 + r)^(days_k ÷ 365) = 0: the start (since inception the money put in on the first day, else the value
            at the period&apos;s start) and each buy as money in (negative), each sale and the value now as money out (positive). Solved by
            bisection; &ldquo;—&rdquo; when no yearly rate lies within its bounds. Gain = value now − start − put in + taken out.
          </F>
          <F term="Contribution to return">
            Each day holding i adds w_i(d − 1) × r_i(d); the days are linked with Cariño&apos;s factors k(d) ÷ k, k = ln(1 + R) ÷ R, so the
            parts add up to the period&apos;s compounded return (the residual shown is floating point).
          </F>
          <F term="Brinson–Fachler">
            Each day, per asset class c with portfolio weight wp, benchmark weight wb, returns rp (the class&apos;s lots) and rb (its ETF), B =
            Σ wb · rb: allocation (wp − wb)(rb − B), selection wb(rp − rb), interaction (wp − wb)(rp − rb). A class not held has no
            selection. Linked with Cariño&apos;s factors, k = (ln(1 + R) − ln(1 + B)) ÷ (R − B); the effects add up to R − B.
            The benchmark is rebalanced daily to fixed class weights.
          </F>
          <F term="Brinson benchmark choices">
            Three choices of the benchmark&apos;s class weights. (1) Your targets, when saved and adding up to 100 % — the default.
            (2) The policy mix, used by default when no complete targets are saved: US equity 40 %, Developed ex-US equity 15 %, EM equity
            5 %, US IG bonds 40 % (a plain 60/40 global mix), each class through its ETF. (3) Today&apos;s mix (hindsight): the weights the
            portfolio ends with, so today&apos;s active weights are 0 and the allocation effect only measures drift. It is offered only as an
            explicit choice. The &ldquo;blended benchmark&rdquo; of the risk figures and charts is separate and stays today&apos;s mix.
          </F>
          <F term="A class with no ETF return">
            A missing return is never counted as 0 %. In a period where a class that has a benchmark or portfolio weight has no ETF return, that
            class is left out of the period: both weight sets are renormalised over the classes that do have one, so the effects still add up to
            R − B. The Brinson card names each class left out and the number of periods affected. It shows two returns side by side: the
            Brinson portfolio return (R, over the classes that had an ETF return) and the time-weighted return of the whole portfolio over the
            same dates. They are equal when nothing is left out; when a class is left out they differ, and the card says why.
          </F>
          <F term="Active weights, active share">Portfolio − benchmark weight per class; active share = ½ Σ |active weight|.</F>
          <F term="Monthly heatmap">Each calendar month compounds the real TWR&apos;s daily returns; * marks a month or year the data only partly covers. A month is marked partial by weekdays only
            (no exchange calendar is used), so a month whose remaining days are exchange holidays can be marked partial.</F>
          <F term="Factor exposure">
            OLS of the monthly excess return (Rp − RF) of today&apos;s mix on Mkt − RF, SMB, HML (3 factors) and also RMW, CMA (5 factors, 2 × 3),
            Kenneth R. French&apos;s data library; α a year = (1 + α_month)^12 − 1; t = coefficient ÷ its standard error, s² = SSR ÷ (n − k).
            The factors are US factors only; the panel names holdings outside the US classes and shows the latest factor month the library has.
          </F>
        </dl>
      </section>
      <section>
        <h3>Exposures, costs, IPS and planning tools (D-065)</h3>
        <dl>
          <F term="Concentration">HHI = Σ w² over the holdings&apos; value shares; effective number = 1 ÷ HHI; top-5 weight = the five largest shares.</F>
          <F term="Exposures">
            Sector and country from Yahoo&apos;s company profile for stocks; a fund is one bucket &ldquo;Fund (not looked through)&rdquo; with its asset
            class — never split. Currency: every holding&apos;s trading currency.
          </F>
          <F term="Costs & income">
            Weighted expense ratio = Σ value × ER ÷ Σ value over the funds with a known ratio; over the whole portfolio stocks count 0 (unknown
            when a fund&apos;s ratio is). Income a year = Σ value × yield (a stock&apos;s forward dividend yield, a fund&apos;s distribution yield).
          </F>
          <F term="IPS">
            Breach: volatility above its maximum, |max drawdown| above its maximum, or a class weight outside its range. Near: at 90 % or more of a
            maximum, or within 1 pp of a range&apos;s edge.
          </F>
          <F term="Rebalancing trades">
            Each class&apos;s gap = target % × total − its value, split over its holdings by value (a class with a target and no holding is
            bought through its ETF); units = $ ÷ the latest close in US dollars.
          </F>
          <F term="What-if and candidate">
            A mix at fixed weights over the window, rebalanced daily. Real return = (1 + R) ÷ (1 + π) − 1, π = (CPI_end ÷ CPI_start)^(12 ÷ months) − 1
            (FRED CPIAUCSL). Monte Carlo: 10 years, no contributions, bootstrap of the mix&apos;s whole months, the same seed for both mixes.
            Candidate X at weight w: (1 − w) × today&apos;s mix + w × X.
          </F>
        </dl>
      </section>
    </>
  );
}
