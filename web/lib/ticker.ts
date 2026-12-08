// Ticker check before anything is saved (SPEC-0005 REQ-502): normalise what the owner typed, then ask the price
// adapter's primary source — Yahoo Finance, the same source ingest/prices.py uses — whether it is a US-dollar stock,
// ETF or mutual fund. Server-only: the page never calls Yahoo itself. The judgement is a pure function, so every
// answer Yahoo can give is tested without the network (web/tests/ticker.test.ts).

export const TICKER_RE = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;
export const ACCEPTED_TYPES = ["EQUITY", "ETF", "MUTUALFUND"] as const;
const TYPE_WORDS: Record<string, string> = {
  CRYPTOCURRENCY: "a cryptocurrency",
  CURRENCY: "a currency pair",
  INDEX: "an index",
  FUTURE: "a futures contract",
  OPTION: "an option",
};

export type Normalised = { ok: true; ticker: string } | { ok: false; message: string };
export type TickerCheck =
  | { ok: true; ticker: string; name: string; currency: "USD"; type: string; price: number }
  | { ok: false; message: string };

/** " msft " → "MSFT"; "brk-b" → "BRK-B"; an index (^GSPC), a currency pair (EURUSD=X) or junk → a message. */
export function normaliseTicker(input: string): Normalised {
  const ticker = input.trim().toUpperCase();
  if (!ticker) return { ok: false, message: "Type a ticker, for example MSFT." };
  if (!TICKER_RE.test(ticker)) {
    return {
      ok: false,
      message: `“${ticker.slice(0, 20)}” is not a ticker: use letters, digits, “.” or “-”, at most 15 characters.`,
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
    return { ok: false, message: `${ticker} is ${what}; only stocks, ETFs and mutual funds are supported.` };
  }
  const currency = typeof meta.currency === "string" ? meta.currency.toUpperCase() : "";
  if (currency !== "USD") {
    return {
      ok: false,
      message: `${ticker} is quoted in ${currency || "an unknown currency"}; only USD is supported for now.`,
    };
  }
  const price = typeof meta.regularMarketPrice === "number" ? meta.regularMarketPrice : NaN;
  if (!Number.isFinite(price) || price <= 0) return unknown(ticker);
  const name = [meta.longName, meta.shortName].find((n): n is string => typeof n === "string" && n.trim() !== "");
  return { ok: true, ticker, name: (name ?? ticker).trim().slice(0, 200), currency: "USD", type, price };
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<{ status: number; json(): Promise<unknown> }>;

/** The daily closes in the same chart answer (UTC dates), for the instant preview of a new ticker (owner, 2026-12-08):
 *  shown once, never stored — the daily job stays the only writer of prices. */
export function closesOf(body: unknown): { date: string; value: number }[] {
  const result = (body as { chart?: { result?: unknown } } | null)?.chart?.result;
  const r = Array.isArray(result) ? (result[0] as { timestamp?: unknown; indicators?: { quote?: { close?: unknown }[] } }) : null;
  const times = Array.isArray(r?.timestamp) ? r.timestamp : [];
  const closes = r?.indicators?.quote?.[0]?.close;
  if (!Array.isArray(closes)) return [];
  return times.flatMap((t, i) => {
    const v = closes[i];
    return typeof t === "number" && typeof v === "number" && Number.isFinite(v) && v > 0
      ? [{ date: new Date(t * 1000).toISOString().slice(0, 10), value: v }]
      : [];
  });
}

/** Normalise, then ask Yahoo once (8 s at most). Never throws: an outage is "try again", not an unknown ticker. */
export async function checkTicker(input: string, fetchFn: FetchLike = fetch): Promise<TickerCheck> {
  return (await checkTickerWithCloses(input, fetchFn)).check;
}

/** checkTicker, plus the last five daily closes from the same answer (one call validates and previews). */
export async function checkTickerWithCloses(
  input: string,
  fetchFn: FetchLike = fetch,
): Promise<{ check: TickerCheck; closes: { date: string; value: number }[] }> {
  const n = normaliseTicker(input);
  if (!n.ok) return { check: n, closes: [] };
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(n.ticker)}?range=5d&interval=1d`;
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
    return { check, closes: check.ok ? closesOf(body) : [] };
  } catch {
    return { check: retry(n.ticker), closes: [] };
  }
}
