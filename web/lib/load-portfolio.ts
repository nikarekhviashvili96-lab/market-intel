// Reads the Portfolio section's data as the logged-in user through row-level security (SPEC-0005 REQ-501): the
// owner's Watchlist or portfolios, the registry names, the newest quote fields and the stored closes. Only the owner
// gets rows; a viewer is told the section is the owner's. Nothing here is logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { fxSeriesFor, usdPerUnit } from "./fx";
import { logoProfileOf, type LogoProfile } from "./logos";
import { readObservations } from "./load-many";
import type { Point } from "./observations";
import type { History, Lot } from "./portfolio-math";
import { roleAnswer } from "./role";
import { BENCHMARK_ETFS } from "./wm/classes";
import type { AppRole } from "./series-data";

export type Quote = {
  name: string | null;
  marketCap: number | null;
  low52w: number | null;
  high52w: number | null;
  asOf: string;
  /** Yahoo's quote type and fund category: the default asset class (SPEC-0007 REQ-701). */
  quoteType: string | null;
  category: string | null;
  /** Yahoo's country of a company ("United Kingdom") — the default asset class reads it (SPEC-0010 REQ-1016). */
  country: string | null;
  /** What ties the logo to the company (lib/logos.ts): its website, a fund's issuer. */
  website: string | null;
  fundFamily: string | null;
};
/** `points` are the stored closes in the ticker's own currency (major units); `currency` is that currency ("GBP"),
 *  `type` EQUITY / ETF / MUTUALFUND / INDEX, `exchange` as Yahoo names it (SPEC-0010 REQ-1011). */
export type Instrument = {
  symbol: string;
  name: string;
  quote: Quote | null;
  points: Point[];
  currency: string;
  type: string | null;
  exchange: string | null;
  /** What ties its logo to the company (lib/logos.ts logoProfileOf). */
  logo: LogoProfile;
};
export type Portfolio = { id: string; name: string };

export type Gate = { kind: "no-role" } | { kind: "not-owner" } | { kind: "not-set-up" };
export type WatchList = { id: string; name: string; isDefault: boolean };
export type WatchlistData = Gate | { kind: "ok"; lists: WatchList[]; selected: WatchList | null; rows: Instrument[] };
export type PortfoliosData =
  | Gate
  | { kind: "ok"; portfolios: Portfolio[]; selected: Portfolio | null; lots: Lot[]; instruments: Map<string, Instrument> };

type ApiError = { code?: string; message: string } | null;

/** The `portfolio` schema is not exposed to the data API yet (a Supabase project setting, the owner's one step). */
export class NotSetUp extends Error {}

function fail(what: string, error: ApiError): never {
  if (error?.code === "PGRST106" || /schema must be one of/i.test(error?.message ?? "")) throw new NotSetUp(what);
  throw new Error(`could not read ${what}: ${error?.message ?? "no data"}`);
}

