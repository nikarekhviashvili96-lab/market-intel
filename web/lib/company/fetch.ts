// The company page's outside calls (SPEC-0011), server-only: Yahoo's quoteSummary modules (through lib/yahoo-summary.ts'
// cookie-and-crumb session), its fundamentals time series, four chart answers and its search news; Finnhub's company
// news for a US listing when the site has a Finnhub key. Each call's answer is kept 15 minutes on its own
// (lib/company/cache.ts), and only when it succeeded: a failed or malformed answer is asked for again on the next visit,
// while the calls that did answer are not repeated. Never throws; a missing answer is a missing section. Nothing is
// logged — Finnhub's key travels only in its URL.
import { yahooBase } from "../ticker";
import { quoteSummary } from "../yahoo-summary";
import { makeCache } from "./cache";
import {
  aboutTicker,
  baseSymbol,
  mergeHeadlines,
  newsTerms,
  parseChart,
  parseFinnhubNews,
  parseSearchNews,
  TIMESERIES_TYPES,
  type ChartSeries,
  type Headline,
} from "./parse";

const UA = "Mozilla/5.0 (compatible; market-intel)";
const TIMEOUT_MS = 6000;

/** The modules the page reads; each has a parser in lib/company/parse.ts. */
export const MODULES = [
  "price", "summaryDetail", "defaultKeyStatistics", "financialData", "calendarEvents", "assetProfile", "fundProfile",
  "topHoldings", "recommendationTrend", "incomeStatementHistory", "incomeStatementHistoryQuarterly", "earningsHistory",
] as const;

export type FetchJson = (url: string) => Promise<unknown>;
export type SummaryFn = (symbol: string, modules: string[]) => Promise<Record<string, unknown> | null>;

const getJson: FetchJson = async (url) => {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    return res.status === 200 ? await res.json() : null;
  } catch {
    return null;
  }
};

export type YahooCompany = {
  summary: Record<string, unknown> | null;
  timeseries: unknown;
  charts: { d1: ChartSeries | null; d5: ChartSeries | null; daily: ChartSeries | null; monthly: ChartSeries | null };
  news: Headline[];
};

const cache = makeCache();

/** For the tests: forget every kept answer. */
export const clearCompanyCache = () => cache.clear();

/** One outside call, kept 15 minutes when `ok` says its answer is a success; null (a failure) is never kept. */
function kept<T>(key: string, load: () => Promise<unknown>, ok: (v: unknown) => T | null): Promise<T | null> {
  return cache.get<T | null>(key, async () => ok(await load()));
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** A search answer is a success when it has a news list (an empty one included). */
const searchOk = (v: unknown) => (Array.isArray(obj(v)?.news) ? v : null);
const timeseriesOk = (v: unknown) => (Array.isArray(obj(obj(v)?.timeseries)?.result) ? v : null);

function chartUrl(symbol: string, query: string): string {
  return `${yahooBase()}/v8/finance/chart/${encodeURIComponent(symbol)}?${query}&includePrePost=false`;
}

/** Yahoo's headlines about the ticker, searched by its symbol and by the company's name (Yahoo finds none for BGEO.L
 *  or ASML.AS by symbol) — each kept only if it names the ticker among its related tickers and in its title. */
async function yahooNews(symbol: string, name: string | null, terms: string[], get: FetchJson): Promise<Headline[]> {
  const search = (q: string) =>
    kept(`${symbol}|search|${q}`, () => get(`${yahooBase()}/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=10&enableFuzzyQuery=false`), searchOk);
  const [bySymbol, byName] = await Promise.all([search(symbol), name ? search(name) : Promise.resolve(null)]);
  return mergeHeadlines(aboutTicker(parseSearchNews(bySymbol, symbol), terms), aboutTicker(parseSearchNews(byName, symbol), terms));
}

/** Finnhub's company news covers North American listings on its free plan; only for a symbol with no exchange suffix. */
async function finnhubNews(symbol: string, now: Date, get: FetchJson): Promise<Headline[]> {
  const key = process.env.FINNHUB_API_KEY;
  if (!key || symbol !== baseSymbol(symbol) || symbol.startsWith("^")) return [];
  const to = now.toISOString().slice(0, 10);
  const from = new Date(now.getTime() - 14 * 86_400_000).toISOString().slice(0, 10);
  const url = `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}&token=${encodeURIComponent(key)}`;
  return parseFinnhubNews(await kept(`${symbol}|finnhub`, () => get(url), (v) => (Array.isArray(v) ? v : null)));
}

/** Everything Yahoo (and Finnhub) give for one ticker; null when Yahoo answers nothing at all. */
export function fetchCompany(
  symbol: string,
  get: FetchJson = getJson,
  now: Date = new Date(),
  summaryFn: SummaryFn = (s, m) => quoteSummary(s, m),
): Promise<YahooCompany | null> {
  return (async () => {
    const nowS = Math.floor(now.getTime() / 1000);
    // five years and a month of daily closes, so the 5Y range has the close on or just before its start
    const dailyFrom = nowS - (5 * 365 + 40) * 86_400;
    const sixYears = nowS - 6 * 366 * 86_400;
    const tsUrl = `${yahooBase()}/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?symbol=${encodeURIComponent(symbol)}&type=${TIMESERIES_TYPES.join(",")}&period1=${sixYears}&period2=${nowS}`;
    const isIndex = symbol.startsWith("^");
    // a chart is a success when it parses (lib/company/parse.ts parseChart); the summary when it has a price module
    const chart = (name: string, query: string) => kept(`${symbol}|chart|${name}`, () => get(chartUrl(symbol, query)), parseChart);
    const [summary, timeseries, d1, d5, daily, monthly, finnhub] = await Promise.all([
      kept(`${symbol}|summary`, () => summaryFn(symbol, [...MODULES]), (v) => (obj(obj(v)?.price) ? (v as Record<string, unknown>) : null)),
      isIndex ? Promise.resolve(null) : kept(`${symbol}|timeseries`, () => get(tsUrl), timeseriesOk),
      chart("1d", "range=1d&interval=5m"),
      chart("5d", "range=5d&interval=30m"),
      chart("daily", `period1=${dailyFrom}&period2=${nowS}&interval=1d`),
      chart("monthly", "range=max&interval=1mo"),
      finnhubNews(symbol, now, get),
    ]);
    const price = obj(summary?.price);
    const name = typeof price?.longName === "string" ? price.longName : typeof price?.shortName === "string" ? price.shortName : (d1?.meta?.name ?? null);
    const family = obj(summary?.fundProfile)?.family;
    const terms = newsTerms(symbol, name, typeof family === "string" ? family : null);
    const yahoo = isIndex ? [] : await yahooNews(symbol, name, terms, get);
    if (!summary && !daily && !d1) return null; // nothing at all: an outage or an unknown ticker
    return {
      summary,
      timeseries,
      charts: { d1, d5, daily, monthly },
      news: mergeHeadlines(aboutTicker(finnhub, terms), yahoo),
    };
  })();
}
