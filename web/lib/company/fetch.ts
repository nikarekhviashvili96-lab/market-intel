// The company page's outside calls (SPEC-0011), server-only: Yahoo's quoteSummary modules (through lib/yahoo-summary.ts'
// cookie-and-crumb session), its fundamentals time series, four chart answers and its search news; Finnhub's company
// news for a US listing when the site has a Finnhub key. Each ticker's answers are kept 15 minutes (lib/company/cache.ts).
// Never throws; a missing answer is a missing section. Nothing is logged — Finnhub's key travels only in its URL.
import { yahooBase } from "../ticker";
import { quoteSummary } from "../yahoo-summary";
import { makeCache } from "./cache";
import { baseSymbol, mergeHeadlines, parseChart, parseFinnhubNews, parseSearchNews, TIMESERIES_TYPES, type ChartSeries, type Headline } from "./parse";

const UA = "Mozilla/5.0 (compatible; market-intel)";
const TIMEOUT_MS = 6000;

/** The modules the page reads; each has a parser in lib/company/parse.ts. */
export const MODULES = [
  "price", "summaryDetail", "defaultKeyStatistics", "financialData", "calendarEvents", "assetProfile", "fundProfile",
  "topHoldings", "recommendationTrend", "incomeStatementHistory", "incomeStatementHistoryQuarterly", "earningsHistory",
] as const;

export type FetchJson = (url: string) => Promise<unknown>;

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

function chartUrl(symbol: string, query: string): string {
  return `${yahooBase()}/v8/finance/chart/${encodeURIComponent(symbol)}?${query}&includePrePost=false`;
}

/** Yahoo's headlines for the ticker; for a listing it has none under its symbol (BGEO.L, ASML.AS), those found by the
 *  company's name that still name the ticker among their related tickers. */
async function yahooNews(symbol: string, name: string | null, get: FetchJson): Promise<Headline[]> {
  const search = (q: string) => `${yahooBase()}/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=10&enableFuzzyQuery=false`;
  const bySymbol = parseSearchNews(await get(search(symbol)), symbol);
  if (bySymbol.length || !name) return bySymbol;
  return parseSearchNews(await get(search(name)), symbol);
}

/** Finnhub's company news covers North American listings on its free plan; only for a symbol with no exchange suffix. */
async function finnhubNews(symbol: string, now: Date, get: FetchJson): Promise<Headline[]> {
  const key = process.env.FINNHUB_API_KEY;
  if (!key || symbol !== baseSymbol(symbol) || symbol.startsWith("^")) return [];
  const to = now.toISOString().slice(0, 10);
  const from = new Date(now.getTime() - 14 * 86_400_000).toISOString().slice(0, 10);
  const url = `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}&token=${encodeURIComponent(key)}`;
  return parseFinnhubNews(await get(url));
}

/** Everything Yahoo (and Finnhub) give for one ticker, kept 15 minutes; null when Yahoo answers nothing at all. */
export function fetchCompany(symbol: string, get: FetchJson = getJson, now: Date = new Date()): Promise<YahooCompany | null> {
  return cache.get(symbol, async (): Promise<YahooCompany | null> => {
    const nowS = Math.floor(now.getTime() / 1000);
    // five years and a month of daily closes, so the 5Y range has the close on or just before its start
    const dailyFrom = nowS - (5 * 365 + 40) * 86_400;
    const sixYears = nowS - 6 * 366 * 86_400;
    const tsUrl = `${yahooBase()}/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?symbol=${encodeURIComponent(symbol)}&type=${TIMESERIES_TYPES.join(",")}&period1=${sixYears}&period2=${nowS}`;
    const isIndex = symbol.startsWith("^");
    const [summary, timeseries, d1, d5, daily, monthly, finnhub] = await Promise.all([
      quoteSummary(symbol, [...MODULES]),
      isIndex ? Promise.resolve(null) : get(tsUrl),
      get(chartUrl(symbol, "range=1d&interval=5m")),
      get(chartUrl(symbol, "range=5d&interval=30m")),
      get(chartUrl(symbol, `period1=${dailyFrom}&period2=${nowS}&interval=1d`)),
      get(chartUrl(symbol, "range=max&interval=1mo")),
      finnhubNews(symbol, now, get),
    ]);
    const price = (summary?.price ?? null) as { longName?: unknown; shortName?: unknown } | null;
    const name = typeof price?.longName === "string" ? price.longName : typeof price?.shortName === "string" ? price.shortName : null;
    const yahoo = isIndex ? [] : await yahooNews(symbol, name, get);
    const result: YahooCompany = {
      summary,
      timeseries,
      charts: { d1: parseChart(d1), d5: parseChart(d5), daily: parseChart(daily), monthly: parseChart(monthly) },
      news: mergeHeadlines(finnhub, yahoo),
    };
    // nothing at all (an outage, an unknown ticker): not kept, so the next visit asks again
    return summary || result.charts.daily || result.charts.d1 ? result : null;
  });
}
