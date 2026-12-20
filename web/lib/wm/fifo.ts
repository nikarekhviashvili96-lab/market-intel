// SPEC-0015 REQ-1503, REQ-1504, REQ-1517 (PLAN-0003 T18, T19): which buys a sale came from, and the money lines the
// owner reads — for Portfolios and Analytics alike. Pure functions, tested in web/tests/sell-lots.test.ts.
//
// FIFO (owner, 2026-12-13): a sale consumes the oldest buys of its ticker first. The matching runs on the adjusted
// basis — quantities in today's shares, prices on the basis of the stored closes — which the one conversion function
// gives (lib/wm/basis.ts, REQ-1515); nothing here converts a price or a quantity itself.
//
// The five figures of REQ-1517, per holding (and per lot still held) and per sale:
//   Cost paid                          entered quantity × entered price (the sold or the held share of it, by FIFO quantity)
//   Market value | Proceeds            quantity held today × latest close | entered quantity × entered sale price
//   Price gain                         that value − cost paid
//   Dividends and adjustments (approx.) total gain − price gain: what the price adjustment removes — not cash dividends
//   Total gain | Realised              on the adjusted basis: value − adjusted cost | adjusted proceeds − adjusted cost
// The adjusted cost itself is internal and is not returned (REQ-1517: it is never shown).
//
// Every amount is in US dollars when `usdRate` is given: cost at the rate in force on the buy date, proceeds at the
// sale date's, the market value at today's (REQ-1503, REQ-1509). Without it the amounts are in the ticker's currency.
// An entry that cannot be converted ("adjusted basis unavailable", REQ-1516) or has no rate gets no number, never a guess.
import { MINUS } from "../format";
import type { Point } from "../observations";
import type { Lot, Sale } from "../portfolio-math";
import { convertEntry, type Basis } from "./basis";

export const RETURN_LABEL = "Total return, dividends reinvested";
export const ADJUSTMENTS_LABEL = "Dividends and adjustments (approx.)";

/** The return as the owner reads it (AC-1517): 0.294118 → "+29.41 % Total return, dividends reinvested"; null → "—". */
export function returnLabel(totalReturn: number | null): string {
  if (totalReturn === null || !Number.isFinite(totalReturn)) return "—";
  const pct = Math.round(totalReturn * 10000) / 100;
  const sign = pct > 0 ? "+" : pct < 0 ? MINUS : "";
  return `${sign}${Math.abs(pct).toFixed(2)} % ${RETURN_LABEL}`;
}

export type MoneyLines = {
  /** Cost paid: entered quantity × entered price, at the buy date's rate. */
  costPaid: number;
  /** A holding: market value (held today × latest close, today's rate). A sale: proceeds (entered, sale-date rate). */
  value: number;
  /** value − costPaid. */
  priceGain: number;
  /** "Dividends and adjustments (approx.)": totalGain − priceGain. For a holding this is cost paid − adjusted cost. */
  adjustments: number;
  /** A holding: total gain (unrealised). A sale: realised. On the adjusted basis; = priceGain + adjustments. */
  totalGain: number;
  /** totalGain over the adjusted cost, a fraction (0.05 = 5 %) — "Total return, dividends reinvested"; null at cost 0. */
  totalReturn: number | null;
};

/** Why an entry has no number: no close on or after its date yet; "adjusted basis unavailable" (REQ-1516); no rate in
 *  force on its date (REQ-1509); a sale larger than the buys before it (the database refuses it, REQ-1501). */
export type EntryStatus = "ok" | "pending" | "unavailable" | "no rate" | "unmatched";

export type LotResult = {
  lot: Lot;
  status: EntryStatus;
  /** For "unavailable": the date named in the note. */
  date?: string;
  /** Bought and still held, in today's shares; 0 unless status is "ok". */
  bought: number;
  held: number;
  /** The part still held; null when nothing of it is held, the lot has no number, or today's value has no rate. */
  lines: MoneyLines | null;
};

