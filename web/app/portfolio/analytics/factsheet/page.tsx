// D-065 (owner's Batch 2) item 9: a one-page factsheet of a portfolio, /portfolio/analytics/factsheet?p=<id>&w=<window>,
// laid out for an A4 page. The PDF comes from the browser: "Print / Save as PDF" (window.print) with the print styles
// below — the site's navigation hidden, light colours even in dark mode, colour kept on the heatmap. No PDF package.
// Same data and code as the Analytics tab (lib/wm/), read as the owner through row-level security; nothing is logged.
import Link from "next/link";
import { Suspense } from "react";
import { formatDate } from "@/lib/format";
import { cachedAnalyticsInputs as loadAnalyticsInputs, cachedIps as loadIps, cachedPortfolios as loadPortfolios, cachedUsdRates as loadUsdRates } from "@/lib/cached";
import { currencyOf, historyOf } from "@/lib/load-portfolio";
import { money } from "@/lib/money-format";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE } from "@/lib/registry";
import { historyInUsd, toUsdPortfolio, usdRateOf } from "@/lib/multi-currency";
import { summarise } from "@/lib/portfolio-math";
import { createClient } from "@/lib/supabase/server";
import { classWeights, computeAnalytics } from "@/lib/wm/analytics";
import { realHistory } from "@/lib/wm/batch2";
import { ASSET_CLASSES, classInfo } from "@/lib/wm/classes";
import { effectiveN, hhi, topWeight } from "@/lib/wm/concentration";
import { classifiedHoldings } from "@/lib/wm/holdings";
import { DEFAULT_WINDOW, isWindow } from "@/lib/wm/series";
import { CardSkeleton, RowsSkeleton, TilesSkeleton } from "@/app/components/Skeleton";
import { GateMessage } from "../../ui";
import { benchWeights, ipsStatusOf, type Ctx } from "../Batch2";
import { compositionText, num, pct, pp } from "../fmt";
import { IpsChecks } from "../IpsStatus";
import { MonthlyHeatmap } from "../Performance";
import BackLink from "@/app/components/BackLink";
import ScrollHint from "@/app/components/ScrollHint";
import PrintButton from "./PrintButton";

type Props = { searchParams: Promise<{ p?: string | string[]; w?: string | string[] }> };

export default function Factsheet({ searchParams }: Props) {
  return (
    <Suspense
      fallback={
        // the frame first (SPEC-0016 REQ-1606): the title, then the portfolio's name and figures replace it
        <main className="mx-auto flex w-full max-w-4xl flex-col gap-4">
          <BackLink fallback="/portfolio/analytics" label="Analytics" />
          <h1 className="type-page-title">Portfolio factsheet</h1>
          <TilesSkeleton count={4} label="key figures" />
          <CardSkeleton label="performance" />
          <RowsSkeleton rows={6} label="holdings" />
        </main>
      }
    >
      <FactsheetPage searchParams={searchParams} />
    </Suspense>
  );
}

