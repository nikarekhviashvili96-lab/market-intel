// The home page's portfolio block (SPEC-0016 REQ-1631): the day change of the portfolio the Portfolios page opens
// first, read as the logged-in user through row-level security with that page's own loaders and summed by its own
// function (lib/portfolio-summary.ts). The only difference is how much is read: the day change needs each holding's
// last two closes, so the closes are read over a short window instead of ten years — and a holding with fewer than two
// closes in it is read again over the full window, so the result is the page's in every case. The exchange rates are
// read exactly as the page reads them (a lot bought before the first stored rate must stay unpriced here too).
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadInstruments, loadPortfolios, loadUsdRates, NotSetUp, type Gate, type Portfolio } from "./load-portfolio";
import { daysBefore } from "./overview";
import type { Summary } from "./portfolio-math";
import { CLOSES_YEARS, usdSummary, yearsBack } from "./portfolio-summary";
import { needOlderCloses, RECENT_CLOSES_DAYS } from "./today";

export type DayChange =
  | Gate
  | { kind: "ok"; selected: Portfolio | null; lots: number; summary: Summary; noRate: string[]; latestDate: string | null };

export async function loadDayChange(supabase: SupabaseClient, now: Date): Promise<DayChange> {
  const full = yearsBack(now, CLOSES_YEARS);
  // `wanted` null: the portfolio the Portfolios page selects without `?p=`
  const data = await loadPortfolios(supabase, null, daysBefore(now, RECENT_CLOSES_DAYS));
  if (data.kind !== "ok") return data;
  const { selected, lots, instruments } = data;
  const short = needOlderCloses([...instruments.keys()], instruments);
  try {
    const [rates, older] = await Promise.all([
      loadUsdRates(supabase, instruments.values(), full),
      loadInstruments(supabase, short, full),
    ]);
    for (const [symbol, instrument] of older) instruments.set(symbol, instrument);
    const { usd, summary } = usdSummary(lots, instruments, rates, now.toISOString().slice(0, 10));
    const latestDate = summary.holdings.map((h) => h.latestDate ?? "").reduce((m, d) => (d > m ? d : m), "") || null;
    return { kind: "ok", selected, lots: lots.length, summary, noRate: usd.noRate, latestDate };
  } catch (e) {
    if (e instanceof NotSetUp) return { kind: "not-set-up" };
    throw e;
  }
}
