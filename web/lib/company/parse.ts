// The company page's data (SPEC-0011): Yahoo's answers → plain figures, one pure parser per Yahoo module, each tested on
// a saved real answer (web/tests/company-parse.test.ts, fixtures of 2026-12-12 in web/tests/fixtures/yahoo). Nothing
// here estimates or fills in: a field Yahoo leaves out, sends empty ({}), or sends as a zero placeholder (raw 0 with no
// formatted text — Yahoo's blank for a statement line it no longer gives) is null, and the page shows "—".
//
// Units (docs/domain/yahoo-company-data.md): a pence-quoted London listing (GBp) gives its prices, ranges, open, close and
// analyst targets in pence — divided by 100 here, as everywhere on the site (lib/fx.ts majorUnits) — but its market cap,
// trailing EPS and dividend in pounds. A company's statements are in its reporting currency (`financialCurrency`, GEL
// for BGEO.L), which can differ from the listing's.
import { majorUnits } from "../fx";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** A Yahoo number: a plain number, or { raw, fmt }. {} → null; { raw: 0, fmt: null } (a blank statement line) → null. */
export function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const o = obj(v);
  if (!o || typeof o.raw !== "number" || !Number.isFinite(o.raw)) return null;
  if (o.raw === 0 && "fmt" in o && o.fmt === null) return null;
  return o.raw;
}
const pos = (v: unknown): number | null => {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
};
const str = (v: unknown, max = 400): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
};
/** Unix seconds ({ raw } or a number) → "YYYY-MM-DD" (UTC). */
export function dateOf(v: unknown): string | null {
  const n = num(v);
  return n !== null && n > 0 ? new Date(n * 1000).toISOString().slice(0, 10) : null;
}
const div = (v: number | null, d: number) => (v === null ? null : v / d);

// ---------------------------------------------------------------------------------------------------------- price

export type MarketState = "open" | "pre-market" | "after-hours" | "closed";
export type PriceModule = {
  symbol: string;
  name: string | null;
  exchange: string | null;
  quoteType: string | null;
  /** Yahoo's code ("GBp") and the major currency the page shows ("GBP"), with the divisor between them. */
  quoteCurrency: string;
  currency: string;
  divisor: number;
  price: number | null;
  change: number | null;
  /** A fraction: −0.0141 = −1.41 %. */
  changePct: number | null;
  previousClose: number | null;
  /** When the price was set (ISO), and the market's state then. */
  marketTime: string | null;
  marketState: MarketState | null;
  delayMinutes: number | null;
  marketCap: number | null;
};

const STATES: Record<string, MarketState> = {
  REGULAR: "open", PRE: "pre-market", PREPRE: "closed", POST: "after-hours", POSTPOST: "closed", CLOSED: "closed",
};

/** quoteSummary `price`. Null without a currency Yahoo can be read in (nothing can be shown in money then). */
export function parsePrice(m: unknown): PriceModule | null {
  const p = obj(m);
  const quoteCurrency = str(p?.currency, 8);
  const major = quoteCurrency ? majorUnits(quoteCurrency) : null;
  if (!p || !quoteCurrency || !major) return null;
  const d = major.divisor;
  const pct = num(p.regularMarketChangePercent);
  return {
    symbol: str(p.symbol, 20) ?? "",
    name: str(p.longName, 200) ?? str(p.shortName, 200),
    exchange: str(p.exchangeName, 40) ?? str(p.exchange, 40),
    quoteType: str(p.quoteType, 20),
    quoteCurrency,
    currency: major.currency,
    divisor: d,
    price: div(pos(p.regularMarketPrice), d),
    change: div(num(p.regularMarketChange), d),
    changePct: pct,
    previousClose: div(pos(p.regularMarketPreviousClose), d),
    marketTime: (() => {
      const t = num(p.regularMarketTime);
      return t !== null && t > 0 ? new Date(t * 1000).toISOString() : null;
    })(),
    marketState: STATES[String(p.marketState ?? "")] ?? null,
    delayMinutes: num(p.exchangeDataDelayedBy),
    // already in major units (SPEC-0010 REQ-1012: BGEO.L 5,387,735,040 GBP beside a 12,560 GBp price)
    marketCap: pos(p.marketCap),
  };
}

