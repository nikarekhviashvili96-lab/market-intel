// Portfolios, /portfolio/portfolios (SPEC-0005 REQ-505 – REQ-507): the selected portfolio's four summary cards,
// allocation, holdings by ticker with their lots, and the performance chart. Read per request as the owner through
// row-level security; every figure is computed by lib/portfolio-math.ts from stored closes. USD only.
import { Suspense } from "react";
import { ChartCard, PageHeader, SourcesFooter } from "@/app/components/Page";
import { Card } from "@/components/ui/card";
import { historyOf, loadAnalyticsInputs, loadPortfolios } from "@/lib/load-portfolio";
import { money, signOf, signedMoney, signedPct } from "@/lib/money-format";
import { normalise, portfolioLine, summarise, type Totals } from "@/lib/portfolio-math";
import { benchmarkComposition, benchmarkLine } from "@/lib/wm/analytics";
import { classifiedHoldings } from "@/lib/wm/holdings";
import { WINDOWS, windowStart } from "@/lib/wm/series";
import CompositionBar from "../analytics/CompositionBar";
import BenchmarkChart, { type BenchmarkLines } from "./BenchmarkChart";
import { createClient } from "@/lib/supabase/server";
import AutoRefresh from "../AutoRefresh";
import { GateMessage } from "../ui";
import AddLotForm from "./AddLotForm";
import Allocation from "./Allocation";
import { colorAt } from "./colors";
import HoldingsTable from "./HoldingsTable";
import PerformanceChart from "./PerformanceChart";
import PortfolioBar from "./PortfolioBar";

type Props = { searchParams: Promise<{ p?: string | string[] }> };

export default function Portfolios({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <PortfoliosPage searchParams={searchParams} />
    </Suspense>
  );
}

async function PortfoliosPage({ searchParams }: Props) {
  const wanted = (await searchParams).p;
  const supabase = await createClient();
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  // 10 years for the longest period, plus a little so its first day has a close
  const since = new Date(Date.UTC(now.getUTCFullYear() - 10, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10);
  const data = await loadPortfolios(supabase, typeof wanted === "string" ? wanted : null, since);
  if (data.kind !== "ok") return <GateMessage gate={data} />;
  const { portfolios, selected, lots, instruments } = data;
  const history = historyOf(instruments);
  const summary = summarise(lots, history);
  const symbols = [...instruments.keys()].sort();
  const colorOf = (s: string) => colorAt(symbols.indexOf(s));
  const names = Object.fromEntries([...instruments.values()].map((i) => [i.symbol, i.name]));
  // SPEC-0007 REQ-707: portfolio vs blended benchmark vs SPY, 1Y / 3Y / 5Y
  const fiveYears = new Date(Date.UTC(now.getUTCFullYear() - 5, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10);
  const inputs = lots.length ? await loadAnalyticsInputs(supabase, null, fiveYears) : null;
  const composition = inputs ? benchmarkComposition(classifiedHoldings(summary.holdings, instruments, inputs.overrides)) : [];
  const latest = [...history.values()].map((p) => p.at(-1)?.date ?? "").reduce((m, d) => (d > m ? d : m), "");
  const benchmarkLines = inputs && latest
    ? (Object.fromEntries(
        WINDOWS.map((w) => {
          const start = windowStart(latest, w);
          return [w, { portfolio: portfolioLine(lots, history, start).points, benchmark: benchmarkLine(composition, inputs.benchmarks, start), spy: normalise(inputs.benchmarks.get("SPY"), start) }];
        }),
      ) as BenchmarkLines)
    : null;

  return (
    <main className="flex flex-col gap-6">
      <AutoRefresh active={summary.unpriced.length > 0} />
      <PageHeader title="Portfolios" description="Your holdings at the latest close: value, profit and loss, allocation and performance. USD only." />
      <PortfolioBar portfolios={portfolios} selected={selected} lotCount={lots.length} />
      {selected ? (
        <>
          <SummaryCards totals={summary.totals} />
          {summary.unpriced.length ? (
            <p className="-mt-2 text-xs text-muted-foreground">
              Loading prices for {summary.unpriced.join(", ")}… — not in the totals until they arrive.
            </p>
          ) : null}
          <section aria-label="Add a lot" className="rounded-xl border bg-card p-4 shadow-xs">
            <AddLotForm portfolioId={selected.id} today={today} />
          </section>
          {lots.length ? (
            <>
              <ChartCard label="Allocation" title="Allocation" caption="Each ticker's share of the portfolio's market value at the latest close.">
                <div className="px-2 pb-2">
                  <Allocation holdings={summary.holdings} colorOf={colorOf} />
                </div>
              </ChartCard>
              <section aria-label="Holdings" className="flex flex-col gap-3">
                <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Holdings</h2>
                <HoldingsTable holdings={summary.holdings} totals={summary.totals} names={names} today={today} />
              </section>
              <ChartCard label="Performance" title="Performance" caption="Total return, time-weighted for the portfolio.">
                <PerformanceChart lots={lots} history={Object.fromEntries(history)} symbols={symbols} />
              </ChartCard>
              {benchmarkLines ? (
                <ChartCard label="Against the benchmark" title="Against the benchmark" caption="The portfolio against its blended benchmark (each holding's asset-class ETF at today's weights) and SPY.">
                  <div className="flex flex-col gap-4">
                    <BenchmarkChart lines={benchmarkLines} />
                    <CompositionBar composition={composition} />
                  </div>
                </ChartCard>
              ) : null}
            </>
          ) : (
            <p className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
              No holdings yet — add a lot above.
            </p>
          )}
        </>
      ) : (
        <p className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          No portfolios yet — create one above.
        </p>
      )}
      <SourcesFooter credits={["Source: Yahoo Finance (prices, personal use)"]} fred={false} />
    </main>
  );
}

function SummaryCards({ totals }: { totals: Totals }) {
  const cards = [
    { label: "Market value", value: money(totals.marketValue), sub: `cost ${money(totals.cost)}`, sign: null },
    { label: "P&L", value: signedMoney(totals.pnl), sub: "since bought", sign: signOf(totals.pnl) },
    { label: "P&L %", value: signedPct(totals.pnlPct), sub: "on cost", sign: signOf(totals.pnl) },
    { label: "Day change", value: signedMoney(totals.dayChange), sub: signedPct(totals.dayChangePct), sign: signOf(totals.dayChange) },
  ];
  return (
    <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="summary">
      {cards.map((c) => (
        <Card key={c.label} className="gap-1 px-4">
          <span className="text-sm font-medium text-muted-foreground">{c.label}</span>
          <span
            className={`text-xl font-semibold tracking-tight tabular-nums sm:text-2xl ${c.sign === 1 ? "text-[var(--up)]" : c.sign === -1 ? "text-[var(--down)]" : ""}`}
          >
            {c.value}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">{c.sub}</span>
        </Card>
      ))}
    </section>
  );
}
