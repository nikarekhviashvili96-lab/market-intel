// SPEC-0010 REQ-1015, REQ-1016: a portfolio in US dollars when its holdings trade in other currencies — pure
// functions over the stored local closes and the official rates (lib/fx.ts), tested in web/tests/multi-currency.test.ts.
//
// - A lot is entered in its ticker's currency. Its USD cost is quantity × buy price × the rate in force on the buy date.
// - Each close is converted at the rate in force on its own date; the latest close is valued at today's rate.
// - Per holding: local return (price only), USD return (value in USD / cost in USD), and the FX return that links them:
//   (1 + USD) = (1 + local) × (1 + FX).
// A holding whose currency has no stored rate yet (a new currency's 10 years are still downloading), or whose buy date
// is before the first stored rate, is left unpriced — never converted at a guessed rate.
import type { Point } from "./observations";
import type { History, Lot, Sale } from "./portfolio-math";
import { rateOn, stepAt, type RateOn } from "./fx";
import type { Basis } from "./wm/basis";
import { fifo, type FifoResult } from "./wm/fifo";

export type CurrencyOf = (symbol: string) => string;
/** USD per one unit of each currency held (lib/fx.ts usdPerUnit), keyed by currency; USD needs none. */
export type UsdRates = ReadonlyMap<string, readonly Point[]>;

function rateFor(symbol: string, currencyOf: CurrencyOf, rates: UsdRates): RateOn | null {
  const ccy = currencyOf(symbol);
  if (ccy === "USD") return rateOn("USD", []);
  const points = rates.get(ccy);
  return points?.length ? rateOn(ccy, points) : null;
}

export type UsdPortfolio = { lots: Lot[]; history: History; noRate: string[] };

/**
 * The lots and closes in US dollars. Each close at the rate in force on its date; the latest close at the rate in
 * force `today`. A symbol without a rate (or a lot bought before the first rate) gets no USD history and is named in
 * `noRate`, so it counts as unpriced.
 */
export function toUsdPortfolio(lots: readonly Lot[], local: History, currencyOf: CurrencyOf, rates: UsdRates, today: string): UsdPortfolio {
  const history: History = new Map();
  const noRate = new Set<string>();
  for (const symbol of new Set(lots.map((l) => l.symbol))) {
    const rate = rateFor(symbol, currencyOf, rates);
    const points = local.get(symbol) ?? [];
    if (!rate) {
      if (points.length) noRate.add(symbol);
      history.set(symbol, []);
      continue;
    }
    const out: Point[] = [];
    points.forEach((p, i) => {
      const r = i === points.length - 1 ? rate(today) : rate(p.date);
      if (r !== null) out.push({ date: p.date, value: p.value * r });
    });
    history.set(symbol, out);
  }
  const buyRate = new Map<string, number>();
  for (const l of lots) {
    const r = rateFor(l.symbol, currencyOf, rates)?.(l.buyDate) ?? null;
    if (r === null) {
      if ((local.get(l.symbol) ?? []).length) noRate.add(l.symbol);
    } else buyRate.set(l.id, r);
  }
  // a symbol with one unconvertible lot is unpriced as a whole (no USD history); its lots stay listed, unconverted
  for (const s of noRate) history.set(s, []);
  const usdLots = lots.map((l) => (noRate.has(l.symbol) || !buyRate.has(l.id) ? { ...l } : { ...l, buyPrice: l.buyPrice * buyRate.get(l.id)! }));
  return { lots: usdLots, history, noRate: [...noRate].sort() };
}

export type LocalView = {
  currency: string;
  /** Quantity-weighted average buy price, local currency. */
  avgBuy: number;
  latestClose: number | null;
  latestDate: string | null;
  /** Price return in the local currency; null without a close. */
  localReturn: number | null;
  /** The currency's move against USD over the same lots; 0 for USD; null without a rate. */
  fxReturn: number | null;
  /** (1 + local) × (1 + FX) − 1; null without a close or a rate. */
  usdReturn: number | null;
};

