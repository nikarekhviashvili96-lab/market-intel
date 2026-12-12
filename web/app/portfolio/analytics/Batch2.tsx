// D-065 (owner's Batch 2, SPEC-0014): the Performance and Exposures tabs and the Planning tab's new panels, each an
// async server component that reads only what it needs (Kenneth French's factors on Performance, Yahoo profiles on
// Exposures, CPI and the what-if tickers on Planning) and computes with lib/wm/. Nothing is logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ChartCard } from "@/app/components/Page";
import { formatDate } from "@/lib/format";
import { currencyOf, historyOf, loadInstruments, loadUsdRates, type AnalyticsInputs, type Instrument } from "@/lib/load-portfolio";
import { historyInUsd } from "@/lib/multi-currency";
import type { Point } from "@/lib/observations";
import type { History, Lot, Summary } from "@/lib/portfolio-math";
import { classWeights, type Analytics } from "@/lib/wm/analytics";
import { activeWeights } from "@/lib/wm/attribution";
import { realHistory } from "@/lib/wm/batch2";
import { ASSET_CLASSES, BENCHMARK_ETFS, classInfo, isAssetClass, type AssetClass } from "@/lib/wm/classes";
import { effectiveN, hhi, rebalanceTrades, topWeight } from "@/lib/wm/concentration";
import { costsAndIncome, exposures } from "@/lib/wm/exposures";
import { factorExposure } from "@/lib/wm/factors";
import { FRENCH_PAGE, frenchFactors } from "@/lib/wm/french";
import type { ClassifiedHolding } from "@/lib/wm/holdings";
import { checkIps, type IpsLimits } from "@/lib/wm/ips";
import { loadCpi, loadProfiles, loadWatchedSymbols } from "@/lib/wm/load-batch2";
import { alignReturns, constantMix, minObservations, monthlySeries, observationsSince, type Window } from "@/lib/wm/series";
import { targetsOff, targetsTotal } from "@/lib/wm/targets";
import { annualInflation, candidateScreen, mixStats, mixText, parseMix } from "@/lib/wm/whatif";
import { ConcentrationTiles, CostsTable, ExposureBars } from "./Exposures";
import IpsForm from "./IpsForm";
import { IpsChecks } from "./IpsStatus";
import { ActiveWeights, BrinsonTable, ContributionTable, FactorTable, MonthlyHeatmap, PerformanceTable } from "./Performance";
import { CandidateForm, CandidateTable, TradesTable, WhatIfForm, WhatIfTable } from "./WhatIf";

export type Bench = "blend" | "targets";
export const isBench = (v: unknown): v is Bench => v === "blend" || v === "targets";

export type Ctx = {
  supabase: SupabaseClient;
  portfolioId: string;
  window: Window;
  since: string;
  /** The lots and their tickers' closes in US dollars (lib/multi-currency.ts toUsdPortfolio). */
  lots: Lot[];
  usdHistory: History;
  /** The benchmark ETFs' closes and the holdings' closes, each in US dollars at its own day's rate (the page's). */
  history: Map<string, readonly Point[]>;
  holdings: ClassifiedHolding[];
  summary: Summary;
  instruments: Map<string, Instrument>;
  inputs: AnalyticsInputs;
  a: Analytics;
};

const labelOf = (key: string) => (isAssetClass(key) ? classInfo(key).label : key);
const EMPTY = "rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground";

/** The benchmark's class weights (fractions): today's blended mix, or the owner's targets when chosen and complete. */
export function benchWeights(ctx: Ctx, bench: Bench): { weights: Map<string, number>; used: Bench } {
  if (bench === "targets" && ctx.inputs.targets.size && !targetsOff(ctx.inputs.targets)) {
    return { weights: new Map([...ctx.inputs.targets.entries()].filter(([, v]) => v > 0).map(([k, v]) => [k, v / 100])), used: "targets" };
  }
  const blend = ctx.a.kind === "ok" ? ctx.a.composition.map((c) => [c.assetClass, c.weight / 100] as const) : classWeights(ctx.holdings).filter((c) => c.weight > 0).map((c) => [c.assetClass, c.weight / 100] as const);
  return { weights: new Map(blend), used: "blend" };
}

const etfByClass = (inputs: AnalyticsInputs): Map<string, Point[]> => new Map(ASSET_CLASSES.map((c) => [c.key, inputs.benchmarks.get(c.etf) ?? []]));

