// D-065 (owner's Batch 2, SPEC-0014): the Performance and Exposures tabs and the Planning tab's new panels, each an
// async server component that reads only what it needs (Kenneth French's factors on Performance, Yahoo profiles on
// Exposures, CPI and the what-if tickers on Planning) and computes with lib/wm/. Nothing is logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { SectionCard } from "@/app/components/SectionCard";
import { formatDate } from "@/lib/format";
import { cachedCpi as loadCpi, cachedInstruments as loadInstruments, cachedUsdRates as loadUsdRates, cachedWatchedSymbols as loadWatchedSymbols } from "@/lib/cached";
import { currencyOf, historyOf, type AnalyticsInputs, type Instrument } from "@/lib/load-portfolio";
import { historyInUsd, usdRateOf, type UsdRates } from "@/lib/multi-currency";
import type { Point } from "@/lib/observations";
import type { History, Lot, Sale, Summary } from "@/lib/portfolio-math";
import { BASIS_UNAVAILABLE, type Basis } from "@/lib/wm/basis";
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
import { loadProfiles } from "@/lib/wm/load-batch2";
import { alignReturns, constantMix, minObservations, monthlySeries, observationsSince, type Window } from "@/lib/wm/series";
import { BENCH_CHOICES, isBenchChoice, mixLabel, POLICY_MIX, selectBenchmark, targetsComplete, type BenchChoice, type BenchSelection } from "@/lib/wm/benchmark";
import { targetsOff, targetsTotal } from "@/lib/wm/targets";
import { annualInflation, candidateScreen, mixStats, mixText, parseMix } from "@/lib/wm/whatif";
import { ConcentrationTiles, CostsTable, ExposureBars } from "./Exposures";
import IpsForm from "./IpsForm";
import { IpsChecks } from "./IpsStatus";
import { ActiveWeights, BrinsonTable, ContributionTable, FactorTable, MonthlyHeatmap, PerformanceTable } from "./Performance";
import { CandidateForm, CandidateTable, TradesTable, WhatIfForm, WhatIfTable } from "./WhatIf";

export type Bench = BenchChoice;
export { isBenchChoice as isBench };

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
  /** SPEC-0015 (PLAN-0003 T23): the lots as entered (each in its ticker's currency), the recorded sales, the price
   *  basis of both and the US-dollar rates — what the book with sales (lib/wm/performance.ts `SellInput`) is built from. */
  localLots: Lot[];
  sales: Sale[];
  basis: Basis;
  rates: UsdRates;
};

/** The classes the US Fama–French factors can describe. */
const US_FACTOR_CLASSES = new Set<string>(["us_equity", "us_ig_bonds", "us_high_yield", "cash"]);

const labelOf = (key: string) => (isAssetClass(key) ? classInfo(key).label : key);
const EMPTY = "rounded-panel border border-dashed px-4 py-10 text-center text-sm text-muted-foreground";

/**
 * The class weights (fractions) the attribution is measured against: the owner's complete targets, else the stated policy
 * mix; today's mix only when asked for (it is hindsight). `bench` is the raw choice from the URL (lib/wm/benchmark.ts).
 */
export function benchWeights(ctx: Pick<Ctx, "a" | "holdings" | "inputs">, bench: unknown): BenchSelection {
  const todayMix = new Map(
    ctx.a.kind === "ok"
      ? ctx.a.composition.map((c) => [c.assetClass, c.weight / 100] as const)
      : classWeights(ctx.holdings).filter((c) => c.weight > 0).map((c) => [c.assetClass, c.weight / 100] as const),
  );
  return selectBenchmark(bench, ctx.inputs.targets, todayMix);
}

const etfByClass = (inputs: AnalyticsInputs): Map<string, Point[]> => new Map(ASSET_CLASSES.map((c) => [c.key, inputs.benchmarks.get(c.etf) ?? []]));

const BENCH_LABEL: Record<BenchChoice, string> = { targets: "Your targets", policy: "Policy mix (60/40)", today: "Today's mix (hindsight)" };

