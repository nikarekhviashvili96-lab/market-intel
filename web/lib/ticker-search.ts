// Ticker search for the Watchlist's Add box (owner, 2026-12-11): what the owner types → up to 8 listings from Yahoo's
// search endpoint (the same source as the ticker check, lib/ticker.ts), each with its exchange, type and — from one
// chart call per listing — its currency and latest price in major units. Server-only (app/api/ticker-search); the
// page never calls Yahoo itself. The mapping is pure and tested without the network (web/tests/ticker-search.test.ts).
import { TYPE_WORDS, checkTickerWithCloses, normaliseTicker, yahooBase, type FetchLike, type TickerCheck } from "./ticker";

export type Kind = "stock" | "ETF" | "fund" | "index";
export type Suggestion = {
  symbol: string;
  name: string;
  /** Yahoo's display name of the exchange ("London", "NASDAQ"). */
  exchange: string;
  kind: Kind | null;
  /** The ticker's currency in major units ("GBP" for a pence quote) and its latest price in it; null when unknown. */
  currency: string | null;
  price: number | null;
  /** Why it cannot be added (a cryptocurrency, a currency with no official rate); null when it can. */
  refused: string | null;
};
type Candidate = { symbol: string; name: string; exchange: string; quoteType: string };

export const MIN_QUERY = 2;
export const MAX_SUGGESTIONS = 8;
const KINDS: Record<string, Kind> = { EQUITY: "stock", ETF: "ETF", MUTUALFUND: "fund", INDEX: "index" };
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Yahoo's search answer → its listings (quotes only, no news), at most 8, in Yahoo's order. */
export function candidatesOf(body: unknown): Candidate[] {
  const quotes = (body as { quotes?: unknown } | null)?.quotes;
  if (!Array.isArray(quotes)) return [];
  const out: Candidate[] = [];
  for (const q of quotes as Record<string, unknown>[]) {
    const symbol = str(q?.symbol).toUpperCase();
    if (!symbol || symbol.length > 20 || (q.index !== undefined && q.index !== "quotes")) continue;
    if (out.some((c) => c.symbol === symbol)) continue;
    out.push({
      symbol,
      name: (str(q.longname) || str(q.shortname) || symbol).slice(0, 200),
      exchange: (str(q.exchDisp) || str(q.exchange)).slice(0, 40),
      quoteType: str(q.quoteType).toUpperCase(),
    });
    if (out.length === MAX_SUGGESTIONS) break;
  }
  return out;
}

/** The plain reason a listing's type cannot be added, or null (stocks, ETFs, funds and indices can). */
export function typeRefusal(symbol: string, quoteType: string): string | null {
  if (KINDS[quoteType]) return null;
  const what = TYPE_WORDS[quoteType] ?? (quoteType ? `of type ${quoteType}` : "of an unknown type");
  return `${symbol} is ${what}; only stocks, ETFs, mutual funds and indices are supported.`;
}

/** One listing with what its chart call said (null: not asked, because its type is refused). */
export function suggestionOf(c: Candidate, check: TickerCheck | null): Suggestion {
  const base = { symbol: c.symbol, name: c.name, exchange: c.exchange, kind: KINDS[c.quoteType] ?? null, currency: null, price: null };
  const byType = typeRefusal(c.symbol, c.quoteType);
  if (byType) return { ...base, refused: byType };
  const n = normaliseTicker(c.symbol);
  if (!n.ok) return { ...base, refused: n.message };
  if (!check) return { ...base, refused: null };
  if (check.ok) return { ...base, name: c.name || check.name, currency: check.currency, price: check.price, refused: null };
  // "try again" keeps the listing selectable (the Add checks it once more); a firm no is shown as the reason
  if (/try again/.test(check.message)) return { ...base, refused: null };
  return { ...base, refused: check.message };
}

/** The exact listing the owner typed, when the suggestions hold it. */
export function exactMatch(typed: string, suggestions: readonly Suggestion[]): Suggestion | null {
  const t = typed.trim().toUpperCase();
  return suggestions.find((s) => s.symbol === t) ?? null;
}

// A small memory per server instance: one search answer per query for a minute, one chart answer per listing for ten,
// so typing, deleting and retyping costs Yahoo nothing extra.
const searchMemo = new Map<string, { at: number; value: Candidate[] }>();
const chartMemo = new Map<string, { at: number; value: TickerCheck }>();
function remembered<T>(memo: Map<string, { at: number; value: T }>, key: string, ttl: number): T | undefined {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  memo.delete(key);
  return undefined;
}
function remember<T>(memo: Map<string, { at: number; value: T }>, key: string, value: T) {
  if (memo.size > 500) memo.delete(memo.keys().next().value as string);
  memo.set(key, { at: Date.now(), value });
}

export type SearchResult = { ok: true; suggestions: Suggestion[] } | { ok: false; message: string };

/** Search Yahoo (5 s at most), then ask each addable listing's chart in parallel. Never throws. */
export async function searchTickers(query: string, fetchFn: FetchLike = fetch): Promise<SearchResult> {
  const q = query.trim().slice(0, 40);
  if (q.length < MIN_QUERY) return { ok: true, suggestions: [] };
  const key = q.toUpperCase();
  let candidates = remembered(searchMemo, key, 60_000);
  if (!candidates) {
    const url = `${yahooBase()}/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=${MAX_SUGGESTIONS}&newsCount=0&listsCount=0&enableFuzzyQuery=false`;
    try {
      const res = await fetchFn(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; market-intel)" },
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      });
      if (res.status !== 200) return { ok: false, message: "Search is not answering right now — type the full ticker and press Add." };
      candidates = candidatesOf(await res.json());
      remember(searchMemo, key, candidates);
    } catch {
      return { ok: false, message: "Search is not answering right now — type the full ticker and press Add." };
    }
  }
  const checks = await Promise.all(
    candidates.map(async (c) => {
      if (typeRefusal(c.symbol, c.quoteType) || !normaliseTicker(c.symbol).ok) return null;
      const known = remembered(chartMemo, c.symbol, 600_000);
      if (known) return known;
      const { check } = await checkTickerWithCloses(c.symbol, fetchFn, "1d");
      if (check.ok || !/try again/.test(check.message)) remember(chartMemo, c.symbol, check);
      return check;
    }),
  );
  return { ok: true, suggestions: candidates.map((c, i) => suggestionOf(c, checks[i])) };
}

/** For a typed symbol Yahoo does not know exactly (VWRA): the listings that are (VWRA.L, VWRA.SW …), addable first. */
export async function nearMatches(symbol: string, fetchFn: FetchLike = fetch): Promise<Suggestion[]> {
  const r = await searchTickers(symbol, fetchFn);
  if (!r.ok) return [];
  return [...r.suggestions].sort((a, b) => Number(a.refused !== null) - Number(b.refused !== null));
}