function BenchSwitch({ ctx, used, href }: { ctx: Ctx; used: Bench; href: (b: Bench) => string }) {
  const canTargets = ctx.inputs.targets.size > 0 && !targetsOff(ctx.inputs.targets);
  return (
    <nav aria-label="Benchmark weights" className="inline-flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm">
      {(["blend", "targets"] as const).map((b) =>
        b === "targets" && !canTargets ? (
          <span key={b} className="inline-flex min-h-11 items-center px-3 text-muted-foreground sm:min-h-9" title="Save targets that add up to 100 % in Planning first">
            Your targets
          </span>
        ) : (
          <a key={b} href={href(b)} aria-current={b === used ? "page" : undefined} className="inline-flex min-h-11 items-center rounded-md px-3 font-medium text-muted-foreground hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-xs sm:min-h-9">
            {b === "blend" ? "Blended benchmark" : "Your targets"}
          </a>
        ),
      )}
    </nav>
  );
}

/** The IPS checks for this portfolio: the window's volatility and max drawdown (today's mix) and today's class weights. */
export function ipsStatusOf(ctx: Pick<Ctx, "a" | "holdings">, ips: IpsLimits) {
  const a = ctx.a;
  return checkIps(
    ips,
    { volatility: a.kind === "ok" ? a.metrics.volatility : NaN, drawdown: a.kind === "ok" ? a.metrics.maxDrawdown.depth : NaN, weights: new Map(classWeights(ctx.holdings).map((c) => [c.assetClass, c.weight])) },
    (c) => classInfo(c).label,
  );
}

export async function PerformanceTab({ ctx, bench, href }: { ctx: Ctx; bench: Bench; href: (b: Bench) => string }) {
  const classOf = new Map(ctx.holdings.map((h) => [h.symbol, h.assetClass]));
  const { weights, used } = benchWeights(ctx, bench);
  const real = realHistory({
    lots: ctx.lots,
    history: ctx.usdHistory,
    classOf: (s) => classOf.get(s) ?? "us_equity",
    etfByClass: etfByClass(ctx.inputs),
    benchWeights: weights,
    window: ctx.window,
  });
  const today = new Map(classWeights(ctx.holdings).filter((c) => c.weight > 0).map((c) => [c.assetClass, c.weight / 100]));
  const active = activeWeights(today, weights);
  const benchText = [...weights.entries()].sort((x, y) => y[1] - x[1]).map(([k, w]) => `${classInfo(k as AssetClass).etf} ${(w * 100).toFixed(0)}%`).join(" · ");
  const benchName = used === "targets" ? `your targets (${benchText})` : `the blended benchmark (${benchText}, today's mix)`;

  // factor exposure of today's mix over the window (whole months)
  let factorRows: ReturnType<typeof factorExposure>[] = [];
  let failed = false;
  if (ctx.a.kind === "ok") {
    const line = ctx.a.lines.portfolio;
    const months = monthlySeries(line.map((p) => p.date), line.slice(1).map((p, i) => p.value / line[i].value - 1));
    const f = await frenchFactors();
    failed = !f.FF3 || !f.FF5;
    factorRows = [f.FF3 ? factorExposure(months, f.FF3, "FF3") : null, f.FF5 ? factorExposure(months, f.FF5, "FF5") : null];
  }
  if (real.kind === "empty") return <p className={EMPTY}>No holding has a stored close yet{real.excluded.length ? ` (${real.excluded.join(", ")})` : ""}.</p>;
  const notes = [
    real.excluded.length ? `No stored closes, left out: ${real.excluded.join(", ")}.` : "",
    real.early.length ? `Bought before the first stored close (counted from it): ${real.early.join(", ")}.` : "",
    real.pending.length ? `Bought after the latest close (counted from the next one): ${real.pending.join(", ")}.` : "",
  ].filter(Boolean);
  const basis = `${formatDate(real.from)} – ${formatDate(real.asOf)}, ${real.days} daily returns of the real lots`;
  return (
    <>
      <ChartCard label="Performance" title="Performance — time- and money-weighted" caption={`The real history: each lot from the close of its buy date, in US dollars from closes adjusted for dividends and splits. Since ${formatDate(real.inception)}, as of ${formatDate(real.asOf)}.`}>
        <PerformanceTable periods={real.periods} byYear={real.byYear} />
        {notes.length ? <p className="mt-2 text-xs text-[var(--warn)]">{notes.join(" ")}</p> : null}
      </ChartCard>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">Attribution and active weights against:</p>
        <BenchSwitch ctx={ctx} used={used} href={href} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard label="Contribution" title="Contribution to return" caption={`Each holding's part of the portfolio's time-weighted return: daily weight × return, linked (Cariño) so the parts add up. ${basis} (${ctx.window} window).`}>
          <ContributionTable result={real.contribution} />
        </ChartCard>
        <ChartCard label="Active weights" title="Active weights by asset class" caption={`Today's class weights against ${benchName}.`}>
          <ActiveWeights rows={active.rows} activeShare={active.activeShare} labelOf={labelOf} />
          {used === "blend" ? (
            <p className="mt-2 text-xs text-muted-foreground">The blended benchmark is today&apos;s mix, so today&apos;s active weights against it are 0 by construction; choose &ldquo;Your targets&rdquo; to compare with a policy mix.</p>
          ) : null}
        </ChartCard>
      </div>
      <ChartCard label="Brinson attribution" title="Brinson attribution by asset class" caption={`Allocation, selection and interaction (Brinson–Fachler) of the real history against ${benchName}, each class against its ETF, daily and linked (Cariño). From ${real.brinsonFrom ? formatDate(real.brinsonFrom) : "—"} to ${formatDate(real.asOf)}.`}>
        {real.brinson ? <BrinsonTable b={real.brinson} labelOf={labelOf} /> : <p className="text-sm text-muted-foreground">The benchmark ETFs have no closes in this window yet.</p>}
      </ChartCard>
      <ChartCard label="Monthly returns" title="Monthly returns" caption={`The real portfolio's time-weighted return in each calendar month since ${formatDate(real.inception)}, and each year.`}>
        <MonthlyHeatmap cells={real.months} years={real.years} />
      </ChartCard>
      <ChartCard
        label="Factor exposure"
        title="Factor exposure (Fama–French)"
        caption={
          <>
            Today&apos;s mix over the {ctx.window} window, whole months: (Rp − RF) regressed on the monthly factors of{" "}
            <a className="underline" href={FRENCH_PAGE} rel="noreferrer" target="_blank">Kenneth R. French&apos;s data library</a> (US market). A loading near 0 with |t| under 2 is not told apart from 0.
          </>
        }
      >
        <FactorTable results={factorRows} failed={failed} />
      </ChartCard>
    </>
  );
}