/** Each holding in its own currency with its local, FX and USD returns (as fractions: 0.05 = 5 %). */
export function localViews(lots: readonly Lot[], local: History, currencyOf: CurrencyOf, rates: UsdRates, today: string): Map<string, LocalView> {
  const out = new Map<string, LocalView>();
  for (const symbol of new Set(lots.map((l) => l.symbol))) {
    const mine = lots.filter((l) => l.symbol === symbol);
    const qty = mine.reduce((a, l) => a + l.quantity, 0);
    const costLocal = mine.reduce((a, l) => a + l.quantity * l.buyPrice, 0);
    const latest = (local.get(symbol) ?? []).at(-1) ?? null;
    const currency = currencyOf(symbol);
    const localReturn = latest && costLocal > 0 ? (qty * latest.value) / costLocal - 1 : null;
    let usdReturn: number | null = null;
    const rate = rateFor(symbol, currencyOf, rates);
    if (rate && latest) {
      const now = rate(today);
      const buys = mine.map((l) => rate(l.buyDate));
      if (now !== null && buys.every((r) => r !== null)) {
        const costUsd = mine.reduce((a, l, i) => a + l.quantity * l.buyPrice * buys[i]!, 0);
        usdReturn = costUsd > 0 ? (qty * latest.value * now) / costUsd - 1 : null;
      }
    }
    const fxReturn = usdReturn === null || localReturn === null ? null : (1 + usdReturn) / (1 + localReturn) - 1;
    out.set(symbol, {
      currency,
      avgBuy: qty > 0 ? costLocal / qty : 0,
      latestClose: latest?.value ?? null,
      latestDate: latest?.date ?? null,
      localReturn,
      fxReturn,
      usdReturn,
    });
  }
  return out;
}

/** Any symbols' local closes in USD at the rate in force on each date (the Analytics tab). No rate → no points. */
export function historyInUsd(local: History, currencyOf: CurrencyOf, rates: UsdRates): History {
  const out: History = new Map();
  for (const [symbol, points] of local) {
    const rate = rateFor(symbol, currencyOf, rates);
    out.set(symbol, rate ? points.flatMap((p) => {
      const r = rate(p.date);
      return r === null ? [] : [{ date: p.date, value: p.value * r }];
    }) : []);
  }
  return out;
}

// ---------------------------------------------------------------- SPEC-0015 REQ-1503, REQ-1509 (PLAN-0003 T19): sales
// A buy or a sale is converted at the rate in force on its OWN date — the last rate applying on or before it, so a day
// without a published rate uses the one in force; before the first stored rate there is none and nothing is guessed.

/**
 * US dollars per one unit of a ticker's currency in force on a date, for every ticker: the `usdRate` that the book
 * (`SellInput`, lib/wm/performance.ts) and FIFO (lib/wm/fifo.ts) take. 1 for a USD ticker; null when the currency has
 * no stored rate or the date is before its first one.
 */
export function usdRateOf(currencyOf: CurrencyOf, rates: UsdRates): (symbol: string, date: string) => number | null {
  const bySymbol = new Map<string, RateOn | null>();
  return (symbol, date) => {
    if (!bySymbol.has(symbol)) bySymbol.set(symbol, rateFor(symbol, currencyOf, rates));
    return bySymbol.get(symbol)?.(date) ?? null;
  };
}

/**
 * A sale's proceeds in US dollars: entered quantity × entered price × the rate in force on the sale date. null — the
 * sale has no USD value (dated before the first stored rate, or the currency has no rate): the form refuses it
 * (REQ-1509, spec §2 scenario 5).
 */
export function saleProceedsUsd(sale: Pick<Sale, "symbol" | "quantity" | "salePrice" | "saleDate">, currencyOf: CurrencyOf, rates: UsdRates): number | null {
  const rate = usdRateOf(currencyOf, rates)(sale.symbol, sale.saleDate);
  return rate === null ? null : sale.quantity * sale.salePrice * rate;
}

/**
 * FIFO and the money lines in US dollars (REQ-1503): the proceeds of a sale at the rate in force on its own date, the
 * matched cost at each matched lot's buy-date rate, what is still held at the rate in force `today`. Each sale and
 * holding carries the split of its return into price (local currency) and FX: (1 + USD) = (1 + price) × (1 + FX).
 * `local` are the closes in each ticker's own currency. A ticker with an entry before its first rate is named in
 * `noRate` and has no USD number.
 */
export function fifoInUsd(lots: readonly Lot[], sales: readonly Sale[], local: ReadonlyMap<string, readonly Point[]>, basis: Basis, currencyOf: CurrencyOf, rates: UsdRates, today: string): FifoResult {
  return fifo({ lots, sales, local, basis, usdRate: usdRateOf(currencyOf, rates), today });
}

/** The latest rate in force on `today` for a currency (the Watchlist's USD column); 1 for USD, null without one. */
export function latestRate(currency: string, rates: UsdRates, today: string): number | null {
  if (currency === "USD") return 1;
  const points = rates.get(currency);
  return points?.length ? stepAt(points, today) : null;
}