export type SaleResult = {
  sale: Sale;
  status: EntryStatus;
  date?: string;
  /** Sold, in today's shares; 0 unless status is "ok". */
  quantity: number;
  /** Cost paid, proceeds, price gain, adjustments, realised; null unless status is "ok". */
  lines: MoneyLines | null;
  /** The buys it came from, oldest first, in today's shares. */
  matches: { lotId: string; quantity: number }[];
  /** REQ-1509: the realised return split as on the Portfolios tab — (1 + USD) = (1 + price) × (1 + FX). The price part
   *  is in the ticker's own currency; without `usdRate` FX is 0. null unless status is "ok". */
  localReturn: number | null;
  fxReturn: number | null;
  usdReturn: number | null;
};

export type HoldingResult = {
  symbol: string;
  /** Held today in today's shares (what the broker shows, and what the "Sell" button pre-fills). */
  quantity: number;
  latestClose: number | null;
  latestDate: string | null;
  /** The five lines of what is still held; null when nothing is held or a number is missing (see `complete`). */
  lines: MoneyLines | null;
  /** The sum of this ticker's sales' lines (value = proceeds, totalGain = realised); null without an applied sale. */
  realised: MoneyLines | null;
  localReturn: number | null;
  fxReturn: number | null;
  usdReturn: number | null;
  /** false: some lot or sale of the ticker is left out (see its status) — and when the ticker has a sale, the whole
   *  ticker has no numbers, as in the book: the sale would have no lot to come from. */
  complete: boolean;
  lots: LotResult[];
  sales: SaleResult[];
};

export type FifoInput = {
  lots: readonly Lot[];
  sales: readonly Sale[];
  /** Each ticker's stored closes in its OWN currency, oldest first. */
  local: ReadonlyMap<string, readonly Point[]>;
  basis: Basis;
  /** US dollars per unit of the ticker's currency in force on a date; null: no rate. Leave out for a USD portfolio. */
  usdRate?: (symbol: string, date: string) => number | null;
  /** The date whose rate values what is held today. Left out: each ticker's latest close date. */
  today?: string;
};

export type FifoResult = {
  /** Tickers with something held (or with a lot that has no number), largest market value first. */
  holdings: HoldingResult[];
  /** "Closed positions" (REQ-1504): tickers sold in full — nothing held, the realised gain stays. */
  closed: HoldingResult[];
  /** Every sale, newest first, for the "Sales" list. */
  sales: SaleResult[];
  /** Σ realised of the applied sales and Σ total gain of what is held. Their sum is the book's gain since inception
   *  (REQ-1503) over the same entries. */
  realised: number;
  unrealised: number;
  pending: string[];
  salePending: string[];
  unavailable: { symbol: string; date: string }[];
  noRate: string[];
};

type Sums = { costPaid: number; value: number; adjCost: number; adjValue: number; adjCostLocal: number; adjValueLocal: number };
const zero = (): Sums => ({ costPaid: 0, value: 0, adjCost: 0, adjValue: 0, adjCostLocal: 0, adjValueLocal: 0 });
const add = (a: Sums, b: Sums): void => {
  for (const k of Object.keys(a) as (keyof Sums)[]) a[k] += b[k];
};
const ratio = (value: number, cost: number): number | null => (cost > 0 ? value / cost - 1 : null);
function linesOf(s: Sums): MoneyLines {
  const priceGain = s.value - s.costPaid;
  const totalGain = s.adjValue - s.adjCost;
  return { costPaid: s.costPaid, value: s.value, priceGain, adjustments: totalGain - priceGain, totalGain, totalReturn: ratio(s.adjValue, s.adjCost) };
}
function split(s: Sums): { localReturn: number | null; fxReturn: number | null; usdReturn: number | null } {
  const localReturn = ratio(s.adjValueLocal, s.adjCostLocal);
  const usdReturn = ratio(s.adjValue, s.adjCost);
  return { localReturn, usdReturn, fxReturn: localReturn === null || usdReturn === null ? null : (1 + usdReturn) / (1 + localReturn) - 1 };
}
const NO_SPLIT = { localReturn: null, fxReturn: null, usdReturn: null };

/** One ticker's buys in the FIFO queue: adjusted quantity, and its money per whole lot. */
type Queued = { result: LotResult; left: number; costPaid: number; adjCost: number; adjCostLocal: number };