export async function ExposuresTab({ ctx }: { ctx: Ctx }) {
  const symbols = ctx.holdings.map((h) => h.symbol);
  const profiles = await loadProfiles(symbols);
  const fundTypes = new Set(["ETF", "MUTUALFUND"]);
  const rows = ctx.holdings.map((h) => {
    const i = ctx.instruments.get(h.symbol);
    const p = profiles.get(h.symbol) ?? null;
    const isFund = fundTypes.has(i?.type ?? i?.quote?.quoteType ?? "");
    return {
      symbol: h.symbol,
      marketValue: h.marketValue,
      isFund,
      classLabel: classInfo(h.assetClass).label,
      currency: i?.currency ?? "USD",
      sector: p?.sector ?? null,
      country: p?.country ?? i?.quote?.country ?? null,
      expenseRatio: isFund ? (p?.expenseRatio ?? null) : null,
      yield: isFund ? (p?.fundYield ?? p?.dividendYield ?? null) : (p?.dividendYield ?? null),
    };
  });
  const e = exposures(rows);
  const costs = costsAndIncome(rows);
  const weights = ctx.holdings.map((h) => h.marketValue);
  const missing = symbols.filter((s) => !profiles.get(s));
  const caption = "Share of the holdings' value in US dollars at the latest closes. Funds are not looked through: each shows as one fund with its asset class.";
  return (
    <>
      <ChartCard label="Concentration" title="Concentration" caption="How spread the value is over the holdings (a fund counts as one holding).">
        <ConcentrationTiles effective={effectiveN(weights)} hhi={hhi(weights)} top5={topWeight(weights, 5)} holdings={weights.length} />
      </ChartCard>
      <div className="grid gap-6 xl:grid-cols-3">
        <ChartCard label="Sector" title="Sector (stocks)" caption={`${caption} Sector from Yahoo's company profile.`}>
          <ExposureBars buckets={e.sector} testId="exposure-sector" />
        </ChartCard>
        <ChartCard label="Country" title="Country (stocks)" caption={`${caption} Country from Yahoo's company profile.`}>
          <ExposureBars buckets={e.country} testId="exposure-country" />
        </ChartCard>
        <ChartCard label="Currency" title="Currency" caption="Every holding by the currency it trades in (a fund's own holdings' currencies are not looked through).">
          <ExposureBars buckets={e.currency} testId="exposure-currency" />
        </ChartCard>
      </div>
      <ChartCard label="Costs and income" title="Costs & income" caption="Expense ratio per fund (Yahoo's fund profile) and weighted by value; yield — a stock's forward dividend yield, a fund's distribution yield; expected income a year = value × yield, in US dollars.">
        <CostsTable costs={costs} />
        {missing.length ? <p className="mt-2 text-xs text-muted-foreground">Yahoo&apos;s profile could not be read just now for {missing.join(", ")}: shown as —.</p> : null}
      </ChartCard>
    </>
  );
}

