// Ticker check before anything is saved (SPEC-0005 REQ-502; SPEC-0010 REQ-1011): normalise what the owner typed, then
// ask the price adapter's primary source — Yahoo Finance, the same source ingest/prices.py uses — whether it is a stock,
// ETF, mutual fund or (for the Watchlist only) an index, on any exchange, in a currency with an official rate. Server-only: the page never calls Yahoo itself. The judgement is a pure function, so every
// answer Yahoo can give is tested without the network (web/tests/ticker.test.ts).

import { fxSeriesFor, majorUnits } from "./fx";

/** Yahoo's host; the browser checks point it at their stand-in (E2E_YAHOO_BASE_URL, e2e/fake-supabase.ts). */
export const yahooBase = () => process.env.E2E_YAHOO_BASE_URL ?? "https://query1.finance.yahoo.com";

/** An index starts with "^" (^FTSE, ^N225); the same rule as portfolio.track_symbol. */
export const TICKER_RE = /^\^?[A-Z0-9][A-Z0-9.-]{0,14}$/;
export const ACCEPTED_TYPES = ["EQUITY", "ETF", "MUTUALFUND", "INDEX"] as const;
export const TYPE_WORDS: Record<string, string> = {
  CRYPTOCURRENCY: "a cryptocurrency",
  CURRENCY: "a currency pair",
  FUTURE: "a futures contract",
  OPTION: "an option",
};

export type Normalised = { ok: true; ticker: string } | { ok: false; message: string };
export type TickerCheck =
  | {
      ok: true;
      ticker: string;
      name: string;
      /** Yahoo's quote currency as given ("GBp") and the major one the prices are stored in ("GBP"). */
      quoteCurrency: string;
      currency: string;
      exchange: string | null;
      type: string;
      /** The latest price in major units (£126.70, not 12,670 pence). */
      price: number;
    }
  | { ok: false; message: string };

/** " msft " → "MSFT"; "brk-b" → "BRK-B"; "^ftse" → "^FTSE"; a currency pair (EURUSD=X) or junk → a message. */
export function normaliseTicker(input: string): Normalised {
  const ticker = input.trim().toUpperCase();
  if (!ticker) return { ok: false, message: "Type a ticker, for example MSFT." };
  if (!TICKER_RE.test(ticker)) {
    return {
      ok: false,
      message: `“${ticker.slice(0, 20)}” is not a ticker: use letters, digits, “.” or “-” (an index starts with “^”), at most 15 characters.`,
    };
  }
  return { ok: true, ticker };
}

const unknown = (ticker: string): TickerCheck => ({ ok: false, message: `Unknown ticker: ${ticker}.` });
const retry = (ticker: string): TickerCheck => ({
  ok: false,
  message: `Could not check ${ticker} right now — try again in a minute.`,
});

type Meta = {
  symbol?: unknown;
  exchangeName?: unknown;
  currency?: unknown;
  instrumentType?: unknown;
  regularMarketPrice?: unknown;
  longName?: unknown;
  shortName?: unknown;
};