function BenchSwitch({ ctx, used, href }: { ctx: Ctx; used: Bench; href: (b: Bench) => string }) {
  const canTargets = targetsComplete(ctx.inputs.targets);
  return (
    <nav aria-label="Benchmark weights" className="inline-flex flex-wrap gap-1 rounded-panel bg-muted p-1 text-sm">
      {BENCH_CHOICES.map((b) =>
        b === "targets" && !canTargets ? (
          <span key={b} className="inline-flex min-h-11 items-center px-3 text-muted-foreground sm:min-h-9" title="Save targets that add up to 100 % in Planning first">
            {BENCH_LABEL[b]}
          </span>
        ) : (
          <a key={b} href={href(b)} aria-current={b === used ? "page" : undefined} className="inline-flex min-h-11 items-center rounded-ctl px-3 font-medium text-muted-foreground hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-accent-on sm:min-h-9">
            {BENCH_LABEL[b]}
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

export async function PerformanceTab({ ctx, bench, href }: { ctx: Ctx; bench?: Bench; href: (b: Bench) => string }) {
  const classOf = new Map(ctx.holdings.map((h) => [h.symbol, h.assetClass]));
  const { weights, used, noTargets } = benchWeights(ctx, bench);
  // SPEC-0015 (PLAN-0003 T23): the book with the recorded sales and the entered prices — the lots as entered, each
  // buy and sale at its own date's rate
  const real = realHistory({
    lots: ctx.localLots,
    history: ctx.usdHistory,
    classOf: (s) => classOf.get(s) ?? "us_equity",
    etfByClass: etfByClass(ctx.inputs),
    benchWeights: weights,
    window: ctx.window,
    sell: { sales: ctx.sales, basis: ctx.basis, local: historyOf(ctx.instruments), usdRate: usdRateOf(currencyOf(ctx.instruments), ctx.rates) },
  });
  const today = new Map(classWeights(ctx.holdings).filter((c) => c.weight > 0).map((c) => [c.assetClass, c.weight / 100]));
  const active = activeWeights(today, weights);
  const benchText = [...weights.entries()].sort((x, y) => y[1] - x[1]).map(([k, w]) => `${classInfo(k as AssetClass).etf} ${(w * 100).toFixed(0)}%`).join(" · ");
  const benchName = used === "targets" ? `your targets (${benchText})` : used === "policy" ? `the policy mix (${benchText})` : `today's mix (${benchText}, hindsight)`;
  const benchNote =
    used === "policy"
      ? `${noTargets ? "The policy mix is used because no complete targets are saved (they must add up to 100 %)" : "You chose the policy mix"}: ${mixLabel(POLICY_MIX, labelOf)}. ${noTargets ? "Save targets in Planning to use your own." : ""}`.trim()
      : used === "today"
        ? "Today's mix is hindsight: it is the weights the portfolio ends with, so today's active weights against it are 0 and the allocation effect only measures drift."
        : null;

  // factor exposure of today's mix over the window (whole months)
  let factorRows: ReturnType<typeof factorExposure>[] = [];
  let failed = false;
  let latestFactorMonth: string | null = null;
  const nonUs = ctx.holdings.filter((h) => !US_FACTOR_CLASSES.has(h.assetClass));
  if (ctx.a.kind === "ok") {
    const line = ctx.a.lines.portfolio;
    const months = monthlySeries(line.map((p) => p.date), line.slice(1).map((p, i) => p.value / line[i].value - 1));
    const f = await frenchFactors();
    failed = !f.FF3 || !f.FF5;
    const l3 = f.FF3?.at(-1)?.month;
    const l5 = f.FF5?.at(-1)?.month;
    latestFactorMonth = l3 && l5 ? (l3 === l5 ? l3 : `${l3} (3 factors), ${l5} (5 factors)`) : (l3 ?? l5 ?? null);
    factorRows = [f.FF3 ? factorExposure(months, f.FF3, "FF3") : null, f.FF5 ? factorExposure(months, f.FF5, "FF5") : null];
  }
  const unavailableText = (list: { symbol: string; date: string }[]) => list.map((u) => `${u.symbol} (${formatDate(u.date)})`).join(", ");
  if (real.kind === "empty") {
    return (
      <p className={EMPTY}>
        No holding has a stored close yet{real.excluded.length ? ` (${real.excluded.join(", ")})` : ""}.
        {real.unavailable.length ? <span data-testid="basis-unavailable"> {unavailableText(real.unavailable)}: {BASIS_UNAVAILABLE}.</span> : null}
      </p>
    );
  }
  const notes = [
    real.excluded.length ? `No stored closes, left out: ${real.excluded.join(", ")}.` : "",
    real.early.length ? `Bought before the first stored close (counted from it): ${real.early.join(", ")}.` : "",
    real.pending.length ? `Bought after the latest close (counted from the next one): ${real.pending.join(", ")}.` : "",
  ].filter(Boolean);
  const basis = `${formatDate(real.from)} – ${formatDate(real.asOf)}, ${real.days} daily returns of the real lots`;
  return (
    <>
      <SectionCard label="Performance" title="Performance — time- and money-weighted" caption={`The real history: each lot from the price you entered on its buy date, each sale leaving on its sale date, in US dollars on closes adjusted for dividends and splits — total return, dividends reinvested. Since ${formatDate(real.inception)}, as of ${formatDate(real.asOf)}.`}>
        <PerformanceTable periods={real.periods} byYear={real.byYear} takenOutByYear={real.takenOutByYear} />
        {notes.length ? <p className="mt-2 text-xs text-[var(--warn)]">{notes.join(" ")}</p> : null}
        {real.unavailable.length ? (
          <p className="mt-2 text-xs text-[var(--warn)]" data-testid="basis-unavailable">
            {unavailableText(real.unavailable)}: {BASIS_UNAVAILABLE} — no unadjusted close is stored for that date, so the lot is left out of
            every figure on this tab; nothing is guessed.
          </p>
        ) : null}
        {real.salePending.length ? (
          <p className="mt-2 text-xs text-[var(--warn)]" data-testid="sale-pending">
            Sale pending: {real.salePending.join(", ")} — a sale dated after the latest stored close is applied when that day&apos;s close arrives;
            until then the holding is unchanged.
          </p>
        ) : null}
      </SectionCard>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">Attribution and active weights against:</p>
        <BenchSwitch ctx={ctx} used={used} href={href} />
      </div>
      <div className="grid gap-[var(--card-gap)] xl:grid-cols-2">
        <SectionCard label="Contribution" title="Contribution to return" caption={`Each holding's part of the portfolio's time-weighted return: daily weight × return, linked (Cariño) so the parts add up. ${basis} (${ctx.window} window).`}>
          <ContributionTable result={real.contribution} />
        </SectionCard>
        <SectionCard label="Active weights" title="Active weights by asset class" caption={`Today's class weights against ${benchName}.`}>
          <ActiveWeights rows={active.rows} activeShare={active.activeShare} labelOf={labelOf} />
          {benchNote ? <p className="mt-2 text-xs text-muted-foreground" data-testid="bench-note">{benchNote}</p> : null}
        </SectionCard>
      </div>
      <SectionCard label="Brinson attribution" title="Brinson attribution by asset class" caption={`Allocation, selection and interaction (Brinson–Fachler) of the real history against ${benchName}, rebalanced daily to those fixed weights, each class against its ETF, daily and linked (Cariño). From ${real.brinsonFrom ? formatDate(real.brinsonFrom) : "—"} to ${formatDate(real.asOf)}.`}>
        {benchNote ? <p className="mb-2 text-xs text-muted-foreground" data-testid="brinson-bench-note">{benchNote}</p> : null}
        {real.brinson ? <BrinsonTable b={real.brinson} labelOf={labelOf} twr={real.brinsonTwr} /> : <p className="text-sm text-muted-foreground">{real.brinsonFrom ? "No period has a benchmark ETF return for any class the portfolio held." : "The benchmark ETFs have no closes in this window yet."}</p>}
        {real.brinson && (real.brinson.excluded.length || real.brinson.skipped) ? (
          <p className="mt-2 text-xs text-[var(--warn)]" data-testid="brinson-excluded">
            No stored ETF return, so left out of the periods named (weights renormalised over the other classes, never counted as 0 %):{" "}
            {real.brinson.excluded.map((e) => `${labelOf(e.key)} in ${e.periods} of ${real.brinson!.periods + real.brinson!.skipped} daily periods`).join("; ")}
            {real.brinson.skipped ? `. ${real.brinson.skipped} periods had nothing left to compare and are not counted` : ""}.
          </p>
        ) : null}
      </SectionCard>
      <SectionCard label="Monthly returns" title="Monthly returns" caption={`The real portfolio's time-weighted return in each calendar month since ${formatDate(real.inception)}, and each year.`}>
        <MonthlyHeatmap cells={real.months} years={real.years} />
      </SectionCard>
      <SectionCard
        label="Factor exposure"
        title="Factor exposure (Fama–French) — US factors only"
        caption={
          <>
            Today&apos;s mix over the {ctx.window} window, whole months: (Rp − RF) regressed on the monthly factors of{" "}
            <a className="underline" href={FRENCH_PAGE} rel="noreferrer" target="_blank">Kenneth R. French&apos;s data library</a> (US market factors only). A loading near 0 with |t| under 2 is not told apart from 0.
            {latestFactorMonth ? <> Latest factor month in the library: {latestFactorMonth}.</> : null}
          </>
        }
      >
        {nonUs.length ? (
          <p className="mb-2 text-xs text-[var(--warn)]" data-testid="factor-non-us">
            US factors do not describe these non-US holdings, so their loadings are only a rough guide: {nonUs.map((h) => `${h.name} (${h.symbol})`).join(", ")}.
          </p>
        ) : null}
        <FactorTable results={factorRows} failed={failed} />
      </SectionCard>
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
      <SectionCard label="Concentration" title="Concentration" caption="How spread the value is over the holdings (a fund counts as one holding).">
        <ConcentrationTiles effective={effectiveN(weights)} hhi={hhi(weights)} top5={topWeight(weights, 5)} holdings={weights.length} />
      </SectionCard>
      <div className="grid gap-[var(--card-gap)] xl:grid-cols-3">
        <SectionCard label="Sector" title="Sector (stocks)" caption={`${caption} Sector from Yahoo's company profile.`}>
          <ExposureBars buckets={e.sector} testId="exposure-sector" />
        </SectionCard>
        <SectionCard label="Country" title="Country (stocks)" caption={`${caption} Country from Yahoo's company profile.`}>
          <ExposureBars buckets={e.country} testId="exposure-country" />
        </SectionCard>
        <SectionCard label="Currency" title="Currency" caption="Every holding by the currency it trades in (a fund's own holdings' currencies are not looked through).">
          <ExposureBars buckets={e.currency} testId="exposure-currency" />
        </SectionCard>
      </div>
      <SectionCard label="Costs and income" title="Costs & income" caption="Expense ratio per fund (Yahoo's fund profile) and weighted by value; yield — a stock's forward dividend yield, a fund's distribution yield; expected income a year = value × yield, in US dollars.">
        <CostsTable costs={costs} />
        {missing.length ? <p className="mt-2 text-xs text-muted-foreground">Yahoo&apos;s profile could not be read just now for {missing.join(", ")}: shown as —.</p> : null}
      </SectionCard>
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
      <SectionCard label="What-if" title="What-if: current vs a proposed mix" caption={`${ctx.window} window, ${formatDate(a.start)} – ${formatDate(a.asOf)}, ${Math.max(dates.length - 1, 0)} daily returns; risk-free ${(a.metrics.riskFree * 100).toFixed(2)}% (DGS3MO).`}>
        <div className="flex flex-col gap-4">
          <WhatIfForm keep={{ ...keep, cand: search.cand, cw: search.cw }} mix={search.mix ?? defaultMix} choices={choices} message={message} />
          {left.length ? <p className="text-xs text-[var(--warn)]">Fewer than {minimum} daily returns in this window, left out: {left.join(", ")}.</p> : null}
          {proposedWeights ? <WhatIfTable current={stats(curWeights)} proposed={stats(proposedWeights)} inflation={inflation} start={total} /> : <p className="text-sm text-muted-foreground">Edit the weights, add or remove tickers, then Compare.</p>}
        </div>
      </SectionCard>
    );
    let body: React.ReactNode = <p className="text-sm text-muted-foreground">Choose a ticker and the weight it would take.</p>;
    if (cand) {
      if (!choices.includes(cand)) body = <p className="text-sm text-[var(--down-text)]">{cand} has no stored closes — add it to a watchlist first.</p>;
      else if (!usable(cand)) body = <p className="text-sm text-[var(--warn)]">{cand} has fewer than {minimum} daily returns in this window.</p>;
      else if (!(cw > 0 && cw < 100)) body = <p className="text-sm text-[var(--down-text)]">A weight between 0 and 100 %.</p>;
      else {
        const rp = constantMix(returns, curWeights);
        body = <CandidateTable symbol={cand} c={candidateScreen(rp, returns.get(cand)!, cw / 100, a.metrics.riskFree)} />;
      }
    }
    candidate = (
      <SectionCard label="Candidate" title="Add X? — candidate screen" caption={`The ticker alone and today's mix with it, ${ctx.window} window, ${formatDate(a.start)} – ${formatDate(a.asOf)}.`}>
        <div className="flex flex-col gap-4">
          <CandidateForm keep={{ ...keep, mix: search.mix }} cand={cand} weight={String(search.cw ?? 10)} choices={choices} />
          {body}
        </div>
      </SectionCard>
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
      <SectionCard label="Rebalancing trades" title="Rebalancing trades" caption="What to buy and sell to reach your saved targets (the Rebalancer above), in units and US dollars.">
        {trades ? <TradesTable trades={trades.trades} unpriced={trades.unpriced} offBy={targetsOff(ctx.inputs.targets) ? targetsTotal(ctx.inputs.targets) : null} /> : <p className="text-sm text-muted-foreground">Save targets in the Rebalancer first.</p>}
      </SectionCard>
      <section id="ips" aria-label="IPS" className="scroll-mt-4">
        <SectionCard label="IPS limits" title="IPS — your limits" caption={a.kind === "ok" ? `Volatility and max drawdown over the ${ctx.window} window (today's mix); class weights today. Near = within 10 % of a limit or 1 pp of a range's edge.` : "Class weights today."}>
          <div className="flex flex-col gap-4">
            <IpsChecks status={status} />
            <IpsForm
              key={ctx.portfolioId}
              portfolioId={ctx.portfolioId}
              saved={{ maxVolatility: ips.maxVolatility, maxDrawdown: ips.maxDrawdown, ranges: Object.fromEntries(ips.ranges) }}
            />
          </div>
        </SectionCard>
      </section>
      {whatIf}
      {candidate}
    </>
  );
}
