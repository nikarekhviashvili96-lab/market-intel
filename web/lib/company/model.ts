// The company page's figures from Yahoo's modules (SPEC-0011 REQ-1111 – REQ-1116): one pure function over the parsers of
// lib/company/parse.ts, tested on the saved answers for MSFT, BGEO.L, ASML.AS, VWRA.L and ^FTSE
// (web/tests/company-model.test.ts). Which sections apply follows the listing's type: a stock has statements and
// analysts, a fund has its fund facts and holdings, an index has only its price, chart and ranges.
import {
  buildFinancials,
  parseAssetProfile,
  parseCalendarEvents,
  parseEarningsHistory,
  parseFinancialData,
  parseFundProfile,
  parseIncomeStatements,
  parseKeyStatistics,
  parsePrice,
  parseRecommendationTrend,
  parseSummaryDetail,
  parseTimeseries,
  parseTopHoldings,
  type AnalystTarget,
  type ChartSeries,
  type Financials,
  type Holding,
  type MarketState,
  type Profile,
  type RecommendationMonth,
} from "./parse";
import { majorUnits } from "../fx";

export type Kind = "stock" | "fund" | "index";

export type CompanyView = {
  symbol: string;
  name: string;
  exchange: string | null;
  kind: Kind;
  /** The listing's major currency ("GBP" for a GBp listing) and Yahoo's own code. */
  currency: string;
  quoteCurrency: string;
  price: number | null;
  change: number | null;
  changePct: number | null;
  marketTime: string | null;
  marketState: MarketState | null;
  delayMinutes: number | null;
  /** The exchange's time zone ("Europe/London"), for the "as of" time. */
  timeZone: string | null;
  stats: {
    previousClose: number | null;
    open: number | null;
    dayLow: number | null;
    dayHigh: number | null;
    low52w: number | null;
    high52w: number | null;
    volume: number | null;
    avgVolume: number | null;
    marketCap: number | null;
    beta: number | null;
    pe: number | null;
    eps: number | null;
    dividendRate: number | null;
    dividendYield: number | null;
    exDividendDate: string | null;
    nextEarnings: string | null;
    earningsEstimated: boolean | null;
    target: AnalystTarget | null;
  };
  fund: {
    expenseRatio: number | null;
    totalAssets: number | null;
    yield: number | null;
    inception: string | null;
    family: string | null;
    legalType: string | null;
    holdings: Holding[];
  } | null;
  profile: Profile | null;
  financials: Financials | null;
  analysts: RecommendationMonth[];
};

const kindOf = (type: string | null): Kind => (type === "INDEX" ? "index" : type === "ETF" || type === "MUTUALFUND" ? "fund" : "stock");

/** Yahoo's modules (and, when quoteSummary gave nothing, the 1-day chart's own figures) → the page's figures; null when
 *  there is not even a price currency to show them in. */
export function buildCompanyView(symbol: string, summary: Record<string, unknown> | null, timeseries: unknown, d1: ChartSeries | null): CompanyView | null {
  const s = summary ?? {};
  const chartMeta = d1?.meta;
  const price = parsePrice(s.price);
  const currency = price?.currency ?? d1?.currency ?? null;
  if (!currency) return null;
  const divisor = price?.divisor ?? d1?.divisor ?? 1;
  const last = price?.price ?? d1?.points.at(-1)?.v ?? null;
  const detail = parseSummaryDetail(s.summaryDetail, divisor, last);
  const keys = parseKeyStatistics(s.defaultKeyStatistics);
  const fin = parseFinancialData(s.financialData, last);
  const cal = parseCalendarEvents(s.calendarEvents);
  const kind = kindOf(price?.quoteType ?? chartMeta?.type ?? null);
  const fp = parseFundProfile(s.fundProfile);
  const profile = parseAssetProfile(s.assetProfile);
  const hasProfile = Object.values(profile).some((v) => v !== null);
  const previousClose = detail.previousClose ?? price?.previousClose ?? d1?.previousClose ?? null;
  const change = price?.change ?? (last !== null && previousClose !== null ? last - previousClose : null);
  const changePct = price?.changePct ?? (last !== null && previousClose ? last / previousClose - 1 : null);

  let financials: Financials | null = null;
  if (kind === "stock") {
    const fc = fin.financialCurrency ?? null;
    financials = buildFinancials(
      parseIncomeStatements(s.incomeStatementHistory),
      parseIncomeStatements(s.incomeStatementHistoryQuarterly),
      parseTimeseries(timeseries),
      parseEarningsHistory(s.earningsHistory),
      fc && majorUnits(fc) ? majorUnits(fc)!.currency : fc,
    );
    if (!financials.annual.length && !financials.quarterly.length) financials = null;
  }

  return {
    symbol,
    name: price?.name ?? chartMeta?.name ?? symbol,
    exchange: price?.exchange ?? chartMeta?.exchange ?? null,
    kind,
    currency,
    quoteCurrency: price?.quoteCurrency ?? currency,
    price: last,
    change,
    changePct,
    marketTime: price?.marketTime ?? null,
    marketState: price?.marketState ?? null,
    delayMinutes: price?.delayMinutes ?? null,
    timeZone: chartMeta?.timeZone ?? null,
    stats: {
      previousClose,
      open: detail.open,
      dayLow: detail.dayLow,
      dayHigh: detail.dayHigh,
      low52w: detail.low52w,
      high52w: detail.high52w,
      volume: detail.volume,
      avgVolume: detail.avgVolume,
      marketCap: kind === "index" ? null : (price?.marketCap ?? detail.marketCap),
      beta: detail.beta ?? keys.beta,
      pe: detail.pe,
      eps: kind === "stock" ? keys.eps : null,
      dividendRate: detail.dividendRate,
      dividendYield: detail.dividendYield,
      exDividendDate: detail.exDividendDate ?? cal.exDividendDate,
      nextEarnings: kind === "stock" ? cal.nextEarnings : null,
      earningsEstimated: kind === "stock" ? cal.earningsEstimated : null,
      target: kind === "stock" ? fin.target : null,
    },
    fund:
      kind === "fund"
        ? {
            expenseRatio: fp.expenseRatio ?? keys.expenseRatio,
            totalAssets: detail.totalAssets ?? keys.totalAssets,
            yield: detail.fundYield ?? keys.fundYield,
            inception: keys.inception,
            family: fp.family ?? keys.fundFamily,
            legalType: fp.legalType ?? keys.legalType,
            holdings: parseTopHoldings(s.topHoldings),
          }
        : null,
    profile: hasProfile ? profile : null,
    financials,
    analysts: kind === "stock" ? parseRecommendationTrend(s.recommendationTrend) : [],
  };
}
