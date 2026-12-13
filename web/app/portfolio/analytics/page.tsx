// Analytics, /portfolio/analytics?p=<portfolio>&w=<1Y|3Y|5Y>&tab=<overview|performance|risk|exposures|scenarios|planning>
// (SPEC-0007, D-064; D-065 / SPEC-0014 added Performance — the real lots' TWR and MWR, attribution, active weights, the
// monthly heatmap, factor exposure —, Exposures — concentration, sector, country, currency, costs & income —, and in
// Planning the rebalancing trades, IPS limits, what-if and candidate screen; ?bench=, ?mix=, ?cand=&cw= keep their choices):
// the blended benchmark, a KPI strip with each figure's difference from it, and four tabs — Overview (risk tiles,
// further measures, the holdings table, risk vs return, asset classes), Risk (decomposition, underwater, drawdowns,
// rolling figures, correlation, monthly histogram), Scenarios (stress tests, market shock, custom shocks) and Planning
// (Monte Carlo, rebalancer, fee impact) — with a methodology drawer. Read per request as the owner through row-level
// security and computed here on the server by lib/wm/ from stored adjusted closes; nothing is logged.
// SPEC-0010 REQ-1016: every return is in US dollars (local close × the official rate in force that day), and dates are
// the union of the markets' trading days with each market's last close carried over its own holidays.
import Link from "next/link";
import { Suspense } from "react";
import { ChartCard, PageHeader, SourcesFooter } from "@/app/components/Page";
import { CardSkeleton, PillsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import { formatDate } from "@/lib/format";
import { currencyOf, historyOf, loadAnalyticsInputs, loadPortfolios, loadUsdRates } from "@/lib/load-portfolio";
import { historyInUsd, toUsdPortfolio } from "@/lib/multi-currency";
import { summarise } from "@/lib/portfolio-math";
import { createClient } from "@/lib/supabase/server";
import { classWeights, computeAnalytics } from "@/lib/wm/analytics";
import { defaultClass } from "@/lib/wm/classes";
import { classifiedHoldings } from "@/lib/wm/holdings";
import { STRESS_SINCE, STRESS_WINDOWS, stressTest } from "@/lib/wm/risk";
import { DEFAULT_WINDOW, isWindow } from "@/lib/wm/series";
import { GateMessage } from "../ui";
import CompositionBar from "./CompositionBar";
import { ClassTable, Picker } from "./Controls";
import Correlation from "./Correlation";
import Drawdowns from "./Drawdowns";
import ExtraTiles from "./ExtraTiles";
import FeeImpact from "./FeeImpact";
import { compositionText } from "./fmt";
import { Decomposition, Histogram, Planner, RiskReturn } from "./lazy-charts";
import HoldingsStats from "./HoldingsStats";
import KpiStrip from "./KpiStrip";
import Methodology from "./Methodology";
import MethodologyText from "./MethodologyText";
import Rebalancer from "./Rebalancer";
import { Rolling, Underwater } from "./RiskCharts";
import RiskTiles from "./RiskTiles";
import { CustomShocks, MarketShock } from "./Shocks";
import StressTests from "./StressTests";
import Tabs, { analyticsHref, isTab } from "./Tabs";
import { type Bench, ExposuresTab, ipsStatusOf, isBench, PerformanceTab, PlanningExtras, type Ctx } from "./Batch2";
import { IpsBanner } from "./IpsStatus";
import { loadIps } from "@/lib/wm/load-batch2";

type Param = string | string[] | undefined;
type Props = { searchParams: Promise<{ p?: Param; w?: Param; tab?: Param; bench?: Param; mix?: Param; cand?: Param; cw?: Param }> };
const one = (v: Param): string | undefined => (typeof v === "string" ? v.slice(0, 400) : undefined);

export default function Analytics({ searchParams }: Props) {
  return (
    <main className="flex flex-col gap-6">
      {/* the frame first (SPEC-0016 REQ-1606) */}
      <PageHeader
        title="Analytics"
        description="Risk and return of a portfolio against a blended benchmark, in US dollars, from stored closes adjusted for dividends and splits."
      />
      <Suspense
        fallback={
          <>
            <PillsSkeleton count={4} label="portfolio and window" />
            <TilesSkeleton count={4} label="key figures" />
            <CardSkeleton label="risk" />
          </>
        }
      >
        <AnalyticsPage searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const EMPTY = "rounded-panel border border-dashed px-4 py-10 text-center text-sm text-muted-foreground";

async function AnalyticsPage({ searchParams }: Props) {
  const { p, w, tab: t, bench: b, mix, cand, cw } = await searchParams;
  const bench = isBench(b) ? b : undefined; // absent or unknown: the default rule (lib/wm/benchmark.ts selectBenchmark)
  const window = isWindow(w) ? w : DEFAULT_WINDOW;
  const tab = isTab(t) ? t : "overview";
  const supabase = await createClient();
  const now = new Date();
  // 5 years, the longest window, plus a little so its first day has a close — or the first stress window's start,
  // whichever is earlier (D-064: Q4 2018)
  const fiveYears = new Date(Date.UTC(now.getUTCFullYear() - 5, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10);
  // D-065: the real history since inception needs every stored close (ten years) on the Performance tab
  const since = tab === "performance" ? new Date(Date.UTC(now.getUTCFullYear() - 10, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10) : fiveYears < STRESS_SINCE ? fiveYears : STRESS_SINCE;
  const data = await loadPortfolios(supabase, typeof p === "string" ? p : null, since, { autoSelect: false });
  if (data.kind !== "ok") return <GateMessage gate={data} framed />;
  const { portfolios, selected, lots, instruments } = data;
  // No ?p= (or an unknown one): only the picker, nothing computed — no portfolio is chosen for the owner.
  if (!selected && portfolios.length) {
    return (
      <>
        <Picker portfolios={portfolios} selected={null} window={window} />
        <p className={EMPTY} data-testid="choose-portfolio">
          Choose a portfolio to analyse.
        </p>
      </>
    );
  }
  if (!selected || !lots.length) {
    return (
      <>
        {selected ? <Picker portfolios={portfolios} selected={selected} window={window} /> : null}
        <p className={EMPTY}>
          {selected ? "This portfolio has no holdings yet" : "No portfolios yet"} — add them on the{" "}
          <Link className="underline" href="/portfolio/portfolios">
            Portfolios
          </Link>{" "}
          tab.
        </p>
      </>
    );
  }

  const today = now.toISOString().slice(0, 10);
  const [inputs, rates, ips] = await Promise.all([loadAnalyticsInputs(supabase, selected.id, since, historyOf(instruments)), loadUsdRates(supabase, instruments.values(), since), loadIps(supabase, selected.id)]);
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

  const stress = STRESS_WINDOWS.map((sw) => stressTest(sw, holdings, history));
  const holdingsValue = holdings.reduce((x, h) => x + h.marketValue, 0);
  const ctx: Ctx = { supabase, portfolioId: selected.id, window, since, lots: usd.lots, usdHistory: usd.history, history, holdings, summary, instruments, inputs, a };
  const ipsStatus = ipsStatusOf(ctx, ips);
  const benchHref = (x: Bench) => `${analyticsHref(selected.id, window, "performance")}&bench=${x}`;
  const basis =
    a.kind === "ok"
      ? ` ${window} window · ${a.observations} daily returns, ${formatDate(a.start)} – ${formatDate(a.asOf)} · benchmark: blended ${compositionText(a.composition)}.`
      : "";

  return (
    <>
      <Picker portfolios={portfolios} selected={selected} window={window} tab={tab} />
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
          window&apos;s figures, the correlation and the scatter.
        </p>
      ))}
      {a.kind === "ok" ? <KpiStrip m={a.metrics} x={a.extra} b={a.benchmark} /> : <p className={EMPTY}>{a.reason}</p>}
      <IpsBanner status={ipsStatus} href={`${analyticsHref(selected.id, window, "planning")}#ips`} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        {/* a phone gives the tabs a line of their own: beside the buttons the row was squeezed to one tab's width */}
        <div className="min-w-0 flex-1 basis-full sm:basis-0">
          <Tabs portfolio={selected.id} window={window} tab={tab} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/portfolio/analytics/factsheet?p=${selected.id}&w=${window}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl border border-ctl-border bg-ctl px-3 text-sm font-semibold shadow-[var(--btn-shadow)] hover:border-[var(--ctl-border-hover)] hover:bg-ctl-hover sm:min-h-[var(--ctl-h-sm)] dark:uppercase dark:tracking-[0.04em]"
            data-testid="factsheet-link"
          >
            Factsheet (PDF)
          </Link>
          <Methodology>
            <MethodologyText />
          </Methodology>
        </div>
      </div>

      {tab === "overview" ? (
        <>
          {a.kind === "ok" ? (
            <>
              <ChartCard label="Risk" title="Risk" caption={<CompositionBar composition={a.composition} />}>
                <RiskTiles m={a.metrics} />
              </ChartCard>
              <ChartCard label="Further measures" title="Further measures" caption={`Downside, tail, capture and monthly figures.${basis}`}>
                <ExtraTiles x={a.extra} />
              </ChartCard>
              <ChartCard label="Holdings" title="Holdings over the window" caption={`Each holding on its own; click a column to sort.${basis}`}>
                <HoldingsStats rows={a.holdingStats} excluded={a.flagged.map((f) => f.symbol)} />
              </ChartCard>
              <ChartCard label="Risk vs return" title="Risk vs return" caption={`Annualised volatility against annualised return; a holding's bubble grows with its weight.${basis}`}>
                <RiskReturn points={a.scatter} />
              </ChartCard>
            </>
          ) : null}
          <ChartCard label="Asset classes" title="Asset classes" caption="Each holding's class sets its benchmark ETF. The default comes from Yahoo's fund category, a company's country or the exchange; choose another to override it.">
            <ClassTable rows={classRows} />
          </ChartCard>
        </>
      ) : null}

      {tab === "performance" ? <PerformanceTab ctx={ctx} bench={bench} href={benchHref} /> : null}

      {tab === "exposures" ? <ExposuresTab ctx={ctx} /> : null}

      {tab === "risk" && a.kind === "ok" ? (
        <>
          <ChartCard label="Risk decomposition" title="Where the risk comes from" caption={`Each holding's part of the volatility and of the 1-day VaR 95 %; the parts add up to the totals.${basis}`}>
            <Decomposition parts={a.contributions} volatility={a.metrics.volatility} var95={a.metrics.var95} var95Usd={a.metrics.var95Usd} />
          </ChartCard>
          <ChartCard label="Underwater" title="Underwater" caption={`How far below its previous high the growth line was on each day.${basis}`}>
            <Underwater portfolio={a.underwater.portfolio} benchmark={a.underwater.benchmark} />
          </ChartCard>
          <ChartCard label="Drawdowns" title="Five deepest drawdowns" caption={`From a high, through its low, back to the high; lengths in trading days.${basis}`}>
            <Drawdowns episodes={a.drawdowns} />
          </ChartCard>
          <ChartCard label="Rolling" title="Rolling one-year figures" caption={`Each point covers the 252 daily returns up to that day.${basis}`}>
            <Rolling points={a.rolling} />
          </ChartCard>
          <div className="grid gap-6 xl:grid-cols-2">
            <ChartCard label="Correlation" title="Correlation matrix" caption={`Correlation of daily returns between the holdings: −1 moves opposite, +1 moves together.${basis}`}>
              <Correlation symbols={a.correlation.symbols} matrix={a.correlation.matrix} />
            </ChartCard>
            <ChartCard label="Monthly returns" title="Monthly returns" caption={`How the whole calendar months of the window spread, in 1 % bins.${basis}`}>
              <Histogram bins={a.extra.histogram} skew={a.extra.skew} kurtosis={a.extra.kurtosis} months={a.extra.months} />
            </ChartCard>
          </div>
        </>
      ) : null}

      {tab === "scenarios" ? (
        <>
          <ChartCard label="Stress tests" title="Stress tests on today's mix" caption="Today's holdings held unchanged through three past windows, in US dollars; no 2008 — we keep ten years of prices. Benchmark shown: SPY.">
            <StressTests results={stress} total={holdingsValue} />
          </ChartCard>
          {a.kind === "ok" ? (
            <ChartCard label="Market shock" title="Market shock" caption={`A market move × the portfolio's beta against SPY.${basis.replace(/benchmark: blended .*$/, "beta measured against SPY.")}`}>
              <MarketShock
                beta={a.extra.betaSpy}
                window={window}
                value={a.metrics.includedValue}
                history={stress.map((r) => ({ label: r.window.label, portfolio: r.rows.length ? r.total : null, spy: r.spy }))}
              />
            </ChartCard>
          ) : null}
          <ChartCard label="Custom shocks" title="Custom shocks by asset class" caption="Type a move for each asset class you hold; the table applies it to today's value.">
            <CustomShocks holdings={holdings.map((h) => ({ assetClass: h.assetClass, marketValue: h.marketValue }))} />
          </ChartCard>
        </>
      ) : null}

      {tab === "planning" ? (
        <>
          <ChartCard
            label="Monte Carlo"
            title="Monte Carlo plan"
            caption={a.kind === "ok" ? `Where an amount could go, from the portfolio's own past monthly returns or your own μ and σ.${basis}` : "Where an amount could go, from your own μ and σ (this window has no history to draw from)."}
          >
            <Planner
              monthly={a.kind === "ok" ? a.monthly : []}
              start={summary.totals.marketValue}
              mu={a.kind === "ok" ? a.metrics.portfolioReturn : NaN}
              sigma={a.kind === "ok" ? a.metrics.volatility : NaN}
            />
          </ChartCard>
          <ChartCard label="Rebalancer" title="Rebalancer" caption="Asset classes now vs your targets for this portfolio; drift in percentage points (current − target).">
            <Rebalancer key={selected.id} portfolioId={selected.id} current={classes} saved={Object.fromEntries(inputs.targets)} />
          </ChartCard>
          <PlanningExtras
            ctx={ctx}
            ips={ips}
            search={{ mix: one(mix), cand: one(cand), cw: one(cw) }}
            keep={{ p: selected.id, w: window, tab: "planning" }}
          />
          <ChartCard label="Fee impact" title="Fee impact" caption="What a fund's yearly expense ratio costs over time, against a 0.03 % alternative.">
            <FeeImpact start={summary.totals.marketValue} />
          </ChartCard>
        </>
      ) : null}

      <SourcesFooter
        credits={[
          "Source: Yahoo Finance (prices, personal use)",
          "Exchange rates: National Bank of Georgia (official), ECB reference rates as fallback",
          "Risk-free rate: FRED, 3-Month Treasury (DGS3MO); inflation: FRED, US CPI (CPIAUCSL)",
          ...(tab === "performance" ? ["Fama–French factors: Kenneth R. French Data Library (Dartmouth), © Eugene F. Fama and Kenneth R. French"] : []),
          ...(tab === "exposures" ? ["Sector, country, expense ratio and yield: Yahoo Finance profiles"] : []),
        ]}
        fred
      />
    </>
  );
}
