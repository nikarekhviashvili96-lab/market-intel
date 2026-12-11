// Analytics, /portfolio/analytics?p=<portfolio>&w=<1Y|3Y|5Y> (SPEC-0007): the blended benchmark and six tools —
// risk tiles, correlation, risk vs return, rebalancer, Monte Carlo and fee impact. Read per request as the owner through
// row-level security and computed here on the server by lib/wm/ from stored adjusted closes; nothing is logged.
// SPEC-0010 REQ-1016: every return is in US dollars (local close × the official rate in force that day), and dates are
// the union of the markets' trading days with each market's last close carried over its own holidays.
import Link from "next/link";
import { Suspense } from "react";
import { ChartCard, PageHeader, SourcesFooter } from "@/app/components/Page";
import { formatDate } from "@/lib/format";
import { currencyOf, historyOf, loadAnalyticsInputs, loadPortfolios, loadUsdRates } from "@/lib/load-portfolio";
import { historyInUsd, toUsdPortfolio } from "@/lib/multi-currency";
import { summarise } from "@/lib/portfolio-math";
import { createClient } from "@/lib/supabase/server";
import { classWeights, computeAnalytics } from "@/lib/wm/analytics";
import { defaultClass } from "@/lib/wm/classes";
import { classifiedHoldings } from "@/lib/wm/holdings";
import { DEFAULT_WINDOW, isWindow } from "@/lib/wm/series";
import { GateMessage } from "../ui";
import CompositionBar from "./CompositionBar";
import { ClassTable, Picker } from "./Controls";
import Correlation from "./Correlation";
import FeeImpact from "./FeeImpact";
import MonteCarlo from "./MonteCarlo";
import Rebalancer from "./Rebalancer";
import RiskTiles from "./RiskTiles";
import RiskReturn from "./Scatter";

type Props = { searchParams: Promise<{ p?: string | string[]; w?: string | string[] }> };

export default function Analytics({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <AnalyticsPage searchParams={searchParams} />
    </Suspense>
  );
}

const EMPTY = "rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground";