/** Yahoo's chart answer (status and parsed body) → accepted with its name, or the reason in plain words. */
export function judgeChartAnswer(ticker: string, status: number, body: unknown): TickerCheck {
  const chart = (body as { chart?: { result?: unknown; error?: { code?: unknown } | null } } | null)?.chart;
  if (status === 404 || chart?.error?.code === "Not Found") return unknown(ticker);
  if (status !== 200 || !chart) return retry(ticker);
  const meta = (Array.isArray(chart.result) ? (chart.result[0] as { meta?: Meta } | undefined)?.meta : undefined) ?? null;
  if (!meta) return unknown(ticker);
  const type = typeof meta.instrumentType === "string" ? meta.instrumentType.toUpperCase() : "";
  if (!(ACCEPTED_TYPES as readonly string[]).includes(type)) {
    const what = TYPE_WORDS[type] ?? (type ? `of type ${type}` : "of an unknown type");
    return { ok: false, message: `${ticker} is ${what}; only stocks, ETFs, mutual funds and indices are supported.` };
  }
  const quoteCurrency = typeof meta.currency === "string" ? meta.currency.trim() : "";
  const major = majorUnits(quoteCurrency);
  if (!major) return { ok: false, message: `${ticker} has no currency in Yahoo's answer; it cannot be valued.` };
  if (fxSeriesFor(major.currency) === null) {
    return {
      ok: false,
      message: `${ticker} is quoted in ${major.currency}, which has no official rate here (National Bank of Georgia or ECB) to convert it to USD.`,
    };
  }
  const raw = typeof meta.regularMarketPrice === "number" ? meta.regularMarketPrice : NaN;
  if (!Number.isFinite(raw) || raw <= 0) return unknown(ticker);
  const name = [meta.longName, meta.shortName].find((n): n is string => typeof n === "string" && n.trim() !== "");
  const exchange = typeof meta.exchangeName === "string" && meta.exchangeName.trim() ? meta.exchangeName.trim().slice(0, 40) : null;
  return {
    ok: true,
    ticker,
    name: (name ?? ticker).trim().slice(0, 200),
    quoteCurrency: quoteCurrency.slice(0, 8),
    currency: major.currency,
    exchange,
    type,
    price: raw / major.divisor,
  };
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<{ status: number; json(): Promise<unknown> }>;

/** The daily closes in the same chart answer (UTC dates), for the instant preview of a new ticker (owner, 2026-12-08):
 *  shown once, never stored — the daily job stays the only writer of prices. In major units (÷ `divisor`). */
export function closesOf(body: unknown, divisor = 1): { date: string; value: number }[] {
  const result = (body as { chart?: { result?: unknown } } | null)?.chart?.result;
  const r = Array.isArray(result) ? (result[0] as { timestamp?: unknown; indicators?: { quote?: { close?: unknown }[] } }) : null;
  const times = Array.isArray(r?.timestamp) ? r.timestamp : [];
  const closes = r?.indicators?.quote?.[0]?.close;
  if (!Array.isArray(closes)) return [];
  return times.flatMap((t, i) => {
    const v = closes[i];
    return typeof t === "number" && typeof v === "number" && Number.isFinite(v) && v > 0
      ? [{ date: new Date(t * 1000).toISOString().slice(0, 10), value: v / divisor }]
      : [];
  });
}

/** Normalise, then ask Yahoo once (8 s at most). Never throws: an outage is "try again", not an unknown ticker. */
export async function checkTicker(input: string, fetchFn: FetchLike = fetch): Promise<TickerCheck> {
  return (await checkTickerWithCloses(input, fetchFn)).check;
}

/** Yahoo's 52-week low and high in the chart answer, in major units (null when missing). */
export function range52wOf(body: unknown, divisor = 1): { low: number | null; high: number | null } {
  const result = (body as { chart?: { result?: unknown } } | null)?.chart?.result;
  const meta = Array.isArray(result) ? (result[0] as { meta?: Meta & { fiftyTwoWeekLow?: unknown; fiftyTwoWeekHigh?: unknown } } | undefined)?.meta : undefined;
  const at = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v / divisor : null);
  const low = at(meta?.fiftyTwoWeekLow);
  const high = at(meta?.fiftyTwoWeekHigh);
  return low !== null && high !== null && high >= low ? { low, high } : { low: null, high: null };
}

export type ChartRange = "1d" | "5d" | "1y";

/** checkTicker, plus the daily closes (`range`: 5 days, or a year for a new row's full line) and the 52-week range from
 *  the same answer (one call validates and previews). */
export async function checkTickerWithCloses(
  input: string,
  fetchFn: FetchLike = fetch,
  range: ChartRange = "5d",
): Promise<{ check: TickerCheck; closes: { date: string; value: number }[]; range52w: { low: number | null; high: number | null } }> {
  const none = { low: null, high: null };
  const n = normaliseTicker(input);
  if (!n.ok) return { check: n, closes: [], range52w: none };
  const url = `${yahooBase()}/v8/finance/chart/${encodeURIComponent(n.ticker)}?range=${range}&interval=1d`;
  try {
    const res = await fetchFn(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; market-intel)" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    const check = judgeChartAnswer(n.ticker, res.status, body);
    const divisor = check.ok ? (majorUnits(check.quoteCurrency)?.divisor ?? 1) : 1;
    return { check, closes: check.ok ? closesOf(body, divisor) : [], range52w: check.ok ? range52wOf(body, divisor) : none };
  } catch {
    return { check: retry(n.ticker), closes: [], range52w: none };
  }
}
