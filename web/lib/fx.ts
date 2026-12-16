// SPEC-0010 REQ-1012, REQ-1013: a ticker's currency and its conversion to US dollars at official rates — pure
// functions, tested in web/tests/fx.test.ts. Money is never converted by a model.
//
// - Minor units: Yahoo quotes some markets in hundredths (GBp / GBX pence, ZAc cents, ILA agorot). The job stores
//   prices in major units (ingest/prices.py `MINOR_UNITS`, the same table); the site's first-look preview divides the
//   same way.
// - Official rates: the National Bank of Georgia's GEL per unit of X (`NBGGEL<X>`), stored on the day each rate applies
//   from (NBG sets it on day D, valid from D+1 — docs/domain/georgia-sources.md). USD per X = GEL per X / GEL per USD.
//   A currency NBG does not publish uses the ECB's X per euro (`ECBEUR<X>`): USD per X = USD per EUR / X per EUR.
// - The rate in force on a date is the last one applying on or before it (a step function; weekends and holidays keep
//   the last rate). Before the first stored rate there is none: no USD value, never a guess.
import { MINUS } from "./format";
import type { Point } from "./observations";

/** Yahoo's minor-unit codes → the major currency and the divisor (REQ-1012). */
export const MINOR_UNITS: Record<string, { currency: string; divisor: number }> = {
  GBp: { currency: "GBP", divisor: 100 },
  GBX: { currency: "GBP", divisor: 100 },
  ZAc: { currency: "ZAR", divisor: 100 },
  ZAC: { currency: "ZAR", divisor: 100 },
  ILA: { currency: "ILS", divisor: 100 },
};

/** "GBp" → GBP ÷ 100; "eur" → EUR ÷ 1; "" → null. */
export function majorUnits(quoteCurrency: string): { currency: string; divisor: number } | null {
  const minor = MINOR_UNITS[quoteCurrency];
  if (minor) return minor;
  const code = quoteCurrency.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? { currency: code, divisor: 1 } : null;
}

/** The 42 currencies NBG published on 2026-12-11 (docs/domain/georgia-sources.md); USD needs no rate. */
export const NBG_CURRENCIES = new Set(
  "AED AMD AUD AZN BRL BYN CAD CHF CNY CZK DKK EGP EUR GBP HKD HUF ILS INR IRR ISK JPY KGS KRW KWD KZT MDL NOK NZD PLN QAR RON RSD RUB SEK SGD TJS TMT TRY UAH USD UZS ZAR".split(" "),
);
/** The ECB's euro reference currencies (the fallback for one NBG lacks). */
export const ECB_CURRENCIES = new Set(
  "USD JPY BGN CZK DKK GBP HUF PLN RON SEK CHF ISK NOK TRY AUD BRL CAD CNY HKD IDR ILS INR KRW MXN MYR NZD PHP SGD THB ZAR".split(" "),
);

/** The registry series that carry a currency's rate; [] for USD; null when neither NBG nor the ECB publishes it. */
export function fxSeriesFor(currency: string): string[] | null {
  if (currency === "USD") return [];
  if (NBG_CURRENCIES.has(currency)) return [`NBGGEL${currency}`, "NBGGELUSD"];
  if (ECB_CURRENCIES.has(currency)) return [`ECBEUR${currency}`, "ECBEURUSD"];
  return null;
}

/** A step function over dated values: the last value on or before a date, or null before the first. */
export function stepAt(points: readonly Point[], date: string): number | null {
  let lo = 0;
  let hi = points.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].date <= date) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found < 0 ? null : points[found].value;
}

/**
 * USD per one unit of `currency`, one point on every date either input rate changes (rates in force, carried
 * forward). NBG: GEL per X / GEL per USD. ECB: USD per EUR / X per EUR. USD → []: a constant 1 (see `rateOn`).
 */
export function usdPerUnit(currency: string, fx: ReadonlyMap<string, readonly Point[]>): Point[] {
  const ids = fxSeriesFor(currency);
  if (!ids || !ids.length) return [];
  const [x, usd] = ids.map((id) => fx.get(id) ?? []);
  const dates = [...new Set([...x.map((p) => p.date), ...usd.map((p) => p.date)])].sort();
  const nbg = ids[0].startsWith("NBG");
  const out: Point[] = [];
  for (const date of dates) {
    const a = stepAt(x, date);
    const b = stepAt(usd, date);
    if (a === null || b === null || a <= 0 || b <= 0) continue;
    out.push({ date, value: nbg ? a / b : b / a });
  }
  return out;
}

