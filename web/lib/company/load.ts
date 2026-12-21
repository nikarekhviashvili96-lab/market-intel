// Everything the company page shows for one ticker (SPEC-0011), read per request. Yahoo's figures and the news come
// from Yahoo and Finnhub — owner-only sources (ADR-0101: core.sources.shareable is false for both) — so the page is the
// owner's, like the Portfolio section: a viewer is told so and nothing outside is fetched for them. The owner's own
// records (Watchlist lists, lots) and the official rates are read as the owner through row-level security.
import type { SupabaseClient } from "@supabase/supabase-js";
import { logoProfileOf, type LogoProfile } from "../logos";
import { cachedCompany, cachedMarketRead, cachedOwnerRead, cachedPortfolios as loadPortfolios, cachedUsdRates as loadUsdRates } from "../cached";
import { rateOn } from "../fx";
import type { Point } from "../observations";
import { roleAnswer } from "../role";
import type { AppRole } from "../series-data";
import { buildCompanyView, type CompanyView } from "./model";
import type { Headline } from "./parse";
import { positionIn, type Position } from "./position";
import { buildChart, type ChartData } from "./ranges";

export type Sentiment = "Bullish" | "Neutral" | "Bearish";
export type NewsItem = Headline & { sentiment: Sentiment | null };

export type CompanyPage =
  | { kind: "no-role" }
  | { kind: "not-owner" }
  | { kind: "not-found"; symbol: string }
  | {
      kind: "ok";
      view: CompanyView;
      chart: ChartData;
      logo: LogoProfile;
      /** USD per one unit of the listing's currency in force today (official rate), or null. */
      usdRate: number | null;
      /** The owner's lists holding the ticker; null when the Portfolio records cannot be read. */
      watchlists: { id: string; name: string }[] | null;
      /** The General list's id, for the add button (null: none yet, or unreadable). */
      generalListId: string | null;
      positions: Position[] | null;
      news: NewsItem[];
    };

const DAY = 86_400_000;

async function roleOf(supabase: SupabaseClient): Promise<AppRole> {
  const answer = await roleAnswer(supabase);
  if (answer.error) throw new Error(`could not read the role: ${answer.error.message}`);
  return answer.data as AppRole;
}

/** The owner's Watchlist lists and which of them hold the ticker (null if the portfolio schema is not readable). */
type ListsOf = { holding: { id: string; name: string }[] | null; generalListId: string | null };

/** Kept between requests as the owner's own (lib/cached.ts `ownerOnly()`, tag `portfolio`); a failed read is not kept. */
function watchlistsOf(supabase: SupabaseClient, symbol: string): Promise<ListsOf> {
  return cachedOwnerRead(supabase, "company-lists", { symbol }, () => readWatchlistsOf(supabase, symbol), (v) => v.holding !== null);
}

async function readWatchlistsOf(supabase: SupabaseClient, symbol: string): Promise<ListsOf> {
  const [lists, rows] = await Promise.all([
    supabase.schema("portfolio").from("watchlists").select("id, name, is_default").order("is_default", { ascending: false }).order("created_at"),
    supabase.schema("portfolio").from("watchlist").select("watchlist_id").eq("symbol", symbol),
  ]);
  if (lists.error || rows.error) return { holding: null, generalListId: null };
  const all = lists.data as { id: string; name: string; is_default: boolean }[];
  const ids = new Set((rows.data as { watchlist_id: string }[]).map((r) => r.watchlist_id));
  return {
    holding: all.filter((l) => ids.has(l.id)).map(({ id, name }) => ({ id, name })),
    generalListId: all.find((l) => l.is_default)?.id ?? null,
  };
}

/** The ticker's holding in each of the owner's portfolios that hold it (lib/company/position.ts). */
async function positionsOf(supabase: SupabaseClient, symbol: string, now: Date): Promise<Position[] | null> {
  try {
    return await readPositions(supabase, symbol, now);
  } catch {
    return null; // the Portfolio records could not be read: the section says so, the rest of the page stands
  }
}

async function readPositions(supabase: SupabaseClient, symbol: string, now: Date): Promise<Position[] | null> {
  // which portfolios hold it: the owner's own record, kept as such (a failed read — null — is not kept)
  const ids = await cachedOwnerRead<string[] | null>(
    supabase,
    "company-held",
    { symbol },
    async () => {
      const held = await supabase.schema("portfolio").from("lots").select("portfolio_id").eq("symbol", symbol);
      return held.error ? null : [...new Set((held.data as { portfolio_id: string }[]).map((r) => r.portfolio_id))];
    },
    (v) => v !== null,
  );
  if (ids === null) return null;
  const today = now.toISOString().slice(0, 10);
  // the latest close and the one before it are all a position needs; rates back to the oldest buy date
  const since = new Date(now.getTime() - 30 * DAY).toISOString().slice(0, 10);
  // every portfolio that holds it at the same time (SPEC-0016 REQ-1606), kept in the order of `ids`
  const found = await Promise.all(
    ids.map(async (id) => {
      const data = await loadPortfolios(supabase, id, since, { autoSelect: false });
      if (data.kind !== "ok" || !data.selected) return null;
      const firstBuy = data.lots.reduce((m, l) => (l.buyDate < m ? l.buyDate : m), today);
      const rates = await loadUsdRates(supabase, data.instruments.values(), firstBuy);
      const history = new Map([...data.instruments.entries()].map(([s, i]) => [s, i.points]));
      const ccyOf = (s: string) => data.instruments.get(s)?.currency ?? "USD";
      return positionIn(symbol, data.selected, data.lots, history, ccyOf, rates, today);
    }),
  );
  return found.filter((p): p is Position => p !== null);
}

