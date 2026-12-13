// Portfolios, /portfolio/portfolios (SPEC-0005 REQ-505 – REQ-507): the selected portfolio's four summary cards,
// allocation, holdings by ticker with their lots, and the performance chart. Read per request as the owner through
// row-level security; every figure is computed by lib/portfolio-math.ts from stored closes. SPEC-0010 REQ-1015: lots are
// in their ticker's currency; lib/multi-currency.ts turns them into US dollars at official rates (cost at the buy-date
// rate, value at today's), and every total, weight and line is in USD.
import { Suspense } from "react";
import { ChartCard, PageHeader, SourcesFooter } from "@/app/components/Page";
import { CardSkeleton, PillsSkeleton, RowsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import { currencyOf, historyOf, loadAnalyticsInputs, loadPortfolios, loadUsdRates } from "@/lib/load-portfolio";
import { localViews, toUsdPortfolio } from "@/lib/multi-currency";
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
    <main className="flex flex-col gap-6">
      {/* the frame first (SPEC-0016 REQ-1606) */}
      <PageHeader
        title="Portfolios"
        description="Your holdings at the latest close: value, profit and loss, allocation and performance — in US dollars, each holding also in its own currency."
      />
      <Suspense
        fallback={
          <>
            <PillsSkeleton count={3} label="portfolios" />
            <TilesSkeleton count={4} label="totals" />
            <RowsSkeleton rows={6} label="holdings" />
            <CardSkeleton label="performance chart" />
          </>
        }
      >
        <PortfoliosPage searchParams={searchParams} />
      </Suspense>
    </main>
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
  if (data.kind !== "ok") return <GateMessage gate={data} framed />;
  const { portfolios, selected, lots: localLots, instruments } = data;
  // SPEC-0007 REQ-707: portfolio vs blended benchmark vs SPY, 1Y / 3Y / 5Y
  const fiveYears = new Date(Date.UTC(now.getUTCFullYear() - 5, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10);
  // the exchange rates and the benchmark's inputs at the same time (SPEC-0016 REQ-1606): neither needs the other
  const [rates, inputsRead] = await Promise.all([
    loadUsdRates(supabase, instruments.values(), since),
    localLots.length ? loadAnalyticsInputs(supabase, null, fiveYears, historyOf(instruments)) : Promise.resolve(null),
  ]);
  const ccyOf = currencyOf(instruments);
  const usd = toUsdPortfolio(localLots, historyOf(instruments), ccyOf, rates, today);
  const { lots, history } = usd;
  const summary = summarise(lots, history);
  const local = Object.fromEntries(localViews(localLots, historyOf(instruments), ccyOf, rates, today));
  const localBuy = Object.fromEntries(localLots.map((l) => [l.id, l.buyPrice]));
  const multiCurrency = [...instruments.values()].some((i) => i.currency !== "USD");
  // largest holding first (summarise's order), so the five colours go to the five largest and the smallest fold
  // into "Other" (SPEC-0016 REQ-1618); a ticker without a priced holding follows by name
  const held = summary.holdings.map((h) => h.symbol);
  const symbols = [...held, ...[...instruments.keys()].filter((s) => !held.includes(s)).sort()];
  const colorOf = (s: string) => colorAt(symbols.indexOf(s));
  const names = Object.fromEntries([...instruments.values()].map((i) => [i.symbol, i.name]));
  const logos = Object.fromEntries([...instruments.values()].map((i) => [i.symbol, i.logo]));
  // as before: without a holding in US dollars there is no benchmark chart
  const inputs = lots.length ? inputsRead : null;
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
    <>
      <AutoRefresh active={summary.unpriced.length > 0} />
      <PortfolioBar portfolios={portfolios} selected={selected} lotCount={lots.length} />
      {selected ? (
        <>
          <SummaryCards totals={summary.totals} />
          {summary.unpriced.length ? (
            <p className="-mt-2 text-xs text-muted-foreground">
              Loading prices{usd.noRate.length ? " or exchange rates" : ""} for {summary.unpriced.join(", ")}… — not in the totals until they arrive.
            </p>
          ) : null}
          {multiCurrency ? (
            <p className="-mt-2 text-xs text-muted-foreground" data-testid="fx-note">
              In US dollars at the National Bank of Georgia&apos;s official rates (ECB where NBG publishes none): cost at the
              rate in force on each buy date, value at today&apos;s. Local return is the price move in the ticker&apos;s own
              currency; FX return is that currency against the dollar; together they make the USD return.
            </p>
          ) : null}
          <section aria-label="Add a lot" className="rounded-panel border bg-card p-4">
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
                <h2 className="section-title">Holdings</h2>
                <HoldingsTable holdings={summary.holdings} totals={summary.totals} names={names} logos={logos} today={today} local={local} localBuy={localBuy} />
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
            <p className="rounded-panel border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
              No holdings yet — add a lot above.
            </p>
          )}
        </>
      ) : (
        <p className="rounded-panel border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          No portfolios yet — create one above.
        </p>
      )}
      <SourcesFooter
        credits={["Source: Yahoo Finance (prices, personal use)", "Exchange rates: National Bank of Georgia (official), ECB reference rates as fallback", "Logos: the company's own, by its website or fund issuer, through Hunter (logos.hunter.io); else Financial Modeling Prep for US tickers"]}
        fred={false}
      />
    </>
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
    <section aria-label="Summary" className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4 dark:gap-3" data-testid="summary">
      {cards.map((c) => (
        <div key={c.label} className="flex min-w-0 flex-col gap-0.5 border-t border-t-[var(--rule-strong)] pt-2 dark:rounded-panel dark:border dark:bg-card dark:p-3">
          <span className="text-xs font-semibold text-ink-2 dark:text-[11px] dark:font-normal dark:tracking-[0.04em] dark:text-ink-3 dark:uppercase">{c.label}</span>
          <span
            data-testid="kpi-value"
            className={`font-serif text-[21px] leading-tight font-semibold tracking-tight whitespace-nowrap tabular-nums sm:text-[34px] dark:text-[15px] dark:font-bold sm:dark:text-[22px] ${c.sign === 1 ? "text-[var(--up)]" : c.sign === -1 ? "text-[var(--down-text)]" : ""}`}
          >
            {c.value}
          </span>
          <span className="text-xs text-ink-2 tabular-nums">{c.sub}</span>
        </div>
      ))}
    </section>
  );
}
