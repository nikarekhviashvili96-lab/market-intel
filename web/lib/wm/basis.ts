// SPEC-0015 REQ-1515, REQ-1516 (PLAN-0003 T14): THE one place where an entered buy or sale is put on the basis of the
// stored closes. The stored closes are adjusted for splits and dividends; the owner enters the real price and the real
// quantity of the day. Both tabs (Portfolios and Analytics), the book, FIFO and the Sell form call these functions and
// nothing else converts a price or a quantity.
//
//   adjusted price    = entered price × A(d) ÷ R(d)      d = the landing date: the first stored close on or after the
//   adjusted quantity = entered quantity × S               entry's date; A the adjusted close, R the raw close of d
//   S = the product of the split ratios with an ex-date AFTER the entry's own date (an entry dated on the ex-date is
//       already in post-split shares: S = 1) — the rule of the database's `portfolio.held_on` (REQ-1501).
//
// A missing raw close, or split data that does not reach back to the entry, is "adjusted basis unavailable": there is
// no number then — never a ratio of 1, never a guess (REQ-1516).
//
// Everything here is plain data in, plain data out (no Map, no Date), so it survives JSON and can be kept by
// `ownerOnly()` later. Dates are calendar dates "YYYY-MM-DD", which sort as text.
import type { Point } from "../observations";

/** One split of a ticker: its ex-date and Yahoo's ratio (2 for a 2:1 split, 0.5 for a 1:2 reverse split). */
export type SplitRow = { date: string; ratio: number };

/** What `markets.price_basis_latest` holds about one ticker, as the loader reads it (lib/load-portfolio.ts):
 *  `firstDate`  — the earliest date on which the loader SAW a price-basis row of this ticker; null when it saw none.
 *                 The loader looks at each entry's own date and the week before it, so for the portfolio's entries
 *                 "firstDate <= the entry's date" means what the database's check means by it: the split data
 *                 reaches back to the entry. (The table may hold older rows; they are not needed.)
 *  `splits`     — every row with `split_ratio <> 1`, oldest first (the whole stored history, not a window);
 *  `rawClose`   — the raw close (the price quoted on the day) of the landing dates of this portfolio's lots and
 *                 sales, by date. A date that is not a key was either not asked for or has no stored raw close.
 *  `closesFrom` — the first date the ticker's closes were read from (the page's `since`), when the loader set it: an
 *                 entry dated before it cannot be landed on its own day's close and is unavailable. */
export type TickerBasis = { firstDate: string | null; splits: SplitRow[]; rawClose: Record<string, number>; closesFrom?: string };
/** By ticker. A ticker that is not a key has no price-basis data: its entries are unavailable. */
export type Basis = Record<string, TickerBasis>;

/** An entered buy or sale: the quantity and price as typed, on its own calendar date. */
export type Entry = { quantity: number; price: number; date: string };

export const BASIS_UNAVAILABLE = "adjusted basis unavailable";

export type Converted =
  | {
      kind: "ok";
      /** The date the book lands the entry on (REQ-1508, REQ-1512). */
      landing: string;
      /** Entered quantity × S: today's shares. */
      quantity: number;
      /** Entered price on the basis of the stored closes: comparable with any stored close. */
      price: number;
      /** S, the split factor applied to the quantity (1 without a later split). */
      splitFactor: number;
    }
  /** No stored close on or after the entry's date yet: the book leaves it out as "pending" (REQ-1512). */
  | { kind: "pending" }
  /** REQ-1516: refused, not guessed. `date` is the landing date when there is one, else the entry's own. */
  | { kind: "unavailable"; date: string; why: "no raw close" | "split data does not reach back" | "older than the loaded closes" };

/** The date an entry lands on: the first stored close (above 0) on or after its date — the rule `buildBook` uses for
 *  buys and, with sales, for both (REQ-1512). null: no such close yet. `points` oldest first. */