export async function PlanningExtras({
  ctx,
  ips,
  search,
  keep,
}: {
  ctx: Ctx;
  ips: IpsLimits;
  search: { mix?: string; cand?: string; cw?: string };
  keep: Record<string, string | undefined>;
}) {
  const a = ctx.a;
  const current = new Map(ctx.holdings.map((h) => [h.symbol, h.marketValue]));
  const total = ctx.holdings.reduce((x, h) => x + h.marketValue, 0);
  const defaultMix = mixText(new Map([...current.entries()].map(([s, v]) => [s, Math.round((v / total) * 1000) / 10])));
  const parsed = search.mix ? parseMix(search.mix) : null;
  const cand = (search.cand ?? "").trim().toUpperCase();
  const cw = Number(search.cw ?? 10);
  const watched = await loadWatchedSymbols(ctx.supabase);
  const choices = [...new Set([...current.keys(), ...watched, ...BENCHMARK_ETFS])].sort();

  // the history of every ticker the forms name that is not a holding or a class ETF
  const wanted = [...new Set([...(parsed?.ok ? parsed.value.keys() : []), ...(cand ? [cand] : [])])];
  const known = new Map<string, readonly Point[]>(ctx.history);
  const extra = wanted.filter((s) => !known.has(s) && choices.includes(s));
  if (extra.length) {
    const more = await loadInstruments(ctx.supabase, extra, ctx.since);
    const rates = await loadUsdRates(ctx.supabase, more.values(), ctx.since);
    for (const [s, pts] of historyInUsd(historyOf(more), currencyOf(more), rates)) known.set(s, pts);
  }
  const cpi = await loadCpi(ctx.supabase, ctx.since);

  let whatIf: React.ReactNode = null;
  let candidate: React.ReactNode = null;
  if (a.kind === "ok") {
    const minimum = minObservations(ctx.window);
    const usable = (s: string) => observationsSince(known.get(s), a.start) >= minimum;
    const inflation = annualInflation(cpi, a.start, a.asOf);
    const curWeights = new Map(a.included.map((s) => [s, current.get(s) ?? 0]));
    let proposedWeights: Map<string, number> | null = null;
    let message: string | null = parsed && !parsed.ok ? parsed.message : null;
    let left: string[] = [];
    if (parsed?.ok) {
      left = [...parsed.value.keys()].filter((s) => !usable(s));
      proposedWeights = new Map([...parsed.value.entries()].filter(([s]) => usable(s)));
      if (!proposedWeights.size) {
        message = "None of these tickers has a full window of stored closes.";
        proposedWeights = null;
      }
    }
    const symbols = [...new Set([...curWeights.keys(), ...(proposedWeights?.keys() ?? []), ...(cand && usable(cand) ? [cand] : [])])];
    const { dates, returns } = alignReturns(known as Map<string, Point[]>, symbols, a.start, a.asOf);
    const stats = (w: Map<string, number>) => mixStats({ dates, returns, weights: w, riskFree: a.metrics.riskFree, inflation, start: total });
    whatIf = (
      <ChartCard label="What-if" title="What-if: current vs a proposed mix" caption={`${ctx.window} window, ${formatDate(a.start)} – ${formatDate(a.asOf)}, ${Math.max(dates.length - 1, 0)} daily returns; risk-free ${(a.metrics.riskFree * 100).toFixed(2)}% (DGS3MO).`}>
        <div className="flex flex-col gap-4">
          <WhatIfForm keep={{ ...keep, cand: search.cand, cw: search.cw }} mix={search.mix ?? defaultMix} choices={choices} message={message} />
          {left.length ? <p className="text-xs text-[var(--warn)]">Fewer than {minimum} daily returns in this window, left out: {left.join(", ")}.</p> : null}
          {proposedWeights ? <WhatIfTable current={stats(curWeights)} proposed={stats(proposedWeights)} inflation={inflation} start={total} /> : <p className="text-sm text-muted-foreground">Edit the weights, add or remove tickers, then Compare.</p>}
        </div>
      </ChartCard>
    );
    let body: React.ReactNode = <p className="text-sm text-muted-foreground">Choose a ticker and the weight it would take.</p>;
    if (cand) {
      if (!choices.includes(cand)) body = <p className="text-sm text-[var(--down)]">{cand} has no stored closes — add it to a watchlist first.</p>;
      else if (!usable(cand)) body = <p className="text-sm text-[var(--warn)]">{cand} has fewer than {minimum} daily returns in this window.</p>;
      else if (!(cw > 0 && cw < 100)) body = <p className="text-sm text-[var(--down)]">A weight between 0 and 100 %.</p>;
      else {
        const rp = constantMix(returns, curWeights);
        body = <CandidateTable symbol={cand} c={candidateScreen(rp, returns.get(cand)!, cw / 100, a.metrics.riskFree)} />;
      }
    }
    candidate = (
      <ChartCard label="Candidate" title="Add X? — candidate screen" caption={`The ticker alone and today's mix with it, ${ctx.window} window, ${formatDate(a.start)} – ${formatDate(a.asOf)}.`}>
        <div className="flex flex-col gap-4">
          <CandidateForm keep={{ ...keep, mix: search.mix }} cand={cand} weight={String(search.cw ?? 10)} choices={choices} />
          {body}
        </div>
      </ChartCard>
    );
  }

  // rebalancing trades to the saved targets
  const prices = new Map(ctx.summary.holdings.filter((h) => h.latestClose !== null).map((h) => [h.symbol, h.latestClose!]));
  const trades = ctx.inputs.targets.size
    ? rebalanceTrades(
        ctx.holdings.filter((h) => prices.has(h.symbol)).map((h) => ({ symbol: h.symbol, assetClass: h.assetClass, marketValue: h.marketValue, price: prices.get(h.symbol)! })),
        ctx.inputs.targets,
        (c) => {
          const etf = classInfo(c).etf;
          return { symbol: etf, price: ctx.inputs.benchmarks.get(etf)?.at(-1)?.value ?? null };
        },
      )
    : null;

  const status = ipsStatusOf(ctx, ips);
  return (
    <>
      <ChartCard label="Rebalancing trades" title="Rebalancing trades" caption="What to buy and sell to reach your saved targets (the Rebalancer above), in units and US dollars.">
        {trades ? <TradesTable trades={trades.trades} unpriced={trades.unpriced} offBy={targetsOff(ctx.inputs.targets) ? targetsTotal(ctx.inputs.targets) : null} /> : <p className="text-sm text-muted-foreground">Save targets in the Rebalancer first.</p>}
      </ChartCard>
      <section id="ips" aria-label="IPS" className="scroll-mt-4">
        <ChartCard label="IPS limits" title="IPS — your limits" caption={a.kind === "ok" ? `Volatility and max drawdown over the ${ctx.window} window (today's mix); class weights today. Near = within 10 % of a limit or 1 pp of a range's edge.` : "Class weights today."}>
          <div className="flex flex-col gap-4">
            <IpsChecks status={status} />
            <IpsForm
              key={ctx.portfolioId}
              portfolioId={ctx.portfolioId}
              saved={{ maxVolatility: ips.maxVolatility, maxDrawdown: ips.maxDrawdown, ranges: Object.fromEntries(ips.ranges) }}
            />
          </div>
        </ChartCard>
      </section>
      {whatIf}
      {candidate}
    </>
  );
}
