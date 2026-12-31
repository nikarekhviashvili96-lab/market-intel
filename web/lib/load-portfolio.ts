// Reads the Portfolio section's data as the logged-in user through row-level security (SPEC-0005 REQ-501): the
// owner's Watchlist or portfolios, the registry names, the newest quote fields and the stored closes. Only the owner
// gets rows; a viewer is told the section is the owner's. Nothing here is logged.
import { everydayName } from "@/lib/companies/names";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fxSeriesFor, usdPerUnit } from "./fx";
import { logoProfileOf, type LogoProfile } from "./logos";
import { readCloses } from "./load-many";
import type { Point } from "./observations";
import { chunked, readAllRows } from "./paged";
import type { History, Lot, Sale } from "./portfolio-math";
import { roleAnswer } from "./role";
import { landingDate, type Basis, type SplitRow } from "./wm/basis";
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
/** `showOnToday` (PLAN-0003 T4, T24): the one portfolio of the account, if any, whose day change the Today page shows. */
export type Portfolio = { id: string; name: string; showOnToday: boolean };

export type Gate = { kind: "no-role" } | { kind: "not-owner" } | { kind: "not-set-up" };
export type WatchList = { id: string; name: string; isDefault: boolean };
export type WatchlistData = Gate | { kind: "ok"; lists: WatchList[]; selected: WatchList | null; rows: Instrument[] };
/** The selected portfolio as the owner recorded it, with what its numbers are computed from (SPEC-0015):
 *  `lots`        — the buys, oldest first, as entered (real price and quantity of the day);
 *  `sales`       — the recorded sales, oldest first, as entered ([] before any sale);
 *  `instruments` — name, currency and the stored (adjusted) closes since `since`, for every symbol of a lot or sale;
 *  `basis`       — per symbol of a lot or sale (every such symbol is a key): its split rows, how far back its
 *                  price-basis data was seen, and the raw close of the dates the lots and sales land on — what
 *                  lib/wm/basis.ts needs to convert an entry (`convertEntry`) and to count a holding (`heldOn`).
 *                  A symbol with no price-basis data has `{ firstDate: null, splits: [], rawClose: {} }`: its
 *                  entries are "adjusted basis unavailable" (REQ-1516). */
export type PortfoliosData =
  | Gate
  | {
      kind: "ok";
      portfolios: Portfolio[];
      selected: Portfolio | null;
      lots: Lot[];
      sales: Sale[];
      instruments: Map<string, Instrument>;
      basis: Basis;
    };

type ApiError = { code?: string; message: string } | null;

/** The `portfolio` schema is not exposed to the data API yet (a Supabase project setting, the owner's one step). */
export class NotSetUp extends Error {}

function fail(what: string, error: ApiError): never {
  if (error?.code === "PGRST106" || /schema must be one of/i.test(error?.message ?? "")) throw new NotSetUp(what);
  throw new Error(`could not read ${what}: ${error?.message ?? "no data"}`);
}

export async function gate(supabase: SupabaseClient): Promise<Gate | null> {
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
    readCloses(supabase, symbols, since),
  ]);
  const pointsOf = closes;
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
      name: everydayName(r?.title ?? quote?.name ?? symbol, r?.instrument_type ?? quote?.quoteType),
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

// ---------------------------------------------------------------- the price basis (SPEC-0015 REQ-1515, PLAN-0003 T15)
// Read as the signed-in owner through row-level security from the view `markets.price_basis_latest` (ADR-0105: the
// newest vintage per series and date). Nothing here is kept between requests; when a page keeps it, it goes through
// `ownerOnly()` (lib/cached.ts, ADR-0104) — the shapes are plain JSON for that.

const BASIS_VIEW = "price_basis_latest";
/** An entry dated on a day without a price-basis row (a weekend, a holiday) is shown to be covered by a row of one
 *  of this many calendar days before it. */
const LOOK_BACK_DAYS = 7;
// one read's filter travels in the request's address: at most this many symbols, and dates per symbol, in one
const SYMBOLS_PER_READ = 15;
const DATES_PER_READ = 100;
/** The characters of a registered ticker (lib/ticker.ts TICKER_RE, a little wider): no quote, comma or bracket. */
const FILTER_SAFE = /^[A-Za-z0-9.^=_-]+$/;