/** Our scorer's label for any of these headlines it judged (SPEC-0008: the newest digest's label wins). */
async function sentimentOf(supabase: SupabaseClient, links: string[]): Promise<Map<string, Sentiment>> {
  if (!links.length) return new Map();
  const answer = await supabase.schema("markets").from("news_sentiment").select("item_link, label, digest_id").in("item_link", links);
  if (answer.error) return new Map();
  const newest = new Map<string, { label: Sentiment; digest: number }>();
  for (const r of answer.data as { item_link: string; label: Sentiment; digest_id: number }[]) {
    const had = newest.get(r.item_link);
    if (!had || Number(r.digest_id) > had.digest) newest.set(r.item_link, { label: r.label, digest: Number(r.digest_id) });
  }
  return new Map([...newest].map(([k, v]) => [k, v.label]));
}

export async function loadCompanyPage(supabase: SupabaseClient, symbol: string, now: Date = new Date()): Promise<CompanyPage> {
  const role = await roleOf(supabase);
  if (role !== "owner" && role !== "viewer") return { kind: "no-role" };
  if (role !== "owner") return { kind: "not-owner" };

  const [yahoo, reg, quote, lists, positions] = await Promise.all([
    cachedCompany(supabase, symbol),
    // the registry row and the quote's profile: market data, shared by role (a failed read is not kept)
    cachedMarketRead(supabase, "company-registry", { symbol }, async () => {
      const { data, error } = await supabase.schema("core").from("series").select("*").eq("id", symbol);
      return { data: error ? null : (data as Record<string, unknown>[]) };
    }, (v) => v.data !== null && v.data.length > 0),
    cachedMarketRead(supabase, "company-quote", { symbol }, async () => {
      const { data, error } = await supabase.schema("markets").from("quotes_latest").select("website, fund_family").eq("series_id", symbol);
      return { data: error ? null : (data as Record<string, unknown>[]) };
    }, (v) => v.data !== null && v.data.length > 0),
    watchlistsOf(supabase, symbol),
    positionsOf(supabase, symbol, now),
  ]);
  const view = yahoo ? buildCompanyView(symbol, yahoo.summary, yahoo.timeseries, yahoo.charts.d1) : null;
  if (!yahoo || !view) return { kind: "not-found", symbol };

  const row = ((reg.data ?? []) as { website?: string | null; fund_family?: string | null }[])[0] ?? null;
  const q = ((quote.data ?? []) as { website?: string | null; fund_family?: string | null }[])[0] ?? null;
  // the same profile as on every other page (lib/logos.ts logoProfileOf); a ticker the site does not track yet uses
  // Yahoo's own profile from this page's answer
  let logo = logoProfileOf(row, q ? { website: q.website ?? null, fundFamily: q.fund_family ?? null } : null);
  if (!logo.website && !logo.fundFamily) logo = { website: view.profile?.website ?? null, fundFamily: view.fund?.family ?? null };

  const today = now.toISOString().slice(0, 10);
  const firstDaily = yahoo.charts.daily?.points[0]?.t ?? now.getTime() - 5 * 366 * DAY;
  // the exchange rates and the headlines' labels at the same time (SPEC-0016 REQ-1606)
  const [rates, labels] = await Promise.all([
    view.currency === "USD" ? Promise.resolve(new Map<string, Point[]>()) : loadUsdRates(supabase, [{ currency: view.currency }], new Date(firstDaily).toISOString().slice(0, 10)),
    sentimentOf(supabase, yahoo.news.map((n) => n.link)),
  ]);
  const usdPoints = rates.get(view.currency) ?? [];
  const rate = view.currency === "USD" ? null : usdPoints.length ? rateOn(view.currency, usdPoints) : null;
  const chart = buildChart(yahoo.charts, { currency: view.currency, price: view.price, previousClose: view.stats.previousClose }, rate, today);
  const usdRate = view.currency === "USD" ? 1 : rate ? rate(today) : null;

  return {
    kind: "ok",
    view,
    chart,
    logo,
    usdRate,
    watchlists: lists.holding,
    generalListId: lists.generalListId,
    positions,
    news: yahoo.news.map((n) => ({ ...n, sentiment: labels.get(n.link) ?? null })),
  };
}
