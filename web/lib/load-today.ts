// NOT USED SINCE 2026-12-25 (SPEC-0023 REQ-2301): the owner took the portfolio block off the home page; kept, with its
// tests, because nothing is deleted without the owner's word.
// The home page's portfolio block (SPEC-0016 REQ-1631; owner, 2026-12-20 — PLAN-0003 T24): the day change of the
// portfolio the owner flagged "Show on Today", read as the logged-in user through row-level security with the
// Portfolios page's own loaders and summed by its own function (lib/portfolio-summary.ts soldSummary), so the figure
// is the page's in every case — sales, splits and a lot without a price basis included. With no portfolio flagged
// nothing but the list of portfolios is read and there is no block.
// The closes are read over the page's full window: the price basis of a lot is read for the day the lot lands on, so
// a shorter window would leave an older lot "adjusted basis unavailable" here and not on the page.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedPortfolios as loadPortfolios, cachedUsdRates as loadUsdRates } from "./cached";
import { NotSetUp, type Gate, type Portfolio } from "./load-portfolio";
import type { Summary } from "./portfolio-math";
import { CLOSES_YEARS, soldSummary, yearsBack, type SellTotals } from "./portfolio-summary";
import { todayPortfolio } from "./today";

export type DayChange =
  | Gate
  /** The owner has flagged no portfolio: the block is left out. */
  | { kind: "not-flagged" }
  | { kind: "ok"; selected: Portfolio; lots: number; summary: Summary; totals: SellTotals; noRate: string[]; latestDate: string | null };

export async function loadDayChange(supabase: SupabaseClient, now: Date): Promise<DayChange> {
  const full = yearsBack(now, CLOSES_YEARS);
  // `wanted` null: no `?p=` here — the flagged portfolio, or none
  const data = await loadPortfolios(supabase, null, full, { choose: todayPortfolio });
  if (data.kind !== "ok") return data;
  const { selected, lots, instruments } = data;
  if (!selected) return { kind: "not-flagged" };
  try {
    const rates = await loadUsdRates(supabase, instruments.values(), full);
    const { usd, summary, totals } = soldSummary(data, instruments, rates, now.toISOString().slice(0, 10));
    const latestDate = summary.holdings.map((h) => h.latestDate ?? "").reduce((m, d) => (d > m ? d : m), "") || null;
    return { kind: "ok", selected, lots: lots.length, summary, totals, noRate: usd.noRate, latestDate };
  } catch (e) {
    if (e instanceof NotSetUp) return { kind: "not-set-up" };
    throw e;
  }
}