const dayBefore = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** Every split row (`split_ratio <> 1`) of these tickers, whole history, oldest first: one read. */
export async function loadSplits(supabase: SupabaseClient, symbols: readonly string[]): Promise<Map<string, SplitRow[]>> {
  const out = new Map<string, SplitRow[]>(symbols.map((s) => [s, []]));
  if (!symbols.length) return out;
  type Row = { series_id: string; observation_date: string; split_ratio: number | string };
  const rows = await readAllRows<Row>(
    (from, to, counted) =>
      supabase
        .schema("markets")
        .from(BASIS_VIEW)
        .select("series_id, observation_date, split_ratio", counted ? { count: "exact" } : undefined)
        .in("series_id", [...symbols])
        .neq("split_ratio", 1)
        .order("series_id", { ascending: true })
        .order("observation_date", { ascending: true })
        .range(from, to),
    "the splits",
  );
  for (const r of rows) {
    const ratio = Number(r.split_ratio);
    // the filter is repeated here: a row with ratio 1 is never a split, whatever answered
    if (ratio !== 1 && Number.isFinite(ratio) && ratio > 0) out.get(r.series_id)?.push({ date: r.observation_date, ratio });
  }
  for (const list of out.values()) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}

/**
 * The price basis of one portfolio's entries: for each symbol its split rows (given), the raw close of ONLY the
 * dates its lots and sales land on, and the earliest date a price-basis row was seen for it. One read (one per 15
 * symbols): per symbol the landing dates, plus its earliest entry's own date and the week before it — a row there
 * proves the ticker's price-basis data reaches back to its entries, which is what the database's holding check asks
 * (`portfolio.held_on`: an entry older than the ticker's first row cannot be counted). The data API has no "earliest
 * row per ticker" in one answer, and one read per ticker would not fit the pages' budget of database calls
 * (e2e/closes-calls.spec.ts). Only a symbol made of the characters a ticker may hold (`FILTER_SAFE`) is written into
 * the quoted filter value.
 * An entry dated before `since` has no close of its own day among `instruments` and gets no raw close: it reads
 * "adjusted basis unavailable" (`closesFrom`), never the ratio of a later day.
 */
export async function loadBasis(
  supabase: SupabaseClient,
  lots: readonly Lot[],
  sales: readonly Sale[],
  instruments: ReadonlyMap<string, Pick<Instrument, "points">>,
  splits: ReadonlyMap<string, SplitRow[]>,
  since: string,
): Promise<Basis> {
  const entries = [...lots.map((l) => ({ symbol: l.symbol, date: l.buyDate })), ...sales.map((s) => ({ symbol: s.symbol, date: s.saleDate }))];
  const symbols = [...new Set(entries.map((e) => e.symbol))].sort();
  const basis: Basis = Object.fromEntries(symbols.map((s) => [s, { firstDate: null, splits: splits.get(s) ?? [], rawClose: {}, closesFrom: since }]));
  if (!symbols.length) return basis;
  const landing = new Map<string, Set<string>>(symbols.map((s) => [s, new Set<string>()]));
  const earliest = new Map<string, string>();
  for (const e of entries) {
    if (!earliest.has(e.symbol) || e.date < earliest.get(e.symbol)!) earliest.set(e.symbol, e.date);
    if (e.date < since) continue;
    const at = landingDate(instruments.get(e.symbol)?.points ?? [], e.date);
    if (at !== null) landing.get(e.symbol)!.add(at); // null is pending: no close to land on yet
  }
  // what is asked, per symbol: its landing dates, and its earliest entry's own date with the week before it (a row
  // at or before the earliest entry covers every later one). Each symbol with its own dates — `or=(and(…),and(…))`
  // — so the answer holds only rows that are used, never symbols × dates.
  const asks: { symbol: string; dates: string[] }[] = [];
  for (const symbol of symbols) {
    if (!FILTER_SAFE.test(symbol)) continue; // never written into a filter: it keeps no basis and reads "unavailable"
    const dates = new Set(landing.get(symbol));
    for (let n = 0; n <= LOOK_BACK_DAYS; n++) dates.add(dayBefore(earliest.get(symbol)!, n));
    for (const group of chunked([...dates].sort(), DATES_PER_READ)) asks.push({ symbol, dates: group });
  }
  type Row = { series_id: string; observation_date: string; raw_close: number | string };
  const groups = await Promise.all(
    chunked(asks, SYMBOLS_PER_READ).map((group) =>
      readAllRows<Row>(
        (from, to, counted) =>
          supabase
            .schema("markets")
            .from(BASIS_VIEW)
            .select("series_id, observation_date, raw_close", counted ? { count: "exact" } : undefined)
            // the symbol is quoted: a ticker may hold a dot ("BGEO.L"), which the filter grammar would read as its own
            .or(group.map((a) => `and(series_id.eq."${a.symbol}",observation_date.in.(${a.dates.join(",")}))`).join(","))
            .order("series_id", { ascending: true })
            .order("observation_date", { ascending: true })
            .range(from, to),
        "the price basis",
      ),
    ),
  );
  for (const rows of groups) {
    for (const r of rows) {
      const b = basis[r.series_id];
      if (!b) continue;
      if (b.firstDate === null || r.observation_date < b.firstDate) b.firstDate = r.observation_date;
      const raw = Number(r.raw_close);
      if (landing.get(r.series_id)?.has(r.observation_date) && Number.isFinite(raw) && raw > 0) b.rawClose[r.observation_date] = raw;
    }
  }
  return basis;
}

