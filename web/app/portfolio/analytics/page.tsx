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
import { PageTitle } from "@/app/components/PageTitle";
import { SectionCard, SourcesLine } from "@/app/components/SectionCard";
import { CardSkeleton, PillsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import { formatDate } from "@/lib/format";
import { cachedPortfolios as loadPortfolios } from "@/lib/cached";
import { createClient } from "@/lib/supabase/server";
import { classWeights } from "@/lib/wm/analytics";
import { defaultClass } from "@/lib/wm/classes";
import { STRESS_WINDOWS, stressTest } from "@/lib/wm/risk";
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
import { analyticsHref, isTab } from "./Tabs";
import { ExposuresTab, ipsStatusOf, isBench, PlanningExtras } from "./Batch2";
import { StartedBlock, tabBlock } from "./block";
import { buildCtx, sinceOf } from "./context";
import { IpsBanner } from "./IpsStatus";
import TabPanels from "./TabPanels";

type Param = string | string[] | undefined;
type Props = { searchParams: Promise<{ p?: Param; w?: Param; tab?: Param; bench?: Param; mix?: Param; cand?: Param; cw?: Param }> };
const one = (v: Param): string | undefined => (typeof v === "string" ? v.slice(0, 400) : undefined);

export default function Analytics({ searchParams }: Props) {
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      {/* the frame first (SPEC-0016 REQ-1606) */}
      <PageTitle title="Analytics" />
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
// what the description under the title said, now a small sentence in the page's last line (the order of 2026-12-26)
const NOTE = "Risk and return of a portfolio against a blended benchmark, in US dollars, from stored closes adjusted for dividends and splits.";

async function AnalyticsPage({ searchParams }: Props) {
  const { p, w, tab: t, bench: b, mix, cand, cw } = await searchParams;
  const bench = isBench(b) ? b : undefined; // absent or unknown: the default rule (lib/wm/benchmark.ts selectBenchmark)
  const window = isWindow(w) ? w : DEFAULT_WINDOW;
  const tab = isTab(t) ? t : "overview";
  // the address opens Performance: its block reads its own ten years, started here beside the page's own reads
  const startedPerformance = tab === "performance" && typeof p === "string" ? tabBlock("performance", p, window, bench) : null;
  startedPerformance?.catch(() => undefined); // a failure is shown where the block is awaited, not thrown here
  const supabase = await createClient();
  const now = new Date();
  // the four tabs that come with the page need the windows and the stress tests only; the Performance block reads its
  // own ten years (block.tsx)
  const since = sinceOf(now, false);
  const data = await loadPortfolios(supabase, typeof p === "string" ? p : null, since, { autoSelect: false });
  if (data.kind !== "ok") return <GateMessage gate={data} framed note={NOTE} />;
  const { portfolios, selected, lots, instruments } = data;
  // No ?p= (or an unknown one): only the picker, nothing computed — no portfolio is chosen for the owner.
  if (!selected && portfolios.length) {
    return (
      <>
        <Picker portfolios={portfolios} selected={null} window={window} />
        <p className={EMPTY} data-testid="choose-portfolio">
          Choose a portfolio to analyse.
        </p>
        <p className="type-meta text-ink-3" data-testid="page-note">{NOTE}</p>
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
        <p className="type-meta text-ink-3" data-testid="page-note">{NOTE}</p>
      </>
    );
  }

  const { ctx, ips } = await buildCtx(supabase, selected, lots, instruments, window, since, now, data);
  const { summary, holdings, history, inputs, a } = ctx;
  const markets = new Set([...instruments.values()].map((i) => i.exchange ?? (i.currency === "USD" ? "US" : i.currency)));
  const classes = classWeights(holdings);
  const classRows = holdings.map((h) => {
    const q = instruments.get(h.symbol)?.quote;
    return { ...h, defaultClass: defaultClass(h.symbol, q?.quoteType ?? null, q?.category ?? null, q?.country ?? null).assetClass };
  });

  const stress = STRESS_WINDOWS.map((sw) => stressTest(sw, holdings, history));
  const holdingsValue = holdings.reduce((x, h) => x + h.marketValue, 0);
  const ipsStatus = ipsStatusOf(ctx, ips);
  const search = { mix: one(mix), cand: one(cand), cw: one(cw) };
  const planningQuery = Object.entries(search).map(([k, v]) => (v === undefined ? "" : `&${k}=${encodeURIComponent(v)}`)).join("");
  const credits = [
    "Source: Yahoo Finance (prices, personal use)",
    "Exchange rates: National Bank of Georgia (official), ECB reference rates as fallback",
    "Risk-free rate: FRED, 3-Month Treasury (DGS3MO); inflation: FRED, US CPI (CPIAUCSL)",
  ];
  const basis =
    a.kind === "ok"
      ? ` ${window} window · ${a.observations} daily returns, ${formatDate(a.start)} – ${formatDate(a.asOf)} · benchmark: blended ${compositionText(a.composition)}.`
      : "";

  return (
    <>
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
          window&apos;s figures, the correlation and the scatter.
        </p>
      ))}
      {a.kind === "ok" ? <KpiStrip m={a.metrics} x={a.extra} b={a.benchmark} /> : <p className={EMPTY}>{a.reason}</p>}
      <IpsBanner status={ipsStatus} href={`${analyticsHref(selected.id, window, "planning")}#ips`} />
      {/* the tab row, the open tab and the sources line: switched in the browser (TabPanels.tsx) */}
      <TabPanels
        portfolio={selected.id}
        w={window}
        bench={bench}
        planningQuery={planningQuery}
        blocks={
          tab === "performance" && startedPerformance
            ? { performance: <StartedBlock block={startedPerformance} /> }
            : tab === "exposures"
              ? { exposures: <ExposuresTab ctx={ctx} /> }
              : {}
        }
        footers={{
          base: <SourcesLine note={NOTE} credits={credits} fred />,
          performance: <SourcesLine note={NOTE} credits={[...credits, "Fama–French factors: Kenneth R. French Data Library (Dartmouth), © Eugene F. Fama and Kenneth R. French"]} fred />,
          exposures: <SourcesLine note={NOTE} credits={[...credits, "Sector, country, expense ratio and yield: Yahoo Finance profiles"]} fred />,
        }}
        toolbar={
          <>
          <Link
            href={`/portfolio/analytics/factsheet?p=${selected.id}&w=${window}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl border border-ctl-border bg-ctl px-3 text-[13px] font-semibold shadow-[var(--btn-shadow)] hover:border-[var(--ctl-border-hover)] hover:bg-ctl-hover sm:min-h-[var(--ctl-h-sm)]"
            data-testid="factsheet-link"
          >
            Factsheet (PDF)
          </Link>
          <Methodology>
            <MethodologyText />
          </Methodology>
          </>
        }
        panels={{
          overview: (
        <>
          {a.kind === "ok" ? (
            <>
              <SectionCard label="Risk" title="Risk" caption={<CompositionBar composition={a.composition} />}>
                <RiskTiles m={a.metrics} />
              </SectionCard>
              <SectionCard label="Further measures" title="Further measures" caption={`Downside, tail, capture and monthly figures.${basis}`}>
                <ExtraTiles x={a.extra} />
              </SectionCard>
              <SectionCard label="Holdings" title="Holdings over the window" caption={`Each holding on its own; click a column to sort.${basis}`}>
                <HoldingsStats rows={a.holdingStats} excluded={a.flagged.map((f) => f.symbol)} />
              </SectionCard>
              <SectionCard label="Risk vs return" title="Risk vs return" caption={`Annualised volatility against annualised return; a holding's bubble grows with its weight.${basis}`}>
                <RiskReturn points={a.scatter} />
              </SectionCard>
            </>
          ) : null}
          <SectionCard label="Asset classes" title="Asset classes" caption="Each holding's class sets its benchmark ETF. The default comes from Yahoo's fund category, a company's country or the exchange; choose another to override it.">
            <ClassTable rows={classRows} />
          </SectionCard>
        </>
          ),
          risk: a.kind === "ok" ? (
        <>
          <SectionCard label="Risk decomposition" title="Where the risk comes from" caption={`Each holding's part of the volatility and of the 1-day VaR 95 %; the parts add up to the totals.${basis}`}>
            <Decomposition parts={a.contributions} volatility={a.metrics.volatility} var95={a.metrics.var95} var95Usd={a.metrics.var95Usd} />
          </SectionCard>
          <SectionCard label="Underwater" title="Underwater" caption={`How far below its previous high the growth line was on each day.${basis}`}>
            <Underwater portfolio={a.underwater.portfolio} benchmark={a.underwater.benchmark} />
          </SectionCard>
          <SectionCard label="Drawdowns" title="Five deepest drawdowns" caption={`From a high, through its low, back to the high; lengths in trading days.${basis}`}>
            <Drawdowns episodes={a.drawdowns} />
          </SectionCard>
          <SectionCard label="Rolling" title="Rolling one-year figures" caption={`Each point covers the 252 daily returns up to that day.${basis}`}>
            <Rolling points={a.rolling} />
          </SectionCard>
          <div className="grid gap-[var(--card-gap)] xl:grid-cols-2">
            <SectionCard label="Correlation" title="Correlation matrix" caption={`Correlation of daily returns between the holdings: −1 moves opposite, +1 moves together.${basis}`}>
              <Correlation symbols={a.correlation.symbols} matrix={a.correlation.matrix} />
            </SectionCard>
            <SectionCard label="Monthly returns" title="Monthly returns" caption={`How the whole calendar months of the window spread, in 1 % bins.${basis}`}>
              <Histogram bins={a.extra.histogram} skew={a.extra.skew} kurtosis={a.extra.kurtosis} months={a.extra.months} />
            </SectionCard>
          </div>
        </>
          ) : null,
          scenarios: (
        <>
          <SectionCard label="Stress tests" title="Stress tests on today's mix" caption="Today's holdings held unchanged through three past windows, in US dollars; no 2008 — we keep ten years of prices. Benchmark shown: SPY.">
            <StressTests results={stress} total={holdingsValue} />
          </SectionCard>
          {a.kind === "ok" ? (
            <SectionCard label="Market shock" title="Market shock" caption={`A market move × the portfolio's beta against SPY.${basis.replace(/benchmark: blended .*$/, "beta measured against SPY.")}`}>
              <MarketShock
                beta={a.extra.betaSpy}
                window={window}
                value={a.metrics.includedValue}
                history={stress.map((r) => ({ label: r.window.label, portfolio: r.rows.length ? r.total : null, spy: r.spy }))}
              />
            </SectionCard>
          ) : null}
          <SectionCard label="Custom shocks" title="Custom shocks by asset class" caption="Type a move for each asset class you hold; the table applies it to today's value.">
            <CustomShocks holdings={holdings.map((h) => ({ assetClass: h.assetClass, marketValue: h.marketValue }))} />
          </SectionCard>
        </>
          ),
          planning: (
        <>
          <SectionCard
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
          </SectionCard>
          <SectionCard label="Rebalancer" title="Rebalancer" caption="Asset classes now vs your targets for this portfolio; drift in percentage points (current − target).">
            <Rebalancer key={selected.id} portfolioId={selected.id} current={classes} saved={Object.fromEntries(inputs.targets)} />
          </SectionCard>
          <PlanningExtras
            ctx={ctx}
            ips={ips}
            search={search}
            keep={{ p: selected.id, w: window, tab: "planning" }}
          />
          <SectionCard label="Fee impact" title="Fee impact" caption="What a fund's yearly expense ratio costs over time, against a 0.03 % alternative.">
            <FeeImpact start={summary.totals.marketValue} />
          </SectionCard>
        </>
          ),
        }}
      />
    </>
  );
}