// --------------------------------------------------------------------------------------------------- summaryDetail

export type SummaryDetail = {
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
  /** Forward annual dividend per share in major units, and its yield (a fraction). */
  dividendRate: number | null;
  dividendYield: number | null;
  exDividendDate: string | null;
  /** A fund's distribution yield (a fraction; 0 for an accumulating fund) and its assets. */
  fundYield: number | null;
  totalAssets: number | null;
};

/**
 * quoteSummary `summaryDetail`. Prices are divided into major units. The dividend's unit is not stated: BGEO.L sends
 * 3.84 (pounds) beside prices in pence. Its yield decides: the dividend is taken in the unit whose implied yield
 * (dividend ÷ price) is nearer Yahoo's own yield; without a price or a yield it is taken as major units when the
 * divisor is 1 and left out otherwise (never guessed).
 */
export function parseSummaryDetail(m: unknown, divisor: number, price: number | null): SummaryDetail {
  const s = obj(m) ?? {};
  const d = divisor;
  const rawDiv = pos(s.dividendRate);
  const dy = num(s.dividendYield);
  let dividendRate: number | null = null;
  if (rawDiv !== null) {
    if (d === 1) dividendRate = rawDiv;
    else if (price !== null && dy !== null && dy > 0) {
      const asMajor = Math.abs(rawDiv / price - dy);
      const asMinor = Math.abs(rawDiv / d / price - dy);
      dividendRate = asMajor <= asMinor ? rawDiv : rawDiv / d;
    }
  }
  return {
    previousClose: div(pos(s.regularMarketPreviousClose ?? s.previousClose), d),
    open: div(pos(s.regularMarketOpen ?? s.open), d),
    dayLow: div(pos(s.regularMarketDayLow ?? s.dayLow), d),
    dayHigh: div(pos(s.regularMarketDayHigh ?? s.dayHigh), d),
    low52w: div(pos(s.fiftyTwoWeekLow), d),
    high52w: div(pos(s.fiftyTwoWeekHigh), d),
    volume: num(s.regularMarketVolume ?? s.volume),
    avgVolume: num(s.averageVolume),
    marketCap: pos(s.marketCap),
    beta: num(s.beta),
    pe: pos(s.trailingPE),
    dividendRate,
    dividendYield: rawDiv !== null ? dy : null,
    exDividendDate: dateOf(s.exDividendDate),
    fundYield: num(s.yield),
    totalAssets: pos(s.totalAssets),
  };
}

// --------------------------------------------------------------------------------------------- defaultKeyStatistics

export type KeyStatistics = {
  /** Trailing twelve months' EPS, in the listing's major currency (BGEO.L 15.91 = £125.60 ÷ P/E 7.894). */
  eps: number | null;
  beta: number | null;
  totalAssets: number | null;
  fundYield: number | null;
  expenseRatio: number | null;
  fundFamily: string | null;
  inception: string | null;
  legalType: string | null;
};

export function parseKeyStatistics(m: unknown): KeyStatistics {
  const k = obj(m) ?? {};
  return {
    eps: num(k.trailingEps),
    beta: num(k.beta) ?? num(k.beta3Year),
    totalAssets: pos(k.totalAssets),
    fundYield: num(k.yield),
    expenseRatio: num(k.annualReportExpenseRatio),
    fundFamily: str(k.fundFamily, 100),
    inception: dateOf(k.fundInceptionDate),
    legalType: str(k.legalType, 60),
  };
}

// ---------------------------------------------------------------------------------------------------- financialData

