// What every Analytics block is computed from, built once per request: the page builds it for the four tabs that come
// with it (Overview, Risk, Scenarios, Planning), and a Performance or Exposures block loaded on its own builds its own
// (block.tsx). The same reads and the same lib/wm/ calls as the page always made — only moved here, nothing changed.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedAnalyticsInputs as loadAnalyticsInputs, cachedIps as loadIps, cachedUsdRates as loadUsdRates } from "@/lib/cached";
import { currencyOf, historyOf, type Instrument, type Portfolio } from "@/lib/load-portfolio";
import { historyInUsd, toUsdPortfolio } from "@/lib/multi-currency";
import { summarise, type Lot, type Sale } from "@/lib/portfolio-math";
import type { Basis } from "@/lib/wm/basis";
import { computeAnalytics } from "@/lib/wm/analytics";
import { classifiedHoldings } from "@/lib/wm/holdings";
import type { IpsLimits } from "@/lib/wm/ips";
import { STRESS_SINCE } from "@/lib/wm/risk";
import type { Window } from "@/lib/wm/series";
import type { Ctx } from "./Batch2";

/**
 * The first day to read closes from. 5 years, the longest window, plus a little so its first day has a close — or the
 * first stress window's start, whichever is earlier (D-064: Q4 2018). `deep` (D-065): the real history since inception
 * needs every stored close (ten years) on the Performance tab.
 */
export function sinceOf(now: Date, deep: boolean): string {
  const fiveYears = new Date(Date.UTC(now.getUTCFullYear() - 5, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10);
  if (deep) return new Date(Date.UTC(now.getUTCFullYear() - 10, now.getUTCMonth(), now.getUTCDate() - 10)).toISOString().slice(0, 10);
  return fiveYears < STRESS_SINCE ? fiveYears : STRESS_SINCE;
}

export async function buildCtx(
  supabase: SupabaseClient,
  selected: Portfolio,
  lots: Lot[],
  instruments: Map<string, Instrument>,
  window: Window,
  since: string,
  now: Date,
  /** SPEC-0015: the portfolio's recorded sales and its entries' price basis, as `loadPortfolios` read them. */
  sold: { sales: Sale[]; basis: Basis },
): Promise<{ ctx: Ctx; ips: IpsLimits }> {
  const today = now.toISOString().slice(0, 10);
  const [inputs, rates, ips] = await Promise.all([loadAnalyticsInputs(supabase, selected.id, since, historyOf(instruments)), loadUsdRates(supabase, instruments.values(), since), loadIps(supabase, selected.id)]);
  const ccyOf = currencyOf(instruments);
  const usd = toUsdPortfolio(lots, historyOf(instruments), ccyOf, rates, today);
  const summary = summarise(usd.lots, usd.history);
  const holdings = classifiedHoldings(summary.holdings, instruments, inputs.overrides);
  // returns in USD: each close at the rate in force on its own date (the benchmark ETFs are USD-listed)
  const history = new Map([...inputs.benchmarks, ...historyInUsd(historyOf(instruments), ccyOf, rates)]);
  const a = computeAnalytics({ holdings, history, riskFree: inputs.riskFree, window });
  return {
    ctx: {
      supabase, portfolioId: selected.id, window, since, lots: usd.lots, usdHistory: usd.history, history, holdings, summary, instruments, inputs, a,
      localLots: lots, sales: sold.sales, basis: sold.basis, rates,
    },
    ips,
  };
}