// Print: A4 with small margins; the site's header, navigation and footer hidden; the light theme's colours on white even
// when the screen is dark (the tokens are in globals.css, "The factsheet on paper"); backgrounds kept on the heatmap cells and bars; scaled to fit one page.
const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 8mm; }
  header, nav, footer { display: none !important; }
  body { background: var(--bg) !important; }
  [data-factsheet] { gap: 8px !important; zoom: 0.7; max-width: none !important; }
  [data-factsheet] table { min-width: 0 !important; }
  [data-factsheet] * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  [data-factsheet] section { break-inside: avoid; padding: 12px !important; }
  [data-factsheet] h2 { font-size: 12px !important; }
}`;

// on the screen a section is the order's card (padding 20-22, title 16/600); on paper it keeps the padding and the
// title size the one-page A4 layout was made for (PRINT_CSS)
const SECTION = "flex flex-col gap-2 rounded-panel border bg-card p-[var(--card-pad)] sm:p-[var(--card-pad-wide)]";
const H2 = "type-card-title";

async function FactsheetPage({ searchParams }: Props) {
  const { p, w } = await searchParams;
  const window = isWindow(w) ? w : DEFAULT_WINDOW;
  const supabase = await createClient();
  const now = new Date();
  // D-065: the real history since inception needs every stored close (ten years)
  const since = new Date(Date.UTC(now.getUTCFullYear() - 10, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10);
  const data = await loadPortfolios(supabase, typeof p === "string" ? p : null, since, { autoSelect: false });
  if (data.kind !== "ok") return <GateMessage gate={data} />;
  const { selected, lots, instruments } = data;
  if (!selected || !lots.length) {
    return (
      <p className="rounded-panel bg-soft px-4 py-10 text-center text-sm text-ink-2">
        Choose a portfolio with holdings on the{" "}
        <Link className="underline" href="/portfolio/analytics">
          Analytics
        </Link>{" "}
        tab, then open its factsheet.
      </p>
    );
  }
  const today = now.toISOString().slice(0, 10);
  const [inputs, rates, ips] = await Promise.all([loadAnalyticsInputs(supabase, selected.id, since, historyOf(instruments)), loadUsdRates(supabase, instruments.values(), since), loadIps(supabase, selected.id)]);
  const ccyOf = currencyOf(instruments);
  const usd = toUsdPortfolio(lots, historyOf(instruments), ccyOf, rates, today);
  const summary = summarise(usd.lots, usd.history);
  const holdings = classifiedHoldings(summary.holdings, instruments, inputs.overrides);
  const history = new Map([...inputs.benchmarks, ...historyInUsd(historyOf(instruments), ccyOf, rates)]);
  const a = computeAnalytics({ holdings, history, riskFree: inputs.riskFree, window });
  const ctx: Pick<Ctx, "a" | "holdings"> = { a, holdings };
  const classOf = new Map(holdings.map((h) => [h.symbol, h.assetClass]));
  // the same default as the Performance tab: the owner's complete targets, else the policy mix (not today's mix)
  const bench = benchWeights({ a, holdings, inputs }, undefined);
  const real = realHistory({
    // SPEC-0015: the book with sales and entered prices, as the Performance tab builds it (Batch2.tsx)
    lots,
    history: usd.history,
    sell: { sales: data.sales, basis: data.basis, local: historyOf(instruments), usdRate: usdRateOf(ccyOf, rates) },
    classOf: (s) => classOf.get(s) ?? "us_equity",
    etfByClass: new Map(ASSET_CLASSES.map((c) => [c.key, inputs.benchmarks.get(c.etf) ?? []])),
    benchWeights: bench.weights,
    window,
  });
  const total = holdings.reduce((x, h) => x + h.marketValue, 0);
  const weights = holdings.map((h) => h.marketValue);
  const top = [...holdings].sort((x, y) => y.marketValue - x.marketValue).slice(0, 10);
  const classes = classWeights(holdings).filter((c) => c.weight > 0 || inputs.targets.get(c.assetClass));
  const status = ipsStatusOf(ctx, ips);
  const lastYears = real.kind === "ok" ? real.years.slice(-3) : [];
  const lastMonths = real.kind === "ok" ? real.months.filter((m) => lastYears.some((y) => y.year === m.year)) : [];

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-4" data-factsheet data-testid="factsheet">
      <BackLink fallback="/portfolio/analytics" label="Analytics" />
      <style>{PRINT_CSS}</style>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Portfolio factsheet</p>
          <h1 className="type-page-title">{selected.name}</h1>
          <p className="text-xs text-muted-foreground">
            As of {a.kind === "ok" ? formatDate(a.asOf) : formatDate(today)} · value {money(total)} · {holdings.length} holdings · risk over {window}
            {a.kind === "ok" ? `, ${a.observations} daily returns` : ""} · benchmark: blended {a.kind === "ok" ? compositionText(a.composition) : "—"}
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Link href={`/portfolio/analytics?p=${selected.id}&w=${window}`} className="inline-flex min-h-11 items-center rounded-ctl border border-ctl-border bg-ctl px-3 text-[13px] font-semibold shadow-[var(--btn-shadow)] hover:border-[var(--ctl-border-hover)] hover:bg-ctl-hover sm:min-h-[var(--ctl-h-sm)]">
            Back to Analytics
          </Link>
          <PrintButton />
        </div>
      </div>

      {a.kind === "ok" ? (
        <section className={SECTION} aria-label="Key figures">
          <h2 className={H2}>Key figures, {window} (today&apos;s mix)</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm tabular-nums sm:grid-cols-4" data-testid="factsheet-kpis">
            {[
              ["Return a year", pct(a.metrics.portfolioReturn), `benchmark ${pct(a.benchmark.ret)}`],
              ["Volatility", pct(a.metrics.volatility), `benchmark ${pct(a.benchmark.volatility)}`],
              ["Sharpe", num(a.metrics.sharpe), `benchmark ${num(a.benchmark.sharpe)}`],
              ["Max drawdown", pct(a.metrics.maxDrawdown.depth), `benchmark ${pct(a.benchmark.maxDrawdown)}`],
              ["Beta", num(a.metrics.beta), "vs the benchmark"],
              ["Tracking error", pct(a.metrics.trackingError), `IR ${num(a.metrics.informationRatio)}`],
              ["VaR 95 %, 1 day", pct(a.metrics.var95), money(a.metrics.var95Usd)],
              ["Alpha a year", pp(a.metrics.alpha), `Rf ${pct(a.metrics.riskFree)}`],
            ].map(([label, value, note]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold">{value}</dd>
                <dd className="text-xs text-muted-foreground">{note}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {real.kind === "ok" ? (
        <section className={SECTION} aria-label="Performance">
          <h2 className={H2}>Performance — real lots and sales, total return with dividends reinvested, since {formatDate(real.inception)}</h2>
          <ScrollHint>
          <table className="w-full text-xs tabular-nums sm:text-sm" data-testid="factsheet-performance">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="py-1 text-left font-medium">Period</th>
                <th className="py-1 pl-3 text-right whitespace-nowrap font-medium">TWR</th>
                <th className="py-1 pl-3 text-right whitespace-nowrap font-medium">TWR a year</th>
                <th className="py-1 pl-3 text-right whitespace-nowrap font-medium">MWR a year</th>
                <th className="py-1 pl-3 text-right whitespace-nowrap font-medium">Put in</th>
                <th className="py-1 pl-3 text-right whitespace-nowrap font-medium">Total gain</th>
              </tr>
            </thead>
            <tbody>
              {real.periods.map((x) => (
                <tr key={x.period} className="border-b last:border-0">
                  <th scope="row" className="py-1 text-left font-medium">{x.period === "inception" ? "Since inception" : x.period}</th>
                  <td className="py-1 pl-3 text-right whitespace-nowrap">{pct(x.twr)}</td>
                  <td className="py-1 pl-3 text-right whitespace-nowrap">{x.days >= 365 ? pct(x.twrAnnual) : "—"}</td>
                  <td className="py-1 pl-3 text-right whitespace-nowrap">{x.days >= 365 ? pct(x.mwr) : "—"}</td>
                  <td className="py-1 pl-3 text-right whitespace-nowrap">{x.covered ? money(x.paid.putIn) : "—"}</td>
                  <td className="py-1 pl-3 text-right whitespace-nowrap">{x.covered ? money(x.gain) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </ScrollHint>
        </section>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <section className={SECTION} aria-label="Asset classes">
          <h2 className={H2}>Asset classes</h2>
          <table className="w-full text-xs tabular-nums sm:text-sm">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="py-1 text-left font-medium">Class</th>
                <th className="py-1 pl-3 text-right whitespace-nowrap font-medium">Now</th>
                <th className="py-1 pl-3 text-right whitespace-nowrap font-medium">Target</th>
              </tr>
            </thead>
            <tbody>
              {classes.map((c) => (
                <tr key={c.assetClass} className="border-b last:border-0">
                  <th scope="row" className="py-1 text-left font-normal">{c.label}</th>
                  <td className="py-1 pl-3 text-right whitespace-nowrap">{c.weight.toFixed(1)}%</td>
                  <td className="py-1 pl-3 text-right whitespace-nowrap">{inputs.targets.has(c.assetClass) ? `${inputs.targets.get(c.assetClass)!.toFixed(1)}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className={SECTION} aria-label="Top holdings">
          <h2 className={H2}>Top holdings</h2>
          <table className="w-full text-xs tabular-nums sm:text-sm" data-testid="factsheet-top">
            <tbody>
              {top.map((h) => (
                <tr key={h.symbol} className="border-b last:border-0">
                  <th scope="row" className="py-1 text-left font-semibold">{h.symbol}<span className="ml-1 font-normal text-muted-foreground">{classInfo(h.assetClass).label}</span></th>
                  <td className="py-1 pl-3 text-right whitespace-nowrap">{pct(h.marketValue / total, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">
            Effective number {num(effectiveN(weights), 1)} (1 / HHI {num(hhi(weights), 3)}) · top 5 {pct(topWeight(weights, 5), 1)}
          </p>
        </section>
      </div>

      {lastMonths.length ? (
        <section className={SECTION} aria-label="Monthly returns">
          <h2 className={H2}>Monthly returns, real lots</h2>
          <MonthlyHeatmap cells={lastMonths} years={lastYears} />
        </section>
      ) : null}

      {status.status !== "unset" ? (
        <section className={SECTION} aria-label="IPS">
          <h2 className={H2}>IPS — {status.status === "aligned" ? "aligned" : status.status === "near" ? "near a limit" : "breach"}</h2>
          <IpsChecks status={status} />
        </section>
      ) : null}

      <p className="text-[10px] leading-snug text-muted-foreground">
        Computed by the site&apos;s code from stored closes adjusted for dividends and splits, in US dollars at official rates. Key figures:
        today&apos;s mix over the window, rebalanced daily, against a blended benchmark of one ETF per asset class. Performance: the real
        lots, TWR chained daily, MWR = XIRR of the money put in. Sources: Yahoo Finance (prices), FRED (DGS3MO), National Bank of
        Georgia and ECB (rates). Not investment advice; past returns do not predict future ones.
      </p>
      {/* Sharpe and alpha use the risk-free rate from a stored FRED series (DGS3MO): FRED's API notice, the acceptance
          sentence and the Terms of Use (docs/domain/fred.md). A paragraph, not the sources line: that line is a footer,
          and the print rules above hide every footer — the notice has to reach the printed page too. */}
      <p className="text-[10px] leading-snug text-muted-foreground" data-testid="factsheet-fred">
        {FRED_API_NOTICE} {TERMS_ACCEPTANCE}{" "}
        <a href={FRED_TERMS_URL} rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-0">
          FRED Terms of Use
        </a>
        .
      </p>
    </main>
  );
}