/**
 * FIFO over every ticker of these lots and sales. A sale consumes the oldest buys dated on or before it (by buy date,
 * then the order given). A sale dated after its ticker's last close is "pending" and not applied — the holding is
 * unchanged (REQ-1512). The same entries are left out as the book leaves out (`buildBook` with a `SellInput`), so
 * realised + unrealised equals the book's gain since inception.
 */
export function fifo(input: FifoInput): FifoResult {
  const pending = new Set<string>();
  const salePending = new Set<string>();
  const noRate = new Set<string>();
  const unavailable: { symbol: string; date: string }[] = [];
  const rateOf = (symbol: string, date: string): number | null => (input.usdRate ? input.usdRate(symbol, date) : 1);
  const all: HoldingResult[] = [];
  const symbols = [...new Set([...input.lots.map((l) => l.symbol), ...input.sales.map((s) => s.symbol)])].sort();
  for (const symbol of symbols) {
    const pts = (input.local.get(symbol) ?? []).filter((p) => p.value > 0);
    const latest = pts.at(-1) ?? null;
    const tickerBasis = input.basis[symbol];
    let broken = false;
    const queue: Queued[] = [];
    const lots: LotResult[] = [];
    for (const lot of input.lots) {
      if (lot.symbol !== symbol) continue;
      const result: LotResult = { lot, status: "ok", bought: 0, held: 0, lines: null };
      lots.push(result);
      const c = convertEntry({ quantity: lot.quantity, price: lot.buyPrice, date: lot.buyDate }, pts, tickerBasis);
      if (c.kind === "pending") {
        result.status = "pending";
        pending.add(symbol);
        continue;
      }
      const rate = c.kind === "ok" ? rateOf(symbol, lot.buyDate) : null;
      if (c.kind === "unavailable") {
        result.status = "unavailable";
        result.date = c.date;
        unavailable.push({ symbol, date: c.date });
        broken = true;
        continue;
      }
      if (rate === null) {
        result.status = "no rate";
        noRate.add(symbol);
        broken = true;
        continue;
      }
      result.bought = c.quantity;
      result.held = c.quantity;
      const adjCostLocal = c.quantity * c.price;
      queue.push({ result, left: c.quantity, costPaid: lot.quantity * lot.buyPrice * rate, adjCost: adjCostLocal * rate, adjCostLocal });
    }
    queue.sort((a, b) => a.result.lot.buyDate.localeCompare(b.result.lot.buyDate)); // stable: the given order within a day

    type Applied = { result: SaleResult; value: number; adjValue: number; adjValueLocal: number };
    const applied: Applied[] = [];
    const sales: SaleResult[] = [];
    for (const sale of input.sales) {
      if (sale.symbol !== symbol) continue;
      const result: SaleResult = { sale, status: "ok", quantity: 0, lines: null, matches: [], ...NO_SPLIT };
      sales.push(result);
      const c = convertEntry({ quantity: sale.quantity, price: sale.salePrice, date: sale.saleDate }, pts, tickerBasis);
      if (c.kind === "pending") {
        result.status = "pending";
        salePending.add(symbol);
        continue;
      }
      if (c.kind === "unavailable") {
        result.status = "unavailable";
        result.date = c.date;
        unavailable.push({ symbol, date: c.date });
        broken = true;
        continue;
      }
      const rate = rateOf(symbol, sale.saleDate);
      if (rate === null) {
        result.status = "no rate";
        noRate.add(symbol);
        broken = true;
        continue;
      }
      result.quantity = c.quantity;
      const adjValueLocal = c.quantity * c.price;
      applied.push({ result, value: sale.quantity * sale.salePrice * rate, adjValue: adjValueLocal * rate, adjValueLocal });
    }
    // a ticker with a sale and an entry that has no number is left out whole, as in the book
    const whole = !(broken && sales.length > 0);
    const realised = zero();
    let anyRealised = false;
    if (whole) {
      applied.sort((a, b) => a.result.sale.saleDate.localeCompare(b.result.sale.saleDate));
      for (const a of applied) {
        const sums: Sums = { ...zero(), value: a.value, adjValue: a.adjValue, adjValueLocal: a.adjValueLocal };
        let need = a.result.quantity;
        for (const q of queue) {
          if (need <= 0) break;
          if (q.left <= 0 || q.result.lot.buyDate > a.result.sale.saleDate) continue;
          let take = Math.min(q.left, need);
          // what floating-point arithmetic leaves of a lot or of the sale is nothing
          if (Math.abs(q.left - take) <= 1e-12 * q.result.bought) take = q.left;
          const share = take / q.result.bought;
          sums.costPaid += q.costPaid * share;
          sums.adjCost += q.adjCost * share;
          sums.adjCostLocal += q.adjCostLocal * share;
          q.left -= take;
          need -= take;
          if (Math.abs(need) <= 1e-12 * a.result.quantity) need = 0;
          a.result.matches.push({ lotId: q.result.lot.id, quantity: take });
        }
        if (need > 0) {
          a.result.status = "unmatched"; // more sold than bought before it: no cost to set against, so no number
          for (const m of a.result.matches) {
            const q = queue.find((x) => x.result.lot.id === m.lotId)!;
            q.left += m.quantity;
          }
          a.result.matches = [];
          continue;
        }
        a.result.lines = linesOf(sums);
        Object.assign(a.result, split(sums));
        add(realised, sums);
        anyRealised = true;
      }
    } else {
      for (const a of applied) a.result.quantity = 0;
    }

    const held = zero();
    let quantity = 0;
    let valued = whole;
    const rateNow = latest ? rateOf(symbol, input.today ?? latest.date) : null;
    for (const q of queue) {
      q.result.held = whole ? q.left : 0;
      if (!whole) q.result.bought = 0;
      if (!whole || q.left <= 0 || !latest) continue;
      quantity += q.left;
      if (rateNow === null) {
        valued = false;
        noRate.add(symbol);
        continue;
      }
      const share = q.left / q.result.bought;
      const sums: Sums = {
        costPaid: q.costPaid * share, adjCost: q.adjCost * share, adjCostLocal: q.adjCostLocal * share,
        value: q.left * latest.value * rateNow, adjValue: q.left * latest.value * rateNow, adjValueLocal: q.left * latest.value,
      };
      q.result.lines = linesOf(sums);
      add(held, sums);
    }
    const hasLines = valued && quantity > 0;
    all.push({
      symbol,
      quantity,
      latestClose: latest?.value ?? null,
      latestDate: latest?.date ?? null,
      lines: hasLines ? linesOf(held) : null,
      realised: anyRealised ? linesOf(realised) : null,
      ...(hasLines ? split(held) : NO_SPLIT),
      complete: !broken && valued && sales.every((s) => s.status === "ok" || s.status === "pending") && lots.every((l) => l.status === "ok" || l.status === "pending"),
      lots,
      sales,
    });
  }
  // sold in full: nothing held, no lot waiting or left out, and a realised figure to keep
  const isClosed = (h: HoldingResult) => h.quantity === 0 && h.realised !== null && h.lots.every((l) => l.status === "ok");
  const holdings = all.filter((h) => !isClosed(h) && h.lots.length > 0).sort((a, b) => (b.lines?.value ?? -1) - (a.lines?.value ?? -1) || a.symbol.localeCompare(b.symbol));
  const allSales = all.flatMap((h) => h.sales).sort((a, b) => b.sale.saleDate.localeCompare(a.sale.saleDate) || a.sale.symbol.localeCompare(b.sale.symbol));
  unavailable.sort((a, b) => a.symbol.localeCompare(b.symbol) || a.date.localeCompare(b.date));
  return {
    holdings,
    closed: all.filter(isClosed),
    sales: allSales,
    realised: allSales.reduce((a, s) => a + (s.lines?.totalGain ?? 0), 0),
    unrealised: all.reduce((a, h) => a + (h.lines?.totalGain ?? 0), 0),
    pending: [...pending].sort(),
    salePending: [...salePending].sort(),
    unavailable,
    noRate: [...noRate].sort(),
  };
}