async function AnalyticsPage({ searchParams }: Props) {
  const { p, w } = await searchParams;
  const window = isWindow(w) ? w : DEFAULT_WINDOW;
  const supabase = await createClient();
  const now = new Date();
  // 5 years, the longest window, plus a little so its first day has a close
  const since = new Date(Date.UTC(now.getUTCFullYear() - 5, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10);
  const data = await loadPortfolios(supabase, typeof p === "string" ? p : null, since, { autoSelect: false });
  if (data.kind !== "ok") return <GateMessage gate={data} />;
  const { portfolios, selected, lots, instruments } = data;
  const header = (
    <PageHeader
      title="Analytics"
      description="Risk and return of a portfolio against a blended benchmark, in US dollars, from stored closes adjusted for dividends and splits."
    />
  );
  // No ?p= (or an unknown one): only the picker, nothing computed — no portfolio is chosen for the owner.
  if (!selected && portfolios.length) {
    return (
      <main className="flex flex-col gap-6">
        {header}
        <Picker portfolios={portfolios} selected={null} window={window} />
        <p className={EMPTY} data-testid="choose-portfolio">
          Choose a portfolio to analyse.
        </p>
      </main>
    );
  }
  if (!selected || !lots.length) {
    return (
      <main className="flex flex-col gap-6">
        {header}
        {selected ? <Picker portfolios={portfolios} selected={selected} window={window} /> : null}
        <p className={EMPTY}>
          {selected ? "This portfolio has no holdings yet" : "No portfolios yet"} — add them on the{" "}
          <Link className="underline" href="/portfolio/portfolios">
            Portfolios
          </Link>{" "}
          tab.
        </p>
      </main>
    );
  }

  const today = now.toISOString().slice(0, 10);
  const [inputs, rates] = await Promise.all([loadAnalyticsInputs(supabase, selected.id, since), loadUsdRates(supabase, instruments.values(), since)]);
  const ccyOf = currencyOf(instruments);
  const usd = toUsdPortfolio(lots, historyOf(instruments), ccyOf, rates, today);
  const summary = summarise(usd.lots, usd.history);
  const holdings = classifiedHoldings(summary.holdings, instruments, inputs.overrides);
  // returns in USD: each close at the rate in force on its own date (the benchmark ETFs are USD-listed)
  const history = new Map([...inputs.benchmarks, ...historyInUsd(historyOf(instruments), ccyOf, rates)]);
  const markets = new Set([...instruments.values()].map((i) => i.exchange ?? (i.currency === "USD" ? "US" : i.currency)));
  const a = computeAnalytics({ holdings, history, riskFree: inputs.riskFree, window });
  const classes = classWeights(holdings);
  const classRows = holdings.map((h) => {
    const q = instruments.get(h.symbol)?.quote;
    return { ...h, defaultClass: defaultClass(h.symbol, q?.quoteType ?? null, q?.category ?? null, q?.country ?? null).assetClass };
  });

  return (
    <main className="flex flex-col gap-6">
      {header}
      <Picker portfolios={portfolios} selected={selected} window={window} />
      {a.kind === "ok" ? (
        <p className="-mt-2 text-xs text-muted-foreground" data-testid="as-of">
          As of {formatDate(a.asOf)} · {a.observations} daily returns from {formatDate(a.start)}, in US dollars at official
          rates · every day any of the markets traded, each holding&apos;s last close carried over its own market&apos;s
          holidays. The benchmark is today&apos;s mix applied to history, rebalanced daily — and so is the portfolio here.
        </p>
      ) : null}
      {a.kind === "ok" && markets.size > 1 ? (
        <p className="-mt-3 text-xs text-muted-foreground" data-testid="close-times">
          Markets close at different times (Tokyo, then London, then New York): a day&apos;s close in one market can
          already reflect news that another market only prices on its next day, which lowers measured daily correlations
          between them.
        </p>
      ) : null}
      {a.flagged.map((f) => (
        <p key={f.symbol} className="-mt-3 text-xs text-[var(--warn)]" data-testid="flagged">
          {f.symbol} has {f.observations} daily returns in this window (fewer than {a.minimum}, 90 % of the window&apos;s trading days): left out of the
          metrics, the correlation and the scatter.
        </p>
      ))}

      {a.kind === "ok" ? (
        <>
          <ChartCard label="Risk" title="Risk" caption={<CompositionBar composition={a.composition} />}>
            <RiskTiles m={a.metrics} />
          </ChartCard>
          <div className="grid gap-6 xl:grid-cols-2">
            <ChartCard label="Correlation" title="Correlation matrix" caption="Correlation of daily returns between the holdings over the window: −1 moves opposite, +1 moves together.">
              <Correlation symbols={a.correlation.symbols} matrix={a.correlation.matrix} />
            </ChartCard>
            <ChartCard label="Risk vs return" title="Risk vs return" caption="Annualised volatility against annualised return; a holding's bubble grows with its weight.">
              <RiskReturn points={a.scatter} />
            </ChartCard>
          </div>
        </>
      ) : (
        <p className={EMPTY}>{a.reason}</p>
      )}

      <ChartCard label="Rebalancer" title="Rebalancer" caption="Asset classes now vs your targets for this portfolio; drift in percentage points (current − target).">
        <Rebalancer
          key={selected.id}
          portfolioId={selected.id}
          current={classes}
          saved={Object.fromEntries(inputs.targets)}
        />
      </ChartCard>
      {a.kind === "ok" ? (
        <ChartCard label="Monte Carlo" title="Monte Carlo" caption="Where today's value could go, from the portfolio's own past monthly returns.">
          <MonteCarlo monthly={a.monthly} start={summary.totals.marketValue} />
        </ChartCard>
      ) : null}
      <ChartCard label="Fee impact" title="Fee impact" caption="What a fund's yearly expense ratio costs over time, against a 0.03 % alternative.">
        <FeeImpact start={summary.totals.marketValue} />
      </ChartCard>
      <ChartCard label="Asset classes" title="Asset classes" caption="Each holding's class sets its benchmark ETF. The default comes from Yahoo's fund category, a company's country or the exchange; choose another to override it.">
        <ClassTable rows={classRows} />
      </ChartCard>
      <SourcesFooter
        credits={[
          "Source: Yahoo Finance (prices, personal use)",
          "Exchange rates: National Bank of Georgia (official), ECB reference rates as fallback",
          "Risk-free rate: FRED, 3-Month Treasury (DGS3MO)",
        ]}
        fred
      />
    </main>
  );
}