async function gate(supabase: SupabaseClient): Promise<Gate | null> {
  const answer = await roleAnswer(supabase);
  if (answer.error) fail("the role", answer.error);
  const role = answer.data as AppRole;
  if (role !== "owner" && role !== "viewer") return { kind: "no-role" };
  return role === "owner" ? null : { kind: "not-owner" };
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

/** Names, quotes and closes since `since` for these tickers: one read per table for all of them (D-084). */
export async function loadInstruments(supabase: SupabaseClient, symbols: string[], since: string): Promise<Map<string, Instrument>> {
  const out = new Map<string, Instrument>();
  if (!symbols.length) return out;
  const [series, quotes, closes] = await Promise.all([
    // "*": the logo profile columns (website, fund_family) arrive with the 2026-12-15 migration; a page served
    // before it is applied still loads, the logo then comes from the quote
    supabase.schema("core").from("series").select("*").in("id", symbols),
    supabase
      .schema("markets")
      .from("quotes_latest")
      .select("series_id, as_of, name, market_cap, low_52w, high_52w, quote_type, category, country, website, fund_family")
      .in("series_id", symbols),
    readObservations(supabase, symbols, since),
  ]);
  const pointsOf = new Map<string, Point[]>(symbols.map((s) => [s, []]));
  for (const o of closes) pointsOf.get(o.series_id)?.push({ date: o.observation_date, value: Number(o.value) });
  if (series.error) fail("the registry", series.error);
  if (quotes.error) fail("the quotes", quotes.error);
  type Reg = {
    id: string; title: string; currency: string | null; exchange: string | null; instrument_type: string | null;
    website?: string | null; fund_family?: string | null;
  };
  const reg = new Map((series.data as Reg[]).map((r) => [r.id, r]));
  const quoteBy = new Map(
    (quotes.data as Record<string, unknown>[]).map((q) => [
      String(q.series_id),
      {
        name: (q.name as string | null) ?? null,
        marketCap: num(q.market_cap),
        low52w: num(q.low_52w),
        high52w: num(q.high_52w),
        asOf: String(q.as_of),
        quoteType: (q.quote_type as string | null) ?? null,
        category: (q.category as string | null) ?? null,
        country: (q.country as string | null) ?? null,
        website: (q.website as string | null) ?? null,
        fundFamily: (q.fund_family as string | null) ?? null,
      } satisfies Quote,
    ]),
  );
  symbols.forEach((symbol) => {
    const quote = quoteBy.get(symbol) ?? null;
    const r = reg.get(symbol);
    out.set(symbol, {
      symbol,
      name: r?.title ?? quote?.name ?? symbol,
      quote,
      points: pointsOf.get(symbol) ?? [],
      currency: r?.currency ?? "USD",
      type: r?.instrument_type ?? quote?.quoteType ?? null,
      exchange: r?.exchange ?? null,
      logo: logoProfileOf(r, quote),
    });
  });
  return out;
}

/** The owner's lists (General first), the chosen one (`wanted`, else General) and its rows. The role check runs beside
 *  the first read instead of before it (SPEC-0006; owner, 2026-12-08: one round trip less on every refresh). */
export async function loadWatchlist(supabase: SupabaseClient, since: string, wanted: string | null = null): Promise<WatchlistData> {
  try {
    const readLists = () =>
      supabase.schema("portfolio").from("watchlists").select("id, name, is_default").order("is_default", { ascending: false }).order("created_at");
    const [g, first] = await Promise.all([gate(supabase), readLists()]);
    if (g) return g;
    let answer = first;
    if (answer.error) fail("the lists", answer.error);
    if (!(answer.data as unknown[]).length) {
      const made = await supabase.schema("portfolio").rpc("general_list"); // a new owner's first visit
      if (made.error) fail("the lists", made.error);
      answer = await readLists();
      if (answer.error) fail("the lists", answer.error);
    }
    const lists = (answer.data as { id: string; name: string; is_default: boolean }[]).map((l) => ({
      id: l.id,
      name: l.name,
      isDefault: l.is_default,
    }));
    const selected = lists.find((l) => l.id === wanted) ?? lists.find((l) => l.isDefault) ?? lists[0] ?? null;
    if (!selected) return { kind: "ok", lists, selected, rows: [] };
    const rows = await supabase
      .schema("portfolio")
      .from("watchlist")
      .select("symbol, added_at")
      .eq("watchlist_id", selected.id)
      .order("added_at");
    if (rows.error) fail("the watchlist", rows.error);
    const symbols = (rows.data as { symbol: string }[]).map((r) => r.symbol);
    const instruments = await loadInstruments(supabase, symbols, since);
    return { kind: "ok", lists, selected, rows: symbols.map((s) => instruments.get(s)!) };
  } catch (e) {
    if (e instanceof NotSetUp) return { kind: "not-set-up" };
    throw e;
  }
}

/** `autoSelect: false` (the Analytics tab) selects only the wanted portfolio — none, and no holdings read, without one. */
export async function loadPortfolios(
  supabase: SupabaseClient,
  wanted: string | null,
  since: string,
  { autoSelect = true }: { autoSelect?: boolean } = {},
): Promise<PortfoliosData> {
  try {
    // the role check runs beside the first read, not before it (SPEC-0016 REQ-1606; as loadWatchlist does)
    const [g, list] = await Promise.all([gate(supabase), supabase.schema("portfolio").from("portfolios").select("id, name").order("created_at")]);
    if (g) return g;
    if (list.error) fail("the portfolios", list.error);
    const portfolios = list.data as Portfolio[];
    const selected = portfolios.find((p) => p.id === wanted) ?? (autoSelect ? (portfolios[0] ?? null) : null);
    let lots: Lot[] = [];
    if (selected) {
      const answer = await supabase
        .schema("portfolio")
        .from("lots")
        .select("id, symbol, quantity, buy_price, buy_date")
        .eq("portfolio_id", selected.id)
        .order("buy_date");
      if (answer.error) fail("the holdings", answer.error);
      lots = (answer.data as Record<string, unknown>[]).map((r) => ({
        id: String(r.id),
        symbol: String(r.symbol),
        quantity: Number(r.quantity),
        buyPrice: Number(r.buy_price),
        buyDate: String(r.buy_date),
      }));
    }
    const symbols = [...new Set(lots.map((l) => l.symbol))].sort();
    const instruments = await loadInstruments(supabase, symbols, since);
    return { kind: "ok", portfolios, selected, lots, instruments };
  } catch (e) {
    if (e instanceof NotSetUp) return { kind: "not-set-up" };
    throw e;
  }
}

/**
 * USD per one unit of each currency these instruments trade in (SPEC-0010 REQ-1013): the official rate series read as
 * the logged-in user (NBG, or the ECB where NBG publishes none), crossed by lib/fx.ts. Read from a month before `since`
 * so the rate in force on `since` is known. A currency whose series has nothing stored yet maps to [] (no USD value).
 */
export async function loadUsdRates(supabase: SupabaseClient, instruments: Iterable<{ currency: string }>, since: string): Promise<Map<string, Point[]>> {
  const currencies = [...new Set([...instruments].map((i) => i.currency))].filter((c) => c !== "USD").sort();
  const ids = [...new Set(currencies.flatMap((c) => fxSeriesFor(c) ?? []))];
  if (!ids.length) return new Map();
  const from = new Date(Date.parse(`${since}T00:00:00Z`) - 31 * 86_400_000).toISOString().slice(0, 10);
  const rows = await readObservations(supabase, ids, from);
  const fx = new Map<string, Point[]>(ids.map((id) => [id, []]));
  for (const o of rows) fx.get(o.series_id)?.push({ date: o.observation_date, value: Number(o.value) });
  return new Map(currencies.map((c) => [c, usdPerUnit(c, fx)]));
}

/** Each instrument's currency, for lib/multi-currency.ts (USD when unknown). */
export function currencyOf(instruments: Map<string, Instrument>): (symbol: string) => string {
  return (symbol) => instruments.get(symbol)?.currency ?? "USD";
}

export function historyOf(instruments: Map<string, Instrument>): History {
  return new Map([...instruments.entries()].map(([s, i]) => [s, i.points]));
}

export type AnalyticsInputs = {
  /** The owner's asset class per ticker, where they chose one (SPEC-0007 REQ-701). */
  overrides: Map<string, string>;
  /** The portfolio's target % per asset class (REQ-706 panel 4). */
  targets: Map<string, number>;
  /** The eight benchmark ETFs' closes and DGS3MO (% a year) since `since`. */
  benchmarks: History;
  riskFree: Point[];
};

const RISK_FREE = "DGS3MO";

/** What the Analytics tab and the Portfolios chart need beyond the holdings, read as the owner through RLS.
 *  `known`: closes this request already holds, read from `since` or earlier (the holdings' own): a benchmark ETF
 *  that is also a holding is taken from there instead of being read a second time (D-084). */
export async function loadAnalyticsInputs(
  supabase: SupabaseClient,
  portfolioId: string | null,
  since: string,
  known: History = new Map(),
): Promise<AnalyticsInputs> {
  const toRead = BENCHMARK_ETFS.filter((s) => !known.has(s));
  const [overrides, targets, closes] = await Promise.all([
    supabase.schema("portfolio").from("asset_classes").select("symbol, asset_class"),
    portfolioId
      ? supabase.schema("portfolio").from("targets").select("asset_class, target_pct").eq("portfolio_id", portfolioId)
      : Promise.resolve({ data: [], error: null }),
    // the benchmark ETFs and the risk-free rate in one read
    readObservations(supabase, [...toRead, RISK_FREE], since),
  ]);
  if (overrides.error) fail("the asset classes", overrides.error);
  if (targets.error) fail("the targets", targets.error);
  const benchmarks: History = new Map(BENCHMARK_ETFS.map((s) => [s, (known.get(s) ?? []).filter((p) => p.date >= since)]));
  const riskFree: Point[] = [];
  for (const o of closes) {
    const point = { date: o.observation_date, value: Number(o.value) };
    if (o.series_id === RISK_FREE) riskFree.push(point);
    else benchmarks.get(o.series_id)?.push(point);
  }
  return {
    overrides: new Map((overrides.data as { symbol: string; asset_class: string }[]).map((r) => [r.symbol, r.asset_class])),
    targets: new Map((targets.data as { asset_class: string; target_pct: number | string }[]).map((r) => [r.asset_class, Number(r.target_pct)])),
    benchmarks,
    riskFree,
  };
}
