// D-065 (Analytics Batch 2): what the new panels read beyond Batch 1 — the owner's IPS limits (through row-level
// security), monthly US CPI (the real return), the tickers a what-if mix may use, and each holding's Yahoo profile
// (sector, country, expense ratio, yield) for Exposures and Costs & income. Server only; nothing is logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { makeCache } from "../company/cache";
import { num, parseAssetProfile, parseFundProfile } from "../company/parse";
import { readObservations } from "../load-many";
import type { Point } from "../observations";
import { quoteSummary } from "../yahoo-summary";
import { isAssetClass, type AssetClass } from "./classes";
import { NO_LIMITS, type IpsLimits } from "./ips";

/** The portfolio's IPS limits (none saved → no limits). A table not there yet (the migration still to run) reads as none. */
export async function loadIps(supabase: SupabaseClient, portfolioId: string): Promise<IpsLimits> {
  const [head, ranges] = await Promise.all([
    supabase.schema("portfolio").from("ips").select("max_volatility_pct, max_drawdown_pct").eq("portfolio_id", portfolioId).maybeSingle(),
    supabase.schema("portfolio").from("ips_ranges").select("asset_class, min_pct, max_pct").eq("portfolio_id", portfolioId),
  ]);
  if (head.error || ranges.error) return NO_LIMITS;
  const h = head.data as { max_volatility_pct: number | string | null; max_drawdown_pct: number | string | null } | null;
  const frac = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v) / 100);
  const map = new Map<AssetClass, { min: number; max: number }>();
  for (const r of (ranges.data ?? []) as { asset_class: string; min_pct: number | string; max_pct: number | string }[]) {
    if (isAssetClass(r.asset_class)) map.set(r.asset_class, { min: Number(r.min_pct), max: Number(r.max_pct) });
  }
  return { maxVolatility: frac(h?.max_volatility_pct), maxDrawdown: frac(h?.max_drawdown_pct), ranges: map };
}

/** Monthly US CPI (FRED CPIAUCSL) since `since`. */
export async function loadCpi(supabase: SupabaseClient, since: string): Promise<Point[]> {
  const rows = await readObservations(supabase, ["CPIAUCSL"], since);
  return rows.map((o) => ({ date: o.observation_date, value: Number(o.value) }));
}

/** Every ticker on the owner's watchlists (the what-if and candidate choices beside the holdings and the class ETFs). */
export async function loadWatchedSymbols(supabase: SupabaseClient): Promise<string[]> {
  const rows = await supabase.schema("portfolio").from("watchlist").select("symbol");
  if (rows.error) return [];
  return [...new Set((rows.data as { symbol: string }[]).map((r) => r.symbol))].sort();
}

export type Profile = {
  sector: string | null;
  country: string | null;
  /** Fractions; null when Yahoo gives none. */
  expenseRatio: number | null;
  dividendYield: number | null;
  fundYield: number | null;
};

const profiles = makeCache(6 * 60 * 60 * 1000);

/** quoteSummary's modules → the profile; null when Yahoo gave nothing. */
export function parseProfile(summary: Record<string, unknown> | null): Profile | null {
  if (!summary) return null;
  const a = parseAssetProfile(summary.assetProfile);
  const f = parseFundProfile(summary.fundProfile);
  const d = (summary.summaryDetail ?? {}) as Record<string, unknown>;
  const frac = (v: unknown) => {
    const n = num(v);
    return n !== null && n >= 0 && n < 1 ? n : null;
  };
  return { sector: a.sector, country: a.country, expenseRatio: frac(f.expenseRatio), dividendYield: frac(d.dividendYield), fundYield: frac(d.yield) };
}

/** Each symbol's profile from Yahoo (kept in memory for 6 hours per server instance); a failed one is null. */
export async function loadProfiles(symbols: readonly string[]): Promise<Map<string, Profile | null>> {
  const got = await Promise.all(
    symbols.map((s) => profiles.get(s, async () => parseProfile(await quoteSummary(s, ["assetProfile", "fundProfile", "summaryDetail"])))),
  );
  return new Map(symbols.map((s, i) => [s, got[i] as Profile | null]));
}