/** `autoSelect: false` (the Analytics tab) selects only the wanted portfolio — none, and no holdings read, without one.
 *  Besides the lots it reads the portfolio's sales and the price basis of its entries (SPEC-0015; see PortfoliosData)
 *  — three reads more than before, whatever the number of tickers; nothing of it is read for an account that is not
 *  the owner (the gate answers first) or without a selected portfolio.
 *  `choose` (the Today page, lib/today.ts todayPortfolio) picks the portfolio itself from the account's list — the
 *  flagged one or none; `wanted` and `autoSelect` are then not used. */
export async function loadPortfolios(
  supabase: SupabaseClient,
  wanted: string | null,
  since: string,
  { autoSelect = true, choose }: { autoSelect?: boolean; choose?: (portfolios: Portfolio[]) => Portfolio | null } = {},
): Promise<PortfoliosData> {
  try {
    // the role check runs beside the first read, not before it (SPEC-0016 REQ-1606; as loadWatchlist does).
    // "*": `show_on_today` arrives with the migration of PLAN-0003 T4; a page served before it is applied still
    // loads, with nothing flagged (as loadInstruments reads the registry)
    const [g, list] = await Promise.all([gate(supabase), supabase.schema("portfolio").from("portfolios").select("*").order("created_at")]);
    if (g) return g;
    if (list.error) fail("the portfolios", list.error);
    const portfolios: Portfolio[] = (list.data as Record<string, unknown>[]).map((r) => ({ id: String(r.id), name: String(r.name), showOnToday: r.show_on_today === true }));
    const selected = choose ? choose(portfolios) : (portfolios.find((p) => p.id === wanted) ?? (autoSelect ? (portfolios[0] ?? null) : null));
    let lots: Lot[] = [];
    let sales: Sale[] = [];
    if (selected) {
      const [answer, sold] = await Promise.all([
        supabase
          .schema("portfolio")
          .from("lots")
          .select("id, symbol, quantity, buy_price, buy_date")
          .eq("portfolio_id", selected.id)
          .order("buy_date"),
        supabase
          .schema("portfolio")
          .from("sales")
          .select("id, symbol, quantity, sale_price, sale_date")
          .eq("portfolio_id", selected.id)
          .order("sale_date")
          .order("created_at"),
      ]);
      if (answer.error) fail("the holdings", answer.error);
      if (sold.error) fail("the sales", sold.error);
      sales = (sold.data as Record<string, unknown>[]).map((r) => ({
        id: String(r.id),
        symbol: String(r.symbol),
        quantity: Number(r.quantity),
        salePrice: Number(r.sale_price),
        saleDate: String(r.sale_date),
      }));
      lots = (answer.data as Record<string, unknown>[]).map((r) => ({
        id: String(r.id),
        symbol: String(r.symbol),
        quantity: Number(r.quantity),
        buyPrice: Number(r.buy_price),
        buyDate: String(r.buy_date),
      }));
    }
    // a sale's symbol always has a lot (the database's holding check), but the registry is asked for both anyway
    const symbols = [...new Set([...lots.map((l) => l.symbol), ...sales.map((s) => s.symbol)])].sort();
    const [instruments, splits] = await Promise.all([loadInstruments(supabase, symbols, since), loadSplits(supabase, symbols)]);
    // the raw closes need the landing dates, which need the closes: one read after them
    const basis = await loadBasis(supabase, lots, sales, instruments, splits, since);
    return { kind: "ok", portfolios, selected, lots, sales, instruments, basis };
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
  const fx = await readCloses(supabase, ids, from);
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
    readCloses(supabase, [...toRead, RISK_FREE], since),
  ]);
  if (overrides.error) fail("the asset classes", overrides.error);
  if (targets.error) fail("the targets", targets.error);
  const benchmarks: History = new Map(BENCHMARK_ETFS.map((s) => [s, (known.get(s) ?? []).filter((p) => p.date >= since)]));
  const riskFree: Point[] = closes.get(RISK_FREE) ?? [];
  for (const [id, points] of closes) {
    if (id !== RISK_FREE) benchmarks.get(id)?.push(...points);
  }
  return {
    overrides: new Map((overrides.data as { symbol: string; asset_class: string }[]).map((r) => [r.symbol, r.asset_class])),
    targets: new Map((targets.data as { asset_class: string; target_pct: number | string }[]).map((r) => [r.asset_class, Number(r.target_pct)])),
    benchmarks,
    riskFree,
  };
}