export type AnalystTarget = { mean: number | null; low: number | null; high: number | null; analysts: number | null };
export type FinancialData = { target: AnalystTarget | null; financialCurrency: string | null };

/**
 * quoteSummary `financialData`: the analysts' 1-year price target. It is quoted in the same unit as its own
 * `currentPrice` (BGEO.L: 15,160 beside 12,560 — pence), so it is scaled by price ÷ currentPrice into the page's major
 * units. Without both prices there is no scale, so no target.
 */
export function parseFinancialData(m: unknown, price: number | null): FinancialData {
  const f = obj(m) ?? {};
  const current = pos(f.currentPrice);
  const scale = price !== null && current !== null ? price / current : null;
  const at = (v: unknown) => {
    const n = pos(v);
    return n === null || scale === null ? null : n * scale;
  };
  const mean = at(f.targetMeanPrice);
  const low = at(f.targetLowPrice);
  const high = at(f.targetHighPrice);
  const analysts = num(f.numberOfAnalystOpinions);
  return {
    target: mean === null && low === null && high === null ? null : { mean, low, high, analysts },
    financialCurrency: str(f.financialCurrency, 8),
  };
}

// --------------------------------------------------------------------------------------------------- calendarEvents

export type Calendar = { nextEarnings: string | null; earningsEstimated: boolean | null; exDividendDate: string | null };

export function parseCalendarEvents(m: unknown): Calendar {
  const c = obj(m) ?? {};
  const e = obj(c.earnings) ?? {};
  const dates = arr(e.earningsDate).map(dateOf).filter((d): d is string => d !== null).sort();
  return {
    nextEarnings: dates[0] ?? null,
    earningsEstimated: typeof e.isEarningsDateEstimate === "boolean" ? e.isEarningsDateEstimate : null,
    exDividendDate: dateOf(c.exDividendDate),
  };
}

// ----------------------------------------------------------------------------------------------------- assetProfile

export type Profile = {
  sector: string | null;
  industry: string | null;
  country: string | null;
  employees: number | null;
  website: string | null;
  description: string | null;
};

/** The first sentences of Yahoo's business summary, cut at a sentence end at most `max` characters in (Yahoo's own words,
 *  shortened, never rewritten). */
