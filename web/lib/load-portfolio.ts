// Reads the Portfolio section's data as the logged-in user through row-level security (SPEC-0005 REQ-501): the
// owner's Watchlist or portfolios, the registry names, the newest quote fields and the stored closes. Only the owner
// gets rows; a viewer is told the section is the owner's. Nothing here is logged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readObservations } from "./load-many";
import type { Point } from "./observations";
import type { History, Lot } from "./portfolio-math";
import type { AppRole } from "./series-data";

export type Quote = {
  name: string | null;
  marketCap: number | null;
  low52w: number | null;
  high52w: number | null;
  asOf: string;
};
export type Instrument = { symbol: string; name: string; quote: Quote | null; points: Point[] };
export type Portfolio = { id: string; name: string };

export type Gate = { kind: "no-role" } | { kind: "not-owner" } | { kind: "not-set-up" };
export type WatchlistData = Gate | { kind: "ok"; rows: Instrument[] };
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
  const answer = await supabase.schema("core").rpc("app_role");
  if (answer.error) fail("the role", answer.error);
  const role = answer.data as AppRole;
  if (role !== "owner" && role !== "viewer") return { kind: "no-role" };
  return role === "owner" ? null : { kind: "not-owner" };
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

/** Names, quotes and closes since `since` for these tickers (one request group per ticker, in parallel). */
export async function loadInstruments(supabase: SupabaseClient, symbols: string[], since: string): Promise<Map<string, Instrument>> {
  const out = new Map<string, Instrument>();
  if (!symbols.length) return out;
  const [series, quotes, ...closes] = await Promise.all([
    supabase.schema("core").from("series").select("id, title").in("id", symbols),
    supabase
      .schema("markets")
      .from("quotes_latest")
      .select("series_id, as_of, name, market_cap, low_52w, high_52w")
      .in("series_id", symbols),
    ...symbols.map((s) => readObservations(supabase, [s], since)),
  ]);
  if (series.error) fail("the registry", series.error);
  if (quotes.error) fail("the quotes", quotes.error);
  const titles = new Map((series.data as { id: string; title: string }[]).map((r) => [r.id, r.title]));
  const quoteBy = new Map(
    (quotes.data as Record<string, unknown>[]).map((q) => [
      String(q.series_id),
      {
        name: (q.name as string | null) ?? null,
        marketCap: num(q.market_cap),
        low52w: num(q.low_52w),
        high52w: num(q.high_52w),
        asOf: String(q.as_of),
      } satisfies Quote,
    ]),
  );
  symbols.forEach((symbol, i) => {
    const quote = quoteBy.get(symbol) ?? null;
    out.set(symbol, {
      symbol,
      name: titles.get(symbol) ?? quote?.name ?? symbol,
      quote,
      points: closes[i].map((o) => ({ date: o.observation_date, value: Number(o.value) })),
    });
  });
  return out;
}

export async function loadWatchlist(supabase: SupabaseClient, since: string): Promise<WatchlistData> {
  try {
    const g = await gate(supabase);
    if (g) return g;
    const list = await supabase.schema("portfolio").from("watchlist").select("symbol, added_at").order("added_at");
    if (list.error) fail("the watchlist", list.error);
    const symbols = (list.data as { symbol: string }[]).map((r) => r.symbol);
    const instruments = await loadInstruments(supabase, symbols, since);
    return { kind: "ok", rows: symbols.map((s) => instruments.get(s)!) };
  } catch (e) {
    if (e instanceof NotSetUp) return { kind: "not-set-up" };
    throw e;
  }
}

export async function loadPortfolios(supabase: SupabaseClient, wanted: string | null, since: string): Promise<PortfoliosData> {
  try {
    const g = await gate(supabase);
    if (g) return g;
    const list = await supabase.schema("portfolio").from("portfolios").select("id, name").order("created_at");
    if (list.error) fail("the portfolios", list.error);
    const portfolios = list.data as Portfolio[];
    const selected = portfolios.find((p) => p.id === wanted) ?? portfolios[0] ?? null;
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

export function historyOf(instruments: Map<string, Instrument>): History {
  return new Map([...instruments.entries()].map(([s, i]) => [s, i.points]));
}