export function landingDate(points: readonly Point[], date: string): string | null {
  return points.find((p) => p.value > 0 && p.date >= date)?.date ?? null;
}

/** The product of the split ratios with an ex-date after `after` and, when `upTo` is given, on or before it.
 *  `splitFactor(splits, d)` is S(d) of REQ-1515; `splitFactor(splits, entry, date)` turns an entry's quantity into
 *  the shares of `date` (REQ-1501). Plain multiplication, as the database does it. */
export function splitFactor(splits: readonly SplitRow[], after: string, upTo?: string): number {
  let factor = 1;
  for (const s of splits) if (s.date > after && (upTo === undefined || s.date <= upTo)) factor *= s.ratio;
  return factor;
}

const reaches = (basis: TickerBasis | undefined, date: string): basis is TickerBasis =>
  !!basis && basis.firstDate !== null && basis.firstDate <= date;

/**
 * One entered buy or sale on the adjusted basis. `points` are the ticker's stored (adjusted) closes in the ticker's own
 * currency, oldest first, and must reach back to the entry's date — an entry older than the loaded window
 * (`basis.closesFrom`) comes back unavailable, never converted against a later day's close.
 *
 * A split whose ex-date falls between the entry's date and its landing date (an entry dated on a day without a close,
 * the split on the next trading day) is already inside A(d) ÷ R(d) as nothing — both are post-split — so the price is
 * divided by it here: the adjusted price × the adjusted quantity then differs from the entered amount only by the
 * dividend effect, never by a split (REQ-1515).
 */
export function convertEntry(entry: Entry, points: readonly Point[], basis: TickerBasis | undefined): Converted {
  const landing = landingDate(points, entry.date);
  if (landing === null) return { kind: "pending" };
  // the closes start after the entry only because the page read a shorter window: its own day's close is not here
  if (basis?.closesFrom !== undefined && entry.date < basis.closesFrom) return { kind: "unavailable", date: entry.date, why: "older than the loaded closes" };
  if (!reaches(basis, entry.date)) return { kind: "unavailable", date: landing, why: "split data does not reach back" };
  const raw = Object.hasOwn(basis.rawClose, landing) ? basis.rawClose[landing] : undefined;
  if (raw === undefined || !Number.isFinite(raw) || raw <= 0) return { kind: "unavailable", date: landing, why: "no raw close" };
  const adjusted = points.find((p) => p.date === landing)!.value;
  const factor = splitFactor(basis.splits, entry.date);
  const beforeLanding = splitFactor(basis.splits, entry.date, landing);
  return { kind: "ok", landing, quantity: entry.quantity * factor, price: (entry.price * adjusted) / raw / beforeLanding, splitFactor: factor };
}

/** What `heldOn` counts: a quantity on a calendar date (a lot's `quantity` / `buyDate`, a sale's `quantity` / `saleDate`). */
export type Dated = { quantity: number; date: string };

/**
 * The quantity held of one ticker at the end of `date`, in that date's shares — the same rule as the database's
 * `portfolio.held_on`, for the Sell form: the buys dated on or before `date` minus the sales dated on or before it,
 * each multiplied by the split ratios with an ex-date after its own date and on or before `date`. With today's date
 * it is what the "Sell" button pre-fills (REQ-1517).
 * null — "cannot be counted": the ticker has no price-basis data, or an entry is older than its first row, so a split
 * after it may be unknown (the database then answers "split data for this ticker is not loaded yet").
 */
export function heldOn(buys: readonly Dated[], sales: readonly Dated[], basis: TickerBasis | undefined, date: string): number | null {
  let held = 0;
  for (const [entries, sign] of [[buys, 1], [sales, -1]] as const) {
    for (const e of entries) {
      if (e.date > date) continue;
      if (!reaches(basis, e.date)) return null;
      held += sign * e.quantity * splitFactor(basis.splits, e.date, date);
    }
  }
  return held;
}
