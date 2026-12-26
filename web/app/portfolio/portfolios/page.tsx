// Portfolios, /portfolio/portfolios (SPEC-0005 REQ-505 – REQ-507): the selected portfolio's four summary cards,
// allocation, holdings by ticker with their lots, and the performance chart. Read per request as the owner through
// row-level security; every figure is computed by lib/portfolio-math.ts from stored closes. SPEC-0010 REQ-1015: lots are
// in their ticker's currency; lib/multi-currency.ts turns them into US dollars at official rates (cost at the buy-date
// rate, value at today's), and every total, weight and line is in USD.
import { Suspense } from "react";
import { CARD } from "@/app/components/CardBlock";
import { PageTitle } from "@/app/components/PageTitle";
import { CARD_BLEED, KPI_GRID, KPI_LABEL, KPI_TILE, KPI_VALUE, SectionCard, SourcesLine } from "@/app/components/SectionCard";
import { CardSkeleton, PillsSkeleton, RowsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import { cachedAnalyticsInputs as loadAnalyticsInputs, cachedPortfolios as loadPortfolios, cachedUsdRates as loadUsdRates } from "@/lib/cached";
import { currencyOf, historyOf } from "@/lib/load-portfolio";
import { usdRateOf } from "@/lib/multi-currency";
import { bookSteps, buildBook } from "@/lib/wm/performance";
import { formatDate } from "@/lib/format";
import { BASIS_UNAVAILABLE } from "@/lib/wm/basis";
import { ADJUSTMENTS_LABEL } from "@/lib/wm/fifo";
import { money, signOf, signedMoney, signedPct } from "@/lib/money-format";
import { lineFromSteps, normalise, type Totals } from "@/lib/portfolio-math";
import { CLOSES_YEARS, soldSummary, yearsBack } from "@/lib/portfolio-summary";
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
import HoldingsTable, { MoneyCells, MoneyHeads } from "./HoldingsTable";
import type { HoldingResult } from "@/lib/wm/fifo";
import SalesList from "./SalesList";
import type { SellContext } from "./SellForm";
import PerformanceChart from "./PerformanceChart";
import PortfolioBar from "./PortfolioBar";

type Props = { searchParams: Promise<{ p?: string | string[] }> };

export default function Portfolios({ searchParams }: Props) {
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      {/* the frame first (SPEC-0016 REQ-1606) */}
      <PageTitle title="Portfolios" />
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

// what the description under the title said: now a small sentence in the page's last line, and under the message a
// reader without access is shown
const NOTE = "Your holdings at the latest close: value, profit and loss, allocation and performance — in US dollars, each holding also in its own currency.";

async function PortfoliosPage({ searchParams }: Props) {
  const wanted = (await searchParams).p;
  const supabase = await createClient();
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  // 10 years for the longest period, plus a little so its first day has a close
  const since = yearsBack(now, CLOSES_YEARS);
  const data = await loadPortfolios(supabase, typeof wanted === "string" ? wanted : null, since);
  if (data.kind !== "ok") return <GateMessage gate={data} framed note={NOTE} />;
  const { portfolios, selected, lots: localLots, instruments } = data;
  // SPEC-0007 REQ-707: portfolio vs blended benchmark vs SPY, 1Y / 3Y / 5Y
  const fiveYears = yearsBack(now, 5);
  // the exchange rates and the benchmark's inputs at the same time (SPEC-0016 REQ-1606): neither needs the other
  const [rates, inputsRead] = await Promise.all([
    loadUsdRates(supabase, instruments.values(), since),
    localLots.length ? loadAnalyticsInputs(supabase, null, fiveYears, historyOf(instruments)) : Promise.resolve(null),
  ]);
  const ccyOf = currencyOf(instruments);
  // the totals — the day change among them — from the one function the home page's block also calls (REQ-1631;
  // PLAN-0003 T24). SPEC-0015 (T21): `sold` is what is held after the sales, in today's shares, with the five money
  // lines — FIFO on the adjusted basis, each entry at its own date's rate. The table, the totals and the allocation
  // read it.
  const { usd, summary, sold, totals, weights } = soldSummary(data, instruments, rates, today);
  const { lots, history } = usd;
  const currencies = Object.fromEntries([...instruments.values()].map((i) => [i.symbol, i.currency]));
  // what the Sell form needs to count the holding on a chosen date (lib/wm/basis.ts heldOn)
  const sellContext: SellContext = { portfolioId: selected?.id ?? "", lots: localLots, sales: data.sales, basis: data.basis, currencies, today };
  const multiCurrency = [...instruments.values()].some((i) => i.currency !== "USD");
  // largest holding first (summarise's order), so the five colours go to the five largest and the smallest fold
  // into "Other" (SPEC-0016 REQ-1618); a ticker without a priced holding follows by name
  const held = sold.holdings.map((h) => h.symbol);
  const symbols = [...held, ...[...instruments.keys()].filter((s) => !held.includes(s)).sort()];
  const colorOf = (s: string) => colorAt(symbols.indexOf(s));
  const names = Object.fromEntries([...instruments.values()].map((i) => [i.symbol, i.name]));
  const logos = Object.fromEntries([...instruments.values()].map((i) => [i.symbol, i.logo]));
  // as before: without a holding in US dollars there is no benchmark chart
  const inputs = lots.length ? inputsRead : null;
  const composition = inputs ? benchmarkComposition(classifiedHoldings(summary.holdings, instruments, inputs.overrides)) : [];
  const latest = [...history.values()].map((p) => p.at(-1)?.date ?? "").reduce((m, d) => (d > m ? d : m), "");
  // SPEC-0015 (PLAN-0003 T23): both charts draw the book with the recorded sales and the entered prices — the one
  // the Analytics tab measures — as daily steps of its time-weighted line
  const steps = bookSteps(buildBook(localLots, history, undefined, { sales: data.sales, basis: data.basis, local: historyOf(instruments), usdRate: usdRateOf(ccyOf, rates) }));
  const benchmarkLines = inputs && latest
    ? (Object.fromEntries(
        WINDOWS.map((w) => {
          const start = windowStart(latest, w);
          return [w, { portfolio: lineFromSteps(steps, start), benchmark: benchmarkLine(composition, inputs.benchmarks, start), spy: normalise(inputs.benchmarks.get("SPY"), start) }];
        }),
      ) as BenchmarkLines)
    : null;

  return (
    <>
      <AutoRefresh active={summary.unpriced.length > 0} />
      <PortfolioBar portfolios={portfolios} selected={selected} lotCount={lots.length} />
      {selected ? (
        <>
          <SummaryCards totals={totals} />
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
          <section aria-label="Add a lot" className={CARD}>
            <AddLotForm portfolioId={selected.id} today={today} />
          </section>
          {lots.length ? (
            <>
              <SectionCard label="Allocation" title="Allocation" caption="Each ticker's share of the portfolio's market value at the latest close.">
                <Allocation holdings={sold.holdings.map((h) => ({ symbol: h.symbol, weight: weights[h.symbol] ?? null }))} colorOf={colorOf} />
              </SectionCard>
              <section aria-label="Holdings" className={`${CARD} flex flex-col gap-3`}>
                <h2 className="type-card-title">Holdings</h2>
                <HoldingsTable holdings={sold.holdings} totals={totals} weights={weights} names={names} logos={logos} sell={sellContext} />
                <p className="text-xs text-muted-foreground" data-testid="money-lines-note">
                  Quantity is what you hold today, in today&apos;s shares. &ldquo;{ADJUSTMENTS_LABEL}&rdquo; is what the price
                  adjustment for dividends and corporate actions adds to the price gain — it is not the cash dividends you
                  received, and the total gain is not cash received. Returns are total returns with dividends reinvested.
                </p>
                {sold.unavailable.length ? (
                  <p className="text-xs text-muted-foreground" data-testid="basis-unavailable">
                    {sold.unavailable.map((u) => `${u.symbol} (${formatDate(u.date)})`).join(", ")}: {BASIS_UNAVAILABLE} — no
                    unadjusted close is stored for that date, so no gain or return is computed and it is in no total.
                  </p>
                ) : null}
              </section>
              {sold.sales.length ? <SalesList sales={sold.sales} context={sellContext} /> : null}
              {sold.closed.length ? <ClosedPositions closed={sold.closed} names={names} /> : null}
              <SectionCard label="Performance" title="Performance" caption="Total return, time-weighted for the portfolio.">
                <PerformanceChart lots={lots} history={Object.fromEntries(history)} symbols={symbols} steps={steps} />
              </SectionCard>
              {benchmarkLines ? (
                <SectionCard label="Against the benchmark" title="Against the benchmark" caption="The portfolio against its blended benchmark (each holding's asset-class ETF at today's weights) and SPY.">
                  <div className="flex flex-col gap-4">
                    <BenchmarkChart lines={benchmarkLines} />
                    <CompositionBar composition={composition} />
                  </div>
                </SectionCard>
              ) : null}
            </>
          ) : (
            <p className="rounded-panel bg-soft px-4 py-10 text-center text-sm text-ink-2">
              No holdings yet — add a lot above.
            </p>
          )}
        </>
      ) : (
        <p className="rounded-panel bg-soft px-4 py-10 text-center text-sm text-ink-2">
          No portfolios yet — create one above.
        </p>
      )}
      <SourcesLine
        note={NOTE}
        credits={["Source: Yahoo Finance (prices, personal use)", "Exchange rates: National Bank of Georgia (official), ECB reference rates as fallback", "Logos: the company's own, by its website or fund issuer, through Hunter (logos.hunter.io); else Financial Modeling Prep for US tickers"]}
        fred={false}
      />
    </>
  );
}

/** "Closed positions" (SPEC-0015 REQ-1504): tickers sold in full — nothing held, the realised figures stay. */
function ClosedPositions({ closed, names }: { closed: HoldingResult[]; names: Record<string, string> }) {
  return (
    <section aria-label="Closed positions" className={`${CARD} flex flex-col gap-3`} data-testid="closed-positions">
      <h2 className="type-card-title">Closed positions</h2>
      <div className={CARD_BLEED}>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-3 pl-4 text-left font-medium">Ticker</th>
                <MoneyHeads value="Proceeds" total="Realised" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {closed.map((h) => (
                <tr key={h.symbol}>
                  <th scope="row" className="px-3 py-3 pl-4 text-left font-normal">
                    <span className="block font-semibold">{h.symbol}</span>
                    <span className="block text-xs text-muted-foreground">{names[h.symbol] ?? h.symbol}</span>
                  </th>
                  <MoneyCells lines={h.realised} cell="px-3 py-3 text-right whitespace-nowrap tabular-nums" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function SummaryCards({ totals }: { totals: Totals }) {
  const cards = [
    { label: "Market value", value: money(totals.marketValue), sub: `cost paid ${money(totals.cost)}`, sign: null },
    { label: "P&L", value: signedMoney(totals.pnl), sub: "total gain on what is held", sign: signOf(totals.pnl) },
    { label: "P&L %", value: signedPct(totals.pnlPct), sub: "total return, dividends reinvested", sign: signOf(totals.pnl) },
    { label: "Day change", value: signedMoney(totals.dayChange), sub: signedPct(totals.dayChangePct), sign: signOf(totals.dayChange) },
  ];
  return (
    <section aria-label="Summary" className={`${KPI_GRID} lg:grid-cols-4`} data-testid="summary">
      {cards.map((c) => (
        <div key={c.label} className={KPI_TILE}>
          <span className={KPI_LABEL}>{c.label}</span>
          {/* the portfolio is a thing one owns: its gain is green and its loss red, always with the sign (the order).
              From 1024 to 1279 px the four cards are about 180 px wide inside: the figure is 22 px there, so that an
              amount in the millions stays in its card (30 px again from 1280) */}
          <span
            data-testid="kpi-value"
            className={`${KPI_VALUE} lg:max-xl:!text-[22px] ${c.sign === 1 ? "text-[var(--up)]" : c.sign === -1 ? "text-[var(--down-text)]" : ""}`}
          >
            {c.value}
          </span>
          <span className="type-meta text-ink-2 tabular-nums">{c.sub}</span>
        </div>
      ))}
    </section>
  );
}