export type RateOn = (date: string) => number | null;

/** The rate in force on a date: USD → 1; otherwise the last USD-per-unit point on or before it, or null. */
export function rateOn(currency: string, usdPer: readonly Point[]): RateOn {
  if (currency === "USD") return () => 1;
  return (date) => stepAt(usdPer, date);
}

/** Local closes → USD closes at the rate in force on each close's date; a close before the first rate is dropped. */
export function toUsd(points: readonly Point[], rate: RateOn): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const r = rate(p.date);
    if (r !== null) out.push({ date: p.date, value: p.value * r });
  }
  return out;
}

const SYMBOLS: Record<string, string> = { USD: "$", GBP: "£", EUR: "€", JPY: "¥" };
const cache = new Map<string, Intl.NumberFormat>();
function formatter(currency: string): Intl.NumberFormat {
  let f = cache.get(currency);
  if (!f) {
    try {
      f = new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: SYMBOLS[currency] ? "narrowSymbol" : "code" });
    } catch {
      f = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    cache.set(currency, f);
  }
  return f;
}

/** 126.7, "GBP" → "£126.70"; 3365, "JPY" → "¥3,365"; 1186, "CHF" → "CHF 1,186.00"; null → "—". */
export function localMoney(v: number | null, currency: string): string {
  if (v === null) return "—";
  return withMinus(formatter(currency).format(v));
}

/** Intl's text with the product's minus sign (U+2212) and a space after a currency code: "-CHF 5.00" → "−CHF 5.00". */
function withMinus(text: string): string {
  const negative = text.startsWith("-");
  return `${negative ? MINUS : ""}${(negative ? text.slice(1) : text).replace(/^([A-Z]{3})\s?/, "$1 ")}`;
}

/** A change in local money, always signed: +£1.20 / −¥15 / £0.00. */
export function signedLocalMoney(v: number | null, currency: string): string {
  if (v === null) return "—";
  const f = formatter(currency);
  const digits = f.resolvedOptions().maximumFractionDigits ?? 2;
  const r = Math.round(v * 10 ** digits) / 10 ** digits;
  if (r === 0) return localMoney(0, currency);
  return `${r > 0 ? "+" : "−"}${localMoney(Math.abs(r), currency)}`;
}

const compactCache = new Map<string, Intl.NumberFormat>();
/** Market cap in its currency: 5.33e9, "GBP" → "£5.33B"; null → "". */
export function compactLocal(v: number | null, currency: string): string {
  if (v === null) return "";
  let f = compactCache.get(currency);
  if (!f) {
    try {
      f = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency,
        notation: "compact",
        maximumFractionDigits: 2,
        currencyDisplay: SYMBOLS[currency] ? "narrowSymbol" : "code",
      });
    } catch {
      f = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
    }
    compactCache.set(currency, f);
  }
  return withMinus(f.format(v));
}

/**
 * USD per one unit of `currency` from NBG's answer for today (…/monetarypolicy/currencies/en/json/?currencies=X&currencies=USD):
 * GEL per X ÷ GEL per USD, each rate divided by its quantity (NBG quotes some per 10 or 100 units). Null when either is
 * missing. Only for a new currency's first row: shown, never stored — the daily job stays the only writer of rates.
 */
export function nbgTodayUsdPer(body: unknown, currency: string): number | null {
  const day = Array.isArray(body) ? (body[0] as { currencies?: unknown } | undefined) : undefined;
  const list = Array.isArray(day?.currencies) ? (day.currencies as Record<string, unknown>[]) : [];
  const gelPer = (code: string) => {
    const c = list.find((x) => x?.code === code);
    const rate = typeof c?.rate === "number" ? c.rate : NaN;
    const qty = typeof c?.quantity === "number" && c.quantity > 0 ? c.quantity : 1;
    return Number.isFinite(rate) && rate > 0 ? rate / qty : null;
  };
  const x = gelPer(currency);
  const usd = gelPer("USD");
  return x === null || usd === null ? null : x / usd;
}