export function shortDescription(text: string | null, max = 420): string | null {
  if (!text) return null;
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 80 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" ")).trim()}…`;
}

export function parseAssetProfile(m: unknown): Profile {
  const a = obj(m) ?? {};
  const site = str(a.website, 200);
  return {
    sector: str(a.sectorDisp, 80) ?? str(a.sector, 80),
    industry: str(a.industryDisp, 80) ?? str(a.industry, 80),
    country: str(a.country, 60),
    employees: pos(a.fullTimeEmployees),
    website: site && /^https?:\/\/[^\s"<>]+$/i.test(site) ? site : null,
    description: shortDescription(str(a.longBusinessSummary, 5000)),
  };
}

// ------------------------------------------------------------------------------------------ fundProfile, topHoldings

export type FundProfile = { family: string | null; legalType: string | null; expenseRatio: number | null };

export function parseFundProfile(m: unknown): FundProfile {
  const f = obj(m) ?? {};
  const fees = obj(f.feesExpensesInvestment) ?? {};
  return {
    family: str(f.family, 100),
    legalType: str(f.legalType, 60),
    expenseRatio: num(fees.annualReportExpenseRatio) ?? num(fees.netExpRatio),
  };
}

export type Holding = { symbol: string | null; name: string; weight: number };

export function parseTopHoldings(m: unknown): Holding[] {
  return arr(obj(m)?.holdings).flatMap((h) => {
    const o = obj(h);
    const name = str(o?.holdingName, 120) ?? str(o?.symbol, 20);
    const weight = num(o?.holdingPercent);
    return name && weight !== null && weight > 0 ? [{ symbol: str(o?.symbol, 20), name, weight }] : [];
  });
}

// --------------------------------------------------------------------------------------------- recommendationTrend

export type RecommendationMonth = {
  /** Months back: 0 = this month, 1 = last month … */
  monthsAgo: number;
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
};

/** quoteSummary `recommendationTrend`, oldest month first; a month with no analysts at all is left out. */
export function parseRecommendationTrend(m: unknown): RecommendationMonth[] {
  return arr(obj(m)?.trend)
    .flatMap((t) => {
      const o = obj(t);
      const p = /^(?:0|-(\d+))m$/.exec(String(o?.period ?? ""));
      if (!o || !p) return [];
      const n = (k: string) => {
        const v = num(o[k]);
        return v !== null && v >= 0 ? Math.round(v) : 0;
      };
      const row = { monthsAgo: p[1] ? Number(p[1]) : 0, strongBuy: n("strongBuy"), buy: n("buy"), hold: n("hold"), sell: n("sell"), strongSell: n("strongSell") };
      return row.strongBuy + row.buy + row.hold + row.sell + row.strongSell > 0 ? [row] : [];
    })
    .sort((a, b) => b.monthsAgo - a.monthsAgo);
}

// ------------------------------------------------------------------------- income statements, earnings history

export type StatementRow = { end: string; revenue: number | null; netIncome: number | null };

/** quoteSummary `incomeStatementHistory` / `incomeStatementHistoryQuarterly`: revenue and net income per period, oldest
 *  first. Yahoo has emptied the other lines (operating income, EBIT…) since 2024; they come from the time series. */
export function parseIncomeStatements(m: unknown): StatementRow[] {
  return arr(obj(m)?.incomeStatementHistory)
    .flatMap((r) => {
      const o = obj(r);
      const end = dateOf(o?.endDate);
      return o && end ? [{ end, revenue: num(o.totalRevenue), netIncome: num(o.netIncome) }] : [];
    })
    .sort((a, b) => a.end.localeCompare(b.end));
}

export type QuarterEps = { end: string; eps: number; currency: string | null };

/** quoteSummary `earningsHistory`: each reported quarter's EPS with its currency (BGEO.L: GBP), oldest first. */
export function parseEarningsHistory(m: unknown): QuarterEps[] {
  return arr(obj(m)?.history)
    .flatMap((r) => {
      const o = obj(r);
      const end = dateOf(o?.quarter);
      const eps = num(o?.epsActual);
      return end && eps !== null ? [{ end, eps, currency: str(o?.currency, 8) }] : [];
    })
    .sort((a, b) => a.end.localeCompare(b.end));
}

// ------------------------------------------------------------------------------------- fundamentals time series

export const TIMESERIES_TYPES = ["annualOperatingIncome", "annualFreeCashFlow", "quarterlyOperatingIncome", "quarterlyFreeCashFlow"] as const;
export type TimeseriesType = (typeof TIMESERIES_TYPES)[number];
export type Timeseries = Partial<Record<TimeseriesType, { date: string; value: number; currency: string | null }[]>>;

/** Yahoo's fundamentals time series (/ws/fundamentals-timeseries): operating income and free cash flow per period. */
export function parseTimeseries(body: unknown): Timeseries {
  const out: Timeseries = {};
  for (const r of arr(obj(obj(body)?.timeseries)?.result)) {
    const o = obj(r);
    const type = String(arr(obj(o?.meta)?.type)[0] ?? "") as TimeseriesType;
    if (!(TIMESERIES_TYPES as readonly string[]).includes(type)) continue;
    out[type] = arr(o?.[type])
      .flatMap((x) => {
        const p = obj(x);
        const date = str(p?.asOfDate, 10);
        const value = num(obj(p?.reportedValue)?.raw);
        return p && date && /^\d{4}-\d{2}-\d{2}$/.test(date) && value !== null ? [{ date, value, currency: str(p.currencyCode, 8) }] : [];
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  return out;
}

// ----------------------------------------------------------------------------------------------------- financials

export type Period = {
  end: string;
  revenue: number | null;
  netIncome: number | null;
  eps: number | null;
  epsCurrency: string | null;
  operatingIncome: number | null;
  /** Operating income ÷ revenue for the same period (a fraction); null unless both are reported. */
  operatingMargin: number | null;
  freeCashFlow: number | null;
};
export type Financials = { currency: string | null; annual: Period[]; quarterly: Period[] };

/** The last `n` periods of the statements, each joined by its end date to the time series and the EPS history. */
export function buildFinancials(
  annual: StatementRow[],
  quarterly: StatementRow[],
  ts: Timeseries,
  eps: QuarterEps[],
  currency: string | null,
  n = 4,
): Financials {
  const at = (rows: { date: string; value: number }[] | undefined, end: string) => rows?.find((r) => r.date === end)?.value ?? null;
  const join = (rows: StatementRow[], op: TimeseriesType, fcf: TimeseriesType, withEps: boolean): Period[] =>
    rows.slice(-n).map((r) => {
      const operatingIncome = at(ts[op], r.end);
      const e = withEps ? eps.find((x) => x.end === r.end) ?? null : null;
      return {
        end: r.end,
        revenue: r.revenue,
        netIncome: r.netIncome,
        eps: e?.eps ?? null,
        epsCurrency: e?.currency ?? null,
        operatingIncome,
        operatingMargin: operatingIncome !== null && r.revenue !== null && r.revenue > 0 ? operatingIncome / r.revenue : null,
        freeCashFlow: at(ts[fcf], r.end),
      };
    });
  return {
    currency,
    annual: join(annual, "annualOperatingIncome", "annualFreeCashFlow", false),
    quarterly: join(quarterly, "quarterlyOperatingIncome", "quarterlyFreeCashFlow", true),
  };
}

// ----------------------------------------------------------------------------------------------------------- chart

export type ChartPoint = { t: number; v: number };
export type ChartSeries = {
  points: ChartPoint[];
  previousClose: number | null;
  currency: string;
  divisor: number;
  /** The listing as the chart names it (the header when quoteSummary gives nothing). */
  meta?: { name: string | null; exchange: string | null; type: string | null; timeZone: string | null };
};

/** Yahoo's chart answer (/v8/finance/chart) → time (ms) and close in major units; null for an error or no currency. */
export function parseChart(body: unknown): ChartSeries | null {
  const r = obj(arr(obj(obj(body)?.chart)?.result)[0]);
  const meta = obj(r?.meta);
  const major = majorUnits(typeof meta?.currency === "string" ? meta.currency : "");
  if (!r || !meta || !major) return null;
  const times = arr(r.timestamp);
  const closes = arr(obj(arr(obj(r.indicators)?.quote)[0])?.close);
  const points: ChartPoint[] = [];
  times.forEach((t, i) => {
    const v = closes[i];
    if (typeof t === "number" && typeof v === "number" && Number.isFinite(v) && v > 0) points.push({ t: t * 1000, v: v / major.divisor });
  });
  const prev = pos(meta.chartPreviousClose) ?? pos(meta.previousClose);
  return {
    points,
    previousClose: prev === null ? null : prev / major.divisor,
    currency: major.currency,
    divisor: major.divisor,
    meta: { name: str(meta.longName, 200) ?? str(meta.shortName, 200), exchange: str(meta.exchangeName, 40), type: str(meta.instrumentType, 20), timeZone: str(meta.exchangeTimezoneName, 60) },
  };
}

// ------------------------------------------------------------------------------------------------------------ news

export type Headline = { title: string; link: string; publisher: string | null; publishedAt: string; source: "yahoo" | "finnhub" };

const httpsLink = (v: unknown) => {
  const s = str(v, 1000);
  return s && /^https:\/\/[^\s"<>]+$/i.test(s) ? s : null;
};

/** The base of a listing ("BGEO.L" → "BGEO"), to match Yahoo's related tickers for a non-US listing. */
export const baseSymbol = (symbol: string) => symbol.replace(/\.[A-Z]{1,4}$/, "");

/**
 * Yahoo search's `news` list → headlines that name this ticker among their related tickers (its own symbol, or for a
 * listing with an exchange suffix the same base symbol), newest first. A headline that does not name it is left out.
 */
export function parseSearchNews(body: unknown, symbol: string): Headline[] {
  const want = new Set([symbol, baseSymbol(symbol)]);
  return arr(obj(body)?.news)
    .flatMap((n) => {
      const o = obj(n);
      const title = str(o?.title, 300);
      const link = httpsLink(o?.link);
      const t = num(o?.providerPublishTime);
      const related = arr(o?.relatedTickers).map(String);
      if (!o || !title || !link || t === null || !related.some((r) => want.has(r))) return [];
      return [{ title, link, publisher: str(o.publisher, 80), publishedAt: new Date(t * 1000).toISOString(), source: "yahoo" as const }];
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

/** Finnhub's company news (/api/v1/company-news, per its documentation: headline, url, source, datetime in seconds). */
export function parseFinnhubNews(body: unknown): Headline[] {
  return arr(body)
    .flatMap((n) => {
      const o = obj(n);
      const title = str(o?.headline, 300);
      const link = httpsLink(o?.url);
      const t = num(o?.datetime);
      if (!o || !title || !link || t === null || t <= 0) return [];
      return [{ title, link, publisher: str(o.source, 80), publishedAt: new Date(t * 1000).toISOString(), source: "finnhub" as const }];
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

const LEGAL_WORDS = /^(?:corporation|corp|incorporated|inc|plc|ltd|limited|n\.?v|s\.?a|se|ag|holdings?|group|co|company|the)$/i;

/** A company's everyday name: its legal suffixes removed ("Microsoft Corporation" → "Microsoft", "Lion Finance Group
 *  PLC" → "Lion Finance", "ASML Holding N.V." → "ASML"); null when nothing of three letters or more is left. */
export function shortName(name: string | null): string | null {
  if (!name) return null;
  const words = name.replace(/[,()]/g, " ").split(/\s+/).filter(Boolean);
  while (words.length > 1 && LEGAL_WORDS.test(words[words.length - 1].replace(/\.$/, ""))) words.pop();
  const s = words.join(" ").trim();
  return s.length >= 3 ? s : null;
}

/** What a headline's title must name for it to be about this listing: the symbol, its base ("BGEO"), the company's
 *  short name, and for a fund its issuer's first word ("Vanguard"). */
export function newsTerms(symbol: string, name: string | null, fundFamily: string | null = null): string[] {
  const issuer = fundFamily?.trim().split(/\s+/)[0] ?? null;
  const base = baseSymbol(symbol);
  return [...new Set([symbol, base.length >= 2 ? base : null, shortName(name), issuer && issuer.length >= 3 ? issuer : null].filter((t): t is string => !!t))];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Only the headlines whose title names one of the terms as a whole word (case ignored): Yahoo tags a ticker on many
 *  stories that are not about it (MSFT on a story about Estée Lauder), and Finnhub's company news is as loose. */
export function aboutTicker(items: Headline[], terms: string[]): Headline[] {
  if (!terms.length) return [];
  const re = new RegExp(`(?:^|[^A-Za-z0-9])(?:${terms.map(escapeRe).join("|")})(?:$|[^A-Za-z0-9])`, "i");
  return items.filter((h) => re.test(h.title));
}

/** Two lists in one, newest first, each link once (the first list wins). */
export function mergeHeadlines(a: Headline[], b: Headline[], limit = 10): Headline[] {
  const seen = new Set<string>();
  return [...a, ...b]
    .filter((h) => (seen.has(h.link) ? false : (seen.add(h.link), true)))
    .sort((x, y) => y.publishedAt.localeCompare(x.publishedAt))
    .slice(0, limit);
}
